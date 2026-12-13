# Stack de Serving em Produção — KV Offloading e Roteamento Ciente de Cache

> Um stack de serving em produção conecta roteador, engines e observabilidade em uma única implantação Kubernetes — e trata o KV cache como um recurso que pode sair da GPU. O *KV offloading* extrai o KV cache da memória da GPU e o reutiliza entre consultas e engines (DRAM da CPU, depois disco/Ceph). O `production-stack` do vLLM é a implantação de referência; o LMCache é a camada de offloading. O KV Offloading Connector do vLLM 0.11.0 (janeiro de 2026) torna isso assíncrono e plugável via Connector API (v0.9.0+). O caminho de offload geralmente fica oculto do caminho da requisição, embora misses de cache e promoções possam adicionar latência ponta a ponta. O LMCache é valioso mesmo sem prefixos compartilhados — quando uma GPU fica sem slots de KV, requisições preemptadas podem ser restauradas da CPU em vez de recomputar o prefill. Benchmarks publicados em 16x H100 (80GB HBM) distribuídas em 4 a3-highgpu-4g: quando o KV cache excede a HBM, tanto o offload nativo em CPU quanto o LMCache melhoram substancialmente o throughput; com baixa pegada de KV, todas as configurações igualam a linha de base com pequeno overhead.

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, simulador didático de spill de KV)
**Pré-requisitos:** Phase 17 · 04 (Serving Engine Internals), Phase 17 · 06 (SGLang/RadixAttention)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Diagramar as camadas do `production-stack` do vLLM: roteador, engines, offload de KV, observabilidade.
- Explicar a KV Offloading Connector API (v0.9.0+) e como o caminho assíncrono da 0.11.0 oculta a latência de offload.
- Quantificar quando a CPU-DRAM do LMCache ajuda (KV > HBM) vs adiciona overhead (KV pequeno o suficiente para caber na HBM).
- Escolher entre o offload nativo em CPU do vLLM e o conector LMCache dadas as restrições de implantação.

## O problema

Seu serving com vLLM mostra GPUs em 100% de HBM com eventos de preempção sempre que a concorrência sobe. Requisições são despejadas, reenfileiradas e você refaz o prefill do mesmo prompt de 2K tokens quatro vezes em um minuto. Computação de GPU é gasta em prefills redundantes; o *goodput* fica bem abaixo do throughput bruto.

Adicionar mais GPUs custa linearmente. Adicionar mais HBM não é possível. Mas DRAM de CPU é barata — um soquete tem 512 GB+ com latência ordens de grandeza pior que HBM, mas ótima para KV cache "temporariamente quente".

O LMCache extrai o KV cache para a DRAM da CPU para que requisições preemptadas se recuperem rápido, e prefixos repetidos entre engines compartilhem cache sem que cada engine refaça o prefill.

## O conceito

### vLLM production-stack

`github.com/vllm-project/production-stack` é a implantação de referência em Kubernetes:

- **Roteador** — ciente de cache (Phase 17 · 11). Consome eventos de KV.
- **Engines** — workers vLLM. Um por GPU ou por grupo TP/PP.
- **KV cache offload** — implantação LMCache ou conector nativo.
- **Observabilidade** — coleta Prometheus, dashboards Grafana, traces OTel.
- **Plano de controle** — descoberta de serviços, configuração, atualizações contínuas (*rolling updates*).

Entregue como Helm chart + operator.

### A KV Offloading Connector API (v0.9.0+)

O vLLM 0.9.0 introduziu uma Connector API para backends de KV cache plugáveis. Seu engine faz offload de blocos para o conector; o conector os armazena (RAM, disco, object storage, LMCache). A requisição precisa de um bloco, o conector o carrega de volta.

O vLLM 0.11.0 (janeiro de 2026) adiciona um caminho de offload assíncrono — o offload pode ocorrer em segundo plano para que o engine não bloqueie nele no caso comum. A latência ponta a ponta e o throughput ainda dependem do formato da carga de trabalho, taxa de acerto do KV cache e pressão do sistema; as próprias notas do vLLM apontam que offload com kernel customizado pode degradar o throughput em baixas taxas de acerto e que o agendamento assíncrono tem problemas conhecidos de interação com *speculative decoding*.

### Offload nativo em CPU vs LMCache

**Offload nativo em CPU do vLLM**: local ao engine. Armazena blocos de KV na RAM do host. Rápido de implementar, zero saltos de rede. Não cruza entre engines.

**Conector LMCache**: escala de cluster. Armazena blocos em um servidor LMCache compartilhado (DRAM da CPU + camada Ceph/S3). Os blocos são acessíveis a qualquer engine. Benchmarks em 16x H100 publicados.

