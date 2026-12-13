# Python para Engenharia de IA

> A maior parte do código neste curso usa o mesmo pequeno conjunto de expressões idiomáticas do Python. Aprenda esse conjunto aqui, antes que as lições de matemática e modelos dependam dele.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Ambiente de Desenvolvimento, Ambientes Python
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Ler e escrever as expressões idiomáticas que a maior parte do código do curso usa, de desempacotamento e f-strings até dataclasses e comprehensions.
- Encontrar três erros em Python que geram resultados errados sem lançar erro: listas compartilhadas, argumentos padrão mutáveis e geradores esgotados.
- Construir um carregador de CSV e JSON, uma divisão com seed e um gerador de mini-batches usando apenas a biblioteca padrão.
- Escrever produto escalar, média e desvio padrão em Python puro e medir sua velocidade e uso de memória.
- Explicar por que um loop em Python puro sobre números é lento e como o broadcasting do NumPy move o loop para código compilado.

## O problema

As lições após esta fase usam Python simples para a matemática e os modelos. Dos 541 arquivos Python nas lições, 276 importam `dataclasses`. Além disso, 187 arquivos chamam `random.seed` ou criam um gerador `random.Random`. Se esses idiomas forem novidade para você, você acaba lendo sintaxe quando deveria estar lendo a matemática.

O Python também tem comportamentos que produzem resultados errados sem nenhuma mensagem de erro. Dois nomes podem apontar para a mesma lista, de modo que alterar por um nome também altera pelo outro. Um argumento padrão mantém seu valor de uma chamada para a próxima. Um gerador fica vazio após uma passada, então uma segunda época de treinamento não recebe dados e a loss não muda.

O último problema é velocidade. Em nosso notebook de teste, um loop em Python puro sobre um milhão de floats levou cerca de 30 milissegundos. O NumPy calculou o mesmo produto escalar em menos de um milissegundo. Você precisa saber o motivo, para poder escolher entre um loop claro e uma operação com arrays.

## O conceito

### O que o código do curso usa

Analisamos todos os 541 arquivos Python em `phases/*/*/code/` com o módulo `ast`. A tabela conta os arquivos que usam cada construção pelo menos uma vez. As contagens são do dia em que escrevemos esta lição e mudam à medida que novas lições são adicionadas.

| Construção | Arquivos | Participação |
|------------|----------|--------------|
| Definições de função | 541 | 100% |
| `if __name__ == "__main__":` | 529 | 98% |
| f-strings | 517 | 96% |
| Desempacotamento de tuplas (*Tuple unpacking*) | 448 | 83% |
| Classes | 379 | 70% |
| List comprehensions | 375 | 69% |
| Type hints em funções | 342 | 63% |
| Expressões geradoras (*Generator expressions*) | 326 | 60% |
| Fatiamento (*Slices*) | 314 | 58% |
| `lambda` | 175 | 32% |
| `try` e `except` | 120 | 22% |
| Instruções `with` | 96 | 18% |
| Dict comprehensions | 93 | 17% |
| Funções geradoras com `yield` | 14 | 3% |

Os imports mostram quais módulos padrão importam. Dos 541 arquivos, 340 começam com `from __future__ import annotations`, e 276 importam `dataclasses`. Os módulos `math`, `random` e `json` aparecem em 187, 175 e 126 arquivos. O módulo `collections` aparece em 70 arquivos, e `itertools` aparece em apenas 4.

Nenhuma lição chama `map()` ou `filter()`. Comprehensions fazem esse trabalho. Chamadas a `sorted`, `min`, `max` ou `.sort` com uma função `key=` aparecem em mais de 140 arquivos. Esta lição dedica a maior parte do tempo aos idiomas no topo dessas listas.

### Nomes referenciam objetos

Em Python, uma variável é um nome que referencia um objeto. A atribuição associa um nome a um objeto. Ela não copia o objeto. Quando dois nomes referenciam a mesma lista, uma alteração por qualquer um dos nomes é visível pelos dois. Números, strings e tuplas não podem mudar, então essa regra não causa problemas para eles. Listas, dicts e sets podem mudar, portanto faça uma cópia quando precisar de uma versão independente.

### Uma lista guarda ponteiros, um array guarda números

Uma lista Python não armazena números diretamente. Ela armazena ponteiros, e cada ponteiro aponta para um objeto Python completo. Em um build de 64 bits do CPython, cada ponteiro ocupa 8 bytes e cada objeto `float` ocupa 24 bytes. Um array `float64` do NumPy armazena os valores brutos de 8 bytes lado a lado em um único bloco de memória.

```mermaid
graph LR
    subgraph PY["Lista Python de 3 floats"]
        L["objeto list<br/>3 ponteiros, 8 bytes cada"] --> F1["objeto float<br/>24 bytes"]
        L --> F2["objeto float<br/>24 bytes"]
        L --> F3["objeto float<br/>24 bytes"]
    end
    subgraph NP["Array NumPy float64 de 3 valores"]
        A["um bloco de dados<br/>3 valores, 8 bytes cada"]
    end
```

Um loop sobre uma lista faz muito trabalho para cada elemento. O interpretador executa uma instrução de bytecode por vez. Para cada elemento, ele segue um ponteiro e verifica o tipo de cada operando. Em seguida, chama o código de multiplicação de float e cria um objeto float Python para guardar o resultado.

O NumPy faz a mesma aritmética em um loop de código compilado sobre os valores brutos. Ele verifica o tipo de dados uma única vez para o array inteiro e não cria nenhum objeto Python para cada elemento. Código vetorizado descreve uma única operação sobre um array inteiro, como `(x - mean) / std`, e uma biblioteca executa o loop. As funções vetoriais desta lição seguem essa regra. Cada uma faz uma operação de array, para que você possa substituí-la por uma chamada NumPy mais tarde.

### Uma lista guarda todos os itens, um gerador guarda um

Uma list comprehension constrói todos os itens antes que a próxima linha seja executada. Um gerador constrói um item cada vez que quem o chama pede o próximo. A memória de uma lista cresce com o número de itens. A memória de um gerador permanece praticamente a mesma para qualquer número de itens.

