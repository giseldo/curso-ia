# Downloader de Corpus Grande

> Treinar um modelo de linguagem começa muito antes do primeiro forward pass. O corpus precisa chegar ao disco, descomprimido, deduplicado e endereçável, com a estratégia de retomada já resolvida antes que a rede caia aos 4 por cento. Esta lição constrói um downloader em streaming que baixa shards comprimidos, descomprime em tempo real com Zstandard, gera impressões digitais (fingerprints) de quase-duplicatas via MinHash mais locality-sensitive hashing (LSH) e grava um manifesto de shards no qual o restante do pipeline pode confiar.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Fazer streaming de shards remotos com `urllib` e descomprimir com `zstandard` sem carregar o arquivo inteiro na memória.
- Retomar downloads parciais emitindo requisições HTTP `Range` a partir de um offset de bytes verificado.
- Construir uma assinatura MinHash por documento e agrupá-la com LSH para que quase-duplicatas colidam.
- Emitir um manifesto de shards com hash de conteúdo, tamanho em bytes, contagem de documentos e veredito de deduplicação.

## O problema

Na primeira vez que você treina em um corpus de 200 GB, a rede cai em 41% e o script encerra com uma exceção do `urllib`. Na segunda vez, cai em 78%. Em 99%, você já reescreveu o loop três vezes. As duas falhas para as quais você precisa projetar desde o minuto um são a retomada de download parcial e a remoção de documentos duplicados. Ambas têm soluções bem conhecidas; ambas são rotineiramente ignoradas porque o pipeline começa como uma chamada de uma linha para `requests.get` que cresceu demais.

Retomada é um problema de HTTP. O servidor precisa honrar `Range`, o cliente precisa rastrear o offset verificado contra um registro em disco e o offset verificado precisa sobreviver à morte do processo. Se o offset e o arquivo divergirem por um único byte, o download retomado grava lixo e o corpus é corrompido de uma forma que só aparece durante a tokenização.

Deduplicação é um problema de assinatura. A deduplicação por hash exato deixa passar quase-duplicatas: o mesmo artigo da Wikipédia aparece com três rodapés padrão diferentes, o mesmo arquivo de código com um cabeçalho de licença diferente, o mesmo post de blog com um parâmetro de rastreamento em cada link. MinHash mais LSH captura esses casos a um custo sublinear. O custo é uma assinatura por documento e uma consulta de bucket por assinatura.

## O conceito

```mermaid
flowchart TD
  Source[Remote shard URLs] --> Plan[Plan manifest entries]
  Plan --> Download[Streaming GET with Range]
  Download --> Verify[Hash partial bytes]
  Verify -->|mismatch| Resume[Issue Range request]
  Verify -->|match| Decompress[Stream through zstd]
  Decompress --> Iterate[Iterate JSONL documents]
  Iterate --> Sig[MinHash signature]
  Sig --> Bucket[LSH bucket lookup]
  Bucket -->|new| Keep[Append to shard]
  Bucket -->|near-duplicate| Drop[Drop with verdict]
  Keep --> Manifest[Update manifest entry]
  Drop --> Manifest
  Manifest --> Done[Shard manifest emitted]
```

### Streaming com `urllib`

A função `urllib.request.urlopen` da biblioteca padrão retorna um objeto semelhante a arquivo (file-like). Envolva-o em um `zstandard.ZstdDecompressor().stream_reader` e os bytes fluem da rede através do descompressor para o iterador de documentos sem nunca materializar o shard comprimido ou o shard descomprimido na memória. O único custo de memória é o buffer de linha, a assinatura MinHash para o documento atual e o índice LSH.

### Retomada com `Range`

O downloader grava dois arquivos por shard: o próprio shard e um checkpoint `.partial.json`. O checkpoint registra `verified_bytes`, `expected_size`, `sha256_prefix` (calculado sobre os primeiros `verified_bytes` bytes) e a URL de origem. Na inicialização, o downloader lê o checkpoint, recalcula `sha256_prefix` sobre os bytes em disco e só retoma se o hash recalculado corresponder. Se o hash estiver errado, o arquivo parcial é descartado e o download recomeça do byte zero. A corrupção silenciosa é impossível porque os bytes verificados são checados, não assumidos.

