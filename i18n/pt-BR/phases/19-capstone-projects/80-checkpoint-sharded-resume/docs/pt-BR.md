# Checkpoint Particionado e Retomada Atômica

> Um job de treinamento de 70B de parâmetros é interrompido por uma falha de nó a cada poucas horas. O formato do checkpoint decide se você perde 30 minutos ou 30 horas. Um checkpoint particionado escreve a fatia de cada rank em paralelo e registra a posse em um manifesto. A retomada carrega a fatia de cada rank a partir do seu próprio arquivo, reconstrói o estado no mesmo world size e o otimizador continua como se nada tivesse acontecido. A escrita atômica impede que um checkpoint inacabado envenene a próxima retomada.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42-49 da Trilha C da Fase 19
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Salvar um checkpoint multi-rank como um arquivo de fatia por rank mais um manifesto que registra qual rank é dono de quê.
- Usar o padrão de escrita atômica (escrever em um caminho temporário e depois renomear) para que uma queda no meio da escrita nunca produza um checkpoint pela metade.
- Retomar a partir do manifesto, verificando estado idêntico byte a byte tanto para parâmetros fp16 quanto para o estado do otimizador ZeRO em todos os ranks.
- Defender o esquema do manifesto contra os três modos de falha: mudança de world size, incompatibilidade na contagem de fatias e escrita parcial.

## O problema

Um checkpoint comum lê todos os parâmetros e o estado do otimizador para o rank 0, reúne tudo e escreve um único arquivo. Para um modelo de 70B isso significa 1.1 TB de estado passando pela porta de rede de um único rank. A escrita bloqueia todos os outros ranks porque eles ficam ociosos esperando a reunião (gather). A largura de banda de E/S é a do enlace de rede da GPU mais lenta, não a agregada. Em um cluster real, o passo de reunir e escrever pode levar mais tempo do que a hora anterior de treinamento, o que significa que o job entrega menos de um checkpoint por dia de treino.

Checkpoints particionados invertem o padrão: todo rank escreve sua própria fatia em seu próprio arquivo em paralelo. O manifesto registra qual rank era dono de qual fatia para que a retomada possa colocar cada fatia de volta de onde veio. A largura de banda agregada de escrita escala com o cluster. Um checkpoint de 1 TB que levava 4 horas por um rank leva 4 minutos por 64 ranks. Além disso, o manifesto fornece um contrato para retomadas incompatíveis: mudança de world size é detectável, escritas parciais são detectáveis e o caminho de carregamento pode falhar ruidosamente em vez de usar dados obsoletos em silêncio.

## O conceito

```mermaid
flowchart TD
  S0[rank 0 state] --> W0[write rank0.bin.tmp]
  S1[rank 1 state] --> W1[write rank1.bin.tmp]
  S2[rank 2 state] --> W2[write rank2.bin.tmp]
  S3[rank 3 state] --> W3[write rank3.bin.tmp]
  W0 & W1 & W2 & W3 --> M[write manifest.json.tmp]
  M --> R[rename all .tmp to final names]
  R --> Done[checkpoint complete]
```

### Esquema do manifesto

```json
{
  "world_size": 4,
  "step": 1234,
  "wall_clock_seconds": 4521,
  "shards": [
    {"rank": 0, "path": "rank0.bin", "sha256": "...", "param_shard_offset": 0, "param_shard_numel": 65536},
    {"rank": 1, "path": "rank1.bin", "sha256": "...", "param_shard_offset": 65536, "param_shard_numel": 65536}
  ],
  "schema_version": 1
}
```

Três campos são estruturais. `world_size` faz uma retomada em um tamanho diferente falhar ruidosamente em vez de corromper em silêncio. `sha256` por fatia captura escritas parciais ou corrompidas. `param_shard_offset` e `param_shard_numel` por fatia permitem que o carregador reconstrua o tensor plano de parâmetros na posição correta.

### Escrita atômica

O padrão estabelecido: escreva cada fatia em `<nome>.tmp`, escreva o manifesto em `manifest.json.tmp`, faça `fsync` em cada um, renomeie as fatias e renomeie o manifesto por último. Um único `rename` POSIX dentro do mesmo sistema de arquivos é atômico: ou o novo arquivo está totalmente presente ou o antigo permanece. Um conjunto de renomeações não é uma transação, portanto a renomeação do manifesto é o ponto de confirmação (commit), e o carregador verifica cada fatia contra os hashes do manifesto. Escreva cada checkpoint em seu próprio diretório de passo; assim, uma queda antes da renomeação do manifesto deixa o checkpoint anterior como o ativo. Reutilizar um único diretório quebra essa garantia, porque as renomeações das fatias substituem as fatias antigas antes de o novo manifesto chegar. Sem escrita atômica, uma queda pode deixar uma fatia parcial com um manifesto presente apontando para ela, e o carregamento corrompe o estado do otimizador na retomada.

### Três modos de falha contra os quais o esquema deve se defender

| Falha | Sintoma | Defesa |
|-------|---------|--------|
| Mudança de world size | retomada em N=8 com manifesto de N=4 | divergência de `world_size` no manifesto, falhar ruidosamente |
| Divergência na contagem de fatias | retomada vê menos arquivos `rank*.bin` do que fatias no manifesto | enumerar fatias, verificar se todas existem |
| Escrita parcial | arquivo de fatia truncado no meio do flush | verificação de `sha256` no carregamento |

