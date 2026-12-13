# Otimização Convexa

> Problemas convexos têm um único vale. Redes neurais têm milhões. Saber a diferença importa.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 04 (Cálculo para ML), 08 (Otimização)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Testar se uma função é convexa usando a definição, a segunda derivada e o critério da Hessiana
- Implementar o método de Newton e comparar sua convergência quadrática com a descida de gradiente
- Resolver problemas de otimização com restrições usando multiplicadores de Lagrange e interpretar as condições KKT
- Explicar por que as paisagens de perda de redes neurais são não convexas e, ainda assim, o SGD encontra boas soluções

## O problema

A Lição 08 ensinou descida de gradiente, momentum e Adam. Esses otimizadores descem por qualquer superfície. Mas eles vêm sem garantias. A descida de gradiente em uma paisagem não convexa pode cair em um mínimo local ruim, ficar presa em um ponto de sela ou oscilar para sempre. Você os usou mesmo assim porque redes neurais são não convexas e não há alternativa.

Mas muitos problemas em aprendizado de máquina são convexos. Regressão linear, regressão logística, SVMs, LASSO, ridge regression. Para esses, existe algo mais forte: otimização com garantias matemáticas. Um problema convexo não tem vales falsos: todo mínimo local é um mínimo global. Para uma função convexa suave que possui um mínimo, a descida de gradiente com um tamanho de passo adequado converge para ele. Sem reinicializações necessárias. Sem cronogramas de taxa de aprendizado. Sem reza.

Entender convexidade faz três coisas. Primeiro, diz quando seu problema é fácil (convexo) versus difícil (não convexo). Segundo, dá ferramentas mais rápidas como o método de Newton para problemas convexos. Terceiro, explica conceitos que aparecem por todo o ML: regularização como restrição, dualidade em SVMs e por que o deep learning funciona apesar de violar todas as boas propriedades que a convexidade oferece.

## O conceito

### Conjuntos convexos

Um conjunto $S$ é convexo se, para quaisquer dois pontos em $S$, o segmento de reta entre eles também estiver inteiramente contido em $S$.

| Conjuntos convexos | Não convexos |
|---|---|
| **Retângulo**: quaisquer dois pontos internos podem ser conectados por um segmento de reta que permanece dentro | **Formato de estrela/crescente**: uma reta entre dois pontos internos pode passar para fora do conjunto |
| **Triângulo**: a mesma propriedade vale para todos os pontos internos | **Rosquinha/anel**: o furo faz com que alguns segmentos de reta saiam do conjunto |
| O segmento de reta entre quaisquer dois pontos permanece dentro do conjunto | O segmento de reta entre alguns pares de pontos sai do conjunto |

Teste formal: para quaisquer pontos $x, y$ em $S$ e qualquer $t \in [0, 1]$, o ponto $tx + (1-t)y$ também está em $S$.

Exemplos de conjuntos convexos:
- Uma reta, um plano, todo o $\mathbb{R}^n$
- Uma bola (círculo, esfera, hiperesfera)
- Um semiespaço: $\lbrace x : a^T x \le b \rbrace$
- A interseção de qualquer número de conjuntos convexos

Exemplos de conjuntos não convexos:
- Uma rosquinha (anel)
- A união de dois círculos disjuntos
- Qualquer conjunto com uma "reentrância" ou "furo"

### Funções convexas

Uma função $f$ é convexa se seu domínio é um conjunto convexo e, para quaisquer dois pontos $x, y$ em seu domínio e qualquer $t \in [0, 1]$:

```math
f(tx + (1-t)y) \le t f(x) + (1-t) f(y)
```

Geometricamente: o segmento de reta entre quaisquer dois pontos no gráfico fica acima ou sobre o gráfico.

| Propriedade | Função convexa | Função não convexa |
|---|---|---|
| **Teste do segmento de reta** | A reta entre quaisquer dois pontos no gráfico fica **acima ou sobre** a curva | A reta entre alguns pontos no gráfico mergulha **abaixo** da curva |
| **Formato** | Única tigela/vale curvando-se para cima | Múltiplos picos e vales com curvatura mista |
| **Mínimos locais** | Todo mínimo local é o mínimo global | Múltiplos mínimos locais podem existir em alturas diferentes |

