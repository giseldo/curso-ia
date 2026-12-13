# Introdução ao JAX

> O PyTorch muta tensores. O TensorFlow constrói grafos. O JAX compila funções puras. Esse último muda a forma como você pensa sobre deep learning.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 03 Lições 01-10, NumPy básico
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Escrever código de rede neural com funções puras usando a API funcional do JAX (`jax.numpy`, `jax.grad`, `jax.jit`, `jax.vmap`)
- Explicar a principal diferença de design entre a mutação imediata do PyTorch e o modelo de compilação funcional do JAX
- Aplicar compilação `jit` e vetorização `vmap` para acelerar loops de treinamento em comparação com Python ingênuo
- Treinar uma rede simples em JAX e contrastar o gerenciamento explícito de estado com a abordagem orientada a objetos do PyTorch

## O problema

Você sabe construir redes neurais em PyTorch. Você define um `nn.Module`, chama `.backward()`, avança o otimizador. Funciona. Milhões de pessoas usam.

Mas o PyTorch tem uma restrição embutida em seu DNA: ele rastreia operações imediatamente (*eagerly*), uma de cada vez, em Python. Cada `tensor + tensor` é um lançamento de kernel separado. Cada passo de treinamento reinterpreta o mesmo código Python. Isso funciona bem até você precisar treinar um modelo de 540 bilhões de parâmetros em 2.048 TPUs. Aí a sobrecarga (*overhead*) mata você.

O Google DeepMind treina o Gemini em JAX. A Anthropic treinou o Claude em JAX. Essas não são operações pequenas -- são as maiores execuções de treinamento de redes neurais da Terra. Eles escolheram o JAX porque ele trata seu loop de treinamento como um programa compilável, não como uma sequência de chamadas Python.

O JAX é NumPy com três superpoderes: diferenciação automática, compilação JIT para XLA e vetorização automática. Você escreve uma função que processa um exemplo. O JAX lhe dá uma função que processa um lote, calcula gradientes, compila para código de máquina e roda em múltiplos dispositivos. Tudo sem alterar a função original.

## O conceito

### A filosofia do JAX

O JAX é um framework funcional. Sem classes, sem estado mutável, sem método `.backward()`. Em vez disso:

| PyTorch | JAX |
|---------|-----|
| Classe `nn.Module` com estado | Função pura: `f(params, x) -> y` |
| `loss.backward()` | `jax.grad(loss_fn)(params, x, y)` |
| Execução imediata (*eager*) | Compilação JIT via XLA |
| Loop manual `for x in batch:` | Auto-vetorização `jax.vmap(f)` |
| `DataParallel` / `FSDP` | Auto-paralelismo `jax.pmap(f)` |
| `model.parameters()` mutável | Pytree imutável de arrays |

Isso não é uma preferência de estilo. É uma restrição de compilador. A compilação JIT exige funções puras -- mesmas entradas sempre produzem mesmas saídas, sem efeitos colaterais. Essa restrição é o que torna acelerações de 100x possíveis.

### jax.numpy: A superfície familiar

O JAX reimplementa a API do NumPy em aceleradores:

```python
import jax.numpy as jnp

a = jnp.array([1.0, 2.0, 3.0])
b = jnp.array([4.0, 5.0, 6.0])
c = jnp.dot(a, b)
```

Mesmos nomes de função. Mesmas regras de *broadcasting*. Mesma semântica de fatiamento (*slicing*). Mas os arrays vivem na GPU/TPU, e toda operação é rastreável pelo compilador.

Uma diferença crítica: arrays do JAX são imutáveis. Nada de `a[0] = 5`. Em vez disso: `a = a.at[0].set(5)`. Isso parece estranho por uma semana, depois faz sentido -- a imutabilidade é o que torna transformações como `grad`, `jit` e `vmap` composáveis.

### jax.grad: Autodiff funcional

O PyTorch anexa gradientes a tensores (`.grad`). O JAX anexa gradientes a funções.

```python
import jax

def f(x):
    return x ** 2

df = jax.grad(f)
df(3.0)
```

