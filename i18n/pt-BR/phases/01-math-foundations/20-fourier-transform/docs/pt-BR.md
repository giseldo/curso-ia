# A Transformada de Fourier

> Todo sinal é uma soma de ondas senoidais. A transformada de Fourier diz quais são elas.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01-04, 19 (números complexos)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar a DFT do zero e verificá-la contra a FFT de Cooley-Tukey em $O(N \log N)$
- Interpretar coeficientes de frequência: extrair amplitude, fase e espectro de potência de um sinal
- Aplicar o teorema da convolução para realizar convolução via multiplicação por FFT
- Conectar a decomposição em frequências de Fourier às codificações posicionais de transformers e camadas convolucionais de CNNs

## O problema

Uma gravação de áudio é uma sequência de medições de pressão ao longo do tempo. O preço de uma ação é uma sequência de valores ao longo dos dias. Uma imagem é uma grade de intensidades de pixels ao longo do espaço. Todos esses são dados no domínio do tempo (ou domínio do espaço). Você vê valores mudando ao longo de algum índice.

Mas muitos padrões são invisíveis no domínio do tempo. Esse sinal de áudio é um tom puro ou um acorde? Esse preço de ação tem um ciclo semanal? Essa imagem tem uma textura repetitiva? Essas perguntas são sobre conteúdo de frequência, e o domínio do tempo o esconde.

A transformada de Fourier converte dados do domínio do tempo para o domínio da frequência. Ela pega um sinal e o decompõe em ondas senoidais de diferentes frequências. Cada onda senoidal tem uma amplitude (quão forte ela é) e uma fase (onde ela começa). A transformada de Fourier informa ambos.

Isso importa para ML porque o pensamento no domínio da frequência aparece em toda parte. Redes neurais convolucionais realizam convolução, que é multiplicação no domínio da frequência. Codificações posicionais de transformers usam decomposição em frequência para representar posição. Modelos de áudio (reconhecimento de fala, geração de música) operam em espectrogramas — representações em frequência do som. Modelos de séries temporais procuram padrões periódicos. Entender a transformada de Fourier dá o vocabulário para trabalhar com tudo isso.

## O conceito

### A definição da DFT

Dadas $N$ amostras $x[0], x[1], \ldots, x[N-1]$, a Transformada Discreta de Fourier produz $N$ coeficientes de frequência $X[0], X[1], \ldots, X[N-1]$:

```math
X[k] = \sum_{n=0}^{N-1} x[n] \, e^{-2\pi i k n/N} \qquad \text{para } k = 0, 1, \ldots, N-1
```

Cada $X[k]$ é um número complexo. Sua magnitude $\lvert X[k] \rvert$ é proporcional à amplitude da frequência $k$. Sem normalização, um seno real de amplitude $A$ que cai exatamente no bin $k$ resulta em $\lvert X[k] \rvert = AN/2$, portanto divida por $N/2$ para ler a amplitude. Sua fase $\angle X[k]$ informa o deslocamento de fase dessa frequência.

O insight principal: $e^{-2\pi i k n/N}$ é um fasor giratório na frequência $k$. A DFT calcula a correlação entre o sinal e cada uma das $N$ frequências igualmente espaçadas. Se o sinal contém energia na frequência $k$, a correlação é grande. Caso contrário, é próxima de zero.

### O que cada coeficiente significa

**$X[0]$: o componente DC.** Esta é a soma de todas as amostras — proporcional à média. Ele representa o deslocamento constante (frequência zero) do sinal.

```math
X[0] = \sum_{n=0}^{N-1} x[n] \, e^0 = \text{soma de todas as amostras}
```

**$X[k]$ para $1 \le k \le N/2$: frequências positivas.** $X[k]$ representa a frequência de $k$ ciclos por $N$ amostras. Um $k$ maior significa frequência mais alta (oscilação mais rápida).

**$X[N/2]$: a frequência de Nyquist.** A maior frequência que você pode representar com $N$ amostras. Acima disso, ocorre aliasing — frequências altas se disfarçando de baixas.

**$X[k]$ para $N/2 < k < N$: frequências negativas.** Para sinais reais, $X[N-k] = \overline{X[k]}$. As frequências negativas são imagens espelhadas das positivas. É por isso que a informação útil está nos primeiros $N/2 + 1$ coeficientes.