Funções convexas comuns:
- $f(x) = x^2$ (parábola)
- $f(x) = \lvert x \rvert$ (valor absoluto)
- $f(x) = e^x$ (exponencial)
- $f(x) = \max(0, x)$ (ReLU, embora linear por partes)
- $f(x) = -\log(x)$ para $x > 0$ (logaritmo negativo)
- Qualquer função linear $f(x) = a^T x + b$ (tanto convexa quanto côncava)

### Testando convexidade

Três testes práticos, do mais fácil ao mais rigoroso.

**Teste 1: Teste da segunda derivada (1D).** Se $f''(x) \ge 0$ para todo $x$, então $f$ é convexa.

- $f(x) = x^2$: $f''(x) = 2 \ge 0$. Convexa.
- $f(x) = x^3$: $f''(x) = 6x$. Negativa para $x < 0$. Não convexa.
- $f(x) = e^x$: $f''(x) = e^x > 0$. Convexa.

**Teste 2: Teste da Hessiana (multivariado).** Se a matriz Hessiana $H(x)$ for semidefinida positiva para todo $x$, então $f$ é convexa. A Hessiana é a matriz das derivadas parciais segundas.

**Teste 3: Teste da definição.** Verifique diretamente a desigualdade $f(tx + (1-t)y) \le t f(x) + (1-t) f(y)$. Útil para funções onde derivadas são difíceis de calcular.

### Por que a convexidade importa

O teorema central da otimização convexa:

**Para uma função convexa, todo mínimo local é um mínimo global.**

Isso significa que a descida de gradiente não pode ficar presa em um mínimo local ruim. Todo mínimo que ela pode alcançar tem a mesma perda. Para uma função convexa suave que possui um mínimo, a descida de gradiente com um tamanho de passo adequado tem garantia de convergir para o valor ótimo.

```mermaid
graph LR
    subgraph "Convexo: UMA resposta"
        direction TB
        C1["Superfície de perda não tem vales falsos"] --> C2["Descida de gradiente com passo adequado converge para o mínimo global"]
    end
    subgraph "Não convexo: MUITAS armadilhas"
        direction TB
        N1["Superfície de perda tem múltiplos vales e picos"] --> N2["Descida de gradiente pode ficar presa em um mínimo local"]
        N2 --> N3["Mínimo global pode ser perdido"]
    end
```

Consequências:
- Sem necessidade de reinicializações aleatórias
- Sem necessidade de cronogramas sofisticados de taxa de aprendizado
- Provas de convergência são possíveis (a taxa depende das propriedades da função)
- A solução é única (a menos de regiões planas)

### Convexo vs não convexo em ML

| Problema | Convexo? | Por quê |
|---|---|---|
| Regressão linear (MSE) | Sim | A perda é quadrática nos pesos |
| Regressão logística | Sim | A log-loss é convexa nos pesos |
| SVM (hinge loss) | Sim | Máximo de funções lineares |
| LASSO (regressão L1) | Sim | Soma de funções convexas é convexa |
| Ridge regression (L2) | Sim | Quadrática + quadrática = convexa |
| Rede neural (qualquer perda) | Não | Ativações não lineares criam paisagem não convexa |
| Clusterização k-means | Não | Passo de atribuição discreta |
| Fatoração de matrizes | Não | Produto de incógnitas |

Modelos lineares com perdas convexas são convexos. No momento em que você adiciona camadas ocultas com ativações não lineares, a convexidade se quebra.

### A matriz Hessiana

A Hessiana $H$ de uma função $f: \mathbb{R}^n \to \mathbb{R}$ é a matriz $n \times n$ das derivadas parciais segundas.

```math
H_{ij} = \frac{\partial^2 f}{\partial x_i \, \partial x_j}
```

Para $f(x, y) = x^2 + 3xy + y^2$:

```math
\begin{gathered}
\begin{aligned}
\frac{\partial f}{\partial x} &= 2x + 3y & \frac{\partial^2 f}{\partial x^2} &= 2 & \frac{\partial^2 f}{\partial x \, \partial y} &= 3 \\
\frac{\partial f}{\partial y} &= 3x + 2y & \frac{\partial^2 f}{\partial y \, \partial x} &= 3 & \frac{\partial^2 f}{\partial y^2} &= 2
\end{aligned} \\[8pt]
H = \begin{bmatrix} 2 & 3 \\ 3 & 2 \end{bmatrix}
\end{gathered}
```

