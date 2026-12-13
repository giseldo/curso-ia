# Estabilidade Numérica

> Ponto flutuante é uma abstração que vaza. Ele vai morder você durante o treinamento, e você não vai ver chegando.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01-04
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar softmax e log-sum-exp numericamente estáveis usando o truque da subtração do máximo
- Identificar overflow, underflow e cancelamento catastrófico em computações de ponto flutuante
- Verificar gradientes analíticos contra gradientes numéricos usando diferenças finitas centradas
- Explicar por que `bfloat16` é preferível a `float16` para treinamento e como o escalonamento de perda (loss scaling) evita o underflow de gradientes

## O problema

Seu modelo treina por três horas e então a perda (loss) vira NaN. Você adiciona um `print`. Os logits estão normais no passo 9.000. No passo 9.001 eles são `inf`. No passo 9.002 todo gradiente é `nan` e o treinamento morreu.

Ou: seu modelo treina até o fim, mas a acurácia é 2% pior do que o artigo afirma. Você verifica tudo. A arquitetura bate. Os hiperparâmetros batem. Os dados batem. O problema é que o artigo usou float32 e você usou float16 sem o escalonamento adequado. Trinta e dois bits de erro de arredondamento acumulado devoraram silenciosamente a sua acurácia.

Ou: você implementa a perda de entropia cruzada (cross-entropy loss) do zero. Funciona em logits pequenos. Quando os logits passam de 100, retorna `inf`. O softmax sofreu overflow porque `exp(100)` é maior do que float32 consegue representar. Todo framework de ML lida com isso com um truque de duas linhas. Você não sabia que o truque existia.

Estabilidade numérica não é uma preocupação teórica. É a diferença entre uma execução de treinamento que funciona e uma que falha silenciosamente. Todo bug sério de ML que você vai depurar eventualmente se resume a ponto flutuante.

## O conceito

### IEEE 754: Como computadores armazenam números reais

Computadores armazenam números reais como valores de ponto flutuante seguindo o padrão IEEE 754. Um float tem três partes: um bit de sinal, um expoente e uma mantissa (significando).

```
Layout do Float32 (32 bits no total):
[1 sinal] [8 expoente] [23 mantissa]

Valor = (-1)^sinal * 2^(expoente - 127) * 1.mantissa
```

A mantissa determina a precisão (quantos dígitos significativos). O expoente determina o intervalo (quão grande ou pequeno um número pode ser).

```
Formato    Bits   Expoente  Mantissa  Dígitos decimais  Intervalo (aprox.)
float64    64     11        52        ~15-16            +/- 1.8e308
float32    32     8         23        ~7-8              +/- 3.4e38
float16    16     5         10        ~3-4              +/- 65,504
bfloat16   16     8         7         ~2-3              +/- 3.4e38
```

`float32` dá cerca de 7 dígitos decimais de precisão. Isso significa que ele consegue distinguir 1.0000001 de 1.0000002, mas não 1.00000001 de 1.00000002. Depois de 7 dígitos, tudo é ruído de arredondamento.

`float16` dá cerca de 3 dígitos. O maior número que ele pode representar é 65.504. Isso é assustadoramente pequeno para ML, onde logits, gradientes e ativações rotineiramente ultrapassam esse valor.

`bfloat16` é a resposta do Google ao problema de intervalo do float16. Ele tem o mesmo expoente de 8 bits do float32 (mesmo intervalo, até 3.4e38), mas apenas 7 bits de mantissa (menos precisão que o float16). Para treinar redes neurais, o intervalo importa mais que a precisão, então o bfloat16 geralmente vence.

### Por que 0.1 + 0.2 != 0.3

O número 0.1 não pode ser representado exatamente em ponto flutuante binário. Na base 2, é uma dízima periódica:

```
0.1 em binário = 0.0001100110011001100110011... (repetindo para sempre)
```

O `float32` trunca isso para 23 bits de mantissa. O valor armazenado é aproximadamente 0.100000001490116. Da mesma forma, 0.2 é armazenado como aproximadamente 0.200000002980232. A soma deles é 0.300000004470348, e não 0.3.