### DFT inversa

A DFT inversa reconstrói o sinal original a partir de seus coeficientes de frequência:

```math
x[n] = \frac{1}{N} \sum_{k=0}^{N-1} X[k] \, e^{2\pi i k n/N} \qquad \text{para } n = 0, 1, \ldots, N-1
```

As únicas diferenças em relação à DFT direta: o sinal no expoente é positivo (não negativo), e há um fator de normalização $1/N$.

A DFT inversa é reconstrução perfeita. Nenhuma informação é perdida. Você pode ir do domínio do tempo para o domínio da frequência e voltar sem nenhum erro. A DFT é uma mudança de base — ela reexpressa a mesma informação em um sistema de coordenadas diferente.

### A FFT: tornando-a rápida

A DFT como definida acima é $O(N^2)$: para cada um dos $N$ coeficientes de saída, você soma sobre $N$ amostras de entrada. Para $N$ = 1 milhão, isso dá $10^{12}$ operações.

A Transformada Rápida de Fourier (FFT) calcula o mesmo resultado em $O(N \log N)$. Para $N$ = 1 milhão, isso dá cerca de 20 milhões de operações em vez de um trilhão. É isso que torna a análise de frequência prática.

O algoritmo de Cooley-Tukey (a FFT mais comum) funciona por divisão e conquista:

1. Divida o sinal em amostras de índice par e de índice ímpar.
2. Calcule a DFT de cada metade recursivamente.
3. Combine as duas DFTs de metade do tamanho usando "fatores de giro" (twiddle factors) $e^{-2\pi i k/N}$.

```math
\begin{aligned}
X[k] &= E[k] + e^{-2\pi i k/N} \, O[k] && \text{para } k = 0, \ldots, N/2 - 1 \\
X[k + N/2] &= E[k] - e^{-2\pi i k/N} \, O[k] && \text{para } k = 0, \ldots, N/2 - 1 \\[6pt]
\text{onde } E &= \text{DFT das amostras de índice par} \\
O &= \text{DFT das amostras de índice ímpar}
\end{aligned}
```

A simetria significa que cada nível de recursão faz $O(N)$ de trabalho, e há $\log_2(N)$ níveis. Total: $O(N \log N)$.

```mermaid
graph TD
    subgraph "FFT de 8 pontos (Cooley-Tukey)"
        X["x[0..7]<br/>8 amostras"] -->|"divide par/ímpar"| E["Par: x[0,2,4,6]"]
        X -->|"divide par/ímpar"| O["Ímpar: x[1,3,5,7]"]
        E -->|"FFT 4 pts"| EK["E[0..3]"]
        O -->|"FFT 4 pts"| OK["O[0..3]"]
        EK -->|"combina com twiddle factors"| XK["X[0..7]"]
        OK -->|"combina com twiddle factors"| XK
    end
    subgraph "Complexidade"
        C1["DFT: O(N^2) = 64 multiplicações"]
        C2["FFT: O(N log N) = 24 multiplicações"]
    end
```

A FFT radix-2 construída aqui é mais rápida quando o comprimento do sinal é uma potência de 2. Sempre que um subproblema tem comprimento ímpar, ele recorre à `dft` comum, então sinais frequentemente recebem preenchimento com zeros (zero-padding) até a próxima potência de 2 por velocidade. FFTs de biblioteca como `numpy.fft` lidam com qualquer comprimento usando algoritmos mixed-radix, mas são mais rápidas em comprimentos com fatores primos pequenos.

### Análise espectral

O **espectro de potência** é $\lvert X[k] \rvert^2$ — a magnitude ao quadrado de cada coeficiente de frequência. Ele mostra quanta energia há em cada frequência.

O **espectro de fase** é $\angle X[k]$ — o deslocamento de fase de cada frequência. Para a maioria das tarefas de análise, você se importa com o espectro de potência e ignora a fase.

```math
\begin{aligned}
\text{Potência na frequência } k: \quad P[k] &= |X[k]|^2 = \mathop{\mathrm{Re}}(X[k])^2 + \mathop{\mathrm{Im}}(X[k])^2 \\
\text{Fase na frequência } k: \quad \phi[k] &= \mathop{\mathrm{atan2}}(\mathop{\mathrm{Im}}(X[k]), \mathop{\mathrm{Re}}(X[k]))
\end{aligned}
```

