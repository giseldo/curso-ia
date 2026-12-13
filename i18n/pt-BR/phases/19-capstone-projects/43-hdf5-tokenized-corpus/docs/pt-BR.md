# Corpus Tokenizado em HDF5

> O corpus baixado precisa pousar em um layout do qual o treinador possa fazer streaming na velocidade da rede/disco. JSONL em disco não sobrevive a 16 workers de dataloader. HDF5 com um dataset de inteiros redimensionável e em chunks sobrevive. Esta lição constrói tokenização em streaming para um dataset HDF5 redimensionável, escrita particionada (sharded) em múltiplos arquivos, leituras em chunks no momento do treinamento e um dataloader de janela deslizante que produz sequências de comprimento fixo com o empacotamento correto.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Fazer streaming de documentos para um dataset de inteiros HDF5 redimensionável com chunking determinístico.
- Particionar (shard) a escrita em múltiplos arquivos HDF5 para que falhas sejam limitadas e o paralelismo seja possível.
- Ler tokens de volta através do layout em chunks apoiado pelo page-cache do HDF5 para que o dataloader copie para buffers de batch apenas na hora do batch.
- Implementar um dataloader de janela deslizante que emite sequências de treinamento de comprimento fixo com regras explícitas de empacotamento.

## O problema

Uma execução moderna de treinamento de modelo de linguagem lê tokens a centenas de milhares de amostras por segundo através de dezenas de workers. JSONL em disco morre na primeira falta de página em cache frio (cold-cache page fault): o parser JSON é lento, as fronteiras de documentos não são endereçáveis e ir até a "amostra 4.217.884" exige varrer o arquivo. Mesmo o Parquet, que comprime bem, é uma escolha ruim porque o treinador não quer colunas; ele quer um fluxo plano de tokens com acesso aleatório $O(1)$.

O HDF5 se encaixa porque oferece um dataset em chunks, redimensionável e apenas de inteiros cujos chunks são amigáveis ao page cache na hora da leitura. O treinador pede uma fatia `tokens[3_200_000 : 3_208_192]` e o HDF5 copia o hyperslab solicitado do page cache para um array NumPy recém-alocado. O custo é um manipulador de arquivo aberto e uma pegada de page cache do tamanho do chunk por worker, o que é desprezível comparado ao custo de decodificar JSONL.

O problema de construção é tornar o lado da escrita honesto. Datasets redimensionáveis são fáceis de usar errado: grave um documento por vez e o arquivo HDF5 fica fragmentado a ponto de ser inutilizável. Grave todos os documentos em um único redimensionamento e a morte do processo perde o shard inteiro. A disciplina certa é acumular em buffer e depois estender (buffer-then-extend), com um tamanho de buffer que corresponda ao tamanho do chunk, e uma escrita particionada que divide a carga de trabalho entre arquivos para que uma queda perca no máximo um shard.

## O conceito

```mermaid
flowchart TD
  JSONL[JSONL documents] --> Tokenize[Tokenize incrementally]
  Tokenize --> Buffer[Append to in-memory buffer]
  Buffer --> Flush{buffer >= chunk?}
  Flush -- no --> Tokenize
  Flush -- yes --> Resize[Resize HDF5 dataset]
  Resize --> Write[Write buffer to new range]
  Write --> Buffer
  Buffer --> Close[Final flush + close]
  Close --> ShardDone[Shard file finalized]
  ShardDone --> MMapRead[Chunked read]
  MMapRead --> Window[Sliding-window dataloader]
  Window --> Train[Train batch]
```

### HDF5 redimensionável feito do jeito certo

O dataset de tokens é criado com `maxshape=(None,)` e um `chunks=(chunk_size,)` fixo. A escrita prossegue acumulando tokens em um array NumPy de comprimento `chunk_size`. Quando o buffer enche, o dataset é redimensionado em exatamente `chunk_size` e o buffer é gravado no novo intervalo. No final do shard, o buffer residual é gravado em um intervalo parcial final. Toda escrita é contígua e alinhada ao chunk, exceto a última, a qual o leitor é instruído a truncar no `token_count` registrado nos atributos HDF5 do shard.

### Escrita particionada (Sharded write)