Um gerador pode rodar apenas uma vez. Após o último item, ele levanta `StopIteration` a cada pedido, então um segundo loop `for` sobre ele não obtém nenhum item. O código de treinamento lê o conjunto de dados uma vez por época, então precisa criar um novo gerador para cada época.

Funções geradoras são raras no código das lições. Os carregadores de dados que as lições de deep learning usam são iteráveis de batches, então a ideia está em todo loop de treinamento. A figura mostra as duas abordagens nas mesmas oito linhas.

```figure
s0-list-vs-generator
```

## Os idiomas de que você precisa

Cada bloco nesta seção roda de forma independente. Salve em um arquivo e execute com `python3`. Os blocos precisam do Python 3.11 ou mais recente, a versão que instalamos na lição de ambiente de desenvolvimento.

### 1. Valores, coleções e desempacotamento

O Python tem quatro coleções nativas. Aprenda quando usar cada uma.

| Tipo | Exemplo | Ordenado | Pode mudar | Uso típico no curso |
|------|---------|----------|------------|---------------------|
| `list` | `[0.5, 1.2]` | Sim | Sim | Amostras, losses, pesos |
| `tuple` | `(32, 784)` | Sim | Não | Formatos (*shapes*), registros fixos, chaves de dict |
| `dict` | `{"lr": 0.01}` | Ordem de inserção | Sim | Configs, vocabulários, linhas JSON |
| `set` | `{"cat", "dog"}` | Não | Sim | Tokens únicos, checagens de sobreposição |

Este bloco mostra que atribuição não copia uma lista.

```python
weights = [0.5, -1.2, 3.0]
alias = weights
alias[0] = 99.0
print(weights)

independent = list(weights)
independent[1] = 0.0
print(weights, independent)

grid = [[0] * 3] * 2
grid[0][0] = 1
print(grid)

grid = [[0] * 3 for _ in range(2)]
grid[0][0] = 1
print(grid)
```

```text
[99.0, -1.2, 3.0]
[99.0, -1.2, 3.0] [99.0, 0.0, 3.0]
[[1, 0, 0], [1, 0, 0]]
[[1, 0, 0], [0, 0, 0]]
```

A expressão `[[0] * 3] * 2` cria uma lista externa com duas referências para uma única lista interna. A comprehension cria uma nova lista interna para cada linha. A fase de matemática constrói matrizes a partir de listas, então use a forma com comprehension.

O desempacotamento atribui os itens de uma sequência a vários nomes em uma única linha. Um nome com asterisco coleta os itens restantes. Uma f-string coloca o valor de uma expressão dentro de uma string, com uma formatação opcional após dois-pontos.

```python
shape = (32, 784)
batch_size, n_features = shape
first, *middle, last = [1, 2, 3, 4, 5]
x, y = 1.0, 3.0
x, y = y, x

config = {"lr": 0.01, "epochs": 5}
config["seed"] = 7
tokens = ["the", "cat", "sat", "on", "the", "mat"]
vocab = set(tokens)

print(batch_size, n_features, first, middle, last, x, y)
print(config.get("momentum", 0.9), "cat" in vocab, len(vocab))
print(f"lr={config['lr']:.0e} loss={0.123456:.3f} n={60_000:,} {batch_size=}")
```

```text
32 784 1 [2, 3, 4] 5 3.0 1.0
0.9 True 5
lr=1e-02 loss=0.123 n=60,000 batch_size=32
```

`dict.get` retorna um valor padrão quando a chave está ausente. O teste `in` em um `set` leva praticamente o mesmo tempo para qualquer tamanho de conjunto. A forma `{batch_size=}` imprime o nome e o valor, o que ajuda quando você depura.

Uma fatia (*slice*) `a[start:stop:step]` inclui `start` e exclui `stop`. Índices negativos contam a partir do final. Uma fatia de uma lista é uma nova lista, então fatiar uma lista grande copia todos os seus ponteiros.

```python
tokens = ["<s>", "the", "cat", "sat", "on", "the", "mat", "</s>"]
print(tokens[1:-1])
print(tokens[:3], tokens[-3:])
print(tokens[::2])
print(tokens[::-1][:2])
windows = [tokens[i:i + 3] for i in range(len(tokens) - 2)]
print(len(windows), windows[0])
```

```text
['the', 'cat', 'sat', 'on', 'the', 'mat']
['<s>', 'the', 'cat'] ['the', 'mat', '</s>']
['<s>', 'cat', 'on', 'mat']
['</s>', 'mat']
6 ['<s>', 'the', 'cat']
```

### 2. Comprehensions

Uma comprehension constrói uma list, dict ou set a partir de um iterável em uma única expressão. Ela se lê como a matemática que descreve.

```python
scores = [0.91, 0.42, 0.77, 0.15, 0.66]
labels = [1 if s >= 0.5 else 0 for s in scores]
high = [s for s in scores if s > 0.6]
squares = {i: i * i for i in range(4)}
lengths = {len(word) for word in ["a", "bb", "cc", "ddd"]}
sum_sq = sum(s * s for s in scores)

matrix = [[1, 2, 3], [4, 5, 6]]
transposed = [list(column) for column in zip(*matrix)]
flat = [v for row in matrix for v in row]

print(labels, high, squares, lengths, round(sum_sq, 4))
print(transposed, flat)
```

```text
[1, 0, 1, 0, 1] [0.91, 0.77, 0.66] {0: 0, 1: 1, 2: 4, 3: 9} {1, 2, 3} 2.0555
[[1, 4], [2, 5], [3, 6]] [1, 2, 3, 4, 5, 6]
```

Um `if` no final mantém apenas alguns itens. A expressão antes do `for` pode ser uma expressão condicional, `a if condition else b`. Duas cláusulas `for` executam na mesma ordem que dois loops aninhados.

Parênteses criam uma expressão geradora. Em `sum(s * s for s in scores)`, `sum` lê um quadrado por vez e o Python não constrói nenhuma lista. Em `zip(*matrix)`, o asterisco passa cada linha como um argumento separado, e `zip` emparelha os itens em cada posição.

### 3. Funções, argumentos e closures

Um valor padrão torna um argumento opcional. Um argumento nomeado (*keyword argument*) nomeia o parâmetro na chamada. Um `*` sozinho na lista de parâmetros torna os parâmetros seguintes apenas nomeados (*keyword-only*).