A Hessiana informa sobre a curvatura:
- Todos os autovalores positivos: a função curva-se para cima em todas as direções (convexa naquele ponto)
- Todos os autovalores negativos: curva-se para baixo em todas as direções (côncava, um máximo local)
- Sinais mistos: ponto de sela (curva-se para cima em algumas direções, para baixo em outras)
- Autovalor zero: plano nessa direção (degenerado)

Para convexidade, a Hessiana deve ser semidefinida positiva (todos os autovalores $\ge 0$) em toda parte, não apenas em um ponto.

### Método de Newton

A descida de gradiente usa informação de primeira ordem (o gradiente). O método de Newton usa informação de segunda ordem (a Hessiana). Ele ajusta uma aproximação quadrática no ponto atual e salta diretamente para o mínimo dessa quadrática.

```math
\begin{aligned}
\text{Regra de atualização:} \quad & x_{\text{novo}} = x - H^{-1} \cdot \text{gradiente} \\
\text{Compare com descida de gradiente:} \quad & x_{\text{novo}} = x - \text{lr} \cdot \text{gradiente}
\end{aligned}
```

O método de Newton substitui a taxa de aprendizado escalar pela inversa da Hessiana. Isso ajusta automaticamente o tamanho e a direção do passo com base na curvatura local.

```mermaid
graph TD
    subgraph "Descida de Gradiente"
        GD1["Início"] --> GD2["Passo 1"]
        GD2 --> GD3["Passo 2"]
        GD3 --> GD4["..."]
        GD4 --> GD5["Passo ~500: Convergiu"]
        GD_note["Segue o gradiente às cegas — muitos passos pequenos"]
    end
    subgraph "Método de Newton"
        NM1["Início"] --> NM2["Passo 1"]
        NM2 --> NM3["..."]
        NM3 --> NM4["Passo ~5: Convergiu"]
        NM_note["Usa curvatura para passos ótimos"]
    end
```

Vantagens:
- Convergência quadrática perto do mínimo (o erro eleva-se ao quadrado a cada passo)
- Nenhuma taxa de aprendizado para ajustar
- Invariante à escala (funciona independentemente de como você parametriza o problema)

Desvantagens:
- Calcular a Hessiana custa $O(n^2)$ de memória e $O(n^3)$ para inverter
- Para uma rede neural com 1 milhão de pesos, isso dá $10^{12}$ entradas e $10^{18}$ operações
- Não é prático para deep learning

### Otimização com restrições

Otimização irrestrita: minimizar $f(x)$ sobre todo $x$.
Otimização com restrições: minimizar $f(x)$ sujeito a restrições.

Problemas reais têm restrições. Você quer minimizar o custo, mas seu orçamento é limitado. Você quer minimizar o erro, mas a complexidade do modelo é limitada.

```mermaid
graph LR
    subgraph "Irrestrita"
        U1["Função de perda"] --> U2["Mínimo livre: ponto mais baixo da superfície de perda"]
    end
    subgraph "Com restrições"
        C1["Função de perda"] --> C2["Mínimo restrito: ponto mais baixo dentro da região viável"]
        C3["Fronteira de restrição limita o espaço de busca"]
    end
```

### Multiplicadores de Lagrange

O método dos multiplicadores de Lagrange converte um problema com restrições em um problema irrestrito.

Problema: minimizar $f(x)$ sujeito a $g(x) = 0$.

Solução: introduza uma nova variável (o multiplicador de Lagrange $\lambda$) e resolva o problema irrestrito:

```math
L(x, \lambda) = f(x) + \lambda g(x)
```

Na solução, o gradiente de $L$ é zero:

```math
\begin{aligned}
\frac{\partial L}{\partial x} &= \frac{\partial f}{\partial x} + \lambda \frac{\partial g}{\partial x} = 0 \\
\frac{\partial L}{\partial \lambda} &= g(x) = 0
\end{aligned}
```