### MinHash mais LSH

O MinHash estima a similaridade de Jaccard de dois conjuntos em espaço fixo. Para um documento, o conjunto são os shingles (n-gramas sobrepostos) do seu texto. A assinatura são `k` valores mínimos de hash, um por função de hash independente. Dois documentos com similaridade de Jaccard `s` têm probabilidade `s` de concordar em qualquer componente único da assinatura.

O LSH então agrupa os `k` componentes em `b` bandas de `r` linhas cada, onde `k = b * r`. Dois documentos colidem em pelo menos uma banda com probabilidade `1 - (1 - s^r)^b`, que é um limiar acentuado em torno do valor de `s` para o qual você ajusta `(b, r)`. O limiar típico para deduplicação de corpus é `s = 0.8`, que a literatura de pesquisa de LSH alcança com `k = 128`, `b = 32`, `r = 4`.

### Manifesto de shard como contrato

A única saída durável do downloader é o manifesto. O manifesto guarda, por shard, a URL, a contagem de bytes descomprimidos, a contagem de documentos, a contagem de documentos únicos após a deduplicação e o sha256 do arquivo de shard final. A tokenização posterior lê o manifesto, não a listagem do diretório. Se um shard estiver faltando ou seu sha256 estiver errado, o manifesto diz ao próximo estágio para se recusar a iniciar. O manifesto é a fronteira decisiva entre "os dados foram baixados" e "os dados foram baixados e são verificáveis".

```figure
cap-corpus-downloader
```

## Construa na prática

`code/main.py` implementa:

- `ShardPlanner` - lê uma lista de URLs de shards e produz entradas de manifesto planejadas.
- `StreamingDownloader` - abre um stream `urllib` com `Range` opcional, grava em um arquivo temporário, atualiza o checkpoint `.partial.json` a cada chunk e verifica o prefixo sha256 na retomada.
- `ZstdDocIterator` - envolve o stream semelhante a arquivo em `zstandard.ZstdDecompressor` e gera um documento por linha.
- `MinHasher` - produz uma assinatura de `k` componentes para uma string usando uma família fixa de sementes de hash.
- `LSHIndex` - agrupa assinaturas em buckets por banda e reporta colisões.
- `Dedup` - combina hasher e índice para rotular cada documento como `keep` ou `near_duplicate` junto com o id do shard correspondente.
- `ManifestWriter` - coleta estatísticas por shard e grava `manifest.json`.

Uma demonstração no final do arquivo constrói um pequeno corpus sintético em disco, comprime-o com `zstandard`, baixa-o através de uma URL `file://`, deduplica e imprime o manifesto.

Execute:

```bash
python3 code/main.py
```

O script sai com código zero e imprime um resumo do manifesto.

## Padrões de produção

Quatro padrões escalam esta lição para corpora reais.

**Checkpoint antes da escrita.** O `.partial.json` deve receber `fsync` antes que os bytes sejam anexados ao shard. Caso contrário, uma queda de energia inverte a ordem: bytes do shard no disco, checkpoint sem eles, a próxima retomada acredita que tem menos bytes verificados do que tem e os bytes duplicados no sufixo corrompem o arquivo. Faça o checkpoint primeiro, depois escreva. Esta é a mesma disciplina de um write-ahead log.

**Índice LSH particionado (sharded).** Um único índice LSH sobre todo o corpus não cabe na RAM na escala de 200 GB. Particione o índice LSH pelo primeiro hash de banda, armazene as partições em disco e consulte apenas a partição em que uma nova assinatura cairia. O custo é uma leitura extra em disco por documento; o benefício é que o índice LSH deixa de ser um teto rígido de memória.

