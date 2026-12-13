# Números Complexos para IA

> A raiz quadrada de -1 não é imaginária. Ela é a chave para rotações, frequências e metade do processamento de sinais.

**Tipo:** Aprendizado (Learn)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01-04 (álgebra linear, cálculo)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Realizar aritmética complexa (soma, multiplicação, divisão, conjugado) nas formas retangular e polar
- Aplicar a fórmula de Euler para converter entre exponenciais complexas e funções trigonométricas
- Implementar a Transformada Discreta de Fourier usando raízes complexas da unidade
- Explicar como rotações complexas fundamentam o RoPE e as codificações posicionais senoidais em transformers

## O problema

Você abre um artigo sobre transformadas de Fourier e há `i` por toda parte. Você olha para as codificações posicionais dos transformers e vê `sin` e `cos` em diferentes frequências — as partes real e imaginária de exponenciais complexas. Você lê sobre computação quântica e encontra tudo expresso em espaços vetoriais complexos.

Números complexos parecem abstratos. Um sistema numérico construído sobre a raiz quadrada de -1 parece um truque matemático. Mas não é um truque. É a linguagem natural de rotações e oscilações. Toda vez que algo gira, vibra ou oscila, números complexos são a ferramenta certa.

Sem entender números complexos, você não consegue entender a Transformada Discreta de Fourier. Não consegue entender a FFT. Não consegue entender como o RoPE (Rotary Position Embedding) funciona em modelos de linguagem modernos. Não consegue entender por que as codificações posicionais senoidais no artigo original do Transformer usam as frequências que usam.

Esta lição constrói a aritmética complexa do zero, conecta-a à geometria e mostra exatamente onde os números complexos aparecem no aprendizado de máquina.

## O conceito

### O que é um número complexo?

Um número complexo tem duas partes: uma parte real e uma parte imaginária.

```
z = a + bi

onde:
  a é a parte real
  b é a parte imaginária
  i é a unidade imaginária, definida por i^2 = -1
```

É só isso. Você estende a reta numérica para um plano. Os números reais ficam em um eixo. Os números imaginários ficam no outro. Todo número complexo é um ponto nesse plano.

### Aritmética complexa

**Adição.** Some as partes reais juntas, some as partes imaginárias juntas.

```math
\begin{aligned}
(a + bi) + (c + di) &= (a + c) + (b + d)i \\[4pt]
\text{Exemplo: } (3 + 2i) + (1 + 4i) &= 4 + 6i
\end{aligned}
```

**Multiplicação.** Use a lei distributiva e lembre-se de que $i^2 = -1$.

```math
\begin{aligned}
(a + bi)(c + di) &= ac + adi + bci + bdi^2 \\
&= ac + adi + bci - bd \\
&= (ac - bd) + (ad + bc)i \\[8pt]
\text{Exemplo: } (3 + 2i)(1 + 4i) &= 3 + 12i + 2i + 8i^2 \\
&= 3 + 14i - 8 \\
&= -5 + 14i
\end{aligned}
```

**Conjugado.** Inverta o sinal da parte imaginária.

```math
\text{conjugado de } (a + bi) = a - bi
```

O produto de um número complexo pelo seu conjugado é sempre real:

```math
(a + bi)(a - bi) = a^2 + b^2
```

**Divisão.** Multiplique numerador e denominador pelo conjugado do denominador.

```math
\frac{a + bi}{c + di} = \frac{(a + bi)(c - di)}{c^2 + d^2}
```

Isso elimina a parte imaginária do denominador, resultando em um número complexo limpo.

### O plano complexo

O plano complexo mapeia cada número complexo para um ponto 2D. O eixo horizontal é o eixo real, o eixo vertical é o eixo imaginário.

```
z = 3 + 2i  corresponde ao ponto (3, 2)
z = -1 + 0i corresponde ao ponto (-1, 0) no eixo real
z = 0 + 4i  corresponde ao ponto (0, 4) no eixo imaginário
```

Um número complexo é simultaneamente um ponto e um vetor a partir da origem. Essa interpretação dupla é o que torna os números complexos úteis para a geometria.

### Forma polar