### Resolução de frequência

A resolução de frequência da DFT depende do número de amostras $N$ e da taxa de amostragem $f_s$.

```math
\begin{aligned}
\text{Frequência do bin } k: \quad & f_k = k \cdot f_s / N \\
\text{Resolução de frequência:} \quad & \Delta f = f_s / N \\
\text{Frequência máxima:} \quad & f_{\max} = f_s / 2 \quad \text{(Nyquist)}
\end{aligned}
```

Para resolver duas frequências que estão próximas uma da outra, você precisa de mais amostras. Para capturar frequências altas, precisa de uma taxa de amostragem maior.

### O teorema da convolução

Este é um dos resultados mais importantes no processamento de sinais e diretamente relevante para CNNs.

**Convolução no domínio do tempo equivale à multiplicação ponto a ponto no domínio da frequência.**

```math
\begin{aligned}
& x * h = \text{IFFT}(\text{FFT}(x) \cdot \text{FFT}(h)) \\[4pt]
& \text{onde } * \text{ é convolução e } \cdot \text{ é multiplicação elemento a elemento}
\end{aligned}
```

Por que isso importa:

- Convolução direta de dois sinais de comprimentos $N$ e $M$ leva $O(NM)$ operações.
- Convolução baseada em FFT leva $O(N \log N)$: transforme ambos, multiplique, transforme de volta.
- Para kernels grandes, a convolução via FFT é drasticamente mais rápida.
- É exatamente isso que acontece em camadas convolucionais com grandes campos receptivos.

Nota: a DFT calcula convolução circular (o sinal dá a volta). Para convolução linear (sem wraparound), preencha ambos os sinais com zeros até o comprimento $N + M - 1$ antes de calcular.

```mermaid
graph LR
    subgraph "Domínio do Tempo"
        TA["Sinal x[n]"] -->|"convolui (lento: O(NM))"| TC["Saída y[n]"]
        TB["Filtro h[n]"] -->|"convolui"| TC
    end
    subgraph "Domínio da Frequência"
        FA["FFT(x)"] -->|"multiplica (rápido: O(N))"| FC["FFT(x) * FFT(h)"]
        FB["FFT(h)"] -->|"multiplica"| FC
        FC -->|"IFFT"| FD["y[n]"]
    end
    TA -.->|"FFT"| FA
    TB -.->|"FFT"| FB
    FD -.->|"mesmo resultado"| TC
```

### Janelamento (Windowing)

A DFT assume que o sinal é periódico — ela trata as $N$ amostras como um período de um sinal que se repete infinitamente. Se o sinal não começar e terminar no mesmo valor, isso cria uma descontinuidade na fronteira, que aparece como conteúdo espúrio de alta frequência. Isso é chamado de vazamento espectral (spectral leakage).

O janelamento reduz o vazamento atenuando o sinal para zero em ambas as extremidades antes de calcular a DFT.

Janelas comuns:

| Janela | Formato | Largura do lóbulo principal | Nível do lóbulo lateral | Caso de uso |
|---|---|---|---|---|
| Retangular | Plana (sem janela) | Mais estreito | Mais alto (-13 dB) | Quando o sinal é exatamente periódico em N amostras |
| Hann | Cosseno elevado | Moderada | Baixo (-31 dB) | Análise espectral de propósito geral |
| Hamming | Cosseno modificado | Moderada | Mais baixo (-42 dB) | Processamento de áudio, análise de fala |
| Blackman | Cosseno triplo | Larga | Muito baixo (-58 dB) | Quando a supressão de lóbulo lateral é crítica |

```math
\begin{aligned}
\text{Janela de Hann:} \quad & w[n] = 0.5 \left(1 - \cos\frac{2\pi n}{N-1}\right) \\
\text{Janela de Hamming:} \quad & w[n] = 0.54 - 0.46 \cos\frac{2\pi n}{N-1}
\end{aligned}
```

Aplique a janela multiplicando-a elemento a elemento pelo sinal antes da DFT: `X = DFT(x * w)`.

### Propriedades da DFT