`jax.grad` recebe uma função e retorna uma nova função que calcula o gradiente. Sem chamada `.backward()`. Sem grafo computacional armazenado em tensores. O gradiente é apenas outra função que você pode chamar, compor ou compilar com JIT.

Isso se compõe arbitrariamente:

```python
d2f = jax.grad(jax.grad(f))
d2f(3.0)
```

Segundas derivadas. Terceiras derivadas. Jacobianos. Hessianos. Tudo compondo `grad`. O PyTorch também consegue fazer isso (`torch.autograd.functional.hessian`), mas é acoplado por fora. No JAX, é a base.

A restrição: `grad` só funciona em funções puras. Sem instruções `print` dentro (elas rodam durante o rastreamento, não na execução). Sem mutação de estado externo. Sem geração de números aleatórios sem gerenciamento explícito de chaves (*keys*).

### jit: Compilar para XLA

```python
@jax.jit
def train_step(params, x, y):
    loss = loss_fn(params, x, y)
    return loss

fast_step = jax.jit(train_step)
```

Na primeira chamada, o JAX rastreia (*traces*) a função -- ele registra quais operações acontecem, sem executá-las. Em seguida, entrega esse rastro ao XLA (Accelerated Linear Algebra), o compilador do Google para TPUs e GPUs. O XLA funde operações, elimina cópias de memória redundantes e gera código de máquina otimizado.

Chamadas subsequentes pulam o Python inteiramente. O código compilado roda no acelerador em velocidade de C++.

Quando o JIT ajuda:
- Passos de treinamento (mesma computação repetida milhares de vezes)
- Inferência (mesmo modelo, entradas diferentes)
- Qualquer função chamada mais de uma vez com entradas de formato semelhante

Quando o JIT atrapalha:
- Funções com fluxo de controle Python que depende de valores (`if x > 0` onde `x` é um array rastreado)
- Computações únicas (o custo de compilação excede o tempo de execução)
- Depuração (o rastreamento esconde a execução real)

A restrição de fluxo de controle é real. `jax.lax.cond` substitui `if/else`. `jax.lax.scan` substitui loops `for`. Isso não é opcional -- é o preço da compilação.

### vmap: Vetorização automática

Você escreve uma função que processa um exemplo:

```python
def predict(params, x):
    return jnp.dot(params['w'], x) + params['b']
```

`vmap` a eleva para processar um lote:

```python
batch_predict = jax.vmap(predict, in_axes=(None, 0))
```

`in_axes=(None, 0)` significa: não agrupe em lote sobre `params` (compartilhado), agrupe sobre o eixo 0 de `x`. Sem loop `for` manual. Sem redimensionamento. Sem propagação manual de dimensão de lote. O JAX descobre a dimensão do lote e vetoriza toda a computação.

Isso não é açúcar sintático. `vmap` gera código vetorizado fundido que roda 10-100x mais rápido que um loop Python. E ele se compõe com `jit` e `grad`:

```python
per_example_grads = jax.vmap(jax.grad(loss_fn), in_axes=(None, 0, 0))
```

Gradientes por exemplo. Uma linha. Isso é quase impossível no PyTorch sem gambiarras.

### pmap: Paralelismo de dados entre dispositivos

```python
parallel_step = jax.pmap(train_step, axis_name='devices')
```

`pmap` replica a função em todos os dispositivos disponíveis (GPUs/TPUs) e divide o lote. Dentro da função, `jax.lax.pmean` e `jax.lax.psum` sincronizam gradientes entre dispositivos.

O Google treina o Gemini em milhares de chips TPU v5e usando `pmap` (e seu sucessor `shard_map`). O modelo de programação: escreva a versão para um único dispositivo, envolva com `pmap`, pronto.

### Pytrees: A estrutura de dados universal

O JAX opera sobre "pytrees" -- combinações aninhadas de listas, tuplas, dicionários e arrays. Os parâmetros do seu modelo são uma pytree:

```python
params = {
    'layer1': {'w': jnp.zeros((784, 256)), 'b': jnp.zeros(256)},
    'layer2': {'w': jnp.zeros((256, 128)), 'b': jnp.zeros(128)},
    'layer3': {'w': jnp.zeros((128, 10)),  'b': jnp.zeros(10)},
}
```

Toda transformação do JAX -- `grad`, `jit`, `vmap` -- sabe como percorrer pytrees. `jax.tree.map(f, tree)` aplica `f` a cada folha. É assim que otimizadores atualizam todos os parâmetros de uma vez:

```python
params = jax.tree.map(lambda p, g: p - lr * g, params, grads)
```

Sem método `.parameters()`. Sem registro de parâmetros. A estrutura da árvore é o modelo.

### Funcional vs Orientado a Objetos

O PyTorch armazena estado dentro de objetos:

```python
class Model(nn.Module):
    def __init__(self):
        self.linear = nn.Linear(784, 10)

    def forward(self, x):
        return self.linear(x)
```

O JAX usa funções puras com estado explícito:

```python
def predict(params, x):
    return jnp.dot(x, params['w']) + params['b']
```

Os `params` são passados como argumento. Nada é armazenado. Nada é mutado. Isso torna cada função testável, composável e compilável. Também significa que você gerencia os parâmetros por conta própria -- ou usa uma biblioteca como Flax ou Equinox.

### O ecossistema JAX

O JAX fornece primitivos. Bibliotecas fornecem ergonomia:

| Biblioteca | Papel | Estilo |
|------------|-------|--------|
| **Flax** (Google) | Camadas de redes neurais | `nn.Module` com estado explícito |
| **Equinox** (Patrick Kidger) | Camadas de redes neurais | Baseado em Pytree, Pythônico |
| **Optax** (DeepMind) | Otimizadores + agendamentos de LR | Transformações de gradiente composáveis |
| **Orbax** (Google) | Checkpointing | Salvar/restaurar pytrees |
| **CLU** (Google) | Métricas + logging | Utilitários de loop de treinamento |

Optax é a biblioteca padrão de otimizadores. Ela separa a transformação de gradiente (Adam, SGD, clipping) da atualização dos parâmetros, tornando trivial compor:

```python
optimizer = optax.chain(
    optax.clip_by_global_norm(1.0),
    optax.adam(learning_rate=1e-3),
)
```

### Quando usar JAX vs PyTorch

| Fator | JAX | PyTorch |
|-------|-----|---------|
| Suporte a TPU | Primeira classe (Google construiu ambos) | Mantido pela comunidade (`torch_xla`) |
| Suporte a GPU | Bom (CUDA via XLA) | Melhor da categoria (CUDA nativo) |
| Depuração | Difícil (rastreamento + compilação) | Fácil (imediato, linha por linha) |
| Ecossistema | Focado em pesquisa (Flax, Equinox) | Massivo (HuggingFace, torchvision, etc.) |
| Contratação | Nicho (Google/DeepMind/Anthropic) | Mainstream (em todo lugar) |
| Treinamento em larga escala | Superior (XLA, pmap, mesh) | Bom (FSDP, DeepSpeed) |
| Velocidade de prototipagem | Mais lenta (sobrecarga funcional) | Mais rápida (mutar e rodar) |
| Inferência em produção | TensorFlow Serving, Vertex AI | TorchServe, Triton, ONNX |
| Quem usa | DeepMind (Gemini), Anthropic (Claude) | Meta (Llama), OpenAI (GPT), Stability AI |

A resposta honesta: use PyTorch a menos que tenha um motivo específico para usar JAX. Esses motivos são -- acesso a TPU, necessidade de gradientes por exemplo, treinamento multi-dispositivo em escala massiva ou trabalhar no Google/DeepMind/Anthropic.

### Números aleatórios no JAX

O JAX não tem um estado aleatório global. Toda operação aleatória exige uma chave PRNG explícita:

```python
key = jax.random.PRNGKey(42)
key1, key2 = jax.random.split(key)
w = jax.random.normal(key1, shape=(784, 256))
```