Intuição geométrica: no mínimo restrito, o gradiente de $f$ deve ser paralelo ao gradiente da restrição $g$. Se não fossem paralelos, você poderia se mover ao longo da superfície de restrição e reduzir $f$ ainda mais.

```mermaid
graph LR
    A["Curvas de nível de f(x,y): elipses concêntricas"] --- S["Ponto solução"]
    B["Curva de restrição g(x,y) = 0"] --- S
    S --- C["Na solução, gradiente de f é paralelo ao gradiente de g"]
```

Exemplo: minimizar $f(x,y) = x^2 + y^2$ sujeito a $x + y = 1$.

```math
\begin{aligned}
L &= x^2 + y^2 + \lambda(x + y - 1) \\[4pt]
\frac{\partial L}{\partial x} &= 2x + \lambda = 0 \implies x = -\lambda/2 \\
\frac{\partial L}{\partial y} &= 2y + \lambda = 0 \implies y = -\lambda/2 \\
\frac{\partial L}{\partial \lambda} &= x + y - 1 = 0 \\[4pt]
&\text{Das duas primeiras: } x = y \\
&\text{Substituindo: } 2x = 1, \text{ então } x = y = 0.5, \ \lambda = -1
\end{aligned}
```

O ponto mais próximo da origem na reta $x + y = 1$ é $(0.5, 0.5)$.

### Condições KKT

As condições de Karush-Kuhn-Tucker estendem os multiplicadores de Lagrange para restrições de desigualdade.

Problema: minimizar $f(x)$ sujeito a $g_i(x) \le 0$ para $i = 1, \ldots, m$.

As condições KKT (necessárias para otimalidade):

```math
\begin{aligned}
&\text{1. Estacionariedade:} && \frac{\partial f}{\partial x} + \sum_i \lambda_i \frac{\partial g_i}{\partial x} = 0 \\
&\text{2. Viabilidade primal:} && g_i(x) \le 0 \quad \text{para todo } i \\
&\text{3. Viabilidade dual:} && \lambda_i \ge 0 \quad \text{para todo } i \\
&\text{4. Folga complementar:} && \lambda_i \, g_i(x) = 0 \quad \text{para todo } i
\end{aligned}
```

A folga complementar (complementary slackness) é o insight principal: ou a restrição está ativa ($g_i = 0$, a solução está na fronteira) ou o multiplicador é zero (a restrição não importa). Uma restrição que não afeta a solução tem $\lambda = 0$.

As condições KKT são centrais para SVMs. Os vetores de suporte são os pontos de dados onde a restrição está ativa ($\lambda > 0$). Todos os outros pontos de dados têm $\lambda = 0$ e não afetam a fronteira de decisão.

### Regularização como otimização com restrições

Regularização L1 e L2 não são truques arbitrários. São problemas de otimização com restrições disfarçados.

**Regularização L2 (Ridge):**

```math
\begin{aligned}
&\text{minimizar } \text{Loss}(w) \text{ sujeito a } \lVert w \rVert^2 \le t \\[4pt]
&\text{Forma irrestrita equivalente:} \\
&\text{minimizar } \text{Loss}(w) + \lambda \lVert w \rVert^2
\end{aligned}
```

A restrição $\lVert w \rVert^2 \le t$ define uma bola (círculo em 2D, esfera em 3D). A solução é onde as curvas de nível da perda tocam essa bola pela primeira vez.

**Regularização L1 (LASSO):**

```math
\begin{aligned}
&\text{minimizar } \text{Loss}(w) \text{ sujeito a } \lVert w \rVert_1 \le t \\[4pt]
&\text{Forma irrestrita equivalente:} \\
&\text{minimizar } \text{Loss}(w) + \lambda \lVert w \rVert_1
\end{aligned}
```

A restrição $\lVert w \rVert_1 \le t$ define um losango (quadrado rotacionado em 2D).

| Propriedade | Restrição L2 (círculo) | Restrição L1 (losango) |
|---|---|---|
| **Formato da restrição** | Círculo (esfera em dimensões maiores) | Losango (quadrado rotacionado em 2D) |
| **Onde a curva de nível toca** | Fronteira suave — qualquer ponto no círculo | Canto — alinhado com um eixo |
| **Comportamento da solução** | Pesos são pequenos, mas diferentes de zero | Alguns pesos são exatamente zero (esparso) |
| **Resultado** | Encolhimento de pesos | Seleção de features |

