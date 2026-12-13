# Mitigação de cold start para LLMs serverless

> Um modelo grande leva minutos para ir de frio a servindo: um modelo de 70B em um nó novo precisa de cerca de 3-8 minutos antes do primeiro token. Em um mundo serverless de verdade, isso não é um aquecimento — é uma indisponibilidade. As mitigações operam em cinco camadas: imagens de nó pré-semeadas (Bottlerocket na AWS, arquitetura de volume duplo), streaming de modelo (NVIDIA Run:ai Model Streamer, nativo no vLLM), snapshots de memória da GPU (checkpoints do Modal, reinício até 10x mais rápido), warm pools (`min_workers=1`), carregamento em camadas (pipeline NVMe→DRAM→HBM do ServerlessLLM, redução de latência de 10-200x), mais um sexto padrão bônus, a migração ao vivo, que move os tokens de entrada (KB) em vez do KV cache (GB). O Modal publica cold starts de 2-4s como piso; o Baseten, 5-10s por padrão e menos de um segundo com pré-aquecimento. Esta lição ensina a medir, orçar e empilhar as cinco camadas.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, simulador de brinquedo do caminho de cold start)
**Pré-requisitos:** Fase 17 · 02 (Economia de plataformas de inferência), Fase 17 · 03 (Autoscaling de GPU)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enumerar as cinco camadas de mitigação de cold start e nomear uma ferramenta ou padrão em cada camada.
- Calcular o tempo total de cold start como a soma de (provisionamento do nó) + (download dos pesos) + (carga dos pesos na HBM) + (inicialização da engine) para um modelo de 70B.
- Explicar por que a migração ao vivo transfere tokens de entrada (KB) e não o KV cache (GB), e qual é a penalidade (recomputação).
- Nomear o trade-off do warm pool (pagar por GPU ociosa ou aceitar a cauda de cold start) e o limiar de SLA a partir do qual `min_workers > 0` se torna obrigatório.

## O problema

Seu endpoint serverless de LLM escala a zero durante a noite. Às 8h da manhã o tráfego dispara. A primeira requisição espera enquanto:

1. O Karpenter provisiona um nó de GPU: 45-60s.
2. O contêiner baixa uma imagem de 30 GB com pesos: 120-300s.
3. A engine carrega os pesos na HBM: 45-120s, conforme o tamanho do modelo e a velocidade do armazenamento.
4. O vLLM ou TRT-LLM inicializa grafos CUDA, o pool de KV cache e o tokenizer: 10-30s.

Total: 220-510s (aproximadamente 3-8 minutos) antes de voltar um token. Seu SLA é 2s. Você entrega um warm pool (`min_workers=1`) e o problema parece sumir — mas agora paga por uma GPU ociosa 24x7. Se o seu serviço tem 5 produtos, cada um com uma réplica aquecida, são 5 × 24 × 30 = 3.600 GPU-horas/mês, quer algum usuário tenha chamado ou não.

A mitigação de cold start é como manter a economia do serverless aproximando a latência de um serviço sempre ligado.

## O conceito

### Camada 1 — imagens de nó pré-semeadas (Bottlerocket)

Na AWS, a arquitetura de volume duplo do Bottlerocket separa o SO dos dados. Faça um snapshot do volume de dados com a imagem do contêiner já baixada; referencie o ID do snapshot no seu `EC2NodeClass`. Os novos nós sobem com os pesos já no NVMe local — o passo 2 e parte do 3 desaparecem. Funciona nativamente com o Karpenter. Economia típica: 2-4 minutos por cold start em modelos grandes.

Equivalente no GCP: imagens de VM customizadas com camadas de contêiner pré-assadas. No Azure: snapshots de disco gerenciado com o mesmo padrão.

### Camada 2 — streaming de modelo (Run:ai Model Streamer)

Em vez de carregar o arquivo inteiro antes de responder à primeira requisição, faça streaming dos pesos para a memória da GPU camada a camada e comece a processar assim que o primeiro bloco do transformer estiver residente. O NVIDIA Run:ai Model Streamer vem nativo no vLLM 2026. Funciona com S3, GCS e NVMe local. Reduz o tempo de carga de pesos aproximadamente pela metade em modelos grandes, sobrepondo o I/O à preparação da computação.

### Camada 3 — snapshots de memória da GPU (Modal)

O Modal tira um checkpoint do estado da GPU (pesos, grafos CUDA, região do KV cache) após o primeiro carregamento. Reinícios posteriores desserializam direto na HBM — 10x mais rápido que reinicializar. É o que há de mais próximo de "subir uma GPU aquecida em 2 segundos". Trade-off: os snapshots são por topologia de GPU, então, se o Karpenter te migrar para outro SKU, você refaz o checkpoint.

### Camada 4 — warm pools (min_workers=1)

A mitigação mais simples: manter sempre uma réplica pronta. O custo é a tarifa horária de uma GPU 24x7. A conta é brutal para modelos pequenos (você paga US$ 0,85-1,50/h para evitar um cold start de 30s) e gentil com os grandes (paga US$ 4/h para evitar um cold start de 5 minutos). O limiar de SLA em que warm pools se tornam obrigatórios: tipicamente TTFT P99 < 60s em um modelo de 70B+.

### Camada 5 — carregamento em camadas (ServerlessLLM)

O ServerlessLLM trata o armazenamento como uma hierarquia: NVMe (rápido mas grande), DRAM (médio mas em camadas), HBM (minúsculo mas instantâneo). Os pesos são pré-carregados na DRAM; carga sob demanda na HBM. O artigo relata redução de latência de 10-200x em cargas a frio em comparação com disco-para-HBM ingênuo. A adoção em produção é inicial, mas existem integrações com o vLLM.

