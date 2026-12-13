# Jupyter Notebooks

> Notebooks são a bancada de laboratório da engenharia de IA. Você prototipa aqui e depois leva o que funciona para produção.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~30 minutos

## Objetivos de aprendizagem

- Instalar e iniciar o JupyterLab, Jupyter Notebook ou VS Code com a extensão Jupyter
- Usar comandos mágicos (`%timeit`, `%%time`, `%matplotlib inline`) para medir tempo e visualizar inline
- Distinguir quando usar notebooks vs scripts e aplicar o fluxo "explore em notebooks, entregue em scripts"
- Identificar e evitar armadilhas comuns de notebooks: execução fora de ordem, estado oculto e vazamentos de memória

## O problema

Todo artigo de IA, tutorial e competição do Kaggle usa Jupyter notebooks. Eles permitem executar código em pedaços, ver saídas inline, misturar código com explicações e iterar rápido. Se você tentar aprender IA sem notebooks, estará fazendo lição de matemática sem papel de rascunho.

Mas notebooks têm armadilhas reais. As pessoas os usam para tudo, inclusive para coisas em que eles são péssimos. Saber quando usar um notebook e quando usar um script vai poupar você de pesadelos de depuração mais tarde.

## O conceito

Um notebook é uma lista de células. Cada célula é código ou texto.

```mermaid
graph TD
    A["**Célula Markdown**\n# Meu Experimento\nTestando taxa de aprendizado 0.01"] --> B["**Célula de Código** ► Executar\nmodel.fit(X, y, lr=0.01)\n---\nSaída: loss = 0.342"]
    B --> C["**Célula de Código** ► Executar\nplt.plot(losses)\n---\nSaída: gráfico inline"]
```

O kernel é um processo Python rodando em segundo plano. Quando você executa uma célula, ele envia o código ao kernel, que o executa e devolve o resultado. Todas as células compartilham o mesmo kernel, então variáveis persistem entre células.

```mermaid
graph LR
    A[Interface do Notebook] <--> B[Kernel\nProcesso Python]
    B --> C[Mantém variáveis em memória]
    B --> D[Executa células na ordem em que você clicar]
    B --> E[Morre quando você o reinicia]
```

Essa parte de "na ordem em que você clicar" é ao mesmo tempo o superpoder e a armadilha.

```figure
s0-cell-order
```

## Construa na prática

### Passo 1: Escolha sua interface

Três opções, um único formato:

| Interface | Instalação | Ideal para |
|-----------|------------|------------|
| JupyterLab | `pip install jupyterlab` depois `jupyter lab` | Experiência completa de IDE, várias abas, navegador de arquivos, terminal |
| Jupyter Notebook | `pip install notebook` depois `jupyter notebook` | Simples, leve, um notebook por vez |
| VS Code | Instale a extensão "Jupyter" | Já está no seu editor, integração com git, depuração |

Todos os três leem e escrevem o mesmo arquivo `.ipynb`. Escolha o que preferir. O JupyterLab é o mais comum em trabalhos de IA.

```bash
pip install jupyterlab
jupyter lab
```

### Passo 2: Atalhos de teclado que importam

Você opera em dois modos. Pressione `Escape` para o modo de comando (barra azul à esquerda) e `Enter` para o modo de edição (barra verde).

**Modo de comando (mais usados):**

| Tecla | Ação |
|-------|------|
| `Shift+Enter` | Executar célula, ir para a próxima |
| `A` | Inserir célula acima |
| `B` | Inserir célula abaixo |
| `DD` | Excluir célula |
| `M` | Converter para markdown |
| `Y` | Converter para código |
| `Z` | Desfazer operação de célula |
| `Ctrl+Shift+H` | Mostrar todos os atalhos |

**Modo de edição:**

| Tecla | Ação |
|-------|------|
| `Tab` | Autocompletar |
| `Shift+Tab` | Mostrar assinatura da função |
| `Ctrl+/` | Alternar comentário |

`Shift+Enter` é o que você vai usar mil vezes por dia. Aprenda esse primeiro.

### Passo 3: Tipos de célula

**Células de código** executam Python e mostram a saída:

```python
import numpy as np
data = np.random.randn(1000)
data.mean(), data.std()
```

Saída: `(0.0032, 0.9987)`

**Células Markdown** renderizam texto formatado. Use-as para documentar o que você está fazendo e por quê. Suportam títulos, negrito, itálico, matemática em LaTeX (`$E = mc^2$`), tabelas e imagens.

### Passo 4: Comandos mágicos (*magic commands*)

Estes não são Python. São comandos específicos do Jupyter que começam com `%` (mágica de linha) ou `%%` (mágica de célula).

**Meça o tempo do seu código:**

```python
%timeit np.random.randn(10000)
```

Saída: `45.2 us +/- 1.3 us per loop`

```python
%%time
model.fit(X_train, y_train, epochs=10)
```

Saída: `Wall time: 2.34 s`

`%timeit` executa o código várias vezes e calcula a média. `%%time` executa uma única vez. Use `%timeit` para microbenchmarks e `%%time` para execuções de treinamento.

**Habilite gráficos inline:**

```python
%matplotlib inline
```

Todo `plt.plot()` ou `plt.show()` agora é renderizado diretamente no notebook.

**Instale pacotes sem sair do notebook:**

```python
!pip install scikit-learn
```

O prefixo `!` executa qualquer comando de shell.

**Verifique variáveis de ambiente:**

```python
%env CUDA_VISIBLE_DEVICES
```

### Passo 5: Exiba saídas ricas inline

