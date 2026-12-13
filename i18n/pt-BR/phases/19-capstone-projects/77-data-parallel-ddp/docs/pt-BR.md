# Data Parallel DDP do Zero

> O `DistributedDataParallel` é um hook em cima do `allreduce`. Envolva um modelo, faça broadcast dos parâmetros iniciais a partir do rank 0 para que todo rank comece idêntico, instale um hook de backward em cada parâmetro que dispare um allreduce do gradiente, e o resto é descida do gradiente. O padrão inteiro tem 200 linhas.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42-49 da Trilha C da Fase 19
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Conectar um invólucro no formato `DistributedDataParallel` que faz broadcast dos parâmetros iniciais e allreduce dos gradientes após o backward.
- Iniciar N ranks em CPU com `torch.multiprocessing.spawn` sobre o backend gloo com rendezvous baseado em arquivo.
- Provar a corretude da sincronização de gradientes treinando o mesmo modelo nos mesmos dados sequencialmente e mostrando equivalência de parâmetros passo a passo.
- Defender o uso de baldes (fusão de gradientes) e sobreposição (comunicação durante o backward) como as duas mudanças que transformam um DDP funcional em um DDP de produção.

## O problema

Um modelo de 1 bilhão de parâmetros com 12 GB de ativações não cabe em uma GPU doméstica. Mesmo quando cabe, o treinamento leva semanas. O paralelismo de dados divide o lote (batch) entre N ranks, cada rank computa o forward e o backward em sua fatia (shard), e a cada passo os gradientes de todos os ranks são somados para que todas as N cópias permaneçam idênticas. O gradiente somado é o que o otimizador usa para dar o passo.

Sem sincronização de gradientes, as N réplicas divergem já no passo 2. O modelo não é mais "um modelo treinado em mais dados", são N modelos separados que por acaso compartilham pesos iniciais. Com sincronização de gradientes feita de forma ruim (um allreduce por parâmetro, sem sobreposição, sem agrupamento em baldes), a rede vira o gargalo e as GPUs ficam ociosas esperando o fio. A arte do DDP é tornar a sincronização de gradientes quase gratuita em relação à computação. O PyTorch DDP canônico consegue isso agrupando gradientes em baldes, sobrepondo o allreduce com o backward da camada seguinte e usando NCCL sobre NVLink. Podemos fazer todos os três na CPU com gloo e aprender as mesmas lições.

## O conceito

```mermaid
sequenceDiagram
  participant R0 as rank 0
  participant R1 as rank 1
  participant R2 as rank 2
  participant R3 as rank 3
  R0->>R1: broadcast params
  R0->>R2: broadcast params
  R0->>R3: broadcast params
  Note over R0,R3: forward + backward on own shard
  R0->>R1: allreduce grad bucket
  R1->>R2: allreduce grad bucket
  R2->>R3: allreduce grad bucket
  R3->>R0: allreduce grad bucket
  Note over R0,R3: optimizer.step on identical grads
```

### As três operações de que o DDP precisa

| Estágio | Coletiva | Por quê |
|---------|----------|---------|
| Inicialização | broadcast a partir do rank 0 | Todo rank começa com os mesmos parâmetros |
| Após o backward | allreduce de cada gradiente | O gradiente médio é o que o otimizador usa |
| Às vezes | broadcast de buffers | Estatísticas móveis do BatchNorm permanecem sincronizadas |

### Por que média e não soma

Allreduce-SUM dividido por `world_size` dá o gradiente médio. A média é invariante ao `world_size`: uma taxa de aprendizado ajustada em um rank funciona em quatro ranks porque a magnitude do gradiente por passo não muda. Allreduce-SUM sem a divisão força você a reajustar a taxa de aprendizado toda vez que muda o tamanho do cluster. O DDP envolve o SUM e divide; faça o mesmo na lição.

### Por que agrupar gradientes em baldes

Um transformer tem milhares de tensores de parâmetros. Um allreduce por tensor paga o piso de latência do gloo milhares de vezes. O DDP agrupa gradientes em baldes de ~25 MB e dispara um allreduce por balde. Os mesmos bytes totais trafegam pelo fio, mas a latência é amortizada sobre o balde. Para o modelo minúsculo da lição agrupamos tudo em um único balde; a estrutura é o que se generaliza.

### Por que fixar a semente (seed)

Todo rank deve chamar `torch.manual_seed(seed + rank)` para embaralhamento (shuffling), mas `torch.manual_seed(seed)` para inicialização de parâmetros. Uma única semente compartilhada para embaralhamento faz todo rank ver a mesma ordem de lotes (anulando o paralelismo de dados). Para parâmetros, o broadcast do rank 0 na construção é o que torna as réplicas idênticas, e ele sobrescreve o que quer que cada rank tenha inicializado. A semente de inicialização compartilhada é o backup: se o broadcast for pulado ou quebrar, uma inicialização específica por rank dá a cada réplica pesos iniciais diferentes, e a sincronização de gradientes sozinha nunca as junta de volta. Acerte o padrão de sementes ou o teste de equivalência de parâmetros falha no passo 1.

```figure
ci-ddp-grad-sync
```

