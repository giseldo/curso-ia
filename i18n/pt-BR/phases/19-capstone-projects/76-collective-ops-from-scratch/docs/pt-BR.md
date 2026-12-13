# Operações Coletivas do Zero

> As quatro operações coletivas que mantêm o treinamento distribuído de pé são `allreduce`, `broadcast`, `allgather` e `reduce_scatter`. Toda outra primitiva que um framework de treinamento oferece é um invólucro em torno dessas. Construa-as uma vez sobre uma malha de `multiprocessing.Queue`, verifique-as contra uma implementação de referência, e o resto da trilha vira encanamento.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42-49 da Trilha C da Fase 19
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Implementar `ring allreduce` em duas passagens (`reduce-scatter` seguido de `allgather`) e provar que o volume de comunicação por rank é 2(N-1)/N bytes por elemento.
- Construir `broadcast`, `allgather` e `reduce_scatter` sobre envios ponto a ponto usando `multiprocessing.Queue`.
- Verificar cada primitiva contra uma referência `torch.distributed` gloo para a mesma entrada.
- Defender a escolha de anel (ring) versus árvore (tree) com base no formato do cluster, piso de latência e teto de largura de banda.

## O problema

Um allreduce ingênuo sobre N ranks envia o tensor N vezes para uma raiz e faz broadcast N vezes de volta. A largura de banda escala como $O(N)$ por rank, a raiz vira um gargalo e o piso de tempo de relógio é o enlace mais lento vezes N. O ring allreduce achata isso em $2(N-1)$ pedaços (chunks) de tamanho $T/N$, de modo que os bytes por rank caem para $2T(N-1)/N$, o que se aproxima de $2T$ conforme N cresce e nunca ultrapassa isso, qualquer que seja o tamanho do cluster. O tree allreduce vence em N pequeno e enlaces de alta latência porque a profundidade é de $\log_2(N)$ saltos em vez de $2(N-1)$. Escolha a topologia errada para o formato do cluster e a GPU mais lenta ditará o tempo do passo.

Todo framework de treinamento distribuído que você lerá nesta trilha depende dessas quatro primitivas. O PyTorch DDP sincroniza gradientes com um allreduce por balde (bucket) de parâmetros. O ZeRO particiona (shards) o estado do otimizador com `reduce_scatter` e faz broadcast dos parâmetros atualizados com `allgather`. O FSDP transforma o forward completo em `allgather` mais `reduce_scatter`. O paralelismo de pipeline precisa de `broadcast` para ativações entre grupos de estágios. Se você não consegue implementar as quatro coletivas, não consegue raciocinar sobre por que o treinamento trava, por que a divergência de gradientes aparece no rank 3 ou por que a bolha do pipeline dobra quando você troca de topologia.

## O conceito

```mermaid
flowchart LR
  R0[rank 0] --> Q01[(queue 0 to 1)]
  Q01 --> R1[rank 1]
  R1 --> Q12[(queue 1 to 2)]
  Q12 --> R2[rank 2]
  R2 --> Q23[(queue 2 to 3)]
  Q23 --> R3[rank 3]
  R3 --> Q30[(queue 3 to 0)]
  Q30 --> R0
```

### Ring allreduce em duas passagens

Divida o tensor em N pedaços iguais indexados de 0 a N-1. Cada rank é dono do pedaço cujo índice é igual ao seu rank. A passagem 1, `reduce-scatter`, executa N-1 passos. No passo s, o rank r envia o pedaço (r - s) mod N para o rank (r + 1) mod N e recebe o pedaço (r - s - 1) mod N do rank (r - 1) mod N, acumulando o pedaço recebido em sua cópia local. Após N-1 passos, o rank r possui a soma completa do pedaço r. A passagem 2, `allgather`, executa outros N-1 passos e gira os pedaços finalizados ao redor do anel até que todo rank detenha a soma completa de todos os pedaços.

| Primitiva | Bytes por rank | Passos | Quando usar |
|-----------|----------------|--------|-------------|
| Ring allreduce | 2T(N-1)/N | 2(N-1) | T grande, cluster homogêneo com enlaces largos |
| Tree allreduce | T log2(N) | 2 log2(N) | T pequeno ou enlaces de alta latência |
| Broadcast | T | log2(N) árvore | Inicialização de parâmetros, configuração escalar |
| Allgather | T(N-1)/N | N-1 | Forward particionado, desparticionamento do ZeRO |
| Reduce_scatter | T(N-1)/N | N-1 | Particionamento de gradientes do ZeRO |

### Malha de filas como substituta do NCCL

O NCCL roda sobre PCIe e NVLink com reduções descarregadas para o hardware. Na CPU você não tem isso. Uma `multiprocessing.Queue` por aresta do anel fornece entrega ponto a ponto ordenada com um único produtor e um único consumidor. A redução acontece no espaço de usuário, então você paga o custo do Python, mas o padrão de tráfego na rede é idêntico ao ring allreduce do NCCL. Raciocine sobre a corretude na versão com filas e o comportamento no cluster seguirá o mesmo princípio.

### Verifique contra o gloo

Cada primitiva vem com um teste unitário que compara sua saída com `torch.distributed` inicializado com o backend gloo no mesmo tensor e no mesmo world size. Se o seu ring allreduce divergir do gloo por mais do que o épsilon de float32, o teste falha. A verificação contra uma implementação de referência é inegociável; sem ela a primitiva parece correta até o passo 10000 de uma execução real de treinamento.