Notebooks exibem automaticamente a última expressão de uma célula. Mas você pode controlar isso:

```python
import pandas as pd

df = pd.DataFrame({
    "model": ["Linear", "Random Forest", "Neural Net"],
    "accuracy": [0.72, 0.89, 0.94],
    "training_time": [0.1, 2.3, 45.6]
})
df
```

Isso renderiza uma tabela HTML formatada, não um despejo de texto. O mesmo vale para gráficos:

```python
import matplotlib.pyplot as plt

plt.figure(figsize=(8, 4))
plt.plot([1, 2, 3, 4], [1, 4, 2, 3])
plt.title("Inline Plot")
plt.show()
```

O gráfico aparece logo abaixo da célula. É por isso que notebooks dominam o trabalho com IA. Você vê os dados, o gráfico e o código juntos.

Para imagens:

```python
from IPython.display import Image, display
display(Image(filename="architecture.png"))
```

### Passo 6: Google Colab

O Colab é um Jupyter notebook gratuito na nuvem. Ele oferece GPU, bibliotecas pré-instaladas e integração com o Google Drive. Nenhuma configuração necessária.

1. Acesse [colab.research.google.com](https://colab.research.google.com)
2. Envie qualquer arquivo `.ipynb` deste curso
3. Runtime > Change runtime type > T4 GPU (gratuito)

Diferenças do Colab em relação ao Jupyter local:
- Arquivos não persistem entre sessões (salve no Drive ou baixe)
- Pré-instalados: numpy, pandas, matplotlib, torch, tensorflow, sklearn
- `from google.colab import files` para enviar/baixar arquivos
- `from google.colab import drive; drive.mount('/content/drive')` para armazenamento persistente
- Sessões expiram após 90 minutos de inatividade (camada gratuita)

## Use na prática

### Notebooks vs Scripts: Quando usar cada um

| Use notebooks para | Use scripts para |
|--------------------|------------------|
| Explorar um conjunto de dados | Pipelines de treinamento |
| Prototipar um modelo | Utilitários reutilizáveis |
| Visualizar resultados | Qualquer coisa com `if __name__` |
| Explicar seu trabalho | Código que roda agendado |
| Experimentos rápidos | Código de produção |
| Exercícios do curso | Pacotes e bibliotecas |

A regra: **explore em notebooks, entregue em scripts**.

Um fluxo comum em IA:
1. Explore os dados em um notebook
2. Prototipe seu modelo no notebook
3. Quando funcionar, mova o código para arquivos `.py`
4. Importe esses arquivos `.py` de volta para o notebook para novos experimentos

### Armadilhas comuns

**Execução fora de ordem.** Você executa a célula 5, depois a célula 2, depois a célula 7. O notebook funciona na sua máquina, mas quebra quando alguém executa de cima para baixo. Solução: Kernel > Restart & Run All antes de compartilhar.

**Estado oculto.** Você apaga uma célula, mas a variável que ela criou continua na memória. O notebook parece limpo, mas depende de uma célula fantasma. Solução: Reinicie o kernel regularmente.

**Vazamentos de memória.** Carregar um conjunto de dados de 4 GB, treinar um modelo, carregar outro conjunto de dados. Nada é liberado. Solução: `del variable_name` e `gc.collect()`, ou reinicie o kernel.

## Entregue

Esta lição produz:
- `outputs/prompt-notebook-helper.md` para depurar problemas em notebooks

## Exercícios

1. Abra o JupyterLab, crie um notebook e use `%timeit` para comparar list comprehension vs numpy na criação de um array de 100.000 números aleatórios
2. Crie um notebook com células markdown e de código que carregue um CSV, exiba um dataframe e plote um gráfico. Depois execute Kernel > Restart & Run All para verificar se funciona de cima para baixo
3. Pegue o código de `code/notebook_tips.py`, cole em um notebook do Colab e execute com uma GPU gratuita

### Dicas

**Exercício 1.** Inicie o JupyterLab com `jupyter lab` e coloque cada versão em sua própria célula começando com `%timeit`. Use o mesmo tamanho de 100.000 nas duas células para que os dois tempos meçam o mesmo trabalho.

**Exercício 2.** Use `pd.read_csv` para os dados, mostre o dataframe como a última linha de uma célula e plote com `df.plot()` ou matplotlib. Após Kernel > Restart & Run All, toda célula deve mostrar um número no contador de execução e nenhuma célula pode mostrar erro.

**Exercício 3.** No Colab, selecione Runtime > Change runtime type > GPU antes de colar o código. A execução está correta quando cada função em `code/notebook_tips.py` imprimir sua seção e `torch.cuda.is_available()` retornar `True` em uma célula.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Kernel | "A coisa que roda meu código" | Um processo Python separado que executa células e mantém variáveis em memória |
| Célula | "Um bloco de código" | Uma unidade executável independente em um notebook, seja de código ou markdown |
| Comando mágico (*Magic command*) | "Truques do Jupyter" | Comandos especiais prefixados com `%` ou `%%` que controlam o ambiente do notebook |
| `.ipynb` | "Arquivo de notebook" | Um arquivo JSON contendo células, saídas e metadados. Significa IPython Notebook |

## Leitura adicional

- [JupyterLab Docs](https://jupyterlab.readthedocs.io/) para o conjunto completo de recursos
- [Google Colab FAQ](https://research.google.com/colaboratory/faq.html) para limites e recursos específicos do Colab
- [28 Jupyter Notebook Tips](https://www.dataquest.io/blog/jupyter-notebook-tips-tricks-shortcuts/) para atalhos de usuário avançado