Isso explica por que a L1 produz modelos esparsos (seleção de features) enquanto a L2 apenas encolhe os pesos. O losango tem cantos alinhados aos eixos. As curvas de nível da perda têm maior probabilidade de tocar um canto, zerando exatamente um ou mais pesos.

### Dualidade

Todo problema de otimização com restrições (o primal) tem um problema companheiro (o dual). Para problemas convexos, o primal e o dual têm o mesmo valor ótimo. Isso é dualidade forte.

A função dual lagrangiana:

```math
\begin{aligned}
&\text{Primal:} && \text{minimizar } f(x) \text{ sujeito a } g(x) \le 0 \\
&\text{Lagrangiano:} && L(x, \lambda) = f(x) + \lambda g(x) \\
&\text{Função dual:} && d(\lambda) = \min_x L(x, \lambda) \\
&\text{Problema dual:} && \text{maximizar } d(\lambda) \text{ sujeito a } \lambda \ge 0
\end{aligned}
```

Por que a dualidade importa:
- O problema dual às vezes é mais fácil de resolver que o primal
- SVMs são resolvidas em sua forma dual, onde o problema depende de produtos escalares entre pontos de dados (habilitando o truque do kernel)
- O dual fornece um limitante inferior para o ótimo primal, útil para verificar a qualidade da solução

Para SVMs especificamente:

```
Primal: encontre w, b que maximizam a margem 2/||w|| sujeito a
        y_i(w^T x_i + b) >= 1 para todo i

Dual:   maximize sum(alpha_i) - 0.5 * sum_ij(alpha_i * alpha_j * y_i * y_j * x_i^T x_j)
        sujeito a alpha_i >= 0 e sum(alpha_i * y_i) = 0

O dual envolve apenas produtos escalares x_i^T x_j.
Substitua x_i^T x_j por K(x_i, x_j) para obter o truque do kernel.
```

### Por que o deep learning funciona apesar da não convexidade

As funções de perda de redes neurais são extremamente não convexas. Por qualquer métrica clássica, otimizá-las deveria falhar. Ainda assim, a descida de gradiente estocástica encontra boas soluções de forma confiável. Vários fatores explicam isso.

**A maioria dos mínimos locais é boa o suficiente.** Em espaços de alta dimensão, pontos críticos aleatórios (onde o gradiente é zero) são esmagadoramente pontos de sela, não mínimos locais. Os poucos mínimos locais que existem tendem a ter valores de perda próximos ao mínimo global. Ficar preso em um mínimo local terrível é extremamente improvável quando o espaço de parâmetros tem milhões de dimensões.

**Pontos de sela, e não mínimos locais, são o obstáculo real.** Em uma função com $n$ parâmetros, um ponto de sela tem uma mistura de direções de curvatura positiva e negativa. Para um ponto crítico aleatório em altas dimensões, a probabilidade de todos os $n$ autovalores serem positivos (mínimo local) é aproximadamente $2^{-n}$. Quase todos os pontos críticos são pontos de sela. O ruído do SGD ajuda a escapar deles.

**A superparametrização suaviza a paisagem.** Redes com mais parâmetros do que exemplos de treinamento têm superfícies de perda mais suaves e mais conectadas. Redes mais largas têm menos mínimos locais ruins. Isso é contraintuitivo, mas empiricamente consistente.

**Estrutura da paisagem de perda:**

| Propriedade | Espaço de baixa dimensão | Espaço de alta dimensão |
|---|---|---|
| **Paisagem** | Muitos picos e vales isolados | Vales suavemente conectados |
| **Mínimos** | Muitos mínimos locais isolados | Poucos mínimos locais ruins; a maioria é quase ótima |
| **Navegação** | Difícil encontrar o mínimo global | Muitos caminhos levam a boas soluções |
| **Pontos críticos** | Mistura de mínimos locais e pontos de sela | Esmagadoramente pontos de sela, não mínimos locais |

**O ruído estocástico atua como regularização implícita.** O SGD em mini-batches adiciona ruído que impede o assentamento em mínimos agudos. Mínimos agudos fazem overfitting; mínimos planos generalizam. O ruído enviesa a otimização em direção a regiões planas da paisagem de perda.

