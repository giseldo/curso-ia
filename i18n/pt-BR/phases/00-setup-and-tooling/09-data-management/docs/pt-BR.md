# Gerenciamento de Dados

> Dados são o combustível. A forma como você os gerencia determina o quão rápido você vai.

**Tipo:** Construção
**Linguagem:** Python
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Carregar, fazer streaming e armazenar em cache conjuntos de dados usando a biblioteca `datasets` da Hugging Face
- Converter entre os formatos CSV, JSON, Parquet e Arrow e explicar suas vantagens e desvantagens
- Criar divisões reproduzíveis de treino/validação/teste com sementes aleatórias fixas
- Gerenciar arquivos grandes de modelos e conjuntos de dados usando `.gitignore`, Git LFS ou DVC

## O problema

Todo projeto de IA começa com dados. Você precisa encontrar conjuntos de dados, baixá-los, converter entre formatos, dividi-los para treinamento e avaliação e versioná-los para que os experimentos sejam reproduzíveis. Fazer isso manualmente toda vez é lento e propenso a erros. Você precisa de um fluxo de trabalho repetível.

## O conceito

```mermaid
graph TD
    A["Hugging Face Hub"] --> B["biblioteca datasets"]
    B --> C["Carregar / Streaming"]
    C --> D["Cache Local<br/>~/.cache/huggingface/"]
    B --> E["Conversão de Formato<br/>CSV, JSON, Parquet, Arrow"]
    E --> F["Divisões de Dados<br/>train / val / test"]
    F --> G["Seu Pipeline de Treinamento"]
```

A biblioteca `datasets` da Hugging Face é o padrão para carregar dados em trabalhos de IA. Ela cuida de download, cache, conversão de formato e streaming de forma nativa.

```figure
s0-data-pipeline
```

## Construa na prática

### Passo 1: Instale a biblioteca datasets

```bash
pip install datasets huggingface_hub
```

### Passo 2: Carregue um conjunto de dados

```python
from datasets import load_dataset

dataset = load_dataset("stanfordnlp/imdb")
print(dataset)
print(dataset["train"][0])
```

Isso baixa o conjunto de dados de avaliações de filmes IMDB. Após o primeiro download, ele carrega do cache em `~/.cache/huggingface/datasets/`.

### Passo 3: Faça streaming de conjuntos de dados grandes

Alguns conjuntos de dados são grandes demais para caber no disco. O streaming carrega linha por linha sem baixar o conjunto inteiro.

```python
dataset = load_dataset("wikimedia/wikipedia", "20231101.en", split="train", streaming=True)

for i, example in enumerate(dataset):
    print(example["title"])
    if i >= 4:
        break
```

O streaming devolve um `IterableDataset`. Você processa as linhas conforme elas chegam. O uso de memória permanece constante independentemente do tamanho do conjunto de dados.

### Passo 4: Formatos de conjuntos de dados

A biblioteca `datasets` usa Apache Arrow por baixo dos panos. Você pode converter para outros formatos dependendo do que o seu pipeline precisa.

```python
dataset = load_dataset("stanfordnlp/imdb", split="train")

dataset.to_csv("imdb_train.csv")
dataset.to_json("imdb_train.json")
dataset.to_parquet("imdb_train.parquet")
```

Comparação de formatos:

| Formato | Tamanho | Velocidade de leitura | Ideal para |
|---------|---------|-----------------------|------------|
| CSV | Grande | Lenta | Legibilidade humana, planilhas |
| JSON | Grande | Lenta | APIs, dados aninhados |
| Parquet | Pequeno | Rápida | Análises, consultas colunares |
| Arrow | Pequeno | Mais rápida | Processamento em memória (o que `datasets` usa internamente) |

Para trabalho com IA, Parquet é o melhor formato de armazenamento. Arrow é com o que você trabalha em memória. CSV e JSON servem para intercâmbio.

### Passo 5: Divisões de dados (*Data splits*)