Qualquer ponto no plano pode ser descrito por sua distância da origem e seu ângulo em relação ao eixo real positivo.

```math
\begin{aligned}
z &= r (\cos\theta + i \sin\theta) \\[4pt]
\text{onde: } r &= |z| = \sqrt{a^2 + b^2} \quad \text{(magnitude, ou módulo)} \\
\theta &= \mathop{\mathrm{atan2}}(b, a) \quad \text{(fase, ou argumento)}
\end{aligned}
```

A forma retangular $(a + bi)$ é boa para adição. A forma polar $(r, \theta)$ é boa para multiplicação.

**Multiplicação na forma polar.** Multiplique as magnitudes, some os ângulos.

```math
\begin{aligned}
z_1 &= r_1 e^{i\theta_1} \\
z_2 &= r_2 e^{i\theta_2} \\[4pt]
z_1 z_2 &= (r_1 r_2) \, e^{i(\theta_1 + \theta_2)}
\end{aligned}
```

É por isso que números complexos são perfeitos para rotações. Multiplicar por um número complexo de magnitude 1 é uma rotação pura.

### Fórmula de Euler

A ponte entre exponenciais complexas e trigonometria:

```math
e^{i\theta} = \cos\theta + i \sin\theta
```

Esta é a fórmula mais importante desta lição. Quando $\theta = \pi$:

```math
\begin{aligned}
e^{i\pi} &= \cos\pi + i \sin\pi = -1 + 0i = -1 \\[4pt]
\text{Portanto: } e^{i\pi} + 1 &= 0
\end{aligned}
```

Cinco constantes fundamentais ($e$, $i$, $\pi$, 1, 0) ligadas em uma única equação.

### Por que a fórmula de Euler importa para ML

A fórmula de Euler diz que $e^{i\theta}$ percorre o círculo unitário conforme $\theta$ varia. Em $\theta = 0$, você está em $(1, 0)$. Em $\theta = \pi/2$, está em $(0, 1)$. Em $\theta = \pi$, está em $(-1, 0)$. Em $\theta = 3\pi/2$, está em $(0, -1)$. Uma rotação completa é $\theta = 2\pi$.

Isso significa que exponenciais complexas SÃO rotações. E rotações estão por toda parte no processamento de sinais e em ML.

### Conexão com rotações 2D

Multiplicar o número complexo $(x + yi)$ por $e^{i\theta}$ rotaciona o ponto $(x, y)$ por um ângulo $\theta$ em torno da origem.

```math
\begin{aligned}
&\text{Rotação via multiplicação complexa:} \\
&\quad (x + yi)(\cos\theta + i \sin\theta) = (x \cos\theta - y \sin\theta) + (x \sin\theta + y \cos\theta)i \\[8pt]
&\text{Rotação via multiplicação matricial:} \\
&\quad \begin{bmatrix} \cos\theta & -\sin\theta \\ \sin\theta & \cos\theta \end{bmatrix} \begin{bmatrix} x \\ y \end{bmatrix} = \begin{bmatrix} x \cos\theta - y \sin\theta \\ x \sin\theta + y \cos\theta \end{bmatrix}
\end{aligned}
```

Elas produzem resultados idênticos. A multiplicação complexa É rotação 2D. A matriz de rotação é apenas a multiplicação complexa escrita em notação matricial.

```mermaid
graph TD
    subgraph "Multiplicação Complexa = Rotação 2D"
        A["z = x + yi<br/>Ponto (x, y)"] -->|"multiplica por e^(i*theta)"| B["z' = z * e^(i*theta)<br/>Ponto rotacionado por theta"]
    end
    subgraph "Forma Matricial Equivalente"
        C["vetor [x, y]"] -->|"multiplica pela matriz de rotação"| D["[x cos theta - y sin theta,<br/> x sin theta + y cos theta]"]
    end
    B -.->|"mesmo resultado"| D
```

### Fasores e sinais rotativos

Uma exponencial complexa $e^{i\omega t}$ é um ponto girando ao redor do círculo unitário com frequência angular $\omega$. Conforme $t$ aumenta, o ponto percorre o círculo.