```
Em Python:
>>> 0.1 + 0.2
0.30000000000000004

>>> 0.1 + 0.2 == 0.3
False
```

Isso importa para ML porque:

1. Comparações de perda como `if loss < threshold` podem dar respostas erradas
2. Acumular muitos valores pequenos (atualizações de gradiente ao longo de milhares de passos) desvia da soma verdadeira
3. Checksums e testes de reprodutibilidade falham se você comparar floats com `==`

A correção: nunca compare floats com `==`. Use `abs(a - b) < epsilon` ou `math.isclose()`.

### Cancelamento catastrófico

Quando você subtrai dois números de ponto flutuante quase iguais, os dígitos significativos se cancelam e você fica com ruído de arredondamento promovido aos dígitos principais.

```
a = 1.0000001    (armazenado como 1.00000011920929 em float32)
b = 1.0000000    (armazenado como 1.00000000000000 em float32)

Diferença real:   0.0000001
Calculada:        0.00000011920929

Erro relativo: 19.2%
```

Isso é um erro relativo de 19% em uma única subtração. Em ML, isso acontece sempre que você:

- Calcula a variância de dados com média grande: $\mathbb{E}[x^2] - \mathbb{E}[x]^2$ quando $\mathbb{E}[x]$ é grande
- Subtrai log-probabilidades quase iguais
- Calcula gradientes por diferenças finitas com um épsilon pequeno demais

A correção: reorganize as fórmulas para evitar subtrair números grandes e quase iguais. Para variância, use o algoritmo de Welford ou centralize os dados primeiro. Para log-probabilidades, trabalhe em espaço logarítmico do início ao fim.

### Overflow e Underflow

Overflow acontece quando um resultado é grande demais para ser representado. Underflow acontece quando é pequeno demais (mais próximo de zero do que o menor número positivo representável).

```
Limites do Float32:
  Máximo:                    3.4028235e+38
  Mínimo positivo (normal):  1.175e-38
  Mínimo positivo (denorm):  1.401e-45
  Overflow:                  qualquer coisa > 3.4e38 vira inf
  Underflow:                 qualquer coisa < 1.4e-45 vira 0.0
```

A função `exp()` é a principal fonte de overflow em ML:

```
exp(88.7)  = 3.40e+38   (mal cabe em float32)
exp(89.0)  = inf         (overflow)
exp(-87.3) = 1.18e-38   (por pouco acima do underflow)
exp(-104)  = 0.0         (underflow para zero)
```

A função `log()` atinge a outra direção:

```
log(0.0)   = -inf
log(-1.0)  = nan
log(1e-45) = -103.3      (ok)
log(1e-46) = -inf        (a entrada sofreu underflow para 0, depois log(0) = -inf)
```

Em ML, `exp()` aparece no softmax, na sigmoide e em cálculos de probabilidade. `log()` aparece na entropia cruzada, log-verossimilhanças e divergência KL. A combinação `log(exp(x))` é um campo minado sem os truques certos.

### O truque Log-Sum-Exp

Calcular `log(sum(exp(x_i)))` diretamente é numericamente perigoso. Se algum `x_i` for grande, `exp(x_i)` sofre overflow. Se todos os `x_i` forem muito negativos, todo `exp(x_i)` sofre underflow para zero e `log(0)` é `-inf`.

O truque: subtraia o valor máximo antes de exponenciar.

```math
\log\left(\sum_i \exp(x_i)\right) = \max(x) + \log\left(\sum_i \exp(x_i - \max(x))\right)
```

Por que isso funciona: após subtrair `max(x)`, o maior expoente é `exp(0) = 1`. Nenhum overflow é possível. Pelo menos um termo na soma é 1, então a soma é pelo menos 1, e `log(1) = 0`. Nenhum underflow para `-inf` é possível.

Prova:

```math
\begin{aligned}
& \log\left(\sum_i \exp(x_i)\right) \\
&= \log\left(\sum_i \exp(x_i - c + c)\right) && \text{(soma e subtrai } c\text{)} \\
&= \log\left(\sum_i \exp(x_i - c) \cdot \exp(c)\right) && (\exp(a+b) = \exp(a) \cdot \exp(b)) \\
&= \log\left(\exp(c) \cdot \sum_i \exp(x_i - c)\right) && \text{(coloca } \exp(c)\text{ em evidência)} \\
&= c + \log\left(\sum_i \exp(x_i - c)\right) && (\log(a \cdot b) = \log(a) + \log(b))
\end{aligned}
```

Defina `c = max(x)` e o overflow é eliminado.

Esse truque aparece em toda parte em ML:
- Normalização softmax
- Cálculo da perda de entropia cruzada (cross-entropy)
- Soma de log-probabilidades em modelos de sequência
- Mistura de Gaussianas
- Inferência variacional

### Por que o Softmax precisa do truque de subtração do máximo

O softmax converte logits em probabilidades:

```math
\mathop{\mathrm{softmax}}(x_i) = \frac{\exp(x_i)}{\sum_j \exp(x_j)}
```

Sem o truque, logits como [100, 101, 102] causam overflow:

```
exp(100) = 2.69e43
exp(101) = 7.31e43
exp(102) = 1.99e44
soma     = 2.99e44

2.69e43 > 3.4e38, o máximo do float32, então todo termo sofre overflow.
exp(88.7) já está no limite do float32.
exp(100) = inf em float32.
```

Com o truque, subtraia max(x) = 102:

```
exp(100 - 102) = exp(-2) = 0.135
exp(101 - 102) = exp(-1) = 0.368
exp(102 - 102) = exp(0)  = 1.000
soma = 1.503

softmax = [0.090, 0.245, 0.665]
```

As probabilidades são idênticas. A computação é segura. Isso não é uma otimização. É um requisito para corretude.

### NaN e Inf: Detecção e Prevenção

`nan` (Not a Number) e `inf` (infinito) propagam-se viralmente pela computação. Um único `nan` em uma atualização de gradiente torna o peso `nan`, o que torna toda saída subsequente `nan`. O treinamento morre em um único passo.

Como `inf` aparece:
- `exp()` de um número positivo grande
- Divisão por zero: `1.0 / 0.0`
- Overflow de `float32` em acumulações

Como `nan` aparece:
- `0.0 / 0.0`
- `inf - inf`
- `inf * 0`
- `sqrt()` de um número negativo
- `log()` de um número negativo
- Qualquer aritmética envolvendo um `nan` existente

Detecção:

```python
import math

math.isnan(x)       # True if x is nan
math.isinf(x)       # True if x is +inf or -inf
math.isfinite(x)    # True if x is neither nan nor inf
```

Estratégias de prevenção:

1. Limite (clamp) as entradas para `exp()`: `exp(clamp(x, -80, 80))`
2. Adicione épsilon aos denominadores: `x / (y + 1e-8)`
3. Adicione épsilon dentro do `log()`: `log(x + 1e-8)`
4. Use implementações estáveis (log-sum-exp, softmax estável)
5. Gradient clipping para evitar explosão de pesos
6. Verifique se há `nan`/`inf` após cada forward pass durante a depuração

### Verificação numérica de gradientes (Gradient Checking)

Gradientes analíticos (do backpropagation) podem ter bugs. A verificação numérica de gradientes os valida calculando gradientes com diferenças finitas.

A fórmula da diferença centrada:

```math
\frac{df}{dx} \approx \frac{f(x + h) - f(x - h)}{2h}
```

Isso tem precisão $O(h^2)$, muito melhor que a diferença progressiva $(f(x+h) - f(x)) / h$, que é apenas $O(h)$.

Escolhendo $h$: grande demais e a aproximação fica errada. Pequeno demais e o cancelamento catastrófico destrói a resposta. `h = 1e-5` a `1e-7` é o típico.

A verificação: calcule a diferença relativa entre os gradientes analítico e numérico.

```math
\text{relative\_error} = \frac{\lvert \text{grad}_{\text{analytical}} - \text{grad}_{\text{numerical}} \rvert}{\max(\lvert \text{grad}_{\text{analytical}} \rvert, \lvert \text{grad}_{\text{numerical}} \rvert, 10^{-8})}
```

