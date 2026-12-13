# Distributed Data Parallel e FSDP do zero

> Treinamento multi-rank são duas coletivas e uma regra. Faça broadcast dos parâmetros na inicialização, tire a média dos gradientes após o backward e nunca deixe os ranks discordarem sobre em que passo estão.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42 a 45 da Fase 19
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Subir um process group com N ranks usando o backend `gloo`, sem hardware especial.
- Implementar um wrapper DDP mínimo que faz broadcast dos parâmetros na construção e all-reduce dos gradientes após o backward.
- Provar que o all-reduce dos gradientes por rank corresponde ao gradiente de um único processo sobre a entrada concatenada.
- Esboçar o sharding de parâmetros do FSDP: cada rank guarda uma fatia, o tensor completo é reunido (gathered) para o forward pass e descartado depois.

## O problema

O modelo cabe em um dispositivo. O dataset não. O orçamento de otimização diz que você quer ver N vezes mais exemplos por segundo de relógio. A primeira alavanca é o paralelismo de dados: cada rank executa o mesmo modelo em uma fatia diferente do batch e depois tira a média dos gradientes antes do passo do otimizador. A segunda alavanca é o FSDP: o modelo também não cabe em um dispositivo, então cada rank guarda uma fração de cada parâmetro e reconstrói os tensores completos camada por camada durante o forward pass.

A dor está na contabilidade. Se os parâmetros divergirem entre os ranks, a execução fica silenciosamente corrompida. Se você tira a média dos gradientes mas não da perda, o dashboard mente. Se o backend coletivo não consegue concordar sobre uma topologia, a execução trava para sempre. A solução é escrever as coletivas à mão uma vez e nunca confiar em um wrapper que você não consegue reproduzir.

Esta lição roda na CPU. CUDA não é presumida. O backend `gloo` vem com toda build do PyTorch e aceita workers do `torch.multiprocessing`; o mesmo código passa para `nccl` em um nó multi-GPU sem mudar a estrutura.

## O conceito

```mermaid
flowchart TB
  init[rank 0 process] --> seed[seed model on rank 0]
  init --> spawn[spawn ranks 1..N-1]
  spawn --> pg[init_process_group: backend, world_size, master_addr, master_port]
  pg --> bcast[broadcast model parameters from rank 0]
  bcast --> loop[training loop per rank]
  loop --> shard[each rank: own slice of the batch]
  shard --> fwd[forward + backward locally]
  fwd --> ar[all_reduce gradients, divide by world_size]
  ar --> step[optimizer.step on every rank with the same gradient]
  step --> loop
```

### As duas coletivas que importam

| Coletiva | O que faz | Quando |
|------------|--------------|------|
| `broadcast` | Copia um tensor de um rank para todos os outros | Inicialização de parâmetros, estado do scheduler, qualquer sincronização de um para todos |
| `all_reduce` | Soma (ou média, ou máximo) um tensor entre todos os ranks; cada rank recebe o resultado | Média dos gradientes após o backward |
| `all_gather` | Cada rank contribui com um tensor; cada rank recebe a concatenação | Coleta de logits, unshard de parâmetros do FSDP |

O contrato do DDP é `broadcast` na construção e `all_reduce` após o backward. O esboço do FSDP adiciona `all_gather` antes do forward pass de cada camada.

### A média dos gradientes corresponde ao gradiente de um único processo

Um modelo treinado em um batch de B exemplos em N ranks deve produzir o mesmo gradiente que um único processo treinando em um batch de N*B. O truque é que somar os gradientes por rank e dividir por N dá o gradiente da perda média, que é o que a entropia cruzada com redução por média produziria no batch completo. O código da lição afirma isso com `max-abs-diff < 1e-3` entre o gradiente do all-reduce manual e o gradiente de referência de um único processo.

### Esboço do FSDP

```mermaid
flowchart LR
  param[full parameter] --> split[split into N equal flat shards]
  split --> r0[rank 0 holds shard 0]
  split --> r1[rank 1 holds shard 1]
  split --> rN[rank N-1 holds shard N-1]
  r0 --> gather[all_gather before forward]
  r1 --> gather
  rN --> gather
  gather --> full[full tensor on every rank]
  full --> fwd[forward through this layer]
  fwd --> drop[drop full tensor, keep only the shard]
```

O ganho de memória é exato: a memória por rank para parâmetros cai para 1/N. O custo é o gather, pago a cada forward pass. O FSDP de produção sobrepõe o gather à computação da camada anterior, de modo que o custo em tempo de relógio é muito menor do que a contabilidade ingênua prevê. A lição faz o round-trip em cada parâmetro e afirma que a reconstrução é idêntica bit a bit ao original.

### CPU e o backend gloo

CUDA é o alvo de produção, mas os mesmos caminhos de código existem na CPU. `gloo` é o backend coletivo de CPU. É ordens de grandeza mais lento que o `nccl` em GPUs, mas a superfície da API é idêntica. O process group da lição é inicializado com `backend="gloo"` e os ranks são criados com `torch.multiprocessing` em vez de `torchrun`; ambos terminam nas mesmas chamadas de `torch.distributed`. Em um nó multi-GPU, as únicas mudanças são `backend="nccl"`, tensores em dispositivo e `torchrun` para iniciar.

```figure
cg-allreduce-ring
```

## Construa na prática

`code/main.py` é o artefato executável.