Um único arquivo HDF5 é um ponto único de falha. O pipeline escreve shards em paralelo: cada shard de entrada da Fase 19 lição 42 produz um shard HDF5 de saída. Um índice `shards.json` registra, por shard, o caminho do arquivo, a contagem de tokens, a contagem de documentos e um sha256 sobre os tokens. O treinador lê `shards.json` para calcular offsets globais e validar o corpus.

### Leitura em chunks

No momento do treinamento, cada worker abre sua parcela de arquivos HDF5 no modo `swmr=True` e pede `tokens[start:stop]`. O layout em chunks do HDF5 torna isso uma leitura barata uma vez que o chunk esteja quente: o h5py não mapeia o arquivo em memória (mmap), ele lê chunks inteiros através do cache de chunks do HDF5 e do page cache do SO, e então copia o hyperslab solicitado para fora. O worker nunca materializa o arquivo inteiro: a fatia é copiada para o buffer de batch do dataloader, que o dataloader então copia para um tensor de treinamento em memória fixada (pinned-memory) na hora do batch. O caminho quente tem uma syscall por transição de chunk; todo o resto é acesso à RAM.

### Dataloader de janela deslizante

O dataloader é o único estágio que conhece o comprimento da sequência de treinamento. Ele escolhe um índice inicial aleatório no fluxo global de tokens, lê `window_size + 1` tokens e retorna `(input, target) = (tokens[:-1], tokens[1:])`. Fronteiras de documento não são impostas: uma janela pode atravessar dois documentos, com um `boundary_token_id` explícito entre eles para que o modelo aprenda a usar o separador. Essa é a regra padrão de empacotamento; é também a regra que um iniciante esquece, terminando com um corpus que tem 8 por cento de tokens de fronteira de treinamento e 92 por cento de texto natural.

```figure
cc-hdf5-corpus
```

## Construa na prática

`code/main.py` implementa:

- `Tokenizer` - um tokenizer determinístico em nível de byte bom o suficiente para a demonstração. A interface é `encode(text) -> list[int]` e `vocab_size`.
- `HDF5ShardWriter` - abre um dataset de inteiros redimensionável, acumula tokens até o tamanho do chunk, redimensiona e grava em passos de tamanho fixo, registra `token_count` e `sha256` como atributos HDF5 ao fechar.
- `ShardedTokenizationPipeline` - itera documentos de entrada, roteia-os para um escritor e emite um índice `shards.json`.
- `MmapTokenStore` - abre arquivos de shard para leituras em chunks (o nome é uma conveniência; h5py lê chunks, não faz mmap do arquivo), calcula offsets globais e expõe uma única API `get_slice(start, stop)`.
- `SlidingWindowDataloader` - escolhe janelas aleatórias do fluxo global e gera arrays NumPy `(input_ids, target_ids)`.

Uma demonstração no final do arquivo constrói um pequeno corpus em memória, tokeniza em dois shards, abre-os para leituras em chunks, executa o dataloader por 10 batches e imprime o formato por batch e um checksum.

Execute:

```bash
python3 code/main.py
```

O script sai com código zero e imprime checksums dos batches.

## Padrões de produção

Quatro padrões escalam esta lição para uma execução de treinamento real.

**Tamanho do chunk igual à leitura típica.** O treinador lê `window_size + 1` tokens por amostra. Defina o chunk do HDF5 como um múltiplo de `window_size` e as leituras ficam alinhadas ao page cache. Chunks desalinhados reduzem o throughput pela metade porque cada amostra toca dois chunks.

**Contagem de tokens nos atributos, não no dataset.** A fatia final do dataset pode estar parcialmente preenchida porque o tamanho do chunk não divide a fronteira do documento. Armazene o `token_count` real como um atributo HDF5 no dataset e faça o leitor truncar nesse valor. Sem isso, o leitor avança além do final para tokens preenchidos com zero e o modelo aprende a prever zero.

**sha256 particionado com verificação paralela.** Cada shard tem seu próprio sha256 sobre os bytes de tokens. O treinador pode verificar todos os shards em paralelo antes que o treinamento comece. Um sha256 errado falha a execução cedo, não na época três depois de dezesseis horas.