### Métodos de segunda ordem na prática

O método de Newton puro é impraticável para modelos grandes. Várias aproximações tornam a informação de segunda ordem utilizável.

**L-BFGS (Limited-memory BFGS):** Aproxima a inversa da Hessiana usando as últimas $m$ diferenças de gradiente. Requer memória $O(mn)$ em vez de $O(n^2)$. Funciona bem para problemas com até ~10.000 parâmetros. Usado em ML clássico (regressão logística, CRFs), mas não em deep learning.

**Gradiente natural:** Usa a matriz de informação de Fisher (Hessiana esperada da log-verossimilhança) em vez da Hessiana padrão. Isso leva em conta a geometria das distribuições de probabilidade. O K-FAC (Kronecker-Factored Approximate Curvature) aproxima a matriz de Fisher como um produto de Kronecker, tornando-a prática para redes neurais.

**Otimização livre de Hessiana (Hessian-free):** Usa gradiente conjugado para resolver $Hx = g$ sem nunca formar $H$. Requer apenas produtos Hessiana-vetor, que podem ser calculados em tempo $O(n)$ via diferenciação automática.

**Aproximações diagonais:** O segundo momento do Adam é uma aproximação diagonal da diagonal da Hessiana. O AdaHessian estende isso usando elementos reais da diagonal da Hessiana via estimador de Hutchinson.

| Método | Memória | Custo por passo | Quando usar |
|---|---|---|---|
| Descida de gradiente | $O(n)$ | $O(n)$ | Linha de base, modelos grandes |
| Método de Newton | $O(n^2)$ | $O(n^3)$ | Pequenos problemas convexos |
| L-BFGS | $O(mn)$ | $O(mn)$ | Problemas convexos médios |
| Adam | $O(n)$ | $O(n)$ | Padrão em deep learning |
| K-FAC | $O(n)$ | $O(n)$ por camada | Pesquisa, treinamento com grandes batches |

```figure
convex-vs-nonconvex
```

## Construa na prática

### Passo 1: Verificador de convexidade

Construa uma função que testa convexidade empiricamente amostrando pontos e verificando a definição.

```python
import random
import math

def check_convexity(f, dim, bounds=(-5, 5), samples=1000):
    violations = 0
    for _ in range(samples):
        x = [random.uniform(*bounds) for _ in range(dim)]
        y = [random.uniform(*bounds) for _ in range(dim)]
        t = random.uniform(0, 1)
        mid = [t * xi + (1 - t) * yi for xi, yi in zip(x, y)]
        lhs = f(mid)
        rhs = t * f(x) + (1 - t) * f(y)
        if lhs > rhs + 1e-10:
            violations += 1
    return violations == 0, violations
```

### Passo 2: Método de Newton para 2D

Implemente o método de Newton usando uma Hessiana explícita. Compare a velocidade de convergência com a descida de gradiente.

```python
def newtons_method(f, grad_f, hessian_f, x0, steps=50, tol=1e-12):
    x = list(x0)
    history = [x[:]]
    for _ in range(steps):
        g = grad_f(x)
        H = hessian_f(x)
        det = H[0][0] * H[1][1] - H[0][1] * H[1][0]
        if abs(det) < 1e-15:
            break
        H_inv = [
            [H[1][1] / det, -H[0][1] / det],
            [-H[1][0] / det, H[0][0] / det],
        ]
        dx = [
            H_inv[0][0] * g[0] + H_inv[0][1] * g[1],
            H_inv[1][0] * g[0] + H_inv[1][1] * g[1],
        ]
        x = [x[0] - dx[0], x[1] - dx[1]]
        history.append(x[:])
        if sum(gi ** 2 for gi in g) < tol:
            break
    return history
```

### Passo 3: Resolvedor por multiplicadores de Lagrange

Resolva otimização com restrições usando descida de gradiente no Lagrangiano.

```python
def lagrange_solve(f_grad, g_val, g_grad, x0, lr=0.01,
                   lr_lambda=0.01, steps=5000):
    x = list(x0)
    lam = 0.0
    history = []
    for _ in range(steps):
        fg = f_grad(x)
        gv = g_val(x)
        gg = g_grad(x)
        x = [
            xi - lr * (fgi + lam * ggi)
            for xi, fgi, ggi in zip(x, fg, gg)
        ]
        lam = lam + lr_lambda * gv
        history.append((x[:], lam, gv))
    return history
```