Isso é chato no início. Mas garante reprodutibilidade entre dispositivos e compilações -- uma propriedade que o `torch.manual_seed` do PyTorch não consegue garantir em configurações multi-GPU.

```figure
batchnorm-effect
```

## Construa na prática

### Passo 1: Configuração e dados

Vamos treinar uma MLP de 3 camadas no MNIST usando JAX e Optax. 784 entradas, duas camadas ocultas de 256 e 128 neurônios, 10 classes de saída.

```python
import jax
import jax.numpy as jnp
from jax import random
import optax

def get_mnist_data():
    from sklearn.datasets import fetch_openml
    mnist = fetch_openml('mnist_784', version=1, as_frame=False, parser='auto')
    X = mnist.data.astype('float32') / 255.0
    y = mnist.target.astype('int')
    X_train, X_test = X[:60000], X[60000:]
    y_train, y_test = y[:60000], y[60000:]
    return X_train, y_train, X_test, y_test
```

### Passo 2: Inicializar parâmetros

Sem classe. Apenas uma função que retorna uma pytree:

```python
def init_params(key):
    k1, k2, k3 = random.split(key, 3)
    scale1 = jnp.sqrt(2.0 / 784)
    scale2 = jnp.sqrt(2.0 / 256)
    scale3 = jnp.sqrt(2.0 / 128)
    params = {
        'layer1': {
            'w': scale1 * random.normal(k1, (784, 256)),
            'b': jnp.zeros(256),
        },
        'layer2': {
            'w': scale2 * random.normal(k2, (256, 128)),
            'b': jnp.zeros(128),
        },
        'layer3': {
            'w': scale3 * random.normal(k3, (128, 10)),
            'b': jnp.zeros(10),
        },
    }
    return params
```

Inicialização He, feita manualmente. Três chaves PRNG divididas a partir de uma semente. Todo peso é um array imutável em um dicionário aninhado.

### Passo 3: Forward Pass

```python
def forward(params, x):
    x = jnp.dot(x, params['layer1']['w']) + params['layer1']['b']
    x = jax.nn.relu(x)
    x = jnp.dot(x, params['layer2']['w']) + params['layer2']['b']
    x = jax.nn.relu(x)
    x = jnp.dot(x, params['layer3']['w']) + params['layer3']['b']
    return x

def loss_fn(params, x, y):
    logits = forward(params, x)
    one_hot = jax.nn.one_hot(y, 10)
    return -jnp.mean(jnp.sum(jax.nn.log_softmax(logits) * one_hot, axis=-1))
```

Funções puras. `params` entra, previsão sai. Sem `self`, sem estado armazenado. `loss_fn` calcula entropia cruzada do zero -- softmax, log, média negativa.

### Passo 4: Passo de treinamento compilado com JIT

```python
@jax.jit
def train_step(params, opt_state, x, y):
    loss, grads = jax.value_and_grad(loss_fn)(params, x, y)
    updates, opt_state = optimizer.update(grads, opt_state, params)
    params = optax.apply_updates(params, updates)
    return params, opt_state, loss

@jax.jit
def accuracy(params, x, y):
    logits = forward(params, x)
    preds = jnp.argmax(logits, axis=-1)
    return jnp.mean(preds == y)
```

`jax.value_and_grad` retorna tanto o valor da perda quanto os gradientes em uma única passagem. O decorador `@jax.jit` compila ambas as funções para XLA. Após a primeira chamada, cada passo de treinamento roda sem tocar no Python.

### Passo 5: Loop de treinamento