Regras práticas:
- relative_error < 1e-7: perfeito, o gradiente está correto
- relative_error < 1e-5: aceitável, provavelmente correto
- relative_error > 1e-3: algo está errado
- relative_error > 1: o gradiente está completamente errado

Sempre verifique gradientes ao implementar uma nova camada ou função de perda. O PyTorch fornece `torch.autograd.gradcheck()` para isso.

### Treinamento com precisão mista (Mixed Precision Training)

GPUs modernas possuem hardware especializado (Tensor Cores) que calculam multiplicações de matrizes em float16 de 2 a 8x mais rápido que em float32. O treinamento com precisão mista explora isso:

```
1. Manter cópia mestre dos pesos em float32
2. Forward pass em float16 (rápido)
3. Calcular perda em float32 (evita overflow)
4. Backward pass em float16 (rápido)
5. Escalonar gradientes para float32
6. Atualizar pesos mestres em float32
```

O problema do treinamento puro em float16: gradientes são frequentemente muito pequenos (1e-8 ou menores). O float16 sofre underflow e zera qualquer coisa abaixo de ~6e-8. Seu modelo para de aprender porque todas as atualizações de gradiente são zero.

A correção é o escalonamento de perda (loss scaling):

```
1. Multiplicar a perda por um fator de escala grande (ex.: 1024)
2. O backward pass calcula gradientes de (loss * 1024)
3. Todos os gradientes ficam 1024x maiores (empurrados acima do underflow do float16)
4. Dividir os gradientes por 1024 antes de atualizar os pesos
5. Efeito líquido: mesma atualização, mas sem underflow
```

O loss scaling dinâmico ajusta o fator de escala automaticamente. Comece com um valor alto (65536). Se os gradientes sofrerem overflow para `inf`, divida por dois. Se $N$ passos passarem sem overflow, dobre o valor.

### bfloat16 vs float16: Por que bfloat16 vence no treinamento

```
float16:   [1 sinal] [5 expoente]  [10 mantissa]
bfloat16:  [1 sinal] [8 expoente]  [7 mantissa]
```

`float16` tem mais precisão (10 bits de mantissa vs 7), mas intervalo limitado (máx. ~65.504). `bfloat16` tem menos precisão, mas o mesmo intervalo do `float32` (máx. ~3.4e38).

Para treinar redes neurais:

- Ativações e logits regularmente ultrapassam 65.504 durante picos de treinamento. `float16` sofre overflow; `bfloat16` aguenta.
- Loss scaling é obrigatório com `float16`, mas geralmente desnecessário com `bfloat16` porque seu intervalo cobre o espectro de magnitudes dos gradientes.
- `bfloat16` é um truncamento simples de `float32`: descarte os 16 bits inferiores da mantissa. A conversão é trivial e sem perdas no expoente.

`float16` é preferido para inferência, onde os valores são limitados e a precisão importa mais. `bfloat16` é preferido para treinamento, onde o intervalo importa mais. É por isso que TPUs e GPUs NVIDIA modernas (A100, H100) têm suporte nativo a `bfloat16`.

### Gradient Clipping

Gradientes explosivos acontecem quando os gradientes crescem exponencialmente através de muitas camadas (comum em RNNs, redes profundas e transformers). Um único gradiente grande pode corromper todos os pesos em um passo.

Dois tipos de clipping:

**Clip por valor (clip by value):** limita cada elemento do gradiente independentemente.

```
grad = clamp(grad, -max_val, max_val)
```

Simples, mas pode mudar a direção do vetor gradiente.

**Clip por norma (clip by norm):** escala todo o vetor gradiente para que sua norma não exceda um limite.

```
if ||grad|| > max_norm:
    grad = grad * (max_norm / ||grad||)
```

Preserva a direção do gradiente. É o que `torch.nn.utils.clip_grad_norm_()` faz. É a escolha padrão.

Valores típicos: `max_norm=1.0` para transformers, `max_norm=0.5` para RL, `max_norm=5.0` para redes mais simples.

Gradient clipping não é gambiarra. É um mecanismo de segurança. Sem ele, um único batch anômalo pode produzir um gradiente grande o suficiente para arruinar semanas de treinamento.