A parte real desse ponto giratório é $\cos(\omega t)$. A parte imaginária é $\sin(\omega t)$. Um sinal senoidal é a sombra de um número complexo em rotação.

```math
\begin{aligned}
e^{i\omega t} &= \cos(\omega t) + i \sin(\omega t) \\[4pt]
\text{Parte real: } & \cos(\omega t) \quad \text{-- uma onda cosseno} \\
\text{Parte imaginária: } & \sin(\omega t) \quad \text{-- uma onda seno}
\end{aligned}
```

Esta é a representação fasorial. Em vez de acompanhar uma onda senoidal ondulante, você acompanha uma seta girando suavemente. Deslocamentos de fase tornam-se somas de ângulos. Mudanças de amplitude tornam-se mudanças de magnitude. Adição de sinais torna-se adição de vetores.

### Raízes da unidade

As $N$-ésimas raízes da unidade são $N$ pontos igualmente espaçados no círculo unitário:

```math
w_k = e^{2\pi i k/N} \quad \text{para } k = 0, 1, 2, \ldots, N-1
```

Para $N = 4$, as raízes são: $1, i, -1, -i$ (os quatro pontos cardeais).
Para $N = 8$, você obtém os quatro pontos cardeais mais as quatro diagonais.

As raízes da unidade são a base da Transformada Discreta de Fourier. A DFT decompõe um sinal em componentes nessas $N$ frequências igualmente espaçadas.

### Conexão com a DFT

A Transformada Discreta de Fourier de um sinal $x[0], x[1], \ldots, x[N-1]$ é:

```math
X[k] = \sum_{n=0}^{N-1} x[n] \, e^{-2\pi i k n/N}
```

Cada $X[k]$ mede o quanto o sinal se correlaciona com a $k$-ésima raiz da unidade — uma senoide complexa na frequência $k$. A DFT divide um sinal em $N$ fasores giratórios e informa a amplitude e a fase de cada um.

### Por que i não é imaginário

A palavra "imaginário" é um acidente histórico. Descartes a usou de forma pejorativa. Mas $i$ não é mais imaginário do que os números negativos eram quando as pessoas os rejeitaram inicialmente. Números negativos respondem "o que você subtrai de 3 para obter 5?" A unidade imaginária responde "o que você eleva ao quadrado para obter -1?"

Mais útil ainda: $i$ é um operador de rotação de 90 graus. Multiplique um número real por $i$ uma vez e você rotaciona 90 graus para o eixo imaginário. Multiplique por $i$ novamente ($i^2$) e você rotaciona outros 90 graus — agora está apontando na direção real negativa. É por isso que $i^2 = -1$. Não é misterioso. É uma meia-volta construída a partir de dois quartos de volta.

É por isso que números complexos estão por toda parte na engenharia. Qualquer coisa que gira — ondas eletromagnéticas, estados quânticos, oscilações de sinal, codificações posicionais — é naturalmente descrita por números complexos.

### Exponenciais complexas vs funções trigonométricas

Antes da fórmula de Euler, engenheiros escreviam sinais como $A \cos(\omega t + \phi)$ — amplitude $A$, frequência $\omega$, fase $\phi$. Isso funciona, mas torna a aritmética dolorosa. Somar dois cossenos com fases diferentes exige identidades trigonométricas.

Com exponenciais complexas, o mesmo sinal é $A e^{i(\omega t + \phi)}$. Somar dois sinais é apenas somar dois números complexos. Multiplicar (modular) é apenas multiplicar magnitudes e somar ângulos. Deslocamentos de fase tornam-se adições de ângulos. Deslocamentos de frequência tornam-se multiplicações por fasores.

Todo o campo de processamento de sinais mudou para a notação exponencial complexa porque a matemática é mais limpa. O "sinal real" é sempre apenas a parte real da representação complexa. A parte imaginária é carregada junto como contabilidade, fazendo toda a álgebra funcionar naturalmente.

### Conexão com transformers

**Codificações posicionais senoidais** (artigo original do Transformer):

```math
\begin{aligned}
PE(pos, 2i) &= \sin\left(pos / 10000^{2i/d}\right) \\
PE(pos, 2i+1) &= \cos\left(pos / 10000^{2i/d}\right)
\end{aligned}
```