```python
optimizer = optax.adam(learning_rate=1e-3)

X_train, y_train, X_test, y_test = get_mnist_data()
X_train, X_test = jnp.array(X_train), jnp.array(X_test)
y_train, y_test = jnp.array(y_train), jnp.array(y_test)

key = random.PRNGKey(0)
params = init_params(key)
opt_state = optimizer.init(params)

batch_size = 128
n_epochs = 10

for epoch in range(n_epochs):
    key, subkey = random.split(key)
    perm = random.permutation(subkey, len(X_train))
    X_shuffled = X_train[perm]
    y_shuffled = y_train[perm]

    epoch_loss = 0.0
    n_batches = len(X_train) // batch_size
    for i in range(n_batches):
        start = i * batch_size
        xb = X_shuffled[start:start + batch_size]
        yb = y_shuffled[start:start + batch_size]
        params, opt_state, loss = train_step(params, opt_state, xb, yb)
        epoch_loss += loss

    train_acc = accuracy(params, X_train[:5000], y_train[:5000])
    test_acc = accuracy(params, X_test, y_test)
    print(f"Epoch {epoch + 1:2d} | Loss: {epoch_loss / n_batches:.4f} | "
          f"Train Acc: {train_acc:.4f} | Test Acc: {test_acc:.4f}")
```

10 épocas. ~97% de acurácia de teste. A primeira época é lenta (compilação JIT). As épocas 2-10 são rápidas.

Observe o que está faltando: sem `.zero_grad()`, sem `.backward()`, sem `.step()`. A atualização inteira é uma única chamada de função composta. Os gradientes são calculados, transformados pelo Adam e aplicados aos parâmetros -- tudo dentro de `train_step`.

## Use na prática

### Flax: O padrão do Google

Flax é a biblioteca de redes neurais mais comum no JAX. Ela traz o `nn.Module` de volta, mas com gerenciamento explícito de estado:

```python
import flax.linen as nn

class MLP(nn.Module):
    @nn.compact
    def __call__(self, x):
        x = nn.Dense(256)(x)
        x = nn.relu(x)
        x = nn.Dense(128)(x)
        x = nn.relu(x)
        x = nn.Dense(10)(x)
        return x

model = MLP()
params = model.init(jax.random.PRNGKey(0), jnp.ones((1, 784)))
logits = model.apply(params, x_batch)
```

Mesma estrutura que o PyTorch, mas `params` é separado do modelo. `model.init()` cria `params`. `model.apply(params, x)` executa o forward pass. O objeto do modelo não tem estado.

### Equinox: A alternativa Pythônica

Equinox (por Patrick Kidger) representa modelos como pytrees:

```python
import equinox as eqx

model = eqx.nn.MLP(
    in_size=784, out_size=10, width_size=256, depth=2,
    activation=jax.nn.relu, key=jax.random.PRNGKey(0)
)
logits = model(x)
```

O próprio modelo é uma pytree. Sem necessidade de `.apply()`. Os parâmetros são apenas as folhas do modelo. Isso é mais próximo de como o JAX pensa.

### Optax: Otimizadores composáveis

O Optax desacopla a transformação do gradiente da atualização:

```python
schedule = optax.warmup_cosine_decay_schedule(
    init_value=0.0, peak_value=1e-3,
    warmup_steps=1000, decay_steps=50000
)

optimizer = optax.chain(
    optax.clip_by_global_norm(1.0),
    optax.adamw(learning_rate=schedule, weight_decay=0.01),
)
```

*Gradient clipping*, *warmup* de taxa de aprendizado, *weight decay* -- tudo composto como uma cadeia de transformações. Cada transformação vê os gradientes, modifica-os e passa-os para a próxima. Nenhuma classe monolítica de otimizador.

## Entregue

**Instalação:**

```bash
pip install jax jaxlib optax flax
```

Para suporte a GPU:

```bash
pip install jax[cuda12]
```

Para TPU (Google Cloud):

```bash
pip install jax[tpu] -f https://storage.googleapis.com/jax-releases/libtpu_releases.html
```

**Pegadinhas de performance:**

- A primeira chamada JIT é lenta (compilação). Aqueça antes de fazer *benchmark*.
- Evite loops Python sobre arrays JAX dentro do JIT. Use `jax.lax.scan` ou `jax.lax.fori_loop`.
- `jax.debug.print()` funciona dentro do JIT. O `print()` regular não funciona.
- Faça *profiling* com `jax.profiler` ou TensorBoard. A compilação XLA pode esconder gargalos.
- O JAX pré-aloca 75% da memória da GPU por padrão. Defina `XLA_PYTHON_CLIENT_PREALLOCATE=false` para desativar.