### Camadas de normalização como estabilizadores numéricos

Batch normalization, layer normalization e RMS normalization são geralmente apresentados como regularizadores que ajudam o treinamento a convergir. Eles também são estabilizadores numéricos.

Sem normalização, ativações podem crescer ou encolher exponencialmente através das camadas:

```
Camada 1:  valores em [0, 1]
Camada 5:  valores em [0, 100]
Camada 10: valores em [0, 10,000]
Camada 50: valores em [0, inf]
```

A normalização recentraliza e reescala as ativações em cada camada:

```math
\mathop{\mathrm{LayerNorm}}(x) = \frac{x - \mathop{\mathrm{mean}}(x)}{\mathop{\mathrm{std}}(x) + \epsilon} \cdot \gamma + \beta
```

O `epsilon` (tipicamente 1e-5) evita divisão por zero quando todas as ativações são idênticas. Os parâmetros aprendidos `gamma` e `beta` permitem que a rede restaure qualquer escala necessária.

Isso mantém os valores em um intervalo numericamente seguro por toda a rede, evitando tanto overflow no forward pass quanto explosão de gradientes no backward pass.

### Bugs numéricos comuns em ML

**Bug: A perda vira NaN após algumas épocas.**
Causa: os logits cresceram demais e o softmax sofreu overflow. Ou a taxa de aprendizado está alta demais e os pesos divergiram.
Correção: use softmax estável (subtração do máximo), reduza a taxa de aprendizado, adicione gradient clipping.

**Bug: A perda fica presa em log(num_classes).**
Causa: as saídas do modelo são probabilidades quase uniformes. Geralmente significa que os gradientes estão desaparecendo ou o modelo não está aprendendo nada.
Correção: verifique se os rótulos dos dados estão corretos, verifique a função de perda, verifique se há ReLUs mortas.

**Bug: A acurácia de validação é 1-3% menor do que o esperado.**
Causa: precisão mista sem loss scaling adequado. O underflow de gradientes zera silenciosamente pequenas atualizações.
Correção: habilite o loss scaling dinâmico ou mude para bfloat16.

**Bug: As normas dos gradientes são 0.0 para algumas camadas.**
Causa: neurônios ReLU mortos (todas as entradas negativas) ou underflow de float16.
Correção: use LeakyReLU ou GELU, use escalonamento de gradientes, verifique a inicialização dos pesos.

**Bug: O modelo funciona em uma GPU, mas dá resultados diferentes em outra.**
Causa: ordem não determinística de acumulação em ponto flutuante. Reduções paralelas na GPU somam em ordens diferentes em hardwares diferentes, e a adição em ponto flutuante não é associativa.
Correção: aceite pequenas diferenças (1e-6), ou defina `torch.use_deterministic_algorithms(True)` e aceite a penalidade de velocidade.

**Bug: `exp()` retorna `inf` no cálculo da perda.**
Causa: logits brutos passados para `exp()` sem o truque da subtração do máximo.
Correção: use `torch.nn.functional.log_softmax()`, que implementa log-sum-exp internamente.

**Bug: O treinamento diverge após mudar de float32 para float16.**
Causa: float16 não consegue representar magnitudes de gradiente abaixo de 6e-8 nem ativações acima de 65.504.
Correção: use precisão mista com loss scaling (AMP), ou use bfloat16.

```figure
logsumexp-stability
```

## Construa na prática

### Passo 1: Demonstrar os limites de precisão do ponto flutuante

```python
print("=== Floating Point Precision ===")
print(f"0.1 + 0.2 = {0.1 + 0.2}")
print(f"0.1 + 0.2 == 0.3? {0.1 + 0.2 == 0.3}")
print(f"Difference: {(0.1 + 0.2) - 0.3:.2e}")
```

### Passo 2: Implementar softmax ingênuo vs estável