Os pares de seno e cosseno são as partes real e imaginária de exponenciais complexas em diferentes frequências. Cada frequência fornece uma "resolução" diferente para codificar a posição. Frequências baixas mudam devagar (posição grosseira). Frequências altas mudam rápido (posição fina). Juntas, elas dão a cada posição uma impressão digital de frequência única.

**RoPE (Rotary Position Embedding)** leva isso adiante. Ele multiplica explicitamente os vetores de query e key por matrizes de rotação complexas. A posição relativa entre dois tokens torna-se um ângulo de rotação. A atenção é calculada usando esses vetores rotacionados, tornando o modelo sensível à posição relativa por meio da multiplicação complexa.

| Operação | Forma Algébrica | Significado Geométrico |
|---|---|---|
| Adição | $(a+c) + (b+d)i$ | Adição vetorial no plano |
| Multiplicação | $(ac-bd) + (ad+bc)i$ | Rotacionar e escalar |
| Conjugado | $a - bi$ | Refletir sobre o eixo real |
| Magnitude | $\sqrt{a^2 + b^2}$ | Distância da origem |
| Fase | $\mathop{\mathrm{atan2}}(b, a)$ | Ângulo a partir do eixo real positivo |
| Divisão | multiplicar pelo conjugado | Reverter rotação e reescalar |
| Potência | $r^n e^{in\theta}$ | Rotacionar $n$ vezes, escalar por $r^n$ |

```mermaid
graph LR
    subgraph "Círculo Unitário"
        direction TB
        U1["e^(i*0) = 1"] -.-> U2["e^(i*pi/2) = i"]
        U2 -.-> U3["e^(i*pi) = -1"]
        U3 -.-> U4["e^(i*3pi/2) = -i"]
        U4 -.-> U1
    end
    subgraph "Aplicações"
        A1["Fórmula de Euler:<br/>e^(i*theta) = cos + i*sin"]
        A2["DFT usa raízes da unidade:<br/>e^(2*pi*i*k/N)"]
        A3["RoPE usa rotação:<br/>q * e^(i*m*theta)"]
    end
    U1 --> A1
    U1 --> A2
    U1 --> A3
```

```figure
roots-of-unity
```

## Construa na prática

### Passo 1: Classe Complex

Construa uma classe de número Complex que suporte aritmética, magnitude, fase e conversão entre formas retangular e polar.

```python
import math

class Complex:
    def __init__(self, real, imag=0.0):
        self.real = real
        self.imag = imag

    def __add__(self, other):
        return Complex(self.real + other.real, self.imag + other.imag)

    def __mul__(self, other):
        r = self.real * other.real - self.imag * other.imag
        i = self.real * other.imag + self.imag * other.real
        return Complex(r, i)

    def __truediv__(self, other):
        denom = other.real ** 2 + other.imag ** 2
        r = (self.real * other.real + self.imag * other.imag) / denom
        i = (self.imag * other.real - self.real * other.imag) / denom
        return Complex(r, i)

    def magnitude(self):
        return math.sqrt(self.real ** 2 + self.imag ** 2)

    def phase(self):
        return math.atan2(self.imag, self.real)

    def conjugate(self):
        return Complex(self.real, -self.imag)
```

### Passo 2: Conversão polar e fórmula de Euler

```python
def to_polar(z):
    return z.magnitude(), z.phase()

def from_polar(r, theta):
    return Complex(r * math.cos(theta), r * math.sin(theta))

def euler(theta):
    return Complex(math.cos(theta), math.sin(theta))
```

Verifique: `euler(theta).magnitude()` deve ser sempre 1.0. `euler(0)` deve dar (1, 0). `euler(pi)` deve dar (-1, 0).

### Passo 3: Rotação

Rotacionar um ponto $(x, y)$ por um ângulo $\theta$ é uma única multiplicação complexa:

```python
point = Complex(3, 4)
rotated = point * euler(math.pi / 4)
```

A magnitude permanece a mesma. Apenas o ângulo muda.

### Passo 4: DFT a partir da aritmética complexa