| Propriedade | Domínio do Tempo | Domínio da Frequência |
|---|---|---|
| Linearidade | $ax + by$ | $aX + bY$ |
| Deslocamento no tempo | $x[n - k]$ | $X[f] e^{-2\pi i f k/N}$ |
| Deslocamento em frequência | $x[n] e^{2\pi i f_0 n/N}$ | $X[f - f_0]$ |
| Convolução | $x * h$ | $X \cdot H$ (ponto a ponto) |
| Multiplicação | $x \cdot h$ (ponto a ponto) | $X * H$ (convolução circular, escalada por $1/N$) |
| Teorema de Parseval | $\sum \lvert x[n] \rvert^2$ | $\frac{1}{N} \sum \lvert X[k] \rvert^2$ |
| Simetria conjugada (entrada real) | $x[n]$ real | $X[k] = \overline{X[N-k]}$ |

O teorema de Parseval diz que a energia total é a mesma em ambos os domínios. A energia é conservada através da transformada.

### Conexão com codificações posicionais

O Transformer original usa codificações posicionais senoidais:

```math
\begin{aligned}
PE(pos, 2i) &= \sin\left(pos / 10000^{2i/d_{\text{model}}}\right) \\
PE(pos, 2i+1) &= \cos\left(pos / 10000^{2i/d_{\text{model}}}\right)
\end{aligned}
```

Cada par de dimensões $(2i, 2i+1)$ oscila em uma frequência diferente. As frequências são espaçadas geometricamente de altas (dimensões 0, 1) a baixas (últimas dimensões). Isso dá a cada posição um padrão único em todas as bandas de frequência — semelhante à forma como coeficientes de Fourier identificam um sinal de forma única.

As propriedades principais que isso fornece:

- **Unicidade:** Nenhuma duas posições têm a mesma codificação.
- **Valores limitados:** seno e cosseno estão sempre em $[-1, 1]$.
- **Posição relativa:** A codificação da posição $p+k$ pode ser expressa como uma função linear da codificação na posição $p$. O modelo pode aprender a atender a posições relativas.

### Conexão com CNNs

Uma camada convolucional aplica um filtro aprendido (kernel) à entrada deslizando-o pelo sinal ou imagem. Matematicamente, essa é a operação de convolução.

Pelo teorema da convolução, isso é equivalente a:
1. Aplicar FFT na entrada
2. Aplicar FFT no kernel
3. Multiplicar no domínio da frequência
4. Aplicar IFFT no resultado

Implementações padrão de CNN usam convolução direta (mais rápida para kernels pequenos 3x3). Mas para kernels grandes ou convolução global, abordagens baseadas em FFT são significativamente mais rápidas. Algumas arquiteturas (como o FNet) substituem completamente a atenção por FFT, alcançando acurácia competitiva com complexidade $O(N \log N)$ em vez de $O(N^2)$.

### Espectrogramas e a Transformada de Fourier de Tempo Curto (STFT)

Uma única FFT fornece o conteúdo de frequência de todo o sinal, mas não informa nada sobre *quando* essas frequências ocorrem. Um chirp (um sinal cuja frequência aumenta ao longo do tempo) e um acorde (todas as frequências presentes simultaneamente) podem ter o mesmo espectro de magnitude.

A Transformada de Fourier de Tempo Curto (STFT) resolve isso calculando FFTs em janelas sobrepostas do sinal. O resultado é um espectrograma: uma representação 2D com o tempo em um eixo e a frequência no outro. A intensidade em cada ponto mostra a energia naquela frequência naquele instante.

```
Procedimento da STFT:
1. Escolha um tamanho de janela (ex.: 1024 amostras)
2. Escolha um tamanho de salto / hop (ex.: 256 amostras -- 75% de sobreposição)
3. Para cada posição da janela:
   a. Extraia o segmento janelado
   b. Aplique uma janela de Hann/Hamming
   c. Calcule a FFT
   d. Armazene o espectro de magnitude como uma coluna do espectrograma
```

Espectrogramas são a representação de entrada padrão para modelos de ML de áudio. Modelos de reconhecimento de fala (Whisper, DeepSpeech) operam em mel-espectrogramas — espectrogramas com frequências mapeadas para a escala mel, que corresponde melhor à percepção humana de altura sonora (pitch).

### Aliasing

Se um sinal contém frequências acima de $f_s/2$ (a frequência de Nyquist), amostrar à taxa $f_s$ criará cópias com aliasing. Um sinal de 90 Hz amostrado a 100 Hz parece idêntico a um sinal de 10 Hz. Não há como distingui-los apenas pelas amostras.