Cada defesa rejeita o carregamento ruim cedo; a alternativa é corrupção silenciosa que aparece 100 passos depois quando a perda vira NaN.

### Por que arquivos por rank, não um único arquivo grande

Escrita concorrente em um arquivo via `O_APPEND` funciona no POSIX para escritas alinhadas a bytes, mas na prática os deslocamentos dentro de uma fatia abrangem regiões de vários MB e o travamento (locking) domina. Arquivos por rank não têm contenção e se beneficiam de striping quando o sistema de arquivos subjacente é paralelo (Lustre, GPFS). Pilhas de produção (DeepSpeed, FSDP, NeMo) usam todas arquivos por rank por esse motivo.

```figure
ci-sharded-checkpoint
```

## Construa na prática

`code/main.py` implementa:

- Dataclass `ShardManifest` com o esquema acima mais `to_json`/`from_json`.
- `save_sharded(state_dict_per_rank, dir, step)` que grava o estado binário de cada rank em seu próprio arquivo usando o padrão atômico temp-depois-rename, e então grava o manifesto.
- `load_sharded(dir, expected_world_size)` que lê o manifesto, verifica o sha256 de cada fatia e retorna os dicionários de estado por rank.
- Um teste de ida e volta (round-trip): constrói estado por rank, salva, carrega e afirma igualdade byte a byte.

Execute:

```bash
python3 code/main.py
```

Saída: 4 arquivos de fatia mais o manifesto gravados e depois recarregados com verificação byte a byte.

## Padrões de produção no mundo real

Três padrões endurecem o checkpoint o suficiente para ir a produção.

**Escrita assíncrona.** Pilhas de produção disparam a escrita do checkpoint em uma thread ou processo separado para que o treinamento continue. A barreira fica no próximo checkpoint: não inicie o próximo salvamento até que o anterior esteja completo. A flag `async_io` do DeepSpeed faz exatamente isso. A lição mantém a escrita síncrona para que os passos fiquem visíveis.

**Disco local rápido primeiro, depois upload assíncrono.** Escreva para o NVMe local (rápido) e depois faça upload assíncrono para S3 ou GCS. O padrão em duas camadas mantém o checkpoint dentro do cluster rápido para retomada, enquanto envia uma cópia durável para fora do cluster para arquivamento. O manifesto carrega o caminho local; um manifesto de upload carrega o caminho remoto.

**Rotação importa.** Execuções em produção mantêm os últimos K checkpoints (tipicamente 3-5) e rotacionam o mais antigo. Sem rotação, o disco enche no meio da execução e o próximo checkpoint falha. Com rotação, o próximo salvamento apaga o mais antigo primeiro, liberando o orçamento de disco.

## Use na prática

Padrões de produção:

- **Checkpointing do DeepSpeed.** `deepspeed.save_checkpoint(tag=step)` grava arquivos por rank e um arquivo `latest` apontando para a tag ativa.
- **Checkpointing do PyTorch FSDP.** `torch.distributed.checkpoint` salva estado particionado com um `Planner` que decide o layout por rank.
- **NeMo.** Envolve DeepSpeed e FSDP com uma API uniforme `save_to_checkpoint` que adiciona metadados.

## Entregue

A lição 81 salva um checkpoint particionado da execução ponta a ponta de DDP+ZeRO e o recarrega no mesmo world size para provar que o contrato de retomada se mantém.

## Exercícios

1. Adicione escrita assíncrona: dispare o salvamento em uma thread e deixe o treinamento continuar. Bloqueie o próximo salvamento até que o anterior termine.
2. Adicione uma rotação `last_5_steps`: mantenha os 5 checkpoints mais recentes, apague o mais antigo antes de salvar um novo.
3. Adicione um caminho rápido de verificação apenas por CRC para o recarregamento no loop interno (a rotação promove um checkpoint para ser o novo ativo sem sha256 completo).
4. Adicione um carregamento entre world sizes diferentes: rebalanceamento de fatias de N=4 para N=8 lendo o manifesto, concatenando e reparticionando.
5. Adicione um upload para um S3 simulado (um segundo diretório) e escreva o manifesto de upload. Defenda a política de armazenamento em duas camadas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Checkpoint particionado | "Salvar por rank" | Cada rank escreve seu próprio arquivo de fatia em paralelo |
| Manifesto | "Índice" | Arquivo JSON registrando caminhos das fatias, deslocamentos e sha256 |
| Escrita atômica | "tmp depois rename" | Escrever em `.tmp` e depois `rename` POSIX para que uma queda deixe o arquivo anterior ativo |
| Escrita parcial | "Fatia truncada" | Uma queda durante a escrita produz uma fatia corrompida; `sha256` captura isso |
| Rotação | "Manter últimos K" | Apagar o checkpoint mais antigo antes de escrever um novo para limitar uso de disco |

## Leitura complementar

- [Checkpointing no DeepSpeed](https://deepspeed.readthedocs.io/en/latest/model-checkpointing.html)
- [PyTorch torch.distributed.checkpoint](https://pytorch.org/docs/stable/distributed.checkpoint.html)
- [Atomicidade do rename POSIX](https://pubs.opengroup.org/onlinepubs/9699919799/functions/rename.html)
- Fase 19 Lição 78 - o estado do ZeRO que este checkpoint foi moldado para salvar
- Fase 19 Lição 81 - a demonstração ponta a ponta faz ida e volta no estado salvo