```python
def clip(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def train(data, *, lr=0.01, epochs=3):
    return f"{len(data)} samples, lr={lr}, epochs={epochs}"


def make_scaler(factor):
    def scale(values):
        return [v * factor for v in values]
    return scale


print(clip(1.7), clip(-3.0, low=-1.0), clip(0.4, high=0.3))
print(train([1, 2, 3], lr=0.1))
to_percent = make_scaler(100)
print(to_percent([0.25, 0.5]))
```

```text
1.0 -1.0 0.3
3 samples, lr=0.1, epochs=3
[25.0, 50.0]
```

Com argumentos *keyword-only*, uma chamada como `train(data, 0.1, 3)` levanta `TypeError`. Quem chama precisa escrever `lr=0.1`, então dois números não podem trocar de lugar por acidente.

A função interna `scale` usa `factor` da função que a criou. O Python mantém `factor` enquanto `scale` existir. Uma função que guarda variáveis de quem a criou é uma *closure*. O padronizador em Construa na prática usa uma closure para guardar as estatísticas de treinamento.

Um `lambda` é uma função de uma expressão sem nome. O código do curso o usa principalmente como função `key=`, como mostra a parte 8.

O Python avalia um valor padrão uma única vez, quando executa a instrução `def`. Toda chamada que usa o padrão recebe o mesmo objeto.

```python
def add_bad(item, bucket=[]):
    bucket.append(item)
    return bucket


def add_good(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket


add_bad("a")
print(add_bad("b"))
add_good("a")
print(add_good("b"))
```

```text
['a', 'b']
['b']
```

Use `None` como padrão para uma lista, dict ou set. Crie o novo objeto dentro da função.

### 4. Classes e dataclasses

O decorador `@dataclass` escreve `__init__`, `__repr__` e `__eq__` a partir dos campos anotados. Com `frozen=True`, o objeto não pode mudar após a criação, e você pode usá-lo como chave de dict ou colocá-lo em um set.

```python
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Example:
    features: tuple[float, ...]
    label: int


@dataclass
class TrainConfig:
    lr: float = 0.01
    epochs: int = 5
    hidden: list[int] = field(default_factory=lambda: [64, 32])

    def describe(self):
        return f"lr={self.lr} epochs={self.epochs} hidden={self.hidden}"


ex = Example((1.5, 2.0), 1)
print(ex)
print(ex == Example((1.5, 2.0), 1), len({ex, Example((1.5, 2.0), 1)}))
print(TrainConfig(epochs=10).describe())
try:
    ex.label = 0
except AttributeError as err:
    print(type(err).__name__)
```

```text
Example(features=(1.5, 2.0), label=1)
True 1
lr=0.01 epochs=10 hidden=[64, 32]
FrozenInstanceError
```

`field(default_factory=...)` dá a cada instância uma nova lista. Ele resolve o problema do padrão compartilhado da parte 3 dentro de uma dataclass.

Métodos especiais conectam uma classe à sintaxe do Python. `len(ds)` chama `__len__`, e `ds[2]` chama `__getitem__`.

```python
class SquaresDataset:
    def __init__(self, n):
        self.n = n

    def __len__(self):
        return self.n

    def __getitem__(self, index):
        if not 0 <= index < self.n:
            raise IndexError(index)
        return index, index * index


ds = SquaresDataset(4)
print(len(ds), ds[2])
print(list(ds))
```

```text
4 (2, 4)
[(0, 0), (1, 1), (2, 4), (3, 9)]
```

O loop `for` dentro de `list(ds)` funciona sem um método `__iter__`. O Python chama `__getitem__` com 0, 1, 2 e assim por diante até receber `IndexError`. Conjuntos de dados estilo mapa (*map-style*) do PyTorch usam os mesmos dois métodos, `__len__` e `__getitem__`.

### 5. Iteradores e geradores

Um iterável é qualquer objeto que um loop `for` aceita. `iter()` obtém um iterador a partir dele, e `next()` pede um item ao iterador. Quando o iterador não tem mais itens, ele levanta `StopIteration`. Um loop `for` chama `next()` para você e para em `StopIteration`.

```python
numbers = [10, 20, 30]
it = iter(numbers)
print(next(it), next(it), next(it))
try:
    next(it)
except StopIteration:
    print("no more items")


def countdown(n):
    while n > 0:
        yield n
        n -= 1


gen = countdown(3)
print(type(gen).__name__)
print(list(gen))
print(list(gen))
```

```text
10 20 30
no more items
generator
[3, 2, 1]
[]
```

Uma função com `yield` no corpo é uma função geradora. Chamá-la não executa nada do seu código e retorna um objeto gerador. Cada `next()` executa o corpo até o próximo `yield` e pausa ali. O segundo `list(gen)` está vazio porque o primeiro esgotou o gerador.

Um gerador pode ler um arquivo uma linha por vez.

```python
import os
import tempfile


def read_rows(path):
    with open(path, encoding="utf-8") as fh:
        header = fh.readline().rstrip("\n").split(",")
        for line in fh:
            yield dict(zip(header, line.rstrip("\n").split(",")))


with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp, "rows.csv")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("x,label\n")
        fh.writelines(f"{i * 0.5},{i % 2}\n" for i in range(5))
    rows = read_rows(path)
    print(next(rows))
    print(sum(1 for _ in rows))
```

```text
{'x': '0.0', 'label': '0'}
4
```

`read_rows` mantém uma linha do arquivo em memória por vez. É o `read_rows` da figura. Ele divide por vírgulas para manter o exemplo curto. Arquivos CSV reais podem conter vírgulas dentro de campos entre aspas, então Construa na prática usa o módulo `csv`.

```python
import sys

as_list = [i * i for i in range(1_000_000)]
as_generator = (i * i for i in range(1_000_000))
print(sys.getsizeof(as_list), sys.getsizeof(as_generator))
print(sum(as_list) == sum(as_generator))
```

No CPython de 64 bits, a lista reporta cerca de 8 MB e o gerador cerca de 200 bytes. `sys.getsizeof` conta apenas os ponteiros da lista, e os objetos inteiros usam mais memória. Construa na prática mede o pico real com `tracemalloc`, que usamos na lição de depuração e profiling.