```
Exemplo:
  Sinal verdadeiro:   onda senoidal de 90 Hz
  Taxa de amostragem: 100 Hz
  Frequência aparente: 100 - 90 = 10 Hz

  As amostras do sinal de 90 Hz à taxa de amostragem de 100 Hz
  são idênticas às amostras de um sinal de 10 Hz.
  Nenhuma matemática consegue recuperar os 90 Hz originais.
```

É por isso que conversores analógico-digitais incluem filtros anti-aliasing que removem frequências acima de Nyquist antes da amostragem. Em ML, o aliasing aparece ao reduzir a resolução (downsampling) de mapas de features sem filtragem passa-baixas adequada — algumas arquiteturas resolvem isso com camadas de pooling anti-aliased.

### Zero-padding não aumenta a resolução

Um equívoco comum: preencher um sinal com zeros antes da FFT melhora a resolução de frequência. Não melhora. O zero-padding interpola entre os bins de frequência existentes, dando a você um espectro com aparência mais suave. Mas ele não pode revelar detalhes de frequência que não estavam presentes nas amostras originais.

A verdadeira resolução de frequência depende apenas do tempo de observação $T = N / f_s$. Para resolver duas frequências separadas por $\Delta f$, você precisa de pelo menos $T = 1 / \Delta f$ segundos de dados. Nenhuma quantidade de zero-padding altera esse limite fundamental.

```figure
fourier-synthesis
```

## Construa na prática

### Passo 1: DFT do zero

A DFT $O(N^2)$ segue diretamente da definição.

```python
import math

class Complex:
    ...

def dft(x):
    N = len(x)
    result = []
    for k in range(N):
        total = Complex(0, 0)
        for n in range(N):
            angle = -2 * math.pi * k * n / N
            w = Complex(math.cos(angle), math.sin(angle))
            xn = x[n] if isinstance(x[n], Complex) else Complex(x[n])
            total = total + xn * w
        result.append(total)
    return result
```

### Passo 2: DFT inversa

Mesma estrutura, expoente positivo, divida por $N$.

```python
def idft(X):
    N = len(X)
    result = []
    for n in range(N):
        total = Complex(0, 0)
        for k in range(N):
            angle = 2 * math.pi * k * n / N
            w = Complex(math.cos(angle), math.sin(angle))
            total = total + X[k] * w
        result.append(Complex(total.real / N, total.imag / N))
    return result
```

### Passo 3: FFT (Cooley-Tukey)

A FFT recursiva exige comprimento potência de 2. Divida em par e ímpar, faça recursão e combine com twiddle factors.

```python
def fft(x):
    N = len(x)
    if N <= 1:
        return [x[0] if isinstance(x[0], Complex) else Complex(x[0])]
    if N % 2 != 0:
        return dft(x)

    even = fft([x[i] for i in range(0, N, 2)])
    odd = fft([x[i] for i in range(1, N, 2)])

    result = [Complex(0)] * N
    for k in range(N // 2):
        angle = -2 * math.pi * k / N
        twiddle = Complex(math.cos(angle), math.sin(angle))
        t = twiddle * odd[k]
        result[k] = even[k] + t
        result[k + N // 2] = even[k] - t
    return result
```

### Passo 4: Auxiliares de análise espectral

```python
def power_spectrum(X):
    return [xk.real ** 2 + xk.imag ** 2 for xk in X]

def convolve_fft(x, h):
    N = len(x) + len(h) - 1
    padded_N = 1
    while padded_N < N:
        padded_N *= 2

    x_padded = x + [0.0] * (padded_N - len(x))
    h_padded = h + [0.0] * (padded_N - len(h))

    X = fft(x_padded)
    H = fft(h_padded)

    Y = [xk * hk for xk, hk in zip(X, H)]

    y = idft(Y)
    return [y[n].real for n in range(N)]
```

## Use na prática

Para trabalho real, use a FFT do numpy, que é respaldada por bibliotecas C altamente otimizadas.

```python
import numpy as np

signal = np.sin(2 * np.pi * 5 * np.arange(256) / 256)
spectrum = np.fft.fft(signal)
freqs = np.fft.fftfreq(256, d=1/256)

power = np.abs(spectrum) ** 2

positive_freqs = freqs[:len(freqs)//2]
positive_power = power[:len(power)//2]
```