**`swmr=True` em ambos os lados, com `libver="latest"` no escritor.** O modo Single-Writer-Multiple-Reader exige que o escritor abra com `libver="latest"`, crie cada dataset antecipadamente e então defina `file.swmr_mode = True`. Depois disso, o escritor deve chamar `dataset.flush()` após cada redimensionamento para que os workers leitores (abertos com `swmr=True`) vejam dados consistentes. Pular `libver="latest"` ou habilitar SWMR após mudanças estruturais é uma fonte comum de falhas de "arquivo bloqueado" ("file is locked").

## Use na prática

Padrões de produção:

- **Um HDF5 por shard de origem.** O downloader (lição 42) emite um shard por URL; a tokenização (esta lição) emite um HDF5 por shard de origem. O mapeamento 1:1 torna a retomada e a recuperação de falhas parciais triviais.
- **Id do token de fronteira.** O token de fronteira faz parte do vocabulário do tokenizer e é o único token que o dataloader injeta. A perda de treinamento mascara o token de fronteira se o modelo deve ignorá-lo; caso contrário, ele aprende a usá-lo como separador de sequência.
- **`shards.json` como fonte da verdade.** Adicionar um novo shard significa gravar o HDF5, calcular seu sha256 e anexar uma entrada. O treinador lê o arquivo uma vez na inicialização e nunca toca a listagem do diretório.

## Entregue

`outputs/skill-hdf5-tokenized-corpus.md`, em um projeto real, descreveria qual tokenizer alimenta o pipeline, qual tamanho de chunk corresponde à janela do treinador, onde `shards.json` vive no controle de versão e como os workers do dataloader são distribuídos entre arquivos. Esta lição entrega o motor.

## Exercícios

1. Adicione uma flag `--compression gzip` ao escritor HDF5 e meça o custo de throughput no corpus de demonstração. Defenda o padrão escolhido.
2. Adicione uma semente determinística ao dataloader de janela deslizante e verifique se duas execuções com a mesma semente produzem batches idênticos.
3. Adicione um modo `--validate` que leia cada shard, recalcule o sha256 sobre seus tokens e compare com `shards.json`. O CI deve executar isso antes que o treinamento comece.
4. Compare o throughput do dataloader com tamanhos de chunk iguais, metade e o dobro do tamanho da janela. Relate o efeito de page cache.
5. Adicione uma flag `--max-document-tokens` que trunque documentos muito longos no momento da escrita. Defenda o trade-off contra decidir no momento da leitura.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Dataset redimensionável (Resizable dataset) | "Apenas anexar" | Um dataset HDF5 com `maxshape=(None,)` que cresce via chamadas `resize` em passos do tamanho do chunk |
| Layout em chunks (Chunked layout) | "Como o HDF5 armazena" | Blocos em disco de tamanho fixo que o HDF5 lê e armazena em cache como uma unidade, para que o dataloader possa ler um intervalo contíguo de forma barata |
| Modo `swmr` | "Leitura durante escrita" | Modo Single-Writer-Multiple-Reader que permite aos workers do dataloader compartilhar o arquivo com segurança |
| Índice de shards (Shard index) | "shards.json" | O índice durável de todos os shards de tokens com offsets e hashes de conteúdo |
| Janela deslizante (Sliding window) | "Amostra de treinamento" | Uma fatia de comprimento fixo do fluxo global de tokens que o treinador pareia com seu alvo deslocado em um |

## Leitura adicional

- [Documentação de chunking do HDF5](https://support.hdfgroup.org/documentation/hdf5/latest/hdf5_chunking.html) - o layout de dataset em chunks e redimensionável que esta lição usa
- [Guia do usuário h5py](https://docs.h5py.org/en/stable/) - bindings Python para HDF5
- [Armazenamento em chunks no h5py](https://docs.h5py.org/en/stable/high/dataset.html#chunked-storage) - como o h5py lê datasets em chunks e dimensiona o cache de chunks
- Fase 19 · 42 - o downloader cuja saída esta lição tokeniza
- Fase 19 · 44 - o agendamento cosseno que consome este dataloader
- Fase 19 · 45 - o loop AMP que envolve o passo de treinamento