### Passo 4: Comparar primeira ordem vs segunda ordem

Execute descida de gradiente e o método de Newton na mesma função quadrática. Conte os passos até a convergência.

```python
def quadratic(x):
    return 5 * x[0] ** 2 + x[1] ** 2

def quadratic_grad(x):
    return [10 * x[0], 2 * x[1]]

def quadratic_hessian(x):
    return [[10, 0], [0, 2]]
```

O método de Newton convergirá em 1 passo (ele é exato para quadráticas). A descida de gradiente levará centenas de passos porque os autovalores da Hessiana diferem por um fator de 5, criando um vale alongado.

## Use na prática

A análise de convexidade aplica-se diretamente ao escolher modelos de ML e resolvedores.

Para problemas convexos (regressão logística, SVMs, LASSO):
- Use resolvedores dedicados (`liblinear`, `CVXPY`, `scipy.optimize.minimize` com `method='L-BFGS-B'`)
- Espere uma solução global única
- Métodos de segunda ordem são práticos e rápidos

Para problemas não convexos (redes neurais):
- Use métodos de primeira ordem (SGD, Adam)
- Aceite que a solução depende da inicialização e da aleatoriedade
- Use superparametrização, ruído e cronogramas de taxa de aprendizado como regularização implícita
- Não perca tempo procurando o mínimo global. Um bom mínimo local é suficiente.

```python
from scipy.optimize import minimize

result = minimize(
    fun=lambda w: sum((y - X @ w) ** 2) + 0.1 * sum(w ** 2),
    x0=np.zeros(d),
    method='L-BFGS-B',
    jac=lambda w: -2 * X.T @ (y - X @ w) + 0.2 * w,
)
```

Para SVMs, a formulação dual permite usar o truque do kernel:

```python
from sklearn.svm import SVC

svm = SVC(kernel='rbf', C=1.0)
svm.fit(X_train, y_train)
print(f"Support vectors: {svm.n_support_}")
```

## Exercícios

1. **Galeria de convexidade.** Teste estas funções quanto à convexidade usando o verificador: $f(x) = x^4$, $f(x) = \sin(x)$, $f(x,y) = x^2 + y^2$, $f(x,y) = xy$, $f(x) = \max(x, 0)$. Explique por que cada resultado faz sentido.

2. **Corrida entre Newton e descida de gradiente.** Execute ambos os métodos em $f(x,y) = 50x^2 + y^2$ a partir do ponto inicial $(10, 10)$. Quantos passos cada um precisa para atingir perda < 1e-10? O que acontece com a descida de gradiente quando o número de condição (razão entre o maior e o menor autovalor da Hessiana) aumenta?

3. **Geometria dos multiplicadores de Lagrange.** Minimize $f(x,y) = (x-3)^2 + (y-3)^2$ sujeito a $x + 2y = 4$. Verifique a solução checando que o gradiente de $f$ é paralelo ao gradiente de $g$ na solução.

4. **Restrição de regularização.** Implemente otimização com restrição L1: minimize $(x-3)^2 + (y-2)^2$ sujeito a $\lvert x \rvert + \lvert y \rvert \le 1$. Mostre que a solução tem uma coordenada igual a zero (esparsidade vinda da restrição em losango).

5. **Análise de autovalores da Hessiana.** Calcule a Hessiana da função de Rosenbrock em (1,1) e em (-1,1). Calcule os autovalores em ambos os pontos. O que os autovalores dizem sobre a curvatura no mínimo versus longe dele?

### Dicas

**Exercício 1.** Preveja cada resultado antes de rodar `check_convexity`: em uma dimensão, olhe para o sinal de $f''(x)$; em duas dimensões, olhe para os autovalores da Hessiana. Para $f(x,y) = xy$, a Hessiana tem autovalores 1 e -1, portanto o verificador deve relatar que não é convexa.

