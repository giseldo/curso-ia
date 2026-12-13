# Prefill/Decode Desagregado — NVIDIA Dynamo e llm-d

> O prefill é limitado por computação (*compute-bound*); o decode é limitado por memória (*memory-bound*). Executar ambos na mesma GPU desperdiça um dos recursos. A desagregação os separa em pools distintos e transfere o KV cache entre eles via NIXL (RDMA/InfiniBand ou fallback TCP). O NVIDIA Dynamo (anunciado no GTC 2025, 1.0 GA) fica acima de vLLM/SGLang/TRT-LLM — seu Planner Profiler + SLA Planner ajustam automaticamente as proporções prefill:decode para cumprir SLOs. A NVIDIA publica ganhos de throughput nessa faixa — developer.nvidia.com (2025-06) mostra uma melhoria de ~6x para DeepSeek-R1 MoE em GB200 NVL72 + Dynamo no regime de latência média, e a página do produto Dynamo (developer.nvidia.com, sem data) anuncia até 50x de throughput MoE em GB300 NVL72 + Dynamo vs Hopper. O número "30x" é um agregado da comunidade entre relatos de stack completo Blackwell + Dynamo + DeepSeek-R1; não encontramos uma única fonte primária afirmando exatamente 30x, portanto trate-o como uma afirmação direcional. O llm-d (Red Hat + AWS) é nativo de Kubernetes: prefill / decode / roteador como Services independentes com HPA por papel. O llm-d 0.5 adiciona offloading hierárquico de KV, roteamento de LoRA ciente de cache, rede UCCL e scale-to-zero. Economia: um rollup interno de várias divulgações de clientes sugere economia de 30–40% em gastos de inferência da classe de $2M (ou seja, $600-800K/ano) ao migrar de serving colocalizado para desagregado com Dynamo em SLA constante; o número específico $2M→$600-800K é um composto interno, não um único estudo de caso publicado — use-o como âncora de ordem de grandeza, não como citação de referência. Prompts curtos (<512 tokens, saída curta) não justificam o custo de transferência.

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, simulador didático de desagregado vs colocalizado)
**Pré-requisitos:** Phase 17 · 04 (Serving Engine Internals), Phase 17 · 08 (Inference Metrics)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar por que prefill e decode têm alocações ótimas de GPU diferentes e quantificar o desperdício sob colocalização.
- Diagramar a arquitetura desagregada: pool de prefill, pool de decode, transferência de KV via NIXL, roteador.
- Nomear a condição em que a desagregação NÃO compensa (prompts curtos, saídas curtas).
- Distinguir NVIDIA Dynamo (acima do stack) de llm-d (nativo de Kubernetes) e associar cada um a um contexto operacional.

## O problema

Você executa Llama 3.3 70B em 8 H100s. Sob carga mista (prompts longos + saídas curtas), as GPUs ficam ociosas durante o decode porque a maior parte da computação foi gasta no prefill. Sob carga diferente (prompts curtos + saídas longas), acontece o oposto. Prefill + decode colocalizados significam que você superdimensiona ambos.

Impacto no orçamento: 20-40% do tempo de GPU é desperdiçado no recurso errado. Você está comprando computação de H100 para executar decode limitado por memória, ou comprando largura de banda HBM de H100 para executar prefill limitado por computação. Ambos são desperdícios caros.

A desagregação separa prefill e decode em pools distintos dimensionados para o gargalo de cada um. O KV cache é transferido do pool de prefill para o pool de decode por interconexão de alta largura de banda.

## O conceito

### Por que os gargalos diferem

**Prefill** — executa o transformer sobre todo o prompt de entrada em uma passagem forward. Multiplicações de matrizes dominam; limitado por computação (*compute-bound*). A H100 FP8 oferece ~2000 TFLOPS de throughput útil. A eficiência de batch é boa — uma passagem forward processa muitos tokens.

**Decode** — gera um token por vez, lendo todos os pesos a cada iteração. Limitado por largura de banda de memória (*memory-bandwidth-bound*). A HBM3 oferece ~3 TB/s. A eficiência de batch só é boa em alta concorrência — a leitura dos pesos é amortizada pelo batch.

Colocalizando-os: você compra GPUs otimizadas para ambos. A H100 é boa em ambos, mas custa o mesmo de qualquer forma. Em escala, você quer o pool de prefill em H100 / focado em computação; pool de decode em H200 / focado em memória, ou com quantização agressiva.

