# Autoscaling de GPU no Kubernetes — Karpenter, KAI Scheduler, Gang Scheduling

> Três camadas, não uma. O Karpenter provisiona nós dinamicamente (em menos de um minuto, 40% mais rápido que o Cluster Autoscaler). O KAI Scheduler cuida de gang scheduling, consciência de topologia e filas hierárquicas — ele evita a armadilha da alocação parcial 7-de-8, em que sete nós esperam e queimam dinheiro por causa de uma GPU ausente. Autoscalers no nível de aplicação (NVIDIA Dynamo Planner, llm-d Workload Variant Autoscaler) escalam com base em sinais específicos de inferência — profundidade de fila, utilização do KV cache — e não em ciclo de trabalho de CPU/DCGM. A armadilha clássica do HPA é que `DCGM_FI_DEV_GPU_UTIL` é uma medição de ciclo de trabalho: 100% pode significar 10 requisições ou 100. O vLLM pré-aloca a memória do KV cache, então a memória nunca dispara a redução de escala. Esta lição ensina você a compor as três camadas e evitar a política padrão `WhenEmptyOrUnderutilized` do Karpenter, que encerra jobs de GPU em execução no meio da inferência.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, simulador ilustrativo de autoscaler por profundidade de fila)
**Pré-requisitos:** Fase 17 · 02 (Economia de Plataformas de Inferência), Fase 17 · 04 (Internos de Motores de Serving)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Diagramar as três camadas de autoscaling (provisionamento de nós, gang scheduling, nível de aplicação) e nomear a ferramenta usada em cada camada.
- Explicar por que `DCGM_FI_DEV_GPU_UTIL` é o sinal errado de HPA para o vLLM e nomear dois substitutos (profundidade de fila, utilização do KV cache).
- Descrever o gang scheduling e o modo de falha de alocação parcial que o KAI Scheduler evita (7 de 8 GPUs ociosas).
- Nomear a política de consolidação do Karpenter (`WhenEmptyOrUnderutilized`) que encerra jobs de GPU em execução e indicar a alternativa segura de 2026.

## O problema

Sua equipe coloca no ar um serviço de serving de LLM no Kubernetes. Você configura o HPA com `DCGM_FI_DEV_GPU_UTIL` como sinal. O serviço crava em 100% de utilização durante o horário comercial. O HPA nunca escala para cima — ele já acha que você está lotado. Você adiciona uma réplica manualmente; o TTFT cai. O HPA continua sem escalar. O sinal está mentindo para você.

Separadamente, você usa o Cluster Autoscaler para nós. Um prompt de 1M de tokens chega às 2h da manhã; o cluster gasta 3 minutos provisionando um nó e a requisição sofre timeout.

Separadamente de novo, você implanta um modelo 70B que exige 8 GPUs em 2 nós. O cluster tem 7 GPUs livres, espalhadas por 3 nós, e precisa de mais 1. O Cluster Autoscaler provisiona um nó para a 1 GPU faltante. As 7 GPUs reservadas ficam ociosas por 4 minutos queimando dinheiro enquanto o Kubernetes sobe a última GPU.

Três camadas, três modos de falha diferentes. Autoscaling com consciência de GPU em 2026 não é "ligar o HPA". É compor provisionamento de nós, gang scheduling e autoscaling por sinais da aplicação.

## O conceito

### Camada 1 — provisionamento de nós (Karpenter)

O Karpenter observa pods pendentes e provisiona nós em ~45-60 segundos (o Cluster Autoscaler normalmente leva 90-120 segundos para nós de GPU). Ele escolhe tipos de instância dinamicamente conforme a restrição do `NodePool` — se o seu pod precisa de 8 H100s e o cluster não tem um nó correspondente, o Karpenter provisiona um diretamente em vez de escalar um grupo existente.

**A armadilha da consolidação**: o padrão `consolidationPolicy: WhenEmptyOrUnderutilized` do Karpenter é perigoso para pools de GPU. Ele encerra um nó de GPU em execução para migrar pods para uma instância mais barata e dimensionada. Para cargas de inferência, isso significa despejar requisições em andamento e recarregar um modelo 70B no novo nó. A perda é de minutos de capacidade mais falhas de requisição.