Todo projeto de ML precisa de três divisões:

- **Treino (*Train*)**: O modelo aprende a partir disso (tipicamente 80%)
- **Validação (*Validation*)**: Você verifica o progresso durante o treinamento (tipicamente 10%)
- **Teste (*Test*)**: Avaliação final após o término do treinamento (tipicamente 10%)

Alguns conjuntos de dados já vêm divididos. Quando não vêm, divida você mesmo:

```python
dataset = load_dataset("stanfordnlp/imdb", split="train")

split = dataset.train_test_split(test_size=0.2, seed=42)
train_val = split["train"].train_test_split(test_size=0.125, seed=42)

train_ds = train_val["train"]
val_ds = train_val["test"]
test_ds = split["test"]

print(f"Train: {len(train_ds)}, Val: {len(val_ds)}, Test: {len(test_ds)}")
```

Sempre defina uma semente (*seed*) para reprodutibilidade. A mesma seed produz exatamente a mesma divisão todas as vezes.

### Passo 6: Baixe e armazene modelos em cache

Modelos são arquivos grandes. A biblioteca `huggingface_hub` cuida do download e do cache.

```python
from huggingface_hub import hf_hub_download, snapshot_download

model_path = hf_hub_download(
    repo_id="sentence-transformers/all-MiniLM-L6-v2",
    filename="config.json"
)
print(f"Cached at: {model_path}")

model_dir = snapshot_download("sentence-transformers/all-MiniLM-L6-v2")
print(f"Full model at: {model_dir}")
```

Os modelos ficam em cache em `~/.cache/huggingface/hub/`. Uma vez baixados, carregam instantaneamente nas execuções seguintes.

### Passo 7: Lide com arquivos grandes

Pesos de modelos e conjuntos de dados grandes não devem ir para o git. Três opções:

**Opção A: .gitignore (mais simples)**

```text
*.bin
*.safetensors
*.pt
*.onnx
data/*.parquet
data/*.csv
models/
```

**Opção B: Git LFS (rastrear arquivos grandes no git)**

```bash
git lfs install
git lfs track "*.bin"
git lfs track "*.safetensors"
git add .gitattributes
```

O Git LFS armazena ponteiros no seu repositório e os arquivos reais em um servidor separado. O GitHub oferece 1 GB gratuito.

**Opção C: DVC (controle de versão de dados)**

```bash
pip install dvc
dvc init
dvc add data/training_set.parquet
git add data/training_set.parquet.dvc data/.gitignore
git commit -m "Track training data with DVC"
```

O DVC cria pequenos arquivos `.dvc` que apontam para seus dados. Os dados em si ficam no S3, GCS ou outro backend de armazenamento remoto.

| Abordagem | Complexidade | Ideal para |
|-----------|--------------|------------|
| .gitignore | Baixa | Projetos pessoais, dados baixados que você pode buscar novamente |
| Git LFS | Média | Equipes compartilhando pesos de modelos via git |
| DVC | Alta | Experimentos reproduzíveis, grandes conjuntos de dados, equipes |

Para este curso, `.gitignore` é suficiente. Use DVC quando precisar reproduzir experimentos exatos entre máquinas.

### Passo 8: Padrões de armazenamento

**Armazenamento local** funciona para conjuntos de dados abaixo de ~10 GB. O cache da HF cuida disso automaticamente.

**Armazenamento na nuvem** é para qualquer coisa maior ou compartilhada entre máquinas:

```python
import os

local_path = os.path.expanduser("~/.cache/huggingface/datasets/")

# s3_path = "s3://my-bucket/datasets/"
# gcs_path = "gs://my-bucket/datasets/"
```

O DVC integra-se diretamente com S3 e GCS:

```bash
dvc remote add -d myremote s3://my-bucket/dvc-store
dvc push
```

Para este curso, o armazenamento local é suficiente. O armazenamento na nuvem passa a ser relevante quando você faz fine-tuning em instâncias remotas com GPU.