### 6. Gerenciadores de contexto e exceções

Uma instrução `with` executa o código de preparação, depois o seu corpo e por fim o código de limpeza. A limpeza roda mesmo quando o corpo levanta uma exceção. O objeto de arquivo retornado por `open()` é um gerenciador de contexto que fecha o arquivo.

Na lição de depuração e profiling, escrevemos uma classe `Timer` com `__enter__` e `__exit__`. O decorador `contextlib.contextmanager` cria o mesmo tipo de objeto a partir de um gerador. O código antes do `yield` é a preparação, e o bloco `finally` é a limpeza.

```python
import time
from contextlib import contextmanager


@contextmanager
def timer(label):
    start = time.perf_counter()
    try:
        yield
    finally:
        print(f"{label}: {(time.perf_counter() - start) * 1000:.1f} ms")


def parse_label(text):
    try:
        return int(text)
    except ValueError:
        raise ValueError(f"label must be an integer, got {text!r}") from None


with timer("sum of squares"):
    total = sum(i * i for i in range(200_000))

print(parse_label("3"))
try:
    parse_label("cat")
except ValueError as err:
    print("rejected:", err)
```

```text
sum of squares: 9.4 ms
3
rejected: label must be an integer, got 'cat'
```

O tempo na sua máquina será diferente. Nomeie a exceção exata que você espera na cláusula `except`, como `ValueError` ou `KeyError`. Uma cláusula `except:` sem tipo de exceção também captura `KeyboardInterrupt`, então Ctrl+C pode falhar ao tentar parar um loop que a contenha. Levante uma exceção com uma mensagem clara quando a entrada estiver errada. Adicione `from None` quando sua mensagem substituir o traceback original.

### 7. Type hints, módulos e a guarda main

Type hints dizem ao leitor o que uma função recebe e retorna. O Python não os verifica quando o código roda. Um verificador de tipos, como o mypy, os lê antes de o código rodar.

```python
from __future__ import annotations

from collections.abc import Iterable, Sequence


def mean(values: Sequence[float]) -> float:
    if not values:
        raise ValueError("mean() needs at least one value")
    return sum(values) / len(values)


def count_tokens(docs: Iterable[str]) -> int:
    return sum(len(doc.split()) for doc in docs)


def main() -> None:
    print(mean([1.0, 2.0, 4.0]))
    print(count_tokens(["the cat sat", "on the mat"]))
    print(mean.__annotations__)


if __name__ == "__main__":
    main()
```

```text
2.3333333333333335
6
{'values': 'Sequence[float]', 'return': 'float'}
```

Com `from __future__ import annotations`, o Python armazena cada dica como uma string, como mostra a última linha. `Sequence` significa qualquer objeto com `len()` e índices, como uma lista ou uma tupla. `Iterable` significa qualquer objeto que um loop `for` aceita. Muitos arquivos do curso importam os mesmos nomes de `typing`, o que também funciona.

Todo arquivo `.py` é um módulo. Quando você executa um arquivo com `python3 file.py`, o Python define `__name__` como `"__main__"`. Quando outro arquivo o importa, `__name__` é o nome do módulo. A guarda chama `main()` apenas no primeiro caso. Graças à guarda, os testes em `code/tests/` podem importar `main.py` sem disparar a demonstração.

### 8. Arquivos, JSON, CSV e ordenação

`pathlib.Path` junta caminhos com `/` e pode ler ou escrever um arquivo inteiro em uma única chamada. Sempre passe `encoding="utf-8"`, porque a codificação padrão depende do sistema operacional.

```python
import csv
import json
import tempfile
from pathlib import Path

rows = [
    {"text": "great movie", "label": 1, "score": 0.93},
    {"text": "boring plot", "label": 0, "score": 0.12},
    {"text": "fine acting", "label": 1, "score": 0.58},
]

with tempfile.TemporaryDirectory() as tmp:
    json_path = Path(tmp) / "reviews.json"
    json_path.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    from_json = json.loads(json_path.read_text(encoding="utf-8"))

    csv_path = Path(tmp) / "reviews.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=["text", "label", "score"])
        writer.writeheader()
        writer.writerows(rows)
    with csv_path.open(newline="", encoding="utf-8") as fh:
        from_csv = list(csv.DictReader(fh))

print(from_json == rows)
print(from_csv[0])

by_score = sorted(rows, key=lambda r: r["score"], reverse=True)
print([r["text"] for r in by_score])
print(max(rows, key=lambda r: r["score"])["text"])
print([r["text"] for r in sorted(rows, key=lambda r: (-r["label"], r["text"]))])
```

```text
True
{'text': 'great movie', 'label': '1', 'score': '0.93'}
['great movie', 'fine acting', 'boring plot']
great movie
['fine acting', 'great movie', 'boring plot']
```

JSON mantém números como números. CSV devolve todo campo como string, então você precisa converter cada campo. Abra arquivos CSV com `newline=""`, como recomenda a documentação de `csv`.

Uma função `key=` retorna o valor que o Python compara para cada item. `sorted`, `min` e `max` aceitam uma. Uma chave em tupla ordena pelo primeiro valor e usa o segundo valor apenas para empates. O sinal de menos coloca o rótulo maior primeiro. A ordenação do Python é estável, então itens com chaves iguais mantêm sua ordem original.

### 9. Contagem, agrupamento e ferramentas de iteradores

Esses dois módulos guardam as estruturas de dados e ferramentas de iteradores que listas e dicts simples não oferecem.

```python
from collections import Counter, defaultdict, deque
from itertools import chain, islice, product

labels = ["cat", "dog", "cat", "bird", "cat", "dog"]
counts = Counter(labels)
print(counts.most_common(2))

positions = defaultdict(list)
for i, label in enumerate(labels):
    positions[label].append(i)
print(dict(positions))

recent = deque(maxlen=3)
for loss in [2.0, 1.5, 1.2, 1.1, 0.9]:
    recent.append(loss)
print(list(recent), round(sum(recent) / len(recent), 3))

print(list(product([0.1, 0.01], [16, 32])))
print(list(chain([1, 2], [3], [4, 5])))
print(list(islice(range(100), 5, 10)))
```