**Exercício 2.** Chame `optimize_gd` e `newtons_method` com o gradiente e a Hessiana de $f$. O método de Newton resolve uma quadrática em um passo. Para a descida de gradiente, a taxa de aprendizado deve ser menor que $2/100$ por causa do termo $50x^2$, então a direção $y$ se move devagar. Repita com $100x^2$ e conte os passos novamente.

**Exercício 3.** Use `lagrange_solve` com $g(x,y) = x + 2y - 4$. Na resposta, verifique que $x + 2y = 4$ e que $\nabla f = (2(x-3), 2(y-3))$ é um múltiplo de $\nabla g = (1, 2)$.

**Exercício 4.** O mínimo irrestrito (3, 2) está fora do losango, então a resposta fica na fronteira dele. Use descida de gradiente projetada: dê um passo de gradiente e depois projete de volta para $\lvert x \rvert + \lvert y \rvert \le 1$. Verifique que o resultado satisfaz a restrição com igualdade e compare-o com `demo_regularization_geometry`.

**Exercício 5.** Chame `rosenbrock_hessian` em cada ponto e passe o resultado para `hessian_eigenvalues_2d`. Em (1, 1), ambos os autovalores são positivos e sua razão é muito grande, então o vale é estreito em uma direção e plano na outra. Compare essa razão com a razão em (-1, 1).

## Termos-chave

| Termo | O que significa |
|---|---|
| Conjunto convexo | Um conjunto onde o segmento de reta entre quaisquer dois pontos do conjunto permanece dentro do conjunto |
| Função convexa | Uma função onde a reta entre quaisquer dois pontos em seu gráfico fica acima ou sobre o gráfico. Equivalentemente, a Hessiana é semidefinida positiva em toda parte |
| Mínimo local | Um ponto menor que todos os pontos próximos. Para funções convexas, todo mínimo local é o mínimo global |
| Mínimo global | O ponto mais baixo de uma função sobre todo o seu domínio |
| Matriz Hessiana | A matriz de todas as derivadas parciais segundas. Codifica informação de curvatura |
| Semidefinida positiva | Uma matriz cujos autovalores são todos não negativos. O análogo multidimensional de "segunda derivada >= 0" |
| Número de condição | Razão entre o maior e o menor autovalor da Hessiana. Número de condição alto significa vales alongados e descida de gradiente lenta |
| Método de Newton | Otimizador de segunda ordem que usa a inversa da Hessiana para determinar a direção e o tamanho do passo. Convergência quadrática perto do mínimo |
| Multiplicador de Lagrange | Uma variável introduzida para converter um problema de otimização com restrições em um problema irrestrito |
| Condições KKT | Condições necessárias para otimalidade com restrições de desigualdade. Generalizam os multiplicadores de Lagrange |
| Folga complementar | Na solução, ou uma restrição está ativa ou seu multiplicador é zero. Nunca ambos diferentes de zero |
| Dualidade | Todo problema com restrições tem um problema dual companheiro. Para problemas convexos, ambos têm o mesmo valor ótimo |
| Dualidade forte | Valores ótimos primal e dual são iguais. Vale para problemas convexos que satisfazem a condição de Slater |
| L-BFGS | Método aproximado de segunda ordem que armazena as últimas $m$ diferenças de gradiente em vez da Hessiana completa |
| Ponto de sela | Um ponto onde o gradiente é zero, mas é um mínimo em algumas direções e um máximo em outras |
| Superparametrização | Usar mais parâmetros do que exemplos de treinamento. Suaviza a paisagem de perda e reduz mínimos locais ruins |

## Leitura complementar

- [Boyd & Vandenberghe: Convex Optimization](https://web.stanford.edu/~boyd/cvxbook/) - o livro-texto padrão, disponível gratuitamente online
- [Bottou, Curtis, Nocedal: Optimization Methods for Large-Scale Machine Learning (2018)](https://arxiv.org/abs/1606.04838) - conecta a teoria de otimização convexa e a prática de deep learning
- [Choromanska et al.: The Loss Surfaces of Multilayer Networks (2015)](https://arxiv.org/abs/1412.0233) - por que paisagens não convexas de redes neurais não são tão ruins quanto parecem
- [Nocedal & Wright: Numerical Optimization](https://link.springer.com/book/10.1007/978-0-387-40065-5) - referência abrangente para método de Newton, L-BFGS e otimização com restrições