Configuração segura para pools de GPU:

```yaml
disruption:
  consolidationPolicy: WhenEmpty
  consolidateAfter: 1h
```

Permite que o Karpenter consolide nós verdadeiramente vazios após uma hora, mas nunca despeja um job em execução.

### Camada 2 — gang scheduling (KAI Scheduler)

O KAI Scheduler (projeto "Karp", depois renomeado) resolve o que o kube-scheduler padrão não resolve:

**Gang scheduling** — agendar tudo ou nada. Um pod de inferência distribuída que exige 8 GPUs ou inicia todas as 8 juntas ou não inicia nenhuma. Sem isso, você cai na armadilha da alocação parcial: 7 de 8 pods iniciam, esperam indefinidamente e queimam dinheiro.

**Consciência de topologia** — saber quais GPUs compartilham NVLink, quais ficam no mesmo rack, quais têm InfiniBand entre si. Posicionar pods de acordo. Uma carga tensor-parallel do DeepSeek-V3 67B precisa permanecer em um único domínio NVLink; o KAI Scheduler respeita isso.

**Filas hierárquicas** — múltiplas equipes competem pelo mesmo pool de GPUs com prioridade e cota. O pico de produção da Equipe A só sofre preempção pelo job de treinamento da Equipe B se as regras de prioridade permitirem.

O KAI é implantado ao lado do kube-scheduler como um escalonador secundário; você anota as cargas de trabalho para usá-lo. Ray e vLLM production-stack integram-se a ele.

### Camada 3 — sinais no nível de aplicação

**A armadilha do HPA**: `DCGM_FI_DEV_GPU_UTIL` é uma métrica de ciclo de trabalho — ela mede se a GPU estava realizando trabalho em cada intervalo de amostragem. 100% de utilização pode significar 10 requisições simultâneas ou 100; a GPU estava ocupada nos dois casos. Escalar por ciclo de trabalho é escalar às cegas.

Pior, o vLLM e motores semelhantes pré-alocam a memória do KV cache (até `--gpu-memory-utilization`). O uso de memória permanece perto de 90% mesmo com uma única requisição. O HPA baseado em memória nunca reduz a escala.

**Sinais substitutos em 2026**:

- Profundidade de fila (número de requisições aguardando prefill).
- Utilização do KV cache (qual fração dos blocos está alocada para sequências ativas).
- TTFT P99 por réplica (seu sinal de SLA).
- Goodput (requisições que atendem a todos os SLOs por segundo).

O NVIDIA Dynamo Planner e o llm-d Workload Variant Autoscaler consomem esses sinais e escalam réplicas. Eles substituem completamente o HPA para serving de LLMs.

### Quando usar o quê

| Decisão de escala | Ferramenta |
|-------------------|------------|
| Adicionar/remover nós | Karpenter |
| Escalonar jobs multi-GPU | KAI Scheduler |
| Adicionar/remover réplicas | Dynamo Planner / llm-d WVA (ou HPA customizado em profundidade de fila) |
| Escolher tipo de GPU | Karpenter NodePool |
| Preemptar baixa prioridade | Filas do KAI Scheduler |

### Prefill/decode desagregado complica tudo

Se você executa prefill/decode desagregado (Fase 17 · 17), tem duas classes de pods com gatilhos de escala diferentes: pods de prefill escalam pela profundidade de fila, pods de decode escalam pela pressão do KV cache. O llm-d expõe ambos como `Services` separados com HPA por função. Não tente colocar um único HPA na frente dos dois.

### Cold start também importa aqui

A mitigação de cold start (Fase 17 · 10) é onde o tempo de provisionamento de nós se torna visível para o usuário. Os 45-60 segundos de aquecimento do Karpenter mais o carregamento de um modelo de 20 GB mais a inicialização do motor significam que uma requisição partindo do zero leva de 2 a 5 minutos. Mantenha um pool aquecido (`min_workers=1`) para caminhos críticos de SLO, ou use checkpointing no estilo Modal na camada de aplicação.

### Números que você deve lembrar