### A arquitetura

```
            ┌──────────────┐
  Request → │    Router    │ ───────────────────────┐
            └──────┬───────┘                        │
                   │                                │
                   ▼ (prompt only)                  │
            ┌──────────────┐    KV cache    ┌───────▼──────┐
            │ Prefill pool │ ─── NIXL ────► │ Decode pool  │
            │  (compute)   │                │  (memory)    │
            └──────────────┘                └──────┬───────┘
                                                   │ tokens
                                                   ▼
                                                 Client
```

NIXL é o transporte inter-nós da NVIDIA. Usa RDMA/InfiniBand quando disponível, fallback TCP caso contrário. A latência de transferência é real — tipicamente 20-80 ms para o KV cache de um prompt de 4K tokens em 70B FP8. É por isso que prompts curtos não justificam a desagregação: a taxa de transferência excede a economia.

### Dynamo vs llm-d

**NVIDIA Dynamo** (anunciado no GTC 2025, 1.0 GA):
- Fica acima de vLLM, SGLang, TRT-LLM como orquestrador.
- Planner Profiler mede a carga de trabalho, SLA Planner autoconfigura as proporções prefill:decode.
- Núcleo em Rust, extensibilidade em Python.
- Ganhos de throughput: a NVIDIA reporta 6x para DeepSeek-R1 MoE em GB200 NVL72 + Dynamo no regime de latência média (developer.nvidia.com, 2025-06); relatos da comunidade de "até 30x" em stacks completos Blackwell + Dynamo + DeepSeek-R1 carecem de uma única fonte primária e devem ser tratados como direcionais.
- GB300 NVL72 + Dynamo: até 50x de throughput MoE vs Hopper segundo a página do produto Dynamo (developer.nvidia.com, sem data).

**llm-d** (Red Hat + AWS, nativo de Kubernetes):
- Prefill / decode / roteador como Services independentes do Kubernetes.
- HPA por papel com sinais de profundidade de fila (prefill) / utilização de KV (decode).
- `topologyConstraint packDomain: rack` empacota cliques de prefill+decode no mesmo rack para transferência de KV em alta largura de banda.
- llm-d 0.5 (2026): offloading hierárquico de KV, roteamento de LoRA ciente de cache, rede UCCL, scale-to-zero.

Use Dynamo se quiser um orquestrador gerenciado acima do stack. Use llm-d se quiser primitivas nativas de Kubernetes e estiver comprometido com o ecossistema CNCF.

### Economia

Composto interno (não um único estudo de caso publicado — âncora de ordem de grandeza):

- $2M/ano de gasto em inferência com serving colocalizado.
- Migrou para desagregado com Dynamo.
- Mesmo volume de requisições, mesmo SLA de latência P99.
- Economia reportada: $600K–$800K/ano (redução de 30–40%).
- Sem hardware novo.

Sintetizamos esse número a partir de múltiplas divulgações de clientes em vez de um único estudo de caso citável; o ponto de dados publicado mais próximo é o TTFT 2x mais rápido / throughput 61% maior da Baseten com roteamento de KV do Dynamo (baseten.co, 2025-10), e a projeção da VAST + CoreWeave de 60–130% mais tokens/$ com taxa de acerto de KV de 40–60% (vastdata.com, 2025-12). A economia vem do dimensionamento correto de cada pool; cargas de trabalho pesadas em prefill (RAG com prefixos de 8K+) se beneficiam mais do que cargas balanceadas.

### Quando NÃO desagregar

- Prompts < 512 tokens e saídas < 200 tokens: a taxa de transferência domina o ganho.
- Cluster pequeno (< 4 GPUs): não há diversidade de pool suficiente.
- Equipe não consegue operar dois pools de GPU com escalonamento por papel: o Dynamo ajuda, mas não trivialmente.
- Sem malha RDMA: a taxa de transferência TCP é mais pesada.

### O roteador se integra com Phase 17 · 11

Roteadores desagregados são cientes de KV-cache (Phase 17 · 11). Uma requisição cai no pool de decode que detém seu prefixo — se não houver correspondência, ela flui prefill → decode. Taxa de acerto e desagregação se compõem — o roteador ciente de cache determina se um novo prefill é sequer necessário.