```text
[('cat', 3), ('dog', 2)]
{'cat': [0, 2, 4], 'dog': [1, 5], 'bird': [3]}
[1.2, 1.1, 0.9] 1.067
[(0.1, 16), (0.1, 32), (0.01, 16), (0.01, 32)]
[1, 2, 3, 4, 5]
[5, 6, 7, 8, 9]
```

`Counter` conta itens *hashable*, como rótulos ou tokens. `defaultdict(list)` cria uma lista vazia na primeira vez que você usa uma nova chave, então um loop de agrupamento não precisa verificar a chave. `deque(maxlen=3)` remove o item mais antigo quando você adiciona o quarto, o que dá uma janela móvel sobre losses recentes. `enumerate` entrega cada item com seu índice.

`product` gera todas as combinações de suas entradas, o que é uma grade de hiperparâmetros. `chain` junta iteráveis ponta a ponta. `islice` pega uma fatia de qualquer iterador, incluindo um gerador. O gerador de mini-batches em Construa na prática usa `islice`.

### 10. Por que loops sobre números são lentos

O módulo `dis` imprime as instruções de bytecode que o interpretador executa para uma função.

```python
import dis


def dot(a, b):
    total = 0.0
    for x, y in zip(a, b):
        total += x * y
    return total


dis.dis(dot)
```

As instruções de `FOR_ITER` até o salto de volta para ele rodam uma vez para cada elemento. São cerca de dez instruções para cada multiplicação e soma. Os nomes exatos das instruções mudam entre versões do Python.

Um loop fica mais rápido quando menos passos dele rodam como bytecode. Funções nativas como `sum`, `map` e `zip` são escritas em C. Construa na prática mede esse efeito em Python puro, e Use na prática move o loop inteiro para o NumPy.

## Construa na prática

Agora construa as peças de que as lições seguintes precisam. A versão completa está em `code/main.py`, e `code/tests/test_main.py` a testa. Cada bloco abaixo roda de forma independente.

### Passo 1: Um tipo de registro e um carregador de conjunto de dados

O carregador lê um arquivo CSV ou JSON em um único formato: uma tupla de features float e um rótulo inteiro.

```python
import csv
import json
import tempfile
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Record:
    features: tuple[float, ...]
    label: int


def row_to_record(row, names, label_field="label"):
    if label_field not in row:
        raise ValueError(f"row has no {label_field!r} field: {row}")
    if set(row) != {*names, label_field}:
        raise ValueError(f"row fields {list(row)} do not match {[*names, label_field]}")
    return Record(tuple(float(row[name]) for name in names), int(row[label_field]))


def load_records(path, label_field="label"):
    path = Path(path)
    if path.suffix == ".json":
        rows = json.loads(path.read_text(encoding="utf-8"))
    elif path.suffix == ".csv":
        with path.open(newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
    else:
        raise ValueError(f"unsupported file type: {path.suffix!r}")
    if not rows:
        return []
    names = [key for key in rows[0] if key != label_field]
    return [row_to_record(row, names, label_field) for row in rows]


with tempfile.TemporaryDirectory() as tmp:
    csv_path = Path(tmp) / "data.csv"
    csv_path.write_text("x1,x2,label\n1.5,60,1\n1.8,82.5,0\n", encoding="utf-8")
    json_path = Path(tmp) / "data.json"
    json_path.write_text('[{"x1": 1.5, "x2": 60, "label": 1}]', encoding="utf-8")
    print(load_records(csv_path))
    print(load_records(json_path))
```

```text
[Record(features=(1.5, 60.0), label=1), Record(features=(1.8, 82.5), label=0)]
[Record(features=(1.5, 60.0), label=1)]
```

A primeira linha define os nomes das features e sua ordem. `DictReader` e `json.loads` mantêm as chaves na ordem do arquivo, e um dict mantém a ordem em que as chaves foram adicionadas. O padrão JSON não define uma ordem para as chaves em um objeto, então `row_to_record` lê cada linha pelo nome, na ordem da primeira linha. Um rótulo ausente, uma feature ausente ou extra ou um tipo de arquivo desconhecido levanta `ValueError` com uma mensagem, para que um arquivo inválido pare a execução logo no início. `main.py` também tem `save_records`, que escreve os mesmos dois formatos.

### Passo 2: Uma divisão de treino e teste com seed

```python
import random


def train_test_split(items, test_fraction=0.2, seed=0):
    if not 0.0 < test_fraction < 1.0:
        raise ValueError(f"test_fraction must be between 0 and 1, got {test_fraction}")
    if len(items) < 2:
        raise ValueError(f"need at least 2 items to split, got {len(items)}")
    order = list(range(len(items)))
    random.Random(seed).shuffle(order)
    n_test = min(max(1, round(len(items) * test_fraction)), len(items) - 1)
    test = [items[i] for i in order[:n_test]]
    train = [items[i] for i in order[n_test:]]
    return train, test


items = list(range(10))
print(train_test_split(items, seed=1))
print(train_test_split(items, seed=1) == train_test_split(items, seed=1))
print(train_test_split(items, seed=2)[1])
print(items)
```

```text
([9, 7, 5, 3, 0, 4, 1, 2], [6, 8])
True
[5, 9]
[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
```

`random.Random(seed)` cria um gerador de números aleatórios privado. `random.seed(seed)` reinicia o único gerador global que todos os módulos compartilham, então uma chamada em outra biblioteca pode alterar sua sequência. No curso, 100 arquivos de lição chamam `random.seed` e 96 criam `random.Random`. Use o gerador privado em código novo.

A função embaralha uma lista de índices, mantendo a lista de entrada inalterada. A mesma seed sempre produz a mesma divisão. Cada lado mantém pelo menos um item, então uma lista com menos de 2 itens levanta `ValueError`. Divida os dados antes de qualquer etapa que aprenda com eles, como a padronização. Na lição de depuração e profiling, vimos que a sobreposição entre dados de treino e teste gera pontuações de teste altas demais.

### Passo 3: Um gerador de mini-batches