### Passo 1: subir o process group

```python
os.environ["MASTER_ADDR"] = "127.0.0.1"
os.environ["MASTER_PORT"] = str(port)
dist.init_process_group(backend="gloo", rank=rank, world_size=world_size)
```

`MASTER_ADDR` e `MASTER_PORT` são o ponto de encontro (rendezvous): todo rank se conecta à mesma porta no mesmo host. A lição escolhe uma porta livre por um truque de bind-and-close, para evitar colisões quando várias execuções compartilham uma máquina.

### Passo 2: broadcast na construção

`MinimalDDP.__init__` percorre cada parâmetro e buffer e chama `dist.broadcast(tensor, src=0)`. Os valores do rank 0 se tornam a inicialização canônica. Sem isso, cada rank inicializa com sua própria seed e os ranks divergem desde o primeiro passo.

### Passo 3: all-reduce dos gradientes após o backward

```python
def all_reduce_grads_(module, world_size):
    for p in module.parameters():
        if p.grad is None:
            p.grad = torch.zeros_like(p.data)
        dist.all_reduce(p.grad.data, op=dist.ReduceOp.SUM)
        p.grad.data.div_(world_size)
```

Todo rank termina com o mesmo gradiente médio. O passo do otimizador agora é função da mesma entrada em todos os ranks, e é por isso que os parâmetros permanecem sincronizados durante a execução.

### Passo 4: provar a equivalência

`manual_all_reduce_matches_single_process` constrói o mesmo modelo no rank 0 e compara o gradiente pós-all-reduce com o gradiente que um único processo calcularia na entrada concatenada. A max-abs-diff fica em torno de 1e-8.

### Passo 5: round trip do FSDP

`fsdp_round_trip_sketch` achata cada parâmetro, faz padding até um múltiplo de `world_size`, fatia, faz all-gather e remove o padding. A reconstrução de cada rank é igual ao original. Esse é o passo de unshard; o inverso (re-shard após o forward) é uma fatia do tensor reunido.

Execute:

```bash
python3 code/main.py
```

O world size padrão é 2. Dois processos de CPU são criados, conversam entre si via `gloo` e saem com código zero. A saída `outputs/ddp-demo.json` captura as somas de parâmetros por rank, a norma do gradiente após o all-reduce, o resultado do round trip do FSDP e a diferença de gradiente entre o manual e a referência.

## Use na prática

Stacks de treinamento de produção chamam as mesmas primitivas. O `DistributedDataParallel` do PyTorch adiciona: hooks de gradiente pós-backward que sobrepõem o all-reduce ao backward, all-reduce em buckets que combina vários gradientes pequenos em uma única coletiva e o contexto `no_sync` que a lição 46 usou.

O FSDP do PyTorch adiciona: uma visão de parâmetro achatada por camada, para que cada rank guarde um buffer contíguo, sobreposição do unshard da próxima camada com a computação da camada atual e offload opcional dos shards para a CPU.

O formato continua o mesmo: broadcast na inicialização, reduce após o backward, shard dos parâmetros quando eles deixam de caber.

## Entregue

`outputs/skill-distributed-fsdp-ddp.md` traz a receita para um novo script de treinamento: subir o process group com `gloo` para CPU e `nccl` para GPU, envolver o modelo em uma casca DDP que faz broadcast na construção e reduce após o backward e, opcionalmente, fazer shard dos parâmetros com o padrão all_gather do esboço do FSDP.

## Exercícios

1. Execute com `--world-size 4` e confirme que a dispersão dos parâmetros permanece abaixo de 1e-3 durante a execução.
2. Substitua a média manual por `dist.all_reduce(op=dist.ReduceOp.AVG)` e meça a diferença de tempo.
3. Adicione um hook pós-backward ao wrapper DDP para que o all-reduce se sobreponha ao restante do backward; meça a melhora no tempo de relógio.
4. Implemente o passo de re-shard do FSDP: após o forward pass, substitua o tensor completo pelo shard local novamente. Confirme que a memória por rank cai.
5. Troque o backend para `nccl` em uma máquina com CUDA. Anote quais variáveis de ambiente mudam e quais permanecem iguais.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Backend | "gloo ou nccl" | A biblioteca que implementa as operações coletivas; gloo é CPU, nccl é GPU |
| World size | "Total de ranks" | Número de processos no grupo; o grupo é a unidade sobre a qual as coletivas operam |
| Rank | "Id do worker" | Identificador do processo dentro do grupo, indexado a partir de zero |
| All-reduce | "Somar os gradientes" | Soma um tensor entre todos os ranks; cada rank termina com o mesmo resultado |
| Unshard | "Reunir os parâmetros" | Reconstruir o tensor completo a partir das fatias por rank via all_gather |

## Leituras complementares

- A documentação de `torch.distributed` do PyTorch, para a semântica das coletivas em que esta lição se apoia.
- A lista de coletivas da biblioteca `gloo`, idêntica em formato às primitivas do `nccl` baseado em CUDA.
- Lição 46 da Fase 19, para o padrão de acumulação de gradientes que envolve o all-reduce do DDP em `no_sync`.
- Lição 47 da Fase 19, para o layout de checkpoint que sobrevive a execuções com DDP e FSDP.
- A documentação do FSDP do PyTorch, para a implementação de produção do sharding de parâmetros esboçado aqui.
