# Serving de LLMs multirregião e localidade de KV cache

> O balanceamento de carga round-robin é ativamente prejudicial para inferência de LLMs com cache. Uma requisição que não cai no nó que guarda seu prefixo paga o custo total de prefill — cerca de 800 ms no P50 em um prompt longo contra ~80 ms com acerto de cache. Em 2026, o padrão de produção é um roteador ciente de cache (vLLM Router em Rust, roteador do llm-d) que consome eventos de KV cache e roteia por correspondência de hash de prefixo. Pesquisas recentes (GORGO) tornam a latência de rede entre regiões um termo explícito do objetivo de roteamento. As ofertas comerciais de "cross-region inference" (cross-region inference do Bedrock, gateways multicluster do GKE) tratam a inferência como opaca — cuidam de disponibilidade, não de TTFT. O JPMorgan e a Mayo Clinic fizeram failover de us-east-1 em nov/2024 em ~22 minutos. A realidade de DR: 32% das falhas de DR de LLMs ocorrem porque os times fizeram backup dos pesos mas esqueceram os arquivos do tokenizer ou as configs de quantização.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, simulador de brinquedo de roteador ciente de cache de prefixo)
**Pré-requisitos:** Fase 17 · 04 (Serving com vLLM), Fase 17 · 06 (RadixAttention do SGLang)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar por que o balanceamento round-robin quebra a inferência com cache e quantificar a penalidade de TTFT.
- Diagramar um roteador ciente de cache: entradas (eventos de KV cache), algoritmo (correspondência de hash de prefixo), critério de desempate (utilização da GPU).
- Nomear o fator de 32% das falhas de DR em LLMs (arquivos de tokenizer / configs de quantização ausentes) e enunciar uma checklist de DR de três arquivos.
- Distinguir as ofertas comerciais cross-region (Bedrock CRI, GKE Multi-Cluster Gateway) do roteamento ciente de KV.

## O problema

Seu serviço roda em us-east-1, us-west-2 e eu-west-1. Você coloca um ALB na frente com round-robin. A taxa de acerto do cache de prefixo em produção cai para 8%. O TTFT P50 triplica. Os logs do vLLM mostram que toda requisição paga o custo total de prefill.

O round-robin é ótimo para serviços sem estado. A inferência de LLMs tem estado por design — o KV cache codifica tudo o que o modelo viu. Rotear às cegas é rotear para o cache errado.

Separadamente, seu time tem um plano de DR. Você faz backup dos pesos do modelo para o S3 entre regiões. Uma queda regional acontece; você tenta o failover; a réplica se recusa a iniciar. Você esqueceu que o tokenizer.json, a config de quantização e a config de escala do RoPE estavam em outro bucket que você não sincronizou.

O serving de LLMs multirregião é um problema de cache, um problema de roteamento e um problema de higiene de DR — não um problema de balanceador de carga.

## O conceito

### Roteamento ciente de cache

Chega uma requisição com um prompt. O roteador faz o hash do prefixo (digamos, os primeiros 512 tokens); pergunta a cada réplica "você tem esse prefixo em cache?". As réplicas publicam eventos de KV cache em um canal pub/sub conforme alocam e despejam blocos. O roteador escolhe a réplica com a correspondência e, se ninguém tiver, recorre a um critério de desempate baseado em utilização de GPU.

**vLLM Router** (Rust, production-stack de 2026): assina eventos `kv.cache.block_added`, mantém um índice hash de prefixo → réplica, roteia com busca $O(1)$. Recorre à menor profundidade de fila quando não há correspondência.

**Roteador do llm-d**: mesmo padrão, nativo do Kubernetes. Publica eventos pela API do ControlPlane.

**RadixAttention do SGLang** (Fase 17 · 06) é o equivalente intra-réplica. O roteamento entre réplicas fica estritamente a montante.

### Números

TTFT P50 em um prompt de 2K tokens, Llama 3.3 70B FP8, H100:
- Acerto de cache (mesma réplica, prefixo residente): ~80 ms.
- Falha de cache (prefill a frio): ~800 ms.

Diferença de 10x. Se o seu roteador acerta 60-80% do cache de prefixo entre réplicas, você se aproxima do desempenho de uma única réplica com a capacidade de N réplicas. Se acerta 10%, aproxima-se do escalonamento ingênuo.

### Entre regiões há uma nova restrição — latência de rede

RTT entre regiões:
- us-east-1 ↔ us-west-2: ~65 ms.
- us-east-1 ↔ eu-west-1: ~75 ms.
- us-east-1 ↔ ap-southeast-1: ~220 ms.

Se o roteamento leva uma requisição de us-east-1 para um prefixo quente em ap-southeast-1, o prefill economizado (800 → 80 ms, ou seja, 720 ms) encolhe para cerca de 500 ms depois de pagar os ~220 ms de RTT, e a margem desaparece se a região remota enfileirar a requisição ou já tiver despejado o prefixo. O GORGO (pesquisa de 2026) torna isso explícito — minimize `prefill_time + network_latency` em conjunto, não só o prefill. Muitas vezes a resposta é manter o roteamento regional, exceto em prefixos enormes de vários MB, onde o prefill domina.

### A "cross-region inference" comercial não ajuda aqui