```python
import math

def softmax_naive(logits):
    exps = [math.exp(z) for z in logits]
    total = sum(exps)
    return [e / total for e in exps]

def softmax_stable(logits):
    max_logit = max(logits)
    exps = [math.exp(z - max_logit) for z in logits]
    total = sum(exps)
    return [e / total for e in exps]

safe_logits = [2.0, 1.0, 0.1]
print(f"Naive:  {softmax_naive(safe_logits)}")
print(f"Stable: {softmax_stable(safe_logits)}")

dangerous_logits = [100.0, 101.0, 102.0]
print(f"Stable: {softmax_stable(dangerous_logits)}")
# softmax_naive(dangerous_logits) retornaria [nan, nan, nan]
```

### Passo 3: Implementar log-sum-exp estável

```python
def logsumexp_naive(values):
    return math.log(sum(math.exp(v) for v in values))

def logsumexp_stable(values):
    c = max(values)
    return c + math.log(sum(math.exp(v - c) for v in values))

safe = [1.0, 2.0, 3.0]
print(f"Naive:  {logsumexp_naive(safe):.6f}")
print(f"Stable: {logsumexp_stable(safe):.6f}")

large = [500.0, 501.0, 502.0]
print(f"Stable: {logsumexp_stable(large):.6f}")
# logsumexp_naive(large) retorna inf
```

### Passo 4: Implementar entropia cruzada estável

```python
def cross_entropy_naive(true_class, logits):
    probs = softmax_naive(logits)
    return -math.log(probs[true_class])

def cross_entropy_stable(true_class, logits):
    max_logit = max(logits)
    shifted = [z - max_logit for z in logits]
    log_sum_exp = math.log(sum(math.exp(s) for s in shifted))
    log_prob = shifted[true_class] - log_sum_exp
    return -log_prob

logits = [2.0, 5.0, 1.0]
true_class = 1
print(f"Naive:  {cross_entropy_naive(true_class, logits):.6f}")
print(f"Stable: {cross_entropy_stable(true_class, logits):.6f}")
```

### Passo 5: Verificação de gradientes

```python
def numerical_gradient(f, x, h=1e-5):
    grad = []
    for i in range(len(x)):
        x_plus = x[:]
        x_minus = x[:]
        x_plus[i] += h
        x_minus[i] -= h
        grad.append((f(x_plus) - f(x_minus)) / (2 * h))
    return grad

def check_gradient(analytical, numerical, tolerance=1e-5):
    for i, (a, n) in enumerate(zip(analytical, numerical)):
        denom = max(abs(a), abs(n), 1e-8)
        rel_error = abs(a - n) / denom
        status = "OK" if rel_error < tolerance else "FAIL"
        print(f"  param {i}: analytical={a:.8f} numerical={n:.8f} "
              f"rel_error={rel_error:.2e} [{status}]")

def f(params):
    x, y = params
    return x**2 + 3*x*y + y**3

def f_grad(params):
    x, y = params
    return [2*x + 3*y, 3*x + 3*y**2]

point = [2.0, 1.0]
analytical = f_grad(point)
numerical = numerical_gradient(f, point)
check_gradient(analytical, numerical)
```

## Use na prática

### Simulação de precisão mista

```python
import struct

def float32_to_float16_round(x):
    packed = struct.pack('f', x)
    f32 = struct.unpack('f', packed)[0]
    packed16 = struct.pack('e', f32)
    return struct.unpack('e', packed16)[0]

def simulate_bfloat16(x):
    packed = struct.pack('f', x)
    as_int = int.from_bytes(packed, 'little')
    truncated = as_int & 0xFFFF0000
    repacked = truncated.to_bytes(4, 'little')
    return struct.unpack('f', repacked)[0]
```

### Gradient clipping

```python
def clip_by_norm(gradients, max_norm):
    total_norm = math.sqrt(sum(g**2 for g in gradients))
    if total_norm > max_norm:
        scale = max_norm / total_norm
        return [g * scale for g in gradients]
    return gradients

grads = [10.0, 20.0, 30.0]
clipped = clip_by_norm(grads, max_norm=5.0)
print(f"Original norm: {math.sqrt(sum(g**2 for g in grads)):.2f}")
print(f"Clipped norm:  {math.sqrt(sum(g**2 for g in clipped)):.2f}")
print(f"Direction preserved: {[c/clipped[0] for c in clipped]} == {[g/grads[0] for g in grads]}")
```