```python
def dft(signal):
    N = len(signal)
    result = []
    for k in range(N):
        total = Complex(0, 0)
        for n in range(N):
            angle = -2 * math.pi * k * n / N
            total = total + Complex(signal[n], 0) * euler(angle)
        result.append(total)
    return result
```

Esta é a DFT $O(N^2)$. Cada saída $X[k]$ é a soma das amostras do sinal multiplicadas pelas raízes da unidade.

### Passo 5: DFT inversa

A DFT inversa reconstrói o sinal original a partir de seu espectro. As únicas mudanças em relação à DFT direta: inverta o sinal no expoente e divida por $N$.

```python
def idft(spectrum):
    N = len(spectrum)
    result = []
    for n in range(N):
        total = Complex(0, 0)
        for k in range(N):
            angle = 2 * math.pi * k * n / N
            total = total + spectrum[k] * euler(angle)
        result.append(Complex(total.real / N, total.imag / N))
    return result
```

Isso fornece reconstrução perfeita. Aplique DFT, depois IDFT, e você recupera o sinal original até a precisão de máquina. Nenhuma informação é perdida.

### Passo 6: Raízes da unidade

```python
def roots_of_unity(N):
    return [euler(2 * math.pi * k / N) for k in range(N)]
```

Verifique duas propriedades:
- Toda raiz tem magnitude exatamente 1.
- A soma de todas as $N$ raízes é zero (elas se cancelam por simetria).

Essas propriedades são o que torna a DFT invertível. As raízes da unidade formam uma base ortogonal para o domínio da frequência.

## Use na prática

O Python tem suporte nativo a números complexos. O literal `j` representa a unidade imaginária.

```python
z = 3 + 2j
w = 1 + 4j

print(z + w)
print(z * w)
print(abs(z))

import cmath
print(cmath.phase(z))
print(cmath.exp(1j * cmath.pi))
```

Para arrays, o numpy lida com números complexos nativamente:

```python
import numpy as np

z = np.array([1+2j, 3+4j, 5+6j])
print(np.abs(z))
print(np.angle(z))
print(np.conj(z))
print(np.real(z))
print(np.imag(z))

signal = np.sin(2 * np.pi * 5 * np.linspace(0, 1, 128))
spectrum = np.fft.fft(signal)
freqs = np.fft.fftfreq(128, d=1/128)
```

## Entregue

Execute `code/complex_numbers.py` ou `npx tsx code/complex_numbers.ts` para gerar `outputs/skill-complex-arithmetic.md`.

## Exercícios

1. **Aritmética complexa à mão.** Calcule $(2 + 3i)(4 - i)$ e verifique com o código. Depois calcule $(5 + 2i) / (1 - 3i)$. Desenhe ambos os resultados no plano complexo e confira se a multiplicação rotacionou e escalou o primeiro número.

2. **Sequência de rotação.** Comece com o ponto $(1, 0)$. Multiplique por $e^{i\pi/6}$ doze vezes. Verifique se você retorna a $(1, 0)$ após 12 multiplicações. Imprima as coordenadas em cada passo e confirme que elas traçam um dodecágono regular.

3. **DFT de um sinal conhecido.** Crie um sinal que seja a soma de $\sin(2\pi \cdot 3t)$ e $0.5 \sin(2\pi \cdot 7t)$ amostrado em 32 pontos. Execute sua DFT. Verifique que o espectro de magnitude tem picos nas frequências 3 e 7, com o pico em 7 tendo metade da altura do pico em 3.

4. **Visualização das raízes da unidade.** Calcule as 8ªs raízes da unidade. Verifique se elas somam zero. Verifique se multiplicar qualquer raiz pela raiz primitiva $e^{2\pi i/8}$ dá a próxima raiz.

5. **Equivalência com matriz de rotação.** Para 10 ângulos aleatórios e 10 pontos aleatórios, verifique que a multiplicação complexa dá o mesmo resultado que a multiplicação matriz-vetor com a matriz de rotação 2x2. Imprima a diferença numérica máxima.

### Dicas

