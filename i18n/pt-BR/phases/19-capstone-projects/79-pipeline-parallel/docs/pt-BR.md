# Paralelismo de Pipeline e Análise de Bolha

> O paralelismo de tensor divide a multiplicação de matrizes entre ranks. O paralelismo de pipeline divide o modelo entre ranks, um estágio por rank. Microlotes fluem pelo pipeline. O tempo ocioso no início e no fim é a bolha; minimizá-la é toda a arte.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42-49 da Trilha C da Fase 19
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Dividir um modelo sequencial em N estágios e simular um pipeline forward através de N ranks.
- Escalonar M microlotes pelo pipeline usando o escalonamento GPipe (preenchimento apenas forward, depois backward) e calcular a fração de bolha.
- Comparar a bolha contra o escalonamento intercalado 1F1B usado no Megatron-LM e no PipeDream.
- Defender a atribuição de estágios: computação igual por estágio importa mais do que contagem igual de parâmetros por estágio.

## O problema

Um modelo de 70B de parâmetros em fp16 precisa de 140 GB apenas para os parâmetros. Nenhuma GPU doméstica comporta isso. O ZeRO-3 particiona parâmetros entre ranks, mas ainda precisa que todo rank faça `allgather` da camada inteira para cada passo forward, pagando $\log(N)$ saltos por camada. O paralelismo de pipeline toma outro caminho: corte o modelo em N estágios e coloque um estágio em cada rank. O forward da camada 1 termina no rank 0 e entrega o tensor de ativação ao rank 1; o rank 1 roda a camada 2 e entrega ao rank 2; e assim por diante. O backward flui no sentido inverso. A memória cai linearmente porque cada rank guarda apenas um estágio; a computação é sequencial, que é o problema da bolha.

A bolha é o tempo ocioso no início do pipeline (esperando o primeiro microlote alcançar o último estágio) e no fim (esperando o último microlote drenar de volta). Com M microlotes e N estágios, a fração de bolha por estágio é (N-1)/(M+N-1). Em M=8, N=4 isso dá 27%. Em M=64, N=4 cai para 4.5%. A bolha encolhe quando você tem muitos microlotes por passo, o que significa tamanhos pequenos por microlote — a restrição que orienta o design de microlotes.

## O conceito

```mermaid
flowchart LR
  R0[rank 0: stage 0 / layer 0] --> R1[rank 1: stage 1 / layer 1]
  R1 --> R2[rank 2: stage 2 / layer 2]
  R2 --> R3[rank 3: stage 3 / loss]
  R3 -.backward.-> R2
  R2 -.backward.-> R1
  R1 -.backward.-> R0
```

### Escalonamento GPipe

Preencha o pipeline no sentido forward com todos os M microlotes antes de iniciar qualquer backward; depois drene no backward em ordem reversa. As ativações de todo microlote precisam ser mantidas até seu backward, então a memória cresce linearmente com M. O forward leva M+N-1 ciclos, o backward leva outros M+N-1 ciclos. O trabalho útil por estágio é de 2M ciclos; a bolha por estágio é de 2(N-1) ciclos. A fração de bolha é (N-1)/(M+N-1) quando cada forward e backward leva uma unidade de tempo. Escolher M muito maior que N esconde a bolha.

### Escalonamento 1F1B

Intercale: assim que o forward de um microlote alcança o último estágio, comece seu backward e deixe-o fluir de volta. O escalonamento alterna um forward e um backward por estágio. A bolha continua sendo N-1, mas a memória de ativações fica limitada pela profundidade do pipeline, não pela contagem de microlotes. Pipelines de produção usam 1F1B (Megatron, PipeDream). A lição implementa o GPipe primeiro porque é mais simples, e o 1F1B como exercício.

### Por que computação igual por estágio importa

Se o estágio 0 leva 50 ms e o estágio 1 leva 100 ms, todo ciclo fica travado pelo estágio 1. Os outros estágios ficam ociosos 50 ms por ciclo esperando o estágio 1 liberar. Contagem igual de parâmetros é o eixo errado: a computação de um transformer é dominada por atenção mais MLP por camada, e camadas de embedding têm muitos parâmetros mas pouca computação. A atribuição de estágios deve equalizar FLOPs por estágio, não pesos por estágio.

### Microlote versus lote

Um pipeline executa M microlotes de tamanho B cada. O tamanho efetivo do lote é M*B. O gradiente ao final de um passo do pipeline é o gradiente nos M*B exemplos combinados. A fração de bolha depende de M; o otimizador vê M*B. Ajustar M significa trocar bolha (menor com M alto) contra memória por microlote (maior memória de ativações com M alto para GPipe).