### Detecção de NaN/Inf

```python
def check_tensor(name, values):
    has_nan = any(math.isnan(v) for v in values)
    has_inf = any(math.isinf(v) for v in values)
    if has_nan or has_inf:
        print(f"WARNING {name}: nan={has_nan} inf={has_inf}")
        return False
    return True

check_tensor("good", [1.0, 2.0, 3.0])
check_tensor("bad",  [1.0, float('nan'), 3.0])
check_tensor("ugly", [1.0, float('inf'), 3.0])
```

Veja `code/numerical.py` para implementações completas com todos os casos extremos demonstrados. O arquivo `code/numerical.ts` é uma versão em TypeScript com as mesmas funções e demonstrações.

## Entregue

Esta lição produz:
- `code/numerical.py` com softmax estável, log-sum-exp, entropia cruzada, verificação de gradientes e simulação de precisão mista
- `outputs/prompt-numerical-debugger.md` para diagnosticar NaN/Inf e problemas numéricos no treinamento

Essas implementações estáveis reaparecem na Fase 3 ao construir o loop de treinamento e na Fase 4 ao implementar mecanismos de atenção.

## Exercícios

1. **Cancelamento catastrófico.** Calcule a variância de [1000000.0, 1000001.0, 1000002.0] usando a fórmula ingênua $\mathbb{E}[x^2] - \mathbb{E}[x]^2$ em float32. Depois calcule usando o algoritmo online de Welford. Compare os erros contra a variância verdadeira (0.6667).

2. **Caça à precisão.** Encontre o menor valor positivo float32 `x` tal que `1.0 + x == 1.0` em Python. Esse é o épsilon de máquina. Verifique se ele corresponde a `numpy.finfo(numpy.float32).eps`.

3. **Casos extremos de log-sum-exp.** Teste sua função `logsumexp_stable` com: (a) todos os valores iguais, (b) um valor muito maior que o restante, (c) todos os valores muito negativos (-1000). Verifique que ela retorna resultados corretos onde a versão ingênua falha.

4. **Verificação de gradiente de uma camada de rede neural.** Implemente uma única camada linear `y = Wx + b` e seu backward pass analítico. Use `numerical_gradient` para verificar a corretude em uma matriz de pesos 3x2.

5. **Experimento de loss scaling.** Simule o treinamento com float16: crie gradientes aleatórios no intervalo [1e-9, 1e-3], converta para float16 e meça qual fração vira zero. Depois aplique loss scaling (multiplique por 1024), converta para float16, escale de volta e meça a fração de zeros novamente.

### Dicas

**Exercício 1.** Converta os três valores com `np.float32` antes de elevá-los ao quadrado e então chame `variance_naive` e `welford_variance`. Um valor próximo de $10^{12}$ em float32 tem espaçamento muito maior que 1, então espere que o resultado ingênuo fique longe de 0.6667 e que o resultado de Welford fique próximo.

**Exercício 2.** Comece com `x = np.float32(1.0)` e divida pela metade enquanto `np.float32(1.0) + x != np.float32(1.0)`. Mantenha todos os valores em float32 e depois compare o último valor que ainda alterou a soma com `numpy.finfo(numpy.float32).eps`, que é $2^{-23}$.

**Exercício 3.** Preveja cada resposta primeiro. Para $n$ valores iguais $c$, o resultado é $c + \ln n$. Para um valor grande, o resultado é próximo desse valor. Para valores próximos de -1000, o resultado fica próximo de $-1000 + \ln n$, enquanto `logsumexp_naive` retorna `-inf` porque cada exponencial sofre underflow para 0.

**Exercício 4.** Para $y = Wx + b$ com uma perda $L$, o gradiente para $W$ é o produto externo do gradiente vindo de cima (upstream) e $x$. Envolva a perda como uma função de $W$ achatado (flattened), chame `numerical_gradient` e passe ambos os resultados para `check_gradient`.