**Checkpointing:**

```python
import orbax.checkpoint as ocp
checkpointer = ocp.PyTreeCheckpointer()
checkpointer.save('/tmp/model', params)
restored = checkpointer.restore('/tmp/model')
```

**Esta lição produz:**
- `outputs/prompt-jax-optimizer.md` -- um prompt para escolher a configuração certa de otimizador JAX
- `outputs/skill-jax-patterns.md` -- uma skill cobrindo padrões funcionais em JAX

## Exercícios

1. Adicione dropout à MLP. No JAX, o dropout exige uma chave PRNG -- passe uma chave através do forward pass e divida-a para cada camada de dropout. Compare a acurácia de teste com e sem.

2. Use `jax.vmap` para calcular gradientes por exemplo para um lote de 32 imagens do MNIST. Calcule a norma do gradiente para cada exemplo. Quais exemplos têm os maiores gradientes e por quê?

3. Substitua a função `forward` manual por uma `mlp_forward(params, x)` genérica que funciona para qualquer número de camadas. Use `jax.tree.leaves` para determinar a profundidade automaticamente.

4. Faça o *benchmark* do passo de treinamento com e sem `@jax.jit`. Cronometre 100 passos de cada. Qual é o tamanho da aceleração no seu hardware? Qual é o custo de compilação na primeira chamada?

5. Implemente *gradient clipping* compondo `optax.chain(optax.clip_by_global_norm(1.0), optax.adam(1e-3))`. Treine com e sem *clipping*. Plote a norma do gradiente ao longo do treinamento para ver o efeito.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| XLA | "A coisa que deixa o JAX rápido" | Accelerated Linear Algebra -- um compilador que funde operações e gera kernels otimizados de GPU/TPU a partir de um grafo computacional |
| JIT | "Compilação just-in-time" | O JAX rastreia a função na primeira chamada, compila para XLA e depois roda a versão compilada nas chamadas subsequentes |
| Função pura | "Sem efeitos colaterais" | Uma função onde a saída depende apenas das entradas -- sem estado global, sem mutação, sem aleatoriedade sem chaves explícitas |
| vmap | "Auto-batching" | Transforma uma função que processa um exemplo em uma que processa um lote, sem reescrever |
| pmap | "Auto-paralelismo" | Replica uma função em múltiplos dispositivos e divide o lote de entrada |
| Pytree | "Dicionário aninhado de arrays" | Qualquer estrutura aninhada de listas, tuplas, dicionários e arrays que o JAX pode percorrer e transformar |
| Rastreamento (Tracing) | "Gravar a computação" | O JAX executa a função com valores abstratos para construir um grafo computacional, sem calcular resultados reais |
| Autodiff funcional | "grad de uma função" | Calcular derivadas transformando funções, não anexando armazenamento de gradiente a tensores |
| Optax | "Biblioteca de otimizadores do JAX" | Uma biblioteca composável de transformações de gradiente -- Adam, SGD, clipping, agendamento -- que se encadeiam |
| Flax | "O nn.Module do JAX" | Biblioteca de redes neurais do Google para JAX, adicionando abstrações de camada enquanto mantém o estado explícito |

## Leitura adicional

- Documentação do JAX: https://jax.readthedocs.io/ -- os docs oficiais, com excelentes tutoriais sobre `grad`, `jit` e `vmap`
- "JAX: composable transformations of Python+NumPy programs" (Bradbury et al., 2018) -- o artigo original explicando a filosofia de design
- Documentação do Flax: https://flax.readthedocs.io/ -- biblioteca de redes neurais do Google para JAX
- Patrick Kidger, "Equinox: neural networks in JAX via callable PyTrees and filtered transformations" (2021) -- a alternativa Pythônica ao Flax
- DeepMind, "Optax: composable gradient transformation and optimisation" -- a biblioteca padrão de otimizadores
- "You Don't Know JAX" (Colin Raffel, 2020) -- um guia prático de pegadinhas e padrões do JAX, de um dos autores do T5