```figure
ci-ring-allreduce
```

## Construa na prática

`code/main.py` implementa:

- Classe `Mesh` que conecta N instâncias de `multiprocessing.Queue` em um anel e expõe `send(dst, tensor)` e `recv(src)` por rank.
- `ring_allreduce(mesh, rank, world_size, tensor)` executando o algoritmo em duas passagens.
- `broadcast(mesh, rank, world_size, tensor, src)` sobre uma árvore logarítmica.
- `allgather(mesh, rank, world_size, tensor)` usando N-1 rotações.
- `reduce_scatter(mesh, rank, world_size, tensor)` como a primeira metade do allreduce.
- `_gloo_reference(op, world_size, tensor)` que executa a mesma entrada através de `torch.distributed` com gloo para comparação byte a byte.

Execute:

```bash
python3 code/main.py
```

Saída: tabela de verificação por primitiva comparando as saídas da malha de filas e do gloo, seguida por um contador de bytes por rank que prova a escala 2T(N-1)/N.

## Padrões de produção no mundo real

Três padrões endurecem as primitivas o suficiente para irem a produção.

**Agrupe gradientes em baldes (buckets) antes do allreduce.** Um modelo de 1B de parâmetros tem dezenas de milhares de tensores de gradiente. Um allreduce por tensor paga o piso de latência N vezes. O DDP agrupa gradientes em pedaços de ~25 MB e dispara um allreduce por balde; os tensores pequenos pegam carona nos grandes. Sem agrupamento em baldes, a sobrecarga de latência domina o passo.

**Sobreponha comunicação com computação.** O backward calcula gradientes camada por camada em ordem reversa. No momento em que o gradiente da última camada fica pronto, dispare seu allreduce enquanto a próxima camada continua computando. O PyTorch DDP conecta isso com hooks de prontidão de balde. A sobreposição reduz pela metade o tempo visível de comunicação quando a rede tem folga.

**Escolha anel ou árvore pelo tamanho da mensagem, não por dogma.** O NCCL traz um detector de topologia que escolhe anel para mensagens acima de ~1 MB e árvore abaixo disso. O ponto de cruzamento é largura de banda versus latência: acima de 1 MB, o termo de largura de banda 2T(N-1)/N domina e o anel vence; abaixo de 1 MB, a contagem de saltos log2(N) vence. Fixar uma única topologia no código custa vazão (throughput) no tamanho de mensagem errado.

## Use na prática

Padrões de produção:

- **PyTorch DDP.** Chama `dist.all_reduce` em gradientes agrupados em baldes após o backward. O tamanho do balde é ajustável; o padrão de 25 MB é razoável para Ethernet de 100Gbit.
- **DeepSpeed ZeRO.** Dispara `reduce_scatter` para particionar gradientes e `allgather` para reconstruir parâmetros completos antes do forward. As primitivas da lição são exatamente as chamadas que o ZeRO faz.
- **FSDP.** O forward começa com `allgather` para desparticionar a camada, computa, depois reduz com `reduce_scatter` e descarta a cópia desparticionada. Mesmas primitivas, escalonamento diferente.

## Entregue

Use as primitivas da malha de filas nas lições 77-81. A lição 77 conecta o `allreduce` no DDP. A lição 78 conecta o `reduce_scatter` no ZeRO. A lição 79 move ativações de pipeline com `send` e `recv` ponto a ponto, não com uma coletiva. A lição 81 compõe todas as quatro na demonstração ponta a ponta.

## Exercícios

1. Adicione uma variante de tree allreduce e alterne entre anel e árvore pelo tamanho da mensagem. Meça o ponto de cruzamento.
2. Adicione um `recv_timeout_ms` para que um rank travado lance um erro de prazo em vez de ficar pendurado para sempre.
3. Substitua `multiprocessing.Queue` por sockets TCP para as quatro primitivas. Mesmos testes, fio real.
4. Adicione um hook de instrumentação de largura de banda para que o contador de bytes por rank grave em JSONL.
5. Compare o tempo de relógio de anel versus árvore em 4 ranks para tensores de tamanho 1KB, 1MB e 16MB. Defenda o ponto de cruzamento empiricamente.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Allreduce | "Somar entre ranks" | Após a chamada todo rank detém o mesmo tensor reduzido |
| Anel (Ring) | "A topologia rápida" | N-1 pedaços de tamanho T/N fluem ao redor do ciclo duas vezes |
| Árvore (Tree) | "A topologia log" | A redução segue uma árvore binária; a profundidade é log2(N) saltos |
| Allgather | "Concatenar shards" | Todo rank termina com o shard de todos os outros ranks |
| Reduce_scatter | "Dividir a soma" | Cada rank termina apenas com a soma de um pedaço |
| Bucket | "Fundir tensores pequenos" | Agrupar N allreduces pequenos em um grande |

## Leitura complementar

- [PyTorch Distributed: coletivas NCCL](https://pytorch.org/docs/stable/distributed.html#collective-functions)
- [Artigo do ring allreduce do Horovod](https://arxiv.org/abs/1802.05799)
- [Seleção de algoritmo e topologia no NCCL](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/index.html)
- [Patarasuk e Yuan, Algoritmos de allreduce ótimos em largura de banda](https://www.cs.fsu.edu/~xyuan/paper/09jpdc.pdf)
- Fase 10 Lição 05 - visão geral de treinamento distribuído
- Fase 19 Lição 77 - DDP conectado sobre essas primitivas