**Exercício 5.** Amostre as magnitudes em escala logarítmica com `10 ** np.random.uniform(-9, -3, n)` e converta com `np.float16`. Float16 não consegue manter valores abaixo de aproximadamente $6 \times 10^{-8}$, então espere que cerca de um quarto dos valores vire zero antes do escalonamento e quase nenhum depois de multiplicar por 1024.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| IEEE 754 | "O padrão de float" | Padrão internacional que define formatos binários de ponto flutuante, regras de arredondamento e valores especiais (inf, nan). Toda CPU e GPU moderna o implementa. |
| Épsilon de máquina (Machine epsilon) | "O limite de precisão" | O menor valor $e$ tal que $1.0 + e \ne 1.0$ em um dado formato de float. Para float32, é cerca de 1.19e-7. |
| Cancelamento catastrófico | "Perda de precisão na subtração" | Quando subtrair números de ponto flutuante quase iguais cancela os dígitos significativos e o ruído de arredondamento domina o resultado. |
| Overflow | "Número grande demais" | Um resultado excede o valor máximo representável e vira inf. `exp(89)` sofre overflow em float32. |
| Underflow | "Número pequeno demais" | Um resultado fica mais perto de zero do que o menor número positivo representável e vira 0.0. `exp(-104)` sofre underflow em float32. |
| Truque Log-sum-exp | "Subtraia o máximo primeiro" | Calcular $\log(\sum \exp(x))$ colocando $\exp(\max(x))$ em evidência para evitar overflow e underflow. Usado em softmax, entropia cruzada e matemática de log-probabilidade. |
| Softmax estável | "Softmax que não explode" | Subtrair $\max(\text{logits})$ antes de exponenciar. Resultado numericamente idêntico, sem possibilidade de overflow. |
| Gradient checking | "Verificar seu backprop" | Comparar gradientes analíticos do backpropagation com gradientes numéricos de diferenças finitas para capturar bugs de implementação. |
| Precisão mista (Mixed precision) | "Float16 no forward, float32 no backward" | Usar floats de menor precisão para operações críticas de velocidade e floats de maior precisão para operações numericamente sensíveis. Aceleração típica de 2-3x. |
| Loss scaling | "Evitar underflow de gradiente" | Multiplicar a perda por uma constante grande antes do backprop para que os gradientes permaneçam no intervalo representável do float16 e depois dividir pela mesma constante antes de atualizar os pesos. |
| bfloat16 | "Brain floating point" | Formato de 16 bits do Google com 8 bits de expoente (mesmo intervalo do float32) e 7 bits de mantissa (menos precisão que o float16). Preferido para treinamento. |
| Gradient clipping | "Limitar a norma do gradiente" | Escalar o vetor gradiente para que sua norma não exceda um limite. Evita que gradientes explosivos arruínem os pesos. |
| NaN | "Not a Number" | Valor especial de float gerado por operações indefinidas (0/0, inf-inf, sqrt(-1)). Propaga-se por toda aritmética subsequente. |
| Inf | "Infinito" | Valor especial de float gerado por overflow ou divisão por zero. Pode se combinar para produzir NaN (inf - inf, inf * 0). |
| Gradiente numérico | "Derivada por força bruta" | Aproximar uma derivada avaliando $f(x+h)$ e $f(x-h)$ e dividindo por $2h$. Lento, mas confiável para verificação. |

## Leitura complementar

- [What Every Computer Scientist Should Know About Floating-Point Arithmetic (Goldberg 1991)](https://docs.oracle.com/cd/E19957-01/806-3568/ncg_goldberg.html) -- a referência definitiva, densa mas completa
- [Mixed Precision Training (Micikevicius et al., 2018)](https://arxiv.org/abs/1710.03740) -- o artigo da NVIDIA que introduziu o loss scaling para treinamento em float16
- [AMP: Automatic Mixed Precision (PyTorch docs)](https://pytorch.org/docs/stable/amp.html) -- guia prático para precisão mista no PyTorch
- [bfloat16 format (Google Cloud TPU docs)](https://cloud.google.com/tpu/docs/bfloat16) -- por que o Google escolheu esse formato para TPUs
- [Kahan Summation (Wikipedia)](https://en.wikipedia.org/wiki/Kahan_summation_algorithm) -- algoritmo para reduzir o erro de arredondamento em somas de ponto flutuante