```figure
cd-pipeline-bubble
```

## Construa na prática

`code/main.py` implementa:

- `PipelineStage`: um pequeno `nn.Module` que retém os parâmetros de um estágio e expõe `forward(activation)`.
- `Pipeline(stages, num_microbatches)`: orquestra o escalonamento GPipe em estágios simulados usando tempo de relógio simulado por estágio.
- `bubble_fraction(num_stages, num_microbatches)`: forma fechada (N-1)/(M+N-1).
- Uma demonstração de 4 estágios que imprime o rastro por microlote e a fração de bolha medida.

Execute:

```bash
python3 code/main.py
```

Saída: um gráfico de Gantt de estágio por microlote e a porcentagem de bolha comparada à previsão em forma fechada.

## Padrões de produção no mundo real

Três padrões endurecem o paralelismo de pipeline o suficiente para ir a produção.

**Checkpointing de ativações faz par com o pipeline.** Com M microlotes em voo no GPipe, a memória de ativações é M vezes um microlote. O checkpointing de ativações recomputa o forward no momento do backward, trocando computação por memória; a combinação é o que torna o pipeline tratável para sequências longas.

**O balanceamento de estágios é medido, não presumido.** Equipes de produção rodam uma passagem de perfilamento que mede a computação real por camada (FLOPs e tempo de relógio) no hardware-alvo e, então, particionam por essa medição. A flag `--num-layers-per-stage` do Megatron-LM aceita uma lista para permitir contagens desiguais de camadas quando estágios têm custos diferentes por camada.

**O escalonamento send-recv precisa evitar deadlock.** Um pipeline em que todo estágio envia antes de receber entra em deadlock no fio. A correção padrão é intercalar: estágios de rank par enviam primeiro e depois recebem, estágios de rank ímpar recebem primeiro e depois enviam. A lição escalona os ranks explicitamente para que o padrão fique visível.

## Use na prática

Padrões de produção:

- **Megatron-LM.** A referência para paralelismo de pipeline em escala. Usa 1F1B e suporta paralelismo de tensor + pipeline + dados combinados.
- **DeepSpeed Pipeline.** Integra-se com o ZeRO; ZeRO-1 + pipeline é uma combinação comum para os maiores modelos abertos.
- **PyTorch Pipe.** O invólucro de pipeline nativo do PyTorch, construído sobre `torch.distributed.pipeline.sync.Pipe`.

## Entregue

A lição 80 armazena as fatias de parâmetros por estágio no checkpoint particionado. A lição 81 compõe DDP + ZeRO + pipeline na demonstração ponta a ponta (em espírito; a demonstração mantém o pipeline simulado por conta do tempo de execução).

## Exercícios

1. Implemente 1F1B e verifique que a fração de bolha corresponde ao GPipe, mas a memória de ativações fica limitada.
2. Perfile o tempo real por estágio em um modelo mais profundo e rebalanceie os estágios pelo tempo de relógio medido.
3. Adicione acumulação de gradientes entre microlotes do pipeline e confira que o gradiente é igual ao gradiente do forward equivalente com lote completo.
4. Pareie o pipeline com checkpointing de ativações e meça a queda de memória versus o custo computacional.
5. Combine pipeline com DDP (cada rank de pipeline é replicado em um grupo de paralelismo de dados) e raciocine sobre o escalonamento 2D.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Pipeline | "Paralelismo de modelo em profundidade" | Um estágio por rank, ativações fluem de estágio em estágio |
| Bolha (Bubble) | "Tempo ocioso do pipeline" | (N-1) passos no início + fim onde alguns estágios não têm trabalho |
| Microlote (Microbatch) | "Fatia do lote" | Uma unidade de forward/backward; a bolha encolhe conforme M cresce |
| GPipe | "Preencher depois drenar" | Todos os M forwards antes de qualquer backward; alta memória de ativações |
| 1F1B | "Escalonamento intercalado" | Um forward e um backward por estágio; memória de ativações limitada |

## Leitura complementar

- [Huang et al, GPipe: Efficient Training of Giant Neural Networks](https://arxiv.org/abs/1811.06965)
- [Narayanan et al, PipeDream: Generalized Pipeline Parallelism for DNN Training](https://arxiv.org/abs/1806.03377)
- [Documentação de paralelismo de pipeline do Megatron-LM](https://github.com/NVIDIA/Megatron-LM)
- Fase 19 Lição 76 - as primitivas `send`/`recv` que o escalonamento usa
- Fase 19 Lição 78 - ZeRO é ortogonal ao pipeline e frequentemente combinado