**Exercício 1.** Expanda o produto com $i^2 = -1$ e depois divida multiplicando numerador e denominador pelo conjugado $1 + 3i$. Confira o produto com `Complex(2, 3) * Complex(4, -1)`: sua `magnitude()` deve ser igual ao produto das duas magnitudes, e sua `phase()` deve ser igual à soma das duas fases.

**Exercício 2.** Crie o passo com `euler(math.pi / 6)` e multiplique 12 vezes. Em cada passo, verifique se a magnitude permanece 1 e se o ângulo cresce 30 graus. O ponto final deve estar a cerca de 1e-12 de (1, 0).

**Exercício 3.** Crie os pontos de tempo com $t = n/32$ e chame `dft`. Olhe apenas para os bins de 0 a 15, pois a metade superior é uma imagem espelhada. A magnitude no bin $k$ para um seno de amplitude $A$ é $AN/2$, então espere cerca de 16 no bin 3 e cerca de 8 no bin 7.

**Exercício 4.** Chame `roots_of_unity(8)` e some as raízes: a magnitude da soma deve ser próxima de 0. Divida cada raiz pela raiz anterior e verifique se todo resultado é igual a `euler(2 * math.pi / 8)`.

**Exercício 5.** A matriz de rotação é `[[cos t, -sin t], [sin t, cos t]]`. Para cada ângulo e ponto, calcule `euler(t) * Complex(x, y)` e o produto matricial, depois registre a maior diferença absoluta. Espere um valor próximo de $10^{-15}$.

## Termos-chave

| Termo | O que significa |
|---|---|
| Número complexo | Um número $a + bi$ onde $a$ é a parte real, $b$ é a parte imaginária e $i^2 = -1$ |
| Unidade imaginária | O número $i$, definido por $i^2 = -1$. Não é imaginário no sentido filosófico — é um operador de rotação |
| Plano complexo | O plano 2D onde o eixo x é real e o eixo y é imaginário. Também chamado de plano de Argand |
| Magnitude (módulo) | A distância da origem: $\sqrt{a^2 + b^2}$. Escrita como $\lvert z \rvert$ |
| Fase (argumento) | O ângulo a partir do eixo real positivo: $\mathop{\mathrm{atan2}}(b, a)$. Escrita como $\arg(z)$ |
| Conjugado | A imagem espelhada através do eixo real: o conjugado de $a + bi$ é $a - bi$ |
| Forma polar | Expressar $z$ como $r e^{i\theta}$ em vez de $a + bi$. Facilita a multiplicação |
| Fórmula de Euler | $e^{i\theta} = \cos\theta + i \sin\theta$. Conecta exponenciais à trigonometria |
| Fasor | Um número complexo rotativo $e^{i\omega t}$ que representa um sinal senoidal |
| Raízes da unidade | Os $N$ números complexos $e^{2\pi i k/N}$ para $k = 0$ até $N-1$. $N$ pontos igualmente espaçados no círculo unitário |
| DFT | Transformada Discreta de Fourier. Decompõe um sinal em componentes senoidais complexas usando raízes da unidade |
| RoPE | Rotary Position Embedding. Usa multiplicação complexa para codificar posição relativa na atenção de transformers |

## Leitura complementar

- [Visual Introduction to Euler's Formula](https://betterexplained.com/articles/intuitive-understanding-of-eulers-formula/) - constrói intuição geométrica sem notação pesada
- [Su et al.: RoFormer (2021)](https://arxiv.org/abs/2104.09864) - o artigo que introduziu o Rotary Position Embedding usando rotações complexas
- [Vaswani et al.: Attention Is All You Need (2017)](https://arxiv.org/abs/1706.03762) - o artigo original do Transformer com codificações posicionais senoidais
- [3Blue1Brown: Euler's formula with introductory group theory](https://www.youtube.com/watch?v=mvmuCPvRoWQ) - explicação visual de por que $e^{i\pi} = -1$
- [Needham: Visual Complex Analysis](https://global.oup.com/academic/product/visual-complex-analysis-9780198534464) - o melhor tratamento visual de números complexos, cheio de intuição geométrica
- [Strang: Introduction to Linear Algebra, Ch. 10](https://math.mit.edu/~gs/linearalgebra/) - números complexos no contexto de álgebra linear e autovalores