**Lápide (tombstone), não exclusão.** Duplicatas descartadas são registradas no manifesto com veredito `near_duplicate` e o id do shard do documento com o qual colidiram. Excluí-las perde o vínculo entre a duplicata e o documento mantido. Marcar como lápide preserva a trilha de auditoria e permite que uma passagem posterior mude de ideia sobre o limiar.

**sha256 por shard no manifesto, mais um sha256 do manifesto.** O próprio manifesto recebe um hash de conteúdo. Estágios posteriores verificam o hash do manifesto antes de confiar nas entradas por shard. Sem isso, o manifesto é a superfície de ataque silenciosa: um invasor que consiga editar um único arquivo pode corromper todo o pipeline.

## Use na prática

Padrões de produção:

- **Retomada em toda execução de CI.** Runners de CI são efêmeros. O downloader precisa assumir um disco limpo a cada execução e recuperar do cache ou remoto. `--cache-dir` é uma flag de primeira classe.
- **Deduplicação antes da tokenização.** Tokenização é cara. Executá-la duas vezes no mesmo documento é o dobro do custo para a mesma curva de perda. A deduplicação fica antes da tokenização, não depois.
- **Manifesto como portão de merge.** A execução de treinamento lê o sha256 do manifesto de um commit fixado. Uma nova versão do dataset exige um novo commit de manifesto. O vínculo entre código e dados é git, não folclore.

## Entregue

`outputs/skill-corpus-downloader.md`, em um projeto real, descreveria quais URLs alimentam o downloader, como o diretório de checkpoints é organizado, qual largura de shingle e tripla `(k, b, r)` a deduplicação usa e onde o manifesto vive no controle de versão. Esta lição entrega o motor.

## Exercícios

1. Adicione uma flag `--shingle-width` e meça como o veredito de deduplicação muda nas larguras 3, 5, 9. Defenda o padrão escolhido.
2. Adicione suporte a gzip ao lado de zstd inspecionando os magic bytes. O downloader não deve exigir que o chamador especifique o codec.
3. Adicione um modo `--resume-only` que se recuse a iniciar um download novo se nenhum checkpoint for encontrado. Útil em CI para evitar que uma execução baixe acidentalmente 200 GB novamente.
4. Mova o índice LSH para um arquivo shelf ou sqlite e meça o throughput versus a variante em memória.
5. Adicione uma verificação de sha256 do manifesto na inicialização. O downloader deve falhar de forma fechada (fail closed) se o manifesto em disco discordar do hash do manifesto em `manifest.lock`.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Shard | "Um arquivo" | Uma fatia autocontida do corpus com seu próprio sha256, usada como unidade de retomada e deduplicação |
| Assinatura MinHash | "Impressão digital" | Um esboço de `k` componentes de um conjunto, onde cada componente é o mínimo de um hash independente sobre o conjunto |
| Banda LSH | "Bucket" | Um grupo de `r` componentes da assinatura usado como uma única chave de bucket para detecção de colisão |
| Bytes verificados | "Offset de retomada" | Bytes em disco cujo prefixo sha256 corresponde ao checkpoint; o único offset seguro para retomar |
| Manifesto | "O índice" | O único registro durável do que o downloader produziu, incluindo hashes de conteúdo |

## Leitura adicional

- [RFC 7233](https://datatracker.ietf.org/doc/html/rfc7233) - requisições HTTP Range, o protocolo de retomada
- [Especificação do formato Zstandard](https://datatracker.ietf.org/doc/html/rfc8478) - formato de frame que torna a descompressão em streaming segura
- [MinHash](https://en.wikipedia.org/wiki/MinHash) - a família de assinaturas que esta lição usa
- [Locality-sensitive hashing](https://en.wikipedia.org/wiki/Locality-sensitive_hashing) - o esquema de bandas por trás do limiar de deduplicação
- Fase 19 · 43 - o corpus tokenizado em HDF5 que o downloader alimenta
- Fase 19 · 44 - o agendamento cosseno que treina no corpus
- Fase 19 · 45 - o loop AMP que consome o agendamento