Para janelamento e análise espectral mais avançada:

```python
from scipy.signal import windows, stft

window = windows.hann(256)
windowed = signal * window
spectrum = np.fft.fft(windowed)
```

Para convolução:

```python
from scipy.signal import fftconvolve

result = fftconvolve(signal, kernel, mode='full')
```

Para espectrogramas:

```python
from scipy.signal import stft

frequencies, times, Zxx = stft(signal, fs=sample_rate, nperseg=256)
spectrogram = np.abs(Zxx) ** 2
```

A matriz do espectrograma tem shape `(n_frequencies, n_time_frames)`. Cada coluna é o espectro de potência em uma janela de tempo. É isso que modelos de ML de áudio consomem como entrada.

## Entregue

Execute `code/fourier.py` para gerar `outputs/prompt-spectral-analyzer.md`. A versão em TypeScript, `code/fourier.ts`, escreve o mesmo arquivo.

## Exercícios

1. **Identificação de tom puro.** Crie um sinal com uma única onda senoidal em uma frequência desconhecida (entre 1 e 50 Hz), amostrado a 128 Hz por 1 segundo. Use sua DFT para identificar a frequência. Verifique se a resposta confere. Agora adicione ruído Gaussiano com desvio padrão 0.5 e repita. Como o ruído afeta o espectro?

2. **Verificação FFT vs DFT.** Gere um sinal aleatório de comprimento 64. Calcule tanto a DFT ($O(N^2)$) quanto a FFT. Verifique que todos os coeficientes coincidem dentro de 1e-10. Cronometre ambas as funções em sinais de comprimento 256, 512, 1024 e 2048. Plote a razão do tempo da DFT para o tempo da FFT.

3. **Prova do teorema da convolução por exemplo.** Crie o sinal `x = [1, 2, 3, 4, 0, 0, 0, 0]` e o filtro `h = [1, 1, 1, 0, 0, 0, 0, 0]`. Calcule sua convolução circular diretamente (loop aninhado). Depois calcule via FFT (transforme, multiplique, transforme de volta). Verifique se os resultados coincidem. Agora faça convolução linear preenchendo com zeros apropriadamente.

4. **Efeitos de janelamento.** Crie um sinal que seja a soma de duas ondas senoidais em 10 Hz e 12 Hz (muito próximas). Amostre a 128 Hz por 1 segundo. Calcule o espectro de potência sem janela, com janela de Hann e com janela de Hamming. Qual janela facilita mais distinguir os dois picos? Por quê?

5. **Análise de codificação posicional.** Gere as codificações posicionais senoidais para `d_model = 128` e `max_pos = 512`. Para cada par de posições $(p_1, p_2)$, calcule o produto escalar de suas codificações. Mostre que o produto escalar depende apenas de $\lvert p_1 - p_2 \rvert$, não das posições absolutas. O que acontece com o produto escalar conforme a distância aumenta?

### Dicas

**Exercício 1.** Com 128 amostras ao longo de 1 segundo, o bin $k$ é $k$ Hz, então para uma frequência inteira o índice do maior valor nos bins 1 a 63 é a frequência. Escolha um número inteiro de hertz. Uma frequência entre dois bins se espalha para os vizinhos, e o pico dá apenas o bin mais próximo. Use `generate_signal` e `magnitude_spectrum`. Após adicionar ruído, verifique que o pico ainda está no mesmo bin enquanto os outros bins sobem.

**Exercício 2.** Use um comprimento potência de dois, porque `fft` divide o sinal ao meio. Verifique `max(abs(a - b))` sobre todos os coeficientes. A razão de tempo deve crescer aproximadamente como $N / \log_2 N$.

**Exercício 3.** Para convolução circular, calcule $y[n] = \sum_k h[k] x[(n-k) \bmod 8]$ à mão para $n$ = 0, 1 e 2, e compare os três primeiros valores de `convolve_direct` e `convolve_fft`. A convolução linear tem comprimento 4 + 3 - 1 = 6, então verifique primeiro se o comprimento 8 já é longo o suficiente.