```python
from itertools import islice


def batches(items, batch_size, drop_last=False):
    if batch_size < 1:
        raise ValueError(f"batch_size must be at least 1, got {batch_size}")
    return _batch_iter(iter(items), batch_size, drop_last)


def _batch_iter(iterator, batch_size, drop_last):
    while True:
        batch = list(islice(iterator, batch_size))
        if not batch or (drop_last and len(batch) < batch_size):
            return
        yield batch


print(list(batches(range(10), 4)))
print(list(batches(range(10), 4, drop_last=True)))
squares = (i * i for i in range(7))
print([len(b) for b in batches(squares, 3)])

for epoch in range(2):
    sizes = [len(b) for b in batches(range(10), 4)]
    print(f"epoch {epoch}: {sizes}")
```

```text
[[0, 1, 2, 3], [4, 5, 6, 7], [8, 9]]
[[0, 1, 2, 3], [4, 5, 6, 7]]
[3, 3, 1]
epoch 0: [4, 4, 2]
epoch 1: [4, 4, 2]
```

`islice` pega até `batch_size` itens do iterador. `batches` precisa apenas de `iter()`, então aceita listas, arquivos e outros geradores. O último batch é menor quando o comprimento não é múltiplo do tamanho do batch. `drop_last=True` remove esse batch, para um modelo que precisa de formato de batch fixo.

O trabalho fica dividido em duas funções porque uma função geradora não executa nenhum código até o primeiro `next()`. Com a verificação dentro do gerador, `batches(data, 0)` retornaria sem erro. O erro viria depois, de dentro do loop de treinamento. A função externa é uma função normal, então ela verifica o argumento imediatamente. O loop de épocas chama `batches()` novamente para cada época, porque um gerador entrega seus itens apenas uma vez.

### Passo 4: Matemática vetorial e um padronizador

```python
import math


def dot(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def mean(values):
    if not values:
        raise ValueError("mean() needs at least one value")
    return sum(values) / len(values)


def std(values):
    mu = mean(values)
    return math.sqrt(sum((v - mu) ** 2 for v in values) / len(values))


def make_standardizer(rows):
    columns = list(zip(*rows))
    means = [mean(c) for c in columns]
    scales = [s if s > 0 else 1.0 for s in (std(c) for c in columns)]

    def standardize(row):
        return [(v - m) / s for v, m, s in zip(row, means, scales, strict=True)]

    return standardize


print(dot([1.0, 2.0, 3.0], [4.0, 5.0, 6.0]))
values = [2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]
print(mean(values), std(values))

train_rows = [(1.0, 100.0), (2.0, 300.0), (3.0, 500.0)]
standardize = make_standardizer(train_rows)
print([[round(v, 3) for v in standardize(r)] for r in train_rows])
print([round(v, 3) for v in standardize((4.0, 700.0))])
```

```text
32.0
5.0 2.0
[[-1.225, -1.225], [0.0, 0.0], [1.225, 1.225]]
[2.449, 2.449]
```

Com `strict=True`, `zip` levanta `ValueError` quando os dois vetores têm comprimentos diferentes. Sem isso, `zip` para no final da entrada menor e retorna uma resposta errada sem erro. O argumento `strict` precisa do Python 3.10 ou mais recente.

`std` divide por `n`, então calcula o desvio padrão populacional, assim como `statistics.pstdev`. Divida por `n - 1` quando estimar a dispersão de uma população maior a partir de uma amostra.

`make_standardizer` é uma closure. Ela calcula as médias e desvios padrão das linhas de treino uma vez, e `standardize` os guarda. Você aplica a mesma função às linhas de teste, para que os dados de teste não afetem as estatísticas. Uma coluna constante tem desvio padrão 0, então o padronizador usa escala 1 para ela.

### Passo 5: Uma execução completa

`code/main.py` conecta as peças. Ele cria 400 registros a partir de dois agrupamentos (*clusters*), salva-os como CSV e JSON e carrega ambos os arquivos de volta. Depois divide os registros, ajusta o padronizador na divisão de treino e calcula os centroides de classe a partir de batches de 48.

Um classificador de centroide mais próximo armazena o vetor médio de features de cada classe. Ele prevê a classe cuja média está mais próxima da entrada. `fit_centroids` soma as linhas um batch por vez, então nunca precisa do conjunto de treino inteiro na memória. `predict` usa `min()` com uma função `key=` para encontrar o centroide mais próximo.

```bash
python3 phases/00-setup-and-tooling/13-python-for-ai-engineering/code/main.py
npx tsx phases/00-setup-and-tooling/13-python-for-ai-engineering/code/main.ts
```

```text
Python for AI engineering: a standard-library toolkit
data     400 records, CSV and JSON load back unchanged: True
split    320 train, 80 test, records in both: 0
batches  size 48: [48, 48, 48, 48, 48, 48, 32]
scale    train feature means after standardizing: [0.0, 0.0]
model    nearest-centroid test accuracy: raw 0.86, standardized 0.89
speed    dot product of 200,000 floats, best of 5:
           index loop         6.60 ms
           zip generator      5.93 ms
           map + mul          2.89 ms
memory   peak bytes to sum 100,000 squares:
           list              4,000,616
           generator               472
```

As duas features têm escalas muito diferentes. A segunda feature tem dez vezes a dispersão da primeira, então ela domina as distâncias brutas, e a acurácia bruta é menor. Seus números de velocidade e memória serão diferentes destes.

### Passo 6: Meça velocidade e memória

```python
import operator
import random
import time
import tracemalloc


def dot_index_loop(a, b):
    total = 0.0
    for i in range(len(a)):
        total += a[i] * b[i]
    return total


def dot_zip(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def dot_map(a, b):
    return sum(map(operator.mul, a, b))


def best_time(fn, *args, repeat=5):
    times = []
    for _ in range(repeat):
        start = time.perf_counter()
        fn(*args)
        times.append(time.perf_counter() - start)
    return min(times)


def peak_bytes(fn):
    tracemalloc.start()
    try:
        fn()
        return tracemalloc.get_traced_memory()[1]
    finally:
        tracemalloc.stop()


rng = random.Random(0)
a = [rng.random() for _ in range(1_000_000)]
b = [rng.random() for _ in range(1_000_000)]
for fn in (dot_index_loop, dot_zip, dot_map):
    print(f"{fn.__name__:15} {best_time(fn, a, b) * 1000:7.2f} ms")

print(peak_bytes(lambda: sum([i * i for i in range(100_000)])))
print(peak_bytes(lambda: sum(i * i for i in range(100_000))))
```