### MoE em Blackwell é onde estão os números reais

GB300 NVL72 + Dynamo mostra 50x de throughput MoE sobre linhas de base Hopper. O roteamento de especialistas MoE é pesado em computação no prefill, mas pesado em memória no decode (caches de especialistas), então a desagregação é uma vitória dupla. O serving de modelos de fronteira em 2026 é dominante em MoE (DeepSeek-V3, variantes futuras do GPT-5).

### Números que você deve lembrar

Números de benchmark variam — a NVIDIA e o stack de inferência publicam resultados atualizados a cada trimestre. Verifique novamente antes de citar.

- DeepSeek-R1 em GB200 NVL72 + Dynamo: ~6x de throughput vs linha de base no regime de latência média (developer.nvidia.com, 2025-06); alegações da comunidade de "até 30x" em stacks completos Blackwell + Dynamo são agregados direcionais sem uma única fonte primária.
- GB300 NVL72 + Dynamo: até 50x de throughput MoE vs Hopper (developer.nvidia.com, sem data).
- Âncora de economia (composto interno, não um único estudo de caso): $600-800K/ano sobre um gasto anual de $2M em SLA constante.
- Limiar de desagregação: prompts >512 tokens + saídas >200 tokens.
- Transferência de KV via NIXL: 20-80 ms para KV de prompt de 4K em 70B FP8.

```figure
prefill-decode-split
```

## Use na prática

`code/main.py` simula serving colocalizado vs desagregado. Reporta throughput, custo por requisição e o ponto de cruzamento de comprimento de prompt.

## Entregue

Esta lição produz `outputs/skill-disaggregation-decider.md`. Dados a carga de trabalho e o cluster, decide se deve desagregar.

## Exercícios

1. Execute `code/main.py`. Em qual comprimento de prompt a desagregação supera a colocalização?
2. Projete o pool de prefill e o pool de decode para um serviço RAG com comprimento de prefixo P99 de 8K, saída 300.
3. Dynamo vs llm-d: escolha um para uma empresa puramente Kubernetes sem preferência por runtime Python.
4. Calcule o custo de transferência de KV: prefill de 4K em 70B FP8 = ~500 MB de KV. Em RDMA 100 GB/s, transferência = 5 ms. Em TCP 10 GB/s = 50 ms. Qual importa para o seu SLA?
5. O roteamento de especialistas MoE muda os padrões de acesso ao KV. Como a desagregação se comporta com MoE que ativa especialistas diferentes por token?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Disaggregated serving | "separar prefill/decode" | Pools de GPU separados para cada fase |
| NIXL | "transporte NVIDIA" | Transferência de KV inter-nós do Dynamo (RDMA/TCP) |
| NVIDIA Dynamo | "o orquestrador" | Coordenador acima do stack para vLLM/SGLang/TRT-LLM |
| llm-d | "nativo de Kubernetes" | Stack desagregado K8s da Red Hat + AWS |
| Planner Profiler | "autoconfig do Dynamo" | Mede a carga de trabalho, configura proporções de pool |
| SLA Planner | "política do Dynamo" | Ajusta automaticamente prefill:decode para cumprir SLOs |
| `packDomain: rack` | "topologia llm-d" | Empacota prefill+decode no mesmo rack para KV rápido |
| UCCL | "coletivo unificado" | Camada de rede do llm-d 0.5 para scale-to-zero |
| MoE expert routing | "especialista por token" | Padrão DeepSeek-V3; desagregação ajuda |

## Leitura complementar

- [NVIDIA — Introducing Dynamo](https://developer.nvidia.com/blog/introducing-nvidia-dynamo-a-low-latency-distributed-inference-framework-for-scaling-reasoning-ai-models/)
- [NVIDIA — Disaggregated LLM Inference on Kubernetes](https://developer.nvidia.com/blog/deploying-disaggregated-llm-inference-workloads-on-kubernetes/)
- [TensorRT-LLM Disaggregated Serving blog](https://nvidia.github.io/TensorRT-LLM/blogs/tech_blog/blog5_Disaggregated_Serving_in_TensorRT-LLM.html)
- [llm-d GitHub](https://github.com/llm-d/llm-d)
- [llm-d 0.5 release notes](https://github.com/llm-d/llm-d/releases)