**Exercício 4.** Use `hann_window`, `hamming_window`, `apply_window` e `power_spectrum`, e conte os picos separados entre 9 e 13 Hz. Tanto 10 Hz quanto 12 Hz completam ciclos inteiros em 1 segundo, então sem janela pode parecer melhor. Repita com 10.5 Hz e 12.5 Hz para ver o vazamento que as janelas reduzem.

**Exercício 5.** Calcule cada codificação com `positional_encoding(pos, 128)`. Compare o produto escalar para as posições (0, 10) com o produto escalar para (100, 110): os dois valores devem coincidir em torno de 1e-10. Depois plote o produto escalar contra $\lvert p_1 - p_2 \rvert$ para um $p_1$ fixo.

## Termos-chave

| Termo | O que significa |
|---|---|
| DFT (Transformada Discreta de Fourier) | Converte $N$ amostras no domínio do tempo em $N$ coeficientes no domínio da frequência. Cada coeficiente é a correlação com uma senoide complexa naquela frequência |
| FFT (Transformada Rápida de Fourier) | Um algoritmo $O(N \log N)$ para calcular a DFT. O algoritmo de Cooley-Tukey divide índices pares/ímpares recursivamente |
| DFT inversa | Reconstrói o sinal no domínio do tempo a partir dos coeficientes de frequência. Mesma fórmula da DFT com sinal do expoente invertido e escala $1/N$ |
| Bin de frequência | Cada índice $k$ na saída da DFT representa a frequência $k f_s/N$ Hz. O "bin" é o compartimento discreto de frequência |
| Componente DC | $X[0]$, o coeficiente de frequência zero. Proporcional à média do sinal |
| Frequência de Nyquist | $f_s/2$, a frequência máxima representável à taxa de amostragem $f_s$. Frequências acima desta sofrem aliasing |
| Espectro de potência | $\lvert X[k] \rvert^2$, a magnitude ao quadrado de cada coeficiente de frequência. Mostra a distribuição de energia pelas frequências |
| Espectro de fase | $\angle X[k]$, o deslocamento de fase de cada componente de frequência. Frequentemente ignorado em análises |
| Vazamento espectral | Conteúdo espúrio de frequência causado por tratar um sinal não periódico como periódico. Reduzido por janelamento |
| Função de janela | Uma função de atenuação (Hann, Hamming, Blackman) aplicada antes da DFT para reduzir o vazamento espectral |
| Twiddle factor | A exponencial complexa $e^{-2\pi i k/N}$ usada para combinar sub-DFTs na computação borboleta da FFT |
| Teorema da convolução | Convolução no domínio do tempo equivale à multiplicação ponto a ponto no domínio da frequência. Fundamental para processamento de sinais e CNNs |
| Convolução circular | Convolução onde o sinal dá a volta. É o que a DFT calcula naturalmente |
| Convolução linear | Convolução padrão sem wraparound. Obtida preenchendo com zeros antes da DFT |
| Teorema de Parseval | A energia total é preservada através da transformada de Fourier. $\sum \lvert x[n] \rvert^2 = \frac{1}{N} \sum \lvert X[k] \rvert^2$ |
| Aliasing | Quando frequências acima de Nyquist aparecem como frequências mais baixas devido à taxa de amostragem insuficiente |

## Leitura complementar

- [Cooley & Tukey: An Algorithm for the Machine Calculation of Complex Fourier Series (1965)](https://www.ams.org/journals/mcom/1965-19-090/S0025-5718-1965-0178586-1/) - o artigo original da FFT que mudou a computação
- [3Blue1Brown: But what is the Fourier Transform?](https://www.youtube.com/watch?v=spUNpyF58BY) - a melhor introdução visual às transformadas de Fourier
- [Lee-Thorp et al.: FNet: Mixing Tokens with Fourier Transforms (2021)](https://arxiv.org/abs/2105.03824) - substitui a autoatenção por FFT em transformers
- [Smith: The Scientist and Engineer's Guide to Digital Signal Processing](http://www.dspguide.com/) - livro-texto online gratuito cobrindo FFT, janelamento e análise espectral em profundidade
- [Vaswani et al.: Attention Is All You Need (2017)](https://arxiv.org/abs/1706.03762) - codificações posicionais senoidais derivadas da decomposição em frequências de Fourier
- [Radford et al.: Whisper (2022)](https://arxiv.org/abs/2212.04356) - reconhecimento de fala usando mel-espectrogramas como representação de entrada