- Provisionamento de nós do Karpenter: ~45-60s vs Cluster Autoscaler ~90-120s (nós de GPU).
- O KAI Scheduler evita desperdício por alocação parcial — armadilha 7-de-8.
- `DCGM_FI_DEV_GPU_UTIL` como sinal de HPA: quebrado; use profundidade de fila ou utilização de KV.
- `WhenEmptyOrUnderutilized` do Karpenter: encerra jobs de GPU em execução. Use `WhenEmpty + consolidateAfter: 1h` para inferência.

```figure
autoscaling
```

## Use na prática

`code/main.py` simula um autoscaler em três camadas em uma carga de trabalho de GPU com picos. Compara HPA ingênuo (ciclo de trabalho), HPA por profundidade de fila e escalonamento com gang scheduling via KAI. Reporta requisições não atendidas, minutos de GPU ociosa e uma pontuação composta.

## Entregue

Esta lição produz `outputs/skill-gpu-autoscaler-plan.md`. Dada a topologia do cluster, o formato da carga de trabalho e o SLO, ele projeta um plano de autoscaling em três camadas.

## Exercícios

1. Execute `code/main.py`. Sob uma carga de trabalho com picos, quantas requisições o HPA ingênuo por ciclo de trabalho descarta que o HPA por profundidade de fila consegue atender? De onde vem a diferença?
2. Projete um NodePool do Karpenter para um cluster servindo Llama 3.3 70B FP8 em H100 SXM5. Especifique `capacity-type`, `disruption.consolidationPolicy`, `consolidateAfter` e um taint que mantenha cargas sem GPU fora desses nós.
3. Sua equipe relata que implantações ficam presas em Pending porque "há GPUs disponíveis, mas o pod não é agendado". Diagnostique — isso é Karpenter, kube-scheduler ou KAI Scheduler? Quais métricas confirmam?
4. Escolha um sinal para fazer autoscale de pods de prefill desagregado e um sinal diferente para pods de decode. Justifique ambos.
5. Calcule o custo da armadilha de consolidação `WhenEmptyOrUnderutilized` em um serviço de produção 24x7 que registra em média 60 eventos de descarte de requisições/dia com TTFT P99 > 10s.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Karpenter | "o provisionador de nós" | Autoscaler de nós do Kubernetes; provisionamento abaixo de um minuto |
| Cluster Autoscaler | "o scaler antigo" | Predecessor de autoscaler de nós do Kubernetes; mais lento, baseado em grupos |
| KAI Scheduler | "o agendador de GPU" | Escalonador secundário para gang + topologia + filas |
| Gang scheduling | "tudo ou nada" | Agendar N pods atomicamente ou adiar todos eles |
| Consciência de topologia | "ciente de rack" | Posicionar pods com base em posicionamento NVLink/IB/rack |
| `DCGM_FI_DEV_GPU_UTIL` | "utilização de GPU" | Métrica de ciclo de trabalho; NÃO é um sinal de escala para LLMs |
| Profundidade de fila | "requisições esperando" | Sinal de HPA correto para escala limitada por prefill |
| Utilização do KV cache | "pressão de memória" | Sinal de HPA correto para escala limitada por decode |
| Consolidação | "consolidação do Karpenter" | Encerramento de nó para tipo de instância mais barato |
| `WhenEmpty + 1h` | "consolidação segura" | Política que não despeja jobs de GPU em execução |

## Leitura complementar

- [KAI Scheduler GitHub](https://github.com/kai-scheduler/KAI-Scheduler) — documentos de design e exemplos de configuração.
- [Karpenter Disruption Controls](https://karpenter.sh/docs/concepts/disruption/) — semântica das políticas de consolidação e padrões seguros para GPU.
- [NVIDIA — Disaggregated LLM Inference on Kubernetes](https://developer.nvidia.com/blog/deploying-disaggregated-llm-inference-workloads-on-kubernetes/) — sinais de escala do Dynamo Planner.
- [Ray docs — KAI Scheduler for RayClusters](https://docs.ray.io/en/latest/cluster/kubernetes/k8s-ecosystem/kai-scheduler.html) — padrão de integração com Ray.
- [AWS EKS Compute and Autoscaling Best Practices](https://docs.aws.amazon.com/eks/latest/best-practices/aiml-compute.html) — orientação específica para Kubernetes gerenciado.
- [llm-d GitHub](https://github.com/llm-d/llm-d) — design do Workload Variant Autoscaler.