## Construa na prática

`code/main.py` implementa:

- `MiniMLP`: um MLP de 3 camadas pequeno o suficiente para convergir em segundos, grande o suficiente para expor a fiação.
- `DistributedDataParallel(model, world_size)`: faz broadcast dos parâmetros na construção, retorna um invólucro cujo `sync_grads` divide os gradientes acumulados somados por allreduce por `world_size`.
- `worker(rank, world_size, ...)`: loop completo de treinamento com inicialização de `torch.distributed` sobre gloo, forward, backward, sincronização e passo.
- `_reference_single_process_loop(...)`: treina o mesmo modelo nos mesmos dados sequencialmente em um único rank, usado pelo teste para equivalência de parâmetros byte a byte após cada passo.

Execute:

```bash
python3 code/main.py
```

Saída: uma tabela de treinamento passo a passo comparando a perda e o checksum de parâmetros do processo único com a execução DDP em 4 ranks. Os dois caminhos produzem curvas de perda idênticas até o épsilon de float, provando que a sincronização de gradientes está correta.

## Padrões de produção no mundo real

Três padrões endurecem o DDP o suficiente para ir a produção.

**Encontre parâmetros não utilizados (`find_unused_parameters`).** Alguns caminhos de forward pulam parâmetros condicionalmente (saída antecipada, roteador de mixture-of-experts). Os parâmetros pulados não têm gradiente, mas o hook de prontidão de balde do DDP continua esperando por eles e o allreduce entra em deadlock. `find_unused_parameters=True` diz ao DDP para verificar quais parâmetros receberam gradientes antes de reduzir. O custo é percorrer o grafo a cada passo, então deixe desligado a menos que seu forward tenha ramificações.

**Otimização de grafo estático (`static_graph`).** Quando o forward é estável entre passos, `static_graph=True` permite que o DDP pré-compute o cronograma de baldes. A otimização importa em escala: pré-computar economiza alguns milissegundos por passo, o que se acumula ao longo de 10000 passos.

**Acumulação de gradientes exige cuidado.** Acumular gradientes ao longo de K microlotes sem sincronizar cada microlote é um ganho de 10x em vazão. O DDP expõe `no_sync()` como um gerenciador de contexto que pausa o allreduce pós-backward. Esqueça o gerenciador e você fará allreduce K vezes à toa; a vazão despenca.

## Use na prática

Padrões de produção:

- **PyTorch DDP.** A implementação canônica. `torch.nn.parallel.DistributedDataParallel(model)` conecta agrupamento em baldes, sobreposição e o contexto `no_sync`.
- **HuggingFace Accelerate.** Adiciona um lançador que cuida das variáveis de ambiente do `torchrun` e do envolvimento do modelo. Mesmo DDP por baixo dos panos.
- **Data parallel do Megatron-LM.** Combina DDP com paralelismo de tensor para modelos grandes; a parte de paralelismo de dados é o mesmo padrão de allreduce após o backward.

## Entregue

A lição 78 (particionamento ZeRO) substitui o allreduce por parâmetro por `reduce_scatter` para que cada rank armazene apenas sua fatia do estado do otimizador. A lição 81 compõe DDP com ZeRO na demonstração ponta a ponta.

## Exercícios

1. Adicione baldes de gradientes de tamanho configurável e meça o ganho de velocidade versus um allreduce por parâmetro em um modelo mais profundo.
2. Implemente `no_sync()` como um gerenciador de contexto e verifique que a acumulação de gradientes corresponde a uma linha de base de processo único ao longo de K microlotes.
3. Adicione um modo `find_unused_parameters` onde o forward às vezes pula uma das camadas do MLP; sem a flag a execução deve entrar em deadlock.
4. Substitua gloo por sincronização apenas com `torch.distributed.barrier()` para sentir a diferença entre sincronização baseada em allreduce e baseada em barreira.
5. Meça a sobrecarga da sincronização de gradientes como fração do tempo de passo para tamanhos de lote 1, 16 e 256 e explique a escala.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| DDP | "Data parallel" | Invólucro que faz broadcast de params e allreduce de grads a cada passo |
| Bucket | "Fundir grads" | Agrupar N allreduces pequenos em um grande |
| Overlap | "Esconder comm" | Disparar allreduce enquanto camadas posteriores ainda computam o backward |
| no_sync | "Acumular" | Pular o allreduce pós-backward para acumulação de gradientes |
| find_unused | "Forward ramificado" | Detectar parâmetros sem gradiente antes de reduzir |

## Leitura complementar

- [Documentação do PyTorch DistributedDataParallel](https://pytorch.org/docs/stable/generated/torch.nn.parallel.DistributedDataParallel.html)
- [Tutorial de internos do PyTorch DDP](https://pytorch.org/tutorials/intermediate/ddp_tutorial.html)
- [Li et al, PyTorch Distributed: Experiences on Accelerating Data Parallel Training](https://arxiv.org/abs/2006.15704)
- Fase 19 Lição 76 - as coletivas sobre as quais o DDP é construído
- Fase 19 Lição 78 - particionamento ZeRO substitui o allreduce por parâmetro por `reduce_scatter`