### Camada 6 — migração ao vivo (padrão bônus)

Quando um nó fica indisponível (despejo de spot, drenagem de nó), o padrão tradicional é fazer cold start de outra réplica e drenar a fila de requisições. A migração ao vivo move os tokens de entrada (kilobytes) para um destino que já tem o modelo carregado e recomputa o KV cache nele. Recomputar é mais barato que transferir GB de KV cache pela rede. Aplicável a deployments desagregados.

### A matemática do warm pool

Para um serviço com SLA de TTFT P99 de 2s, a pergunta não é "warm pool sim/não", mas "quantas réplicas aquecidas e quais caminhos as recebem".

- Caminhos interativos de alto valor (chat ao vivo, agente de voz): `min_workers=1-2`.
- Caminhos de batch em segundo plano (classificação noturna): scale-to-zero aceito, cold start de 5-10 minutos tolerável.
- Camada premium: `min_workers` por tenant com capacidade dedicada.

### Meça antes de otimizar

Anatomia do cold start de um modelo de 70B em um nó novo (ilustrativa):

| Fase | Tempo | Mitigação |
|-------|------|-----------|
| Provisionamento do nó | 50s | Bottlerocket + imagem pré-semeada, warm pool |
| Pull da imagem | 180s | Volume de dados pré-semeado (eliminar) |
| Pesos para a HBM | 75s | Model streamer (reduz à metade); snapshot de GPU (elimina) |
| Inicialização da engine | 20s | Cache persistente de grafos CUDA |
| Primeiro forward | 3s | Latência inerente mínima |
| **Total a frio** | **328s** | |
| **Total com mitigações** | **~15s** | Redução de 22x |

### Números que você deve lembrar

- Cold start do Modal: 2-4s (com snapshots de GPU).
- Cold start padrão do Baseten: 5-10s; menos de um segundo com pré-aquecimento.
- Cold start bruto de 70B: 3-8 minutos.
- Run:ai Model Streamer: aceleração de ~2x na carga de pesos.
- Carregamento em camadas do ServerlessLLM: redução de latência de 10-200x (números do artigo).

```figure
cold-start-pipeline
```

## Use na prática

`code/main.py` modela um caminho de cold start com e sem cada mitigação. Reporta o tempo total de cold start, o custo do warm pool e a taxa de requisições de break-even acima da qual o warm pool se paga.

## Entregue

Esta lição produz `outputs/skill-cold-start-planner.md`. Dados o SLA, o tamanho do modelo e o perfil de tráfego, escolhe quais mitigações empilhar.

## Exercícios

1. Execute `code/main.py`. Calcule a taxa de requisições de break-even acima da qual uma réplica aquecida é mais barata do que pagar a taxa do cold start via requisições extras perdidas no SLO.
2. Você implanta um modelo de 13B com SLA de TTFT P99 de 3s. Escolha a pilha mínima de mitigação (menos camadas) que o atinja.
3. A pré-semeadura do Bottlerocket elimina o pull da imagem, mas os pesos ainda carregam do snapshot para a HBM. Calcule o tempo real para um modelo de 70B se o NVMe do snapshot lê a 7 GB/s.
4. Seu provedor serverless oferece snapshots de GPU (Modal) e sua equipe recusa porque "snapshots vazam PII". Argumente os dois lados — qual é o risco realista e qual é a mitigação (snapshots efêmeros, criptografia, isolamento de namespace)?
5. Projete uma política de warm pool em camadas: quantas réplicas aquecidas para usuários pagos, usuários de trial e cargas de batch? Mostre a conta.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Cold start | "a grande pausa" | Tempo da requisição até o primeiro token em uma réplica nova |
| Warm pool | "mínimo sempre ligado" | `min_workers >= 1` para manter ao menos uma réplica pronta |
| Imagem pré-semeada | "AMI pré-assada" | Imagem de nó com os pesos do contêiner já residentes |
| Bottlerocket | "SO de nó da AWS" | SO otimizado para contêineres da AWS com suporte a snapshot de volume duplo |
| Model streamer | "carga em streaming" | Sobrepõe o I/O dos pesos à preparação da computação |
| Snapshot de GPU | "checkpoint para a HBM" | Serializa o estado da GPU pós-carga; desserializa no reinício |
| Carregamento em camadas | "NVMe + DRAM + HBM" | Hierarquia de camadas de armazenamento; carga sob demanda |
| Migração ao vivo | "mover tokens" | Transfere a entrada (KB), recomputa o KV no destino |
| `min_workers` | "réplicas aquecidas" | Contagem mínima de keep-alive no serverless |
| Scale-to-zero | "serverless completo" | Sem custo quando ocioso; aceita a taxa total do cold start |

## Leituras adicionais

- [Modal — Cold start performance](https://modal.com/docs/guide/cold-start) — benchmarks publicados pelo Modal e arquitetura de checkpoint.
- [AWS Bottlerocket](https://github.com/bottlerocket-os/bottlerocket) — padrão de snapshot de volume de dados pré-semeado.
- [NVIDIA Run:ai Model Streamer](https://github.com/run-ai/runai-model-streamer) — sobrepõe a carga de pesos à preparação da computação.
- [Baseten — Cold starts](https://docs.baseten.co/deployment/autoscaling/cold-starts) — playbook de pré-aquecimento.
- [ServerlessLLM paper (USENIX OSDI'24)](https://www.usenix.org/conference/osdi24/presentation/fu) — design do carregamento em camadas.
- [NVIDIA — Disaggregated LLM Inference on Kubernetes](https://developer.nvidia.com/blog/deploying-disaggregated-llm-inference-workloads-on-kubernetes/) — migração ao vivo para deployments desagregados.