## Conjuntos de dados usados neste curso

| Conjunto de dados | Lições | Tamanho | O que ensina |
|-------------------|--------|---------|--------------|
| IMDB | Tokenização, classificação | 84 MB | Fundamentos de classificação de texto |
| WikiText | Modelagem de linguagem | 181 MB | Predição do próximo token |
| SQuAD | Sistemas de QA | 35 MB | Resposta a perguntas, trechos (*spans*) |
| Common Crawl (subconjunto) | Embeddings | Varia | Processamento de texto em larga escala |
| MNIST | Fundamentos de visão | 21 MB | Fundamentos de classificação de imagens |
| COCO (subconjunto) | Multimodal | Varia | Pares imagem-texto |

Você não precisa baixar todos eles agora. Cada lição especifica o que precisa.

## Use na prática

Execute o script utilitário para verificar se tudo funciona:

```bash
python code/data_utils.py
```

Ele baixa um pequeno conjunto de dados, converte, divide e imprime um resumo.

## Entregue

Esta lição produz:
- `code/data_utils.py` - utilitário reutilizável de carregamento e cache de dados
- `outputs/prompt-data-helper.md` - prompt para encontrar o conjunto de dados certo para uma tarefa

## Exercícios

1. Carregue o conjunto de dados `glue` com a configuração `mrpc` e inspecione os 5 primeiros exemplos
2. Faça streaming do conjunto de dados `c4` e conte quantos exemplos você consegue processar em 10 segundos
3. Converta um conjunto de dados para Parquet e compare o tamanho do arquivo com o CSV
4. Crie uma divisão 70/15/15 de treino/validação/teste com uma seed fixa e verifique os tamanhos

### Dicas

**Exercício 1.** Chame `load_and_inspect("glue", "mrpc")` de `code/data_utils.py`, ou `load_dataset("glue", "mrpc")` diretamente, e imprima `ds["train"][:5]`. Cada exemplo deve ter os campos `sentence1`, `sentence2` e `label`.

**Exercício 2.** Carregue o conjunto de dados com `streaming=True`, como `stream_dataset` faz, e leia exemplos em um loop que para quando `time.time()` ultrapassar o tempo inicial mais 10 segundos. Imprima a contagem; execute duas vezes, porque a primeira execução inclui a inicialização da conexão.

**Exercício 3.** Salve o mesmo conjunto de dados com `to_csv` e `to_parquet`, como `convert_format` faz, e compare os tamanhos com `ls -lh` ou `os.path.getsize`. Carregue o arquivo Parquet de volta com `load_from_parquet` e verifique se a contagem de linhas não mudou.

**Exercício 4.** Use `train_test_split` duas vezes com uma `seed` fixa: primeiro separe 30 por cento, depois divida esses 30 por cento ao meio. Os três comprimentos devem somar o comprimento original, e uma segunda execução com a mesma seed deve gerar a mesma primeira linha em cada divisão.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Divisão de dados (*Dataset split*) | "Dados de treino" | Um subconjunto nomeado (train/val/test) usado em diferentes estágios do ciclo de vida de ML |
| Streaming | "Carregar sob demanda" | Processar dados linha por linha de uma fonte remota sem baixar o conjunto de dados inteiro |
| Parquet | "CSV compactado" | Um formato de arquivo colunar otimizado para consultas analíticas e eficiência de armazenamento |
| Arrow | "Dataframe rápido" | Um formato colunar em memória usado internamente pela biblioteca datasets para leituras *zero-copy* |
| Git LFS | "Git para arquivos grandes" | Uma extensão que armazena arquivos grandes fora do repositório git mantendo ponteiros no controle de versão |
| DVC | "Git para dados" | Um sistema de controle de versão para conjuntos de dados e modelos que se integra ao armazenamento em nuvem |
| Cache | "Já baixado" | Uma cópia local de dados buscados anteriormente, armazenada em `~/.cache/huggingface/` por padrão |