`best_time` reporta a mais rápida de várias execuções. Outros programas na máquina só podem adicionar tempo, então o mínimo é o que mais se aproxima do custo real. A documentação do módulo `timeit` dá o mesmo conselho.

Em nosso notebook de teste com Python 3.11, o loop por índice levou cerca de 33 ms. A versão com zip levou cerca de 30 ms, e a versão com `map` cerca de 14 ms. Todas as três fazem a mesma aritmética. A versão com `map` é mais rápida porque `map` e `operator.mul` são escritos em C, então menos instruções de bytecode rodam para cada elemento. Os números de memória repetem a figura: cerca de 4 MB para a lista e menos de 1 KB para o gerador.

## Use na prática

### As versões da biblioteca padrão

A biblioteca padrão tem uma versão testada da maioria das peças que você construiu.

| Você construiu | Biblioteca padrão | Observação |
|----------------|-------------------|------------|
| `mean`, `std` | `statistics.fmean`, `statistics.pstdev` | Os testes comparam com estas |
| `dot` | `math.sumprod` | Python 3.12 ou mais recente |
| `batches` | `itertools.batched` | Python 3.12 ou mais recente, gera tuplas |
| `best_time` | `timeit.repeat` | Também desativa a coleta de lixo durante as execuções |
| `peak_bytes` | `tracemalloc` | O mesmo módulo, com snapshots e estatísticas por linha |

```python
import statistics
import sys

values = [2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]
print(statistics.fmean(values), statistics.pstdev(values))

if sys.version_info >= (3, 12):
    import math
    from itertools import batched

    print(math.sumprod([1.0, 2.0, 3.0], [4.0, 5.0, 6.0]))
    print(list(batched(range(10), 4)))
```

```text
5.0 2.0
32.0
[(0, 1, 2, 3), (4, 5, 6, 7), (8, 9)]
```

O curso dá suporte ao Python 3.11, então `main.py` usa seus próprios `dot` e `batches`. No Python 3.11, o bloco imprime apenas a primeira linha.

### A mesma matemática com arrays compilados

Instale o NumPy no ambiente virtual da lição de ambientes Python, por exemplo com `uv pip install numpy`. O código e os testes da lição não precisam dele.

```python
import time

import numpy as np

n = 1_000_000
rng = np.random.default_rng(0)
a = rng.random(n)
b = rng.random(n)
a_list, b_list = a.tolist(), b.tolist()

start = time.perf_counter()
slow = sum(x * y for x, y in zip(a_list, b_list))
python_ms = (time.perf_counter() - start) * 1000

start = time.perf_counter()
fast = float(a @ b)
numpy_ms = (time.perf_counter() - start) * 1000

print(f"pure Python {python_ms:8.2f} ms")
print(f"NumPy       {numpy_ms:8.2f} ms")
print(f"difference  {abs(slow - fast):.1e}")
print(a.dtype, a.itemsize, a.nbytes)
```

Em nosso notebook de teste, o NumPy levou menos de 1 ms e a versão em Python puro levou cerca de 30 ms. Os dois resultados diferem nos últimos dígitos porque as duas versões somam os produtos em uma ordem diferente. A adição em ponto flutuante dá resultados ligeiramente diferentes em ordens diferentes.

O NumPy é mais rápido por três motivos:

- O array armazena valores `float64` brutos, de 8 bytes cada, em um único bloco de memória. Uma lista de floats precisa de um ponteiro de 8 bytes e um objeto float de 24 bytes para cada valor.
- O loop roda em código compilado. O NumPy verifica o tipo de dados uma única vez para o array inteiro e não cria nenhum objeto Python para cada elemento.
- Valores que ficam lado a lado na memória permitem que o NumPy use instruções SIMD, que processam vários valores com uma única instrução.

Para arrays muito pequenos, o custo fixo de uma chamada NumPy pode ser maior que um loop curto em Python. O Exercício 4 encontra o tamanho em que o NumPy passa a ser mais rápido na sua máquina.

### Broadcasting

O broadcasting permite que o NumPy combine arrays de formatos diferentes sem um loop no seu código. Este bloco faz o mesmo trabalho que `make_standardizer` do Passo 4.

```python
import numpy as np

X = np.array([[1.0, 100.0], [2.0, 300.0], [3.0, 500.0]])
mu = X.mean(axis=0)
sigma = X.std(axis=0)
Z = (X - mu) / sigma
print(X.shape, mu.shape, Z.shape)
print(Z.round(3))

norms = np.sqrt((X ** 2).sum(axis=1, keepdims=True))
print(norms.shape, (X / norms).shape)
```

```text
(3, 2) (2,) (3, 2)
[[-1.225 -1.225]
 [ 0.     0.   ]
 [ 1.225  1.225]]
(3, 1) (3, 2)
```

O NumPy compara os dois formatos da última dimensão até a primeira. Duas dimensões são compatíveis quando são iguais ou quando uma delas é 1. Uma dimensão inicial ausente conta como 1. Uma dimensão de tamanho 1 é reutilizada ao longo da dimensão maior, e o NumPy não faz cópia dos dados.

| Formato de `X` | Formato do outro array | Resultado |
|----------------|------------------------|-----------|
| `(3, 2)` | `(2,)`, médias das colunas | `(3, 2)` |
| `(3, 2)` | `(3, 1)`, normas das linhas com `keepdims=True` | `(3, 2)` |
| `(3, 2)` | `(3,)`, normas das linhas sem `keepdims` | `ValueError` |

A última linha é um erro comum. O NumPy compara o 2 final com o 3, e nenhum dos dois é 1. Mantenha `keepdims=True` quando você reduzir sobre linhas e depois combinar o resultado com o array original.

## Entregue

Esta lição produz `outputs/prompt-python-review.md`. É um prompt de revisão para código Python em projetos de IA e dados. Entregue a ele um arquivo ou um diff. Ele verifica o código quanto aos idiomas e aos erros silenciosos desta lição:

- Referências compartilhadas e argumentos padrão mutáveis
- Geradores que uma segunda época lê depois de já terem sido esgotados
- Números aleatórios sem seed, ou apenas com a seed global
- Estatísticas que vêm da divisão de teste
- Loops em Python puro sobre arrays numéricos grandes