Escolha nativo quando um único engine tiver pressão de HBM. Escolha LMCache quando múltiplos engines compartilharem prefixos (RAG com prompts de sistema comuns, multi-tenant com templates compartilhados).

### Comportamento em benchmark

O teste em 16x H100 (80 GB HBM) distribuídas em 4 a3-highgpu-4g:

- Baixa pegada de KV (prompts curtos, baixa concorrência): todas as configurações igualam a linha de base, LMCache adiciona ~3-5% de overhead.
- Pegada moderada: LMCache começa a ajudar na reutilização de prefixos entre engines.
- KV excede HBM: offload nativo em CPU e LMCache melhoram o throughput substancialmente; LMCache tem ganho maior devido ao compartilhamento entre engines.

### Quando o LMCache é decisivo

- Serving multi-tenant onde prompts de sistema são compartilhados entre tenants.
- RAG onde trechos de documentos se repetem entre consultas.
- Variantes ajustadas (LoRA) na mesma base onde a reutilização de KV do modelo base corta trabalho redundante.
- Cargas pesadas em preempção: restaurar da CPU é mais barato que refazer o prefill.

### Quando NÃO habilitar

- Pequena pressão de HBM — você paga overhead sem benefício.
- Contextos curtos (<1K tokens) — tempo de transferência > re-prefill.
- Carga single-tenant de prompt único — sem reutilização para capturar.

### Integração com serving desagregado

Serving desagregado (Phase 17 · 17) + LMCache se compõem: transferências de KV do pool de prefill para o pool de decode pousam no LMCache se não forem usadas; consultas subsequentes puxam do LMCache. O roteador ciente de cache (Phase 17 · 11) pode rotear para o engine cujo cache local OU compartilhado no LMCache corresponda.

### Números que você deve lembrar

- vLLM 0.9.0: Connector API lançada.
- vLLM 0.11.0 (jan 2026): caminho de offload assíncrono; o impacto na latência ponta a ponta depende da carga de trabalho, taxa de acerto de KV e pressão do sistema (não é uma garantia absoluta).
- Benchmark 16x H100: LMCache ajuda quando a pegada de KV excede a HBM.
- Pequena pressão de HBM: 3-5% de overhead sem benefício.

```figure
zero-sharding
```

## Use na prática

`code/main.py` simula uma carga de trabalho pesada em preempção com e sem LMCache. Reporta re-prefills evitados, ganho de throughput e a utilização de HBM de ponto de equilíbrio (*break-even*).

## Entregue

Esta lição produz `outputs/skill-vllm-stack-decider.md`. Dados o formato da carga de trabalho e a implantação vLLM, decide entre nativo vs LMCache vs nenhum.

## Exercícios

1. Execute `code/main.py`. Em qual utilização de HBM o LMCache começa a compensar?
2. Um tenant compartilha um prompt de sistema de 6K tokens em 200 consultas/hora. Calcule a economia esperada do LMCache por tenant.
3. O servidor LMCache é um ponto único de falha. Projete a estratégia de HA (réplicas, fallback para nativo).
4. O LMCache armazena no Ceph em disco magnético. Para um KV de 4K tokens em 70B FP8 (500 MB), qual é o tempo de leitura vs re-prefill?
5. Argumente se o caminho assíncrono do vLLM 0.11.0 é "gratuito" — onde o overhead se esconde?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Production-stack | "a implantação de referência" | Helm chart + operator Kubernetes do vLLM |
| Connector API | "interface de backend KV" | Interface plugável de armazenamento de KV do vLLM 0.9.0+ |
| Native CPU offload | "spill local ao engine" | Armazena KV na RAM do host do mesmo engine |
| LMCache | "cache KV do cluster" | Servidor de KV cache entre engines em DRAM da CPU + disco |
| 0.11.0 async | "offload não bloqueante" | Offload oculto atrás do stream do engine |
| Preemption | "despejar para abrir espaço" | Remanejamento de KV cache quando a HBM enche |
| Prefix reuse | "mesmo prompt de sistema" | Múltiplas consultas compartilham início; acerto de cache |
| Ceph tier | "camada de disco" | Armazenamento durável abaixo da DRAM na hierarquia de cache |

## Leitura complementar

- [vLLM Blog — KV Offloading Connector (Jan 2026)](https://blog.vllm.ai/2026/01/08/kv-offloading-connector.html)
- [vLLM Production Stack GitHub](https://github.com/vllm-project/production-stack) — Helm chart + operator.
- [LMCache for Enterprise-Scale LLM Inference (arXiv:2510.09665)](https://arxiv.org/html/2510.09665v2)
- [LMCache GitHub](https://github.com/LMCache/LMCache) — Implementação do conector.
- [vLLM 0.11.0 release notes](https://github.com/vllm-project/vllm/releases) — detalhes do caminho assíncrono.