A cross-region inference do AWS Bedrock roteia automaticamente requisições para outras regiões sob pressão de capacidade. Ela otimiza disponibilidade, não TTFT, e trata a inferência como opaca. O GKE Multi-Cluster Gateway é igual — failover em nível de serviço, sem noção de KV cache.

Você ainda precisa de um roteador ciente de cache na camada de aplicação mesmo usando esses produtos. Eles tratam o caso "us-east-1 está pegando fogo". O roteamento ciente de cache trata o caso do TTFT.

### Higiene de DR — o problema dos 32% de arquivos ausentes

Estatística muito citada em 2026: 32% das falhas de DR em LLMs acontecem porque os times fizeram backup dos pesos mas esqueceram:

- `tokenizer.json` ou `tokenizer.model`
- Configs de quantização (`quantize_config.json`, escalas do AWQ, zero-points do GPTQ)
- Configs específicas do modelo (escala do RoPE, máscaras de atenção, chat templates)
- Config da engine (`vllm_config.yaml`, padrões de amostragem, manifestos de adaptadores LoRA)

A solução é um manifesto de DR mínimo de três arquivos:

1. Todos os arquivos do repositório do modelo no HF (pesos + configs + tokenizer).
2. Config de serving específica da engine.
3. Manifesto de deployment (YAML do K8s, Dockerfile, lock de dependências).

Além disso: faça um simulado de DR trimestral. O simulado de us-east-1 do JPMorgan atingiu 22 minutos de recuperação em nov/2024 apenas porque o playbook havia sido ensaiado.

### Residência de dados é ortogonal

PHI de clientes da UE não pode sair da UE. Se o seu roteador ciente de cache envia uma requisição originada em Paris para us-east-1 por causa de uma correspondência de prefixo, você violou o GDPR independentemente do ganho de TTFT. Particione os roteadores por fronteira de residência antes de otimizar para cache.

### Números que você deve lembrar

- Diferença de TTFT entre acerto e falha de cache: ~10x (80 ms vs 800 ms em prompt de 2K).
- RTT inter-regional EUA-UE: ~75 ms.
- Falha de DR: 32% esquecem configs de tokenizer/quantização.
- Failover de us-east-1 do JPMorgan em nov/2024: 22 minutos (SLA de 30 min).

```figure
cache-aware-router
```

## Use na prática

`code/main.py` simula três estratégias de roteamento (round-robin, ciente de cache regional, ciente de cache global) em uma carga multirregião. Reporta taxa de acerto de cache, TTFT P50/P99 e a conta de tráfego entre regiões.

## Entregue

Esta lição produz `outputs/skill-multi-region-router.md`. Dados regiões, restrições de residência e SLA, projeta um plano de roteamento.

## Exercícios

1. Execute `code/main.py`. A partir de qual comprimento de prompt o roteamento entre regiões supera o roteamento apenas local, dado um RTT de 75 ms?
2. Sua taxa de acerto de cache cai de 70% para 12%. Diagnostique três causas possíveis e os observáveis que confirmariam cada uma.
3. Projete um manifesto de DR para um modelo de 70B quantizado com AWQ, servido no vLLM com 5 adaptadores LoRA. Liste todos os arquivos e configs.
4. Argumente se a cross-region inference do Bedrock é "suficiente" para uma fintech com SLOs de TTFT rígidos. Cite comportamentos específicos.
5. Uma requisição originada em Paris corresponde a um prefixo em us-east-1. Você a roteia? Escreva a política.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Roteamento ciente de cache | "LB inteligente" | Roteia por correspondência de hash de prefixo para a réplica que guarda o KV cache |
| Eventos de KV cache | "pub-sub de cache" | Réplicas publicam adição/despejo de blocos; o roteador indexa |
| Hash de prefixo | "chave de cache" | Hash dos primeiros N tokens usado como busca do roteador |
| GORGO | "pesquisa de roteamento entre regiões" | arXiv 2602.11688; latência de rede como termo explícito |
| Cross-region inference | "Bedrock CRI" | Produto da AWS; failover de disponibilidade, sem noção de TTFT |
| Manifesto de DR | "a lista de backup" | Todos os arquivos necessários para restaurar — não só os pesos |
| Residência de dados | "fronteira do GDPR" | Restrição legal sobre qual região vê os dados do usuário |
| RTT | "tempo de ida e volta" | Latência de rede; 75 ms EUA-UE, 220 ms EUA-APAC |
| LB ciente de LLM | "LB por acerto de cache" | Roteador ciente de cache como categoria de produto |

## Leituras adicionais

- [BentoML — Multi-cloud and cross-region inference](https://bentoml.com/llm/infrastructure-and-operations/multi-cloud-and-cross-region-inference)
- [arXiv — GORGO (2602.11688)](https://arxiv.org/html/2602.11688v1) — reuso de KV cache entre regiões com termo de latência de rede.
- [TianPan — Multi-Region LLM Serving Cache Locality](https://tianpan.co/blog/2026-04-17-multi-region-llm-serving-data-residency-routing)
- [AWS Bedrock Cross-Region Inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html) — documentação de failover de disponibilidade.
- [vLLM Production Stack Router](https://github.com/vllm-project/production-stack) — código-fonte do roteador ciente de cache.