Ele reporta cada achado com a localização, o problema e uma correção.

## Exercícios

1. Execute `run_demo(seed=8)` de `main.py`. Encontre as linhas de saída que mudam e as linhas que permanecem iguais. Explique por que os tamanhos das divisões permanecem iguais.
2. Escreva `median(values)` em Python puro. Teste-a contra `statistics.median` em listas de comprimento ímpar e par.
3. Escreva `stream_records(path)`, um gerador que produz um `Record` por vez a partir de um arquivo CSV. Crie um arquivo de 200.000 linhas. Compare o pico de memória de `stream_records` e `load_records` com `tracemalloc`.
4. Escreva `matvec(matrix, vector)` em Python puro e em NumPy. Meça ambos com `best_time` para os tamanhos 4, 64 e 1024. Encontre o tamanho em que o NumPy passa a ser mais rápido na sua máquina.
5. Escreva a varredura de construções de O conceito. Use `ast.parse` e `ast.walk` em cada arquivo em `phases/*/*/code/*.py`. Conte os arquivos que contêm `ast.ListComp`, `ast.Yield` e `ast.With` e compare suas contagens com a tabela.

### Dicas

**Exercício 1.** Importe `run_demo` de `code/main.py` e chame-o com `seed=7` e com `seed=8`, depois imprima os dois resultados com `format_report`. Os valores que vêm de dados aleatórios mudam; os tamanhos das divisões dependem apenas de `n` e `test_fraction`, então permanecem iguais.

**Exercício 2.** Ordene primeiro uma cópia da lista, depois pegue o item do meio para comprimentos ímpares e a média dos dois itens do meio para comprimentos pares. Compare seu resultado com `statistics.median` em listas como `[3, 1, 2]` e `[4, 1, 3, 2]`; ambos devem dar os mesmos números.

**Exercício 3.** Leia `load_records` em `code/main.py` e mantenha a etapa de parsing, mas faça `yield` de cada `Record` em vez de adicioná-lo a uma lista. Use `save_records` com `make_dataset(200_000)` para criar o arquivo, depois compare `peak_bytes(lambda: load_records(path))` com `peak_bytes(lambda: sum(1 for _ in your_generator(path)))`. O gerador precisa ser consumido dentro do callable, caso contrário `peak_bytes` mede apenas a criação dele. Ele deve reportar um pico muito menor.

**Exercício 4.** Use `dot` como modelo para a versão em Python puro e chame-a uma vez para cada linha, depois use `np.array(matrix) @ np.array(vector)` para o NumPy. Cronometre ambos com `best_time` e imprima uma linha de tabela para cada tamanho; os dois resultados devem ser iguais antes de você comparar os tempos.

**Exercício 5.** Leia cada arquivo com `Path.read_text`, faça o parse com `ast.parse` e use `any(isinstance(node, ast.ListComp) for node in ast.walk(tree))` para testar uma construção. Conte cada arquivo uma única vez, porque a tabela em O conceito conta arquivos.

## Termos-chave

| Termo | O que as pessoas dizem | O que significa |
|-------|------------------------|-----------------|
| Iterável (*Iterable*) | "Algo sobre o qual dá para fazer loop" | Um objeto que `iter()` aceita, como uma lista, um arquivo ou um gerador |
| Iterador (*Iterator*) | "Um cursor" | Um objeto cujo método `__next__` retorna um item por chamada e levanta `StopIteration` no fim |
| Gerador (*Generator*) | "Uma lista preguiçosa" | Um iterador vindo de uma função com `yield` ou de uma expressão geradora. Ele cria cada item sob demanda e roda apenas uma vez. |
| Comprehension | "Um loop em uma linha" | Uma expressão que constrói uma list, dict ou set a partir de um iterável, com um filtro opcional |
| Closure | "Uma função dentro de uma função" | Uma função que guarda variáveis da função que a criou |
| Dataclass | "Uma struct" | Uma classe cujos métodos `__init__`, `__repr__` e `__eq__` o Python escreve a partir dos campos anotados |
| Gerenciador de contexto (*Context manager*) | "Um bloco with" | Um objeto que executa código de preparação no início de um bloco `with` e código de limpeza no final, mesmo após uma exceção |
| Seed | "O número aleatório" | O valor inicial de um gerador pseudoaleatório. A mesma seed gera a mesma sequência. |
| Código vetorizado | "Código rápido" | Código que aplica uma operação a um array inteiro, de modo que código compilado executa o loop |
| Broadcasting | "Casamento automático de formatos" | As regras do NumPy que combinam arrays de formatos diferentes reutilizando dimensões de tamanho 1, sem cópia |

## Leitura adicional

- [The Python Tutorial: Data Structures](https://docs.python.org/3/tutorial/datastructures.html): listas, tuplas, sets, dicts e comprehensions.
- [The Python Tutorial: Classes](https://docs.python.org/3/tutorial/classes.html): escopos, classes, iteradores e geradores.
- [dataclasses](https://docs.python.org/3/library/dataclasses.html): todas as opções do decorador, incluindo `frozen` e `field`.
- [collections](https://docs.python.org/3/library/collections.html): `Counter`, `defaultdict`, `deque` e os outros tipos de contêineres.
- [itertools](https://docs.python.org/3/library/itertools.html): `islice`, `chain`, `product`, `batched` e receitas que os combinam.
- [Sorting Techniques](https://docs.python.org/3/howto/sorting.html): funções `key`, ordenações estáveis e ordenações em várias chaves.
- [timeit](https://docs.python.org/3/library/timeit.html): como medir pequenos trechos de código e por que reportar o mínimo.
- [random](https://docs.python.org/3/library/random.html): o gerador global, instâncias de `random.Random` e reprodutibilidade.
- [PEP 255: Simple Generators](https://peps.python.org/pep-0255/): a proposta que adicionou `yield`, com os motivos de seu design.
- [NumPy: Broadcasting](https://numpy.org/doc/stable/user/basics.broadcasting.html): as regras completas de formato, com diagramas.
- [Harris et al., Array programming with NumPy, Nature 585, 2020](https://doi.org/10.1038/s41586-020-2649-2): o design do array NumPy e os motivos de sua velocidade.
