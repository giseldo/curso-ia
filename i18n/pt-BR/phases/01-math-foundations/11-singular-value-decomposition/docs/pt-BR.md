# Decomposição em Valores Singulares (SVD)

> A decomposição em valores singulares (SVD) fatora qualquer matriz em três mais simples: uma rotação ou reflexão, uma escala não negativa ao longo de cada eixo e uma segunda rotação ou reflexão. É o canivete suíço da álgebra linear, e toda matriz tem uma. Nesta lição, você implementa a SVD por iteração de potência e depois a usa para compressão de imagens, redução de ruído e a pseudoinversa.

**Tipo:** Construir
**Linguagens:** Python, Julia
**Pré-requisitos:** Fase 1, Lições 01 (Intuição de Álgebra Linear), 02 (Vetores, Matrizes e Operações), 03 (Transformações Matriciais)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar a SVD via iteração de potência e explicar o significado geométrico de $U$, $\Sigma$ e $V^T$
- Aplicar SVD truncada para compressão de imagens e medir a razão de compressão vs. erro de reconstrução
- Calcular a pseudoinversa de Moore-Penrose via SVD para resolver sistemas sobredeterminados de mínimos quadrados
- Conectar a SVD ao PCA, sistemas de recomendação (fatores latentes) e Análise Semântica Latente em NLP

## O problema

Você tem uma matriz 1000x2000. Talvez sejam avaliações de usuários para filmes. Talvez seja uma tabela de frequência termo-documento. Talvez sejam os valores de pixels de uma imagem. Você precisa comprimi-la, remover ruído dela, encontrar estrutura oculta nela ou resolver um sistema de mínimos quadrados com ela. A autodecomposição só funciona em matrizes quadradas. Mesmo assim, exige que a matriz tenha um conjunto completo de autovetores linearmente independentes.

A SVD funciona em qualquer matriz. Qualquer formato. Qualquer posto (rank). Sem condições. Ela decompõe a matriz em três fatores que revelam a geometria do que a matriz faz com o espaço. É a fatoração mais geral e mais útil de toda a álgebra linear.

## O conceito

### O que a SVD faz geometricamente

Toda matriz, independentemente do formato, realiza três operações em sequência: rotacionar, escalar, rotacionar. A SVD torna essa decomposição explícita.

```math
\underset{\substack{m \times n \\ \text{(qualquer)}}}{A} = \underset{\substack{m \times m \\ \text{(rotacionar)}}}{U} \cdot \underset{\substack{m \times n \\ \text{(escalar)}}}{\Sigma} \cdot \underset{\substack{n \times n \\ \text{(rotacionar)}}}{V^T}
```

Dada qualquer matriz $A$, a SVD a fatora em:
- $V^T$ rotaciona vetores no espaço de entrada ($n$-dimensional)
- $\Sigma$ escala ao longo de cada eixo (estica ou comprime)
- $U$ rotaciona o resultado para o espaço de saída ($m$-dimensional)

```mermaid
graph LR
    A["Espaço de entrada (n-dim)\nNuvem de dados\n(orientação arbitrária)"] -->|"V^T\n(rotacionar)"| B["Espaço escalado\nAlinhado aos eixos\ndepois escalado por Sigma"]
    B -->|"U\n(rotacionar)"| C["Espaço de saída (m-dim)\nRotacionado para a\norientação de saída"]
```

Pense desta forma. Você entrega uma matriz para a SVD. Ela diz: "Essa matriz pega uma esfera de entradas, primeiro a rotaciona por $V^T$, depois a estica em um elipsoide por $\Sigma$ e depois rotaciona o elipsoide por $U$." Os valores singulares são os comprimentos dos eixos do elipsoide.

### A decomposição completa

Para uma matriz $A$ com shape $m \times n$:

```math
\begin{aligned}
& A = U \cdot \Sigma \cdot V^T \\[6pt]
& \text{onde:} \\
& \quad U \text{ é } m \times m, \text{ ortogonal } (U^T U = I) \\
& \quad \Sigma \text{ é } m \times n, \text{ diagonal (valores singulares na diagonal)} \\
& \quad V \text{ é } n \times n, \text{ ortogonal } (V^T V = I) \\[6pt]
& \text{Os valores singulares } \sigma_1 \ge \sigma_2 \ge \cdots \ge \sigma_r > 0 \\
& \text{onde } r = \mathop{\mathrm{rank}}(A)
\end{aligned}
```

As colunas de $U$ são chamadas de vetores singulares à esquerda. As colunas de $V$ são chamadas de vetores singulares à direita. As entradas diagonais de $\Sigma$ são chamadas de valores singulares. Eles são sempre não negativos e convencionalmente ordenados em ordem decrescente.

### Vetores singulares à esquerda, valores singulares, vetores singulares à direita

Cada componente da SVD tem um significado geométrico distinto.

**Vetores singulares à direita (colunas de $V$):** Formam uma base ortonormal para o espaço de entrada ($\mathbb{R}^n$). São as direções no espaço de entrada que a matriz mapeia para direções ortogonais no espaço de saída. Pense neles como o sistema de coordenadas natural para o domínio.

**Valores singulares (diagonal de $\Sigma$):** São os fatores de escala. O i-ésimo valor singular diz o quanto a matriz estica vetores ao longo do i-ésimo vetor singular à direita. Um valor singular zero significa que a matriz esmaga completamente aquela direção.

**Vetores singulares à esquerda (colunas de $U$):** Formam uma base ortonormal para o espaço de saída ($\mathbb{R}^m$). O i-ésimo vetor singular à esquerda é a direção no espaço de saída onde o i-ésimo vetor singular à direita pousa (após ser escalado).

A relação entre eles:

```
A * v_i = sigma_i * u_i

A matriz A pega o i-ésimo vetor singular à direita v_i,
escala por sigma_i e o mapeia para o i-ésimo vetor singular à esquerda u_i.
```

Isso dá a você uma visão coordenada por coordenada do que qualquer matriz faz.

### Forma de produto externo

A SVD pode ser escrita como uma soma de matrizes de posto 1:

```
A = sigma_1 * u_1 * v_1^T + sigma_2 * u_2 * v_2^T + ... + sigma_r * u_r * v_r^T

Cada termo sigma_i * u_i * v_i^T é uma matriz de posto 1 (um produto externo).
A matriz completa é a soma de r dessas matrizes, onde r é o posto (rank).
```

Essa forma é a base da aproximação de posto baixo (low-rank approximation). Cada termo adiciona uma camada de estrutura. O primeiro termo captura o padrão mais importante. O segundo captura o próximo mais importante. E assim por diante. Truncar essa soma fornece a melhor aproximação possível para qualquer posto dado.

```math
\begin{aligned}
\text{Aprox. posto-1:} \quad & A_1 = \sigma_1 u_1 v_1^T \\
& \text{(captura o padrão dominante)} \\[6pt]
\text{Aprox. posto-2:} \quad & A_2 = \sigma_1 u_1 v_1^T + \sigma_2 u_2 v_2^T \\
& \text{(captura os dois padrões mais importantes)} \\[6pt]
\text{Aprox. posto-}k\text{:} \quad & A_k = \text{soma dos } k \text{ maiores termos} \\
& \text{(ótima pelo teorema de Eckart-Young)}
\end{aligned}
```

### Relação com a autodecomposição

SVD e autodecomposição estão profundamente conectadas. Os valores e vetores singulares de $A$ vêm diretamente dos autovalores e autovetores de $A^T A$ e $A A^T$.

```
A^T A = V * Sigma^T * U^T * U * Sigma * V^T
      = V * Sigma^T * Sigma * V^T
      = V * D * V^T

onde D = Sigma^T * Sigma é uma matriz diagonal com sigma_i^2 na diagonal.

Então:
- Os vetores singulares à direita (V) são autovetores de A^T A
- Os valores singulares ao quadrado (sigma_i^2) são autovalores de A^T A

Da mesma forma:
A A^T = U * Sigma * V^T * V * Sigma^T * U^T
      = U * Sigma * Sigma^T * U^T

Então:
- Os vetores singulares à esquerda (U) são autovetores de A A^T
- Os autovalores de A A^T também são sigma_i^2
```

Essa conexão diz três coisas:
1. Valores singulares são sempre reais e não negativos (são raízes quadradas de autovalores de uma matriz semidefinida positiva).
2. Você poderia calcular a SVD via autodecomposição de $A^T A$, mas isso eleva ao quadrado o número de condicionamento e perde precisão numérica. Algoritmos dedicados de SVD evitam isso.
3. Quando $A$ é quadrada e simétrica semidefinida positiva, SVD e autodecomposição são a mesma coisa.

### SVD Truncada: aproximação de posto baixo

O teorema de Eckart-Young-Mirsky afirma que a melhor aproximação de $\text{rank-}k$ para $A$ (tanto na norma de Frobenius quanto na espectral) é obtida mantendo apenas os $k$ maiores valores singulares e seus vetores correspondentes:

```math
\begin{aligned}
& A_k = U_k \cdot \Sigma_k \cdot V_k^T \\[6pt]
& \text{onde:} \\
& \quad U_k \text{ é } m \times k \quad \text{(primeiras } k \text{ colunas de } U\text{)} \\
& \quad \Sigma_k \text{ é } k \times k \quad \text{(bloco superior esquerdo } k \times k \text{ de } \Sigma\text{)} \\
& \quad V_k \text{ é } n \times k \quad \text{(primeiras } k \text{ colunas de } V\text{)} \\[6pt]
& \text{Erro de aproximação} = \sigma_{k+1} \quad \text{(na norma espectral)} \\
& \text{Erro de aproximação} = \sqrt{\sigma_{k+1}^2 + \cdots + \sigma_r^2} \quad \text{(na norma de Frobenius)}
\end{aligned}
```

Isso não é apenas "uma boa" aproximação. É comprovadamente a melhor aproximação possível de posto $k$. Nenhuma outra matriz de $\text{rank-}k$ está mais próxima de $A$.

| Componente | Magnitude relativa | Mantido na aprox. posto-3? |
|------------|--------------------|-----------------------------|
| $\sigma_1$ | Maior | Sim |
| $\sigma_2$ | Grande | Sim |
| $\sigma_3$ | Médio-grande | Sim |
| $\sigma_4$ | Médio | Não (erro) |
| $\sigma_5$ | Médio-pequeno | Não (erro) |
| $\sigma_6$ | Pequeno | Não (erro) |
| $\sigma_7$ | Muito pequeno | Não (erro) |
| $\sigma_8$ | Minúsculo | Não (erro) |

Mantenha os 3 maiores: $A_3$ captura os três maiores valores singulares. Erro = valores restantes ($\sigma_4$ até $\sigma_8$).

Se os valores singulares decaem rápido, um $k$ pequeno captura a maior parte da matriz. Se decaem devagar, a matriz não tem estrutura de posto baixo.

### Compressão de imagens com SVD

Uma imagem em tons de cinza é uma matriz de intensidades de pixels. Uma imagem 800x600 tem 480.000 valores. A SVD permite aproximá-la com muito menos.

```
Imagem original: 800 x 600 = 480.000 valores

SVD com posto k:
  U_k:      800 x k valores
  Sigma_k:  k valores
  V_k:      600 x k valores
  Total:    k * (800 + 600 + 1) = k * 1401 valores

  k=10:   14.010 valores   (2.9% do original)
  k=50:   70.050 valores  (14.6% do original)
  k=100: 140.100 valores  (29.2% do original)

  A razão de compressão melhora conforme k fica menor,
  mas a qualidade visual degrada.
```

A sacada principal: imagens naturais têm valores singulares que decaem rapidamente. Os primeiros valores singulares capturam a estrutura ampla (formas, gradientes). Os posteriores capturam detalhes finos e ruído. Truncar no posto 50 frequentemente produz uma imagem quase idêntica à original usando 85% menos armazenamento.

### SVD para sistemas de recomendação

O Prêmio Netflix tornou isso famoso. Você tem uma matriz de avaliações usuário-filme onde a maioria das entradas está ausente.

```
             Filme1  Filme2  Filme3  Filme4  Filme5
  Usuário1   [  5      ?       3       ?       1  ]
  Usuário2   [  ?      4       ?       2       ?  ]
  Usuário3   [  3      ?       5       ?       ?  ]
  Usuário4   [  ?      ?       ?       4       3  ]

  ? = avaliação desconhecida
```

A ideia: essa matriz de avaliações tem posto baixo. Usuários não têm gostos completamente independentes. Há um punhado de fatores latentes (ação vs. drama, antigo vs. novo, cerebral vs. visceral) que explicam a maioria das preferências.

A SVD na matriz de avaliações (preenchida) a decompõe em:
- $U$: perfis de usuários no espaço de fatores latentes
- $\Sigma$: importância de cada fator latente
- $V^T$: perfis de filmes no espaço de fatores latentes

A avaliação prevista de um usuário para um filme é o produto escalar do seu perfil de usuário com o perfil do filme (ponderado pelos valores singulares). A aproximação de posto baixo preenche as entradas ausentes.

Na prática, você usa variantes como a SVD incremental de Simon Funk ou ALS (alternating least squares) que lidam diretamente com dados ausentes. Mas a ideia central é a mesma: decomposição em fatores latentes via SVD.

### SVD em NLP: Análise Semântica Latente

A Análise Semântica Latente (LSA), também chamada de Indexação Semântica Latente (LSI), aplica SVD a uma matriz termo-documento.

```
             Doc1   Doc2   Doc3   Doc4
  "cat"      [  3      0      1      0  ]
  "dog"      [  2      0      0      1  ]
  "fish"     [  0      4      1      0  ]
  "pet"      [  1      1      1      1  ]
  "ocean"    [  0      3      0      0  ]

Após SVD com posto k=2:

  Cada documento vira um ponto em um "espaço conceitual" 2D.
  Cada termo vira um ponto no mesmo espaço 2D.
  Documentos sobre tópicos similares se agrupam.
  Termos com significados similares se agrupam.

  "cat" e "dog" ficam próximos um do outro (animais terrestres).
  "fish" e "ocean" ficam próximos um do outro (conceitos aquáticos).
  Doc1 e Doc3 se agrupam se compartilharem tópicos similares.
```

A LSA foi um dos primeiros métodos bem-sucedidos para capturar similaridade semântica a partir de texto bruto. Ela funciona porque termos sinônimos tendem a aparecer em documentos similares, então a SVD os agrupa nas mesmas dimensões latentes. Embeddings modernos de palavras (Word2Vec, GloVe) podem ser vistos como descendentes dessa ideia.

### SVD para redução de ruído

Dados ruidosos têm o sinal concentrado nos maiores valores singulares e o ruído espalhado por todos os valores singulares. Truncar remove o piso de ruído.

**Valores singulares de sinal limpo:**

| Componente | Magnitude | Tipo |
|------------|-----------|------|
| $\sigma_1$ | Muito grande | Sinal |
| $\sigma_2$ | Grande | Sinal |
| $\sigma_3$ | Médio | Sinal |
| $\sigma_4$ | Quase zero | Desprezível |
| $\sigma_5$ | Quase zero | Desprezível |

**Valores singulares de sinal ruidoso (o ruído soma a todos):**

| Componente | Magnitude | Tipo |
|------------|-----------|------|
| $\sigma_1$ | Muito grande | Sinal |
| $\sigma_2$ | Grande | Sinal |
| $\sigma_3$ | Médio | Sinal |
| $\sigma_4$ | Pequeno | Ruído |
| $\sigma_5$ | Pequeno | Ruído |
| $\sigma_6$ | Pequeno | Ruído |
| $\sigma_7$ | Pequeno | Ruído |

```mermaid
graph TD
    A["Todos os valores singulares"] --> B{"Lacuna clara?"}
    B -->|"Acima da lacuna"| C["Sinal: manter estes (k maiores)"]
    B -->|"Abaixo da lacuna"| D["Ruído: descartar estes"]
    C --> E["Reconstruir com A_k para obter versão sem ruído"]
```

Isso é usado em processamento de sinais, medições científicas e limpeza de dados. Sempre que você tem uma matriz corrompida por ruído aditivo, a SVD truncada é uma forma fundamentada de separar sinal de ruído.

### Pseudoinversa via SVD

A pseudoinversa de Moore-Penrose $A^+$ generaliza a inversão de matrizes para matrizes não quadradas e singulares. A SVD torna seu cálculo trivial.

```
Se A = U * Sigma * V^T, então:

A+ = V * Sigma+ * U^T

onde Sigma+ é formada por:
  1. Transpor Sigma (trocar linhas e colunas)
  2. Substituir cada entrada diagonal não nula sigma_i por 1/sigma_i
  3. Deixar zeros como zeros

Para A (m x n):      A+ é (n x m)
Para Sigma (m x n):  Sigma+ é (n x m)
```

A pseudoinversa resolve problemas de mínimos quadrados. Se $Ax = b$ não tem solução exata (sistema sobredeterminado), então $x = A^+ b$ é a solução de mínimos quadrados (minimiza $\lVert Ax - b \rVert$).

```
Sistema sobredeterminado (mais equações que incógnitas):

  [1  1]         [3]
  [2  1] x   =   [5]       Não existe solução exata.
  [3  1]         [6]

  x_ls = A+ b = V * Sigma+ * U^T * b

  Isso dá o x que minimiza a soma dos resíduos quadrados.
  Mesmo resultado que as equações normais (A^T A)^(-1) A^T b,
  mas numericamente mais estável.
```

### Vantagens de estabilidade numérica

Calcular a autodecomposição de $A^T A$ eleva os valores singulares ao quadrado (autovalores de $A^T A$ são $\sigma_i^2$). Isso eleva ao quadrado o número de condicionamento, amplificando erros numéricos.

```
Exemplo:
  A tem valores singulares [1000, 1, 0.001]
  Número de condicionamento de A: 1000 / 0.001 = 10^6

  A^T A tem autovalores [10^6, 1, 10^{-6}]
  Número de condicionamento de A^T A: 10^6 / 10^{-6} = 10^{12}

  Calculando SVD diretamente: trabalha com número de condicionamento 10^6
  Calculando via A^T A:       trabalha com número de condicionamento 10^{12}
                              (6 dígitos extras de precisão perdidos)
```

Algoritmos modernos de SVD (bidiagonalização de Golub-Kahan) trabalham diretamente em $A$, nunca formando $A^T A$. É por isso que você deve sempre preferir `np.linalg.svd(A)` em vez de `np.linalg.eig(A.T @ A)`.

### Conexão com o PCA

PCA É SVD em dados centralizados. Isso não é uma analogia. É literalmente a mesma computação.

```
Dada a matriz de dados X (n_samples x n_features), centralizada (média subtraída):

Matriz de covariância: C = (1/(n-1)) * X^T X

O PCA encontra autovetores de C. Mas:

  X = U * Sigma * V^T    (SVD de X)

  X^T X = V * Sigma^2 * V^T

  C = (1/(n-1)) * V * Sigma^2 * V^T

Portanto, os componentes principais são exatamente os vetores singulares à direita V.
A variância explicada para cada componente é sigma_i^2 / (n-1).

No sklearn, o PCA é implementado usando SVD, não autodecomposição.
É mais rápido e numericamente mais estável.
```

Isso significa que tudo o que você aprendeu sobre redução de dimensionalidade na Lição 10 é SVD por baixo dos panos. O PCA é a aplicação mais comum de SVD em machine learning.

```figure
svd-rank-reconstruction
```

## Construa na prática

### Passo 1: SVD do zero usando iteração de potência

A ideia: para encontrar o maior valor singular e seus vetores, use iteração de potência em $A^T A$ (ou $A A^T$). Depois deflacione a matriz e repita para o próximo valor singular.

```python
import numpy as np

def power_iteration(M, num_iters=100):
    n = M.shape[1]
    v = np.random.randn(n)
    v = v / np.linalg.norm(v)

    for _ in range(num_iters):
        Mv = M @ v
        v = Mv / np.linalg.norm(Mv)

    eigenvalue = v @ M @ v
    return eigenvalue, v

def svd_from_scratch(A, k=None):
    m, n = A.shape
    if k is None:
        k = min(m, n)

    sigmas = []
    us = []
    vs = []

    A_residual = A.copy().astype(float)

    for _ in range(k):
        AtA = A_residual.T @ A_residual
        eigenvalue, v = power_iteration(AtA, num_iters=200)

        if eigenvalue < 1e-10:
            break

        sigma = np.sqrt(eigenvalue)
        u = A_residual @ v / sigma

        sigmas.append(sigma)
        us.append(u)
        vs.append(v)

        A_residual = A_residual - sigma * np.outer(u, v)

    U = np.column_stack(us) if us else np.empty((m, 0))
    S = np.array(sigmas)
    V = np.column_stack(vs) if vs else np.empty((n, 0))

    return U, S, V
```

### Passo 2: Testar e comparar com o NumPy

```python
np.random.seed(42)
A = np.random.randn(5, 4)

U_ours, S_ours, V_ours = svd_from_scratch(A)
U_np, S_np, Vt_np = np.linalg.svd(A, full_matrices=False)

print("Our singular values:", np.round(S_ours, 4))
print("NumPy singular values:", np.round(S_np, 4))

A_reconstructed = U_ours @ np.diag(S_ours) @ V_ours.T
print(f"Reconstruction error: {np.linalg.norm(A - A_reconstructed):.8f}")
```

### Passo 3: Demonstração de compressão de imagem

```python
def compress_image_svd(image_matrix, k):
    U, S, Vt = np.linalg.svd(image_matrix, full_matrices=False)
    compressed = U[:, :k] @ np.diag(S[:k]) @ Vt[:k, :]
    return compressed

image = np.random.seed(42)
rows, cols = 200, 300
image = np.random.randn(rows, cols)

for k in [1, 5, 10, 20, 50]:
    compressed = compress_image_svd(image, k)
    error = np.linalg.norm(image - compressed) / np.linalg.norm(image)
    original_size = rows * cols
    compressed_size = k * (rows + cols + 1)
    ratio = compressed_size / original_size
    print(f"k={k:>3d}  error={error:.4f}  storage={ratio:.1%}")
```

### Passo 4: Redução de ruído

```python
np.random.seed(42)
clean = np.outer(np.sin(np.linspace(0, 4*np.pi, 100)),
                 np.cos(np.linspace(0, 2*np.pi, 80)))
noise = 0.3 * np.random.randn(100, 80)
noisy = clean + noise

U, S, Vt = np.linalg.svd(noisy, full_matrices=False)
denoised = U[:, :5] @ np.diag(S[:5]) @ Vt[:5, :]

print(f"Noisy error:    {np.linalg.norm(noisy - clean):.4f}")
print(f"Denoised error: {np.linalg.norm(denoised - clean):.4f}")
print(f"Improvement:    {(1 - np.linalg.norm(denoised - clean) / np.linalg.norm(noisy - clean)):.1%}")
```

### Passo 5: Pseudoinversa

```python
A = np.array([[1, 1], [2, 1], [3, 1]], dtype=float)
b = np.array([3, 5, 6], dtype=float)

U, S, Vt = np.linalg.svd(A, full_matrices=False)
S_inv = np.diag(1.0 / S)
A_pinv = Vt.T @ S_inv @ U.T

x_svd = A_pinv @ b
x_lstsq = np.linalg.lstsq(A, b, rcond=None)[0]
x_pinv = np.linalg.pinv(A) @ b

print(f"SVD pseudoinverse solution:  {x_svd}")
print(f"np.linalg.lstsq solution:   {x_lstsq}")
print(f"np.linalg.pinv solution:    {x_pinv}")
```

## Use na prática

Demonstrações completas e funcionais estão em `code/svd.py`. Execute para ver a SVD aplicada à compressão de imagens, sistemas de recomendação, análise semântica latente e redução de ruído.

```bash
python svd.py
```

A versão em Julia em `code/svd.jl` demonstra os mesmos conceitos usando a função nativa `svd()` do Julia e o pacote `LinearAlgebra`.

```bash
julia svd.jl
```

## Entregue

Esta lição produz:
- `outputs/skill-svd.md` - uma skill para saber quando e como aplicar SVD em projetos reais

## Exercícios

1. Implemente a SVD completa do zero sem usar iteração de potência. Em vez disso, calcule a autodecomposição de $A^T A$ para obter $V$ e os valores singulares, depois calcule $U = A V \Sigma^{-1}$. Compare a precisão numérica com sua versão de iteração de potência e com o NumPy.

2. Carregue uma imagem real em tons de cinza (ou converta uma para tons de cinza). Comprima-a nos postos 1, 5, 10, 25, 50, 100. Para cada posto, calcule a razão de compressão e o erro relativo. Encontre o posto em que a imagem se torna visualmente aceitável.

3. Construa um pequeno sistema de recomendação. Crie uma matriz de avaliações usuário-filme 10x8 com algumas entradas conhecidas. Preencha as entradas ausentes com as médias das linhas. Calcule a SVD e reconstrua uma aproximação de posto 3. Use a matriz reconstruída para prever as avaliações ausentes. Verifique se as previsões são razoáveis.

4. Crie uma matriz termo-documento 100x50 com 3 tópicos sintéticos. Cada tópico tem 5 termos associados. Adicione ruído. Aplique SVD e verifique que os 3 maiores valores singulares são muito maiores que os demais. Projete os documentos no espaço latente 3D e verifique que documentos do mesmo tópico se agrupam.

5. Gere uma matriz limpa de posto baixo (posto 3, tamanho 50x40) e adicione ruído gaussiano em diferentes níveis ($\sigma$ = 0.1, 0.5, 1.0, 2.0). Para cada nível de ruído, encontre o posto de truncamento ótimo varrendo $k$ de 1 a 40 e medindo o erro de reconstrução contra a matriz limpa. Plote como o $k$ ótimo muda com o nível de ruído.

### Dicas

**Exercício 1.** Calcule $A^T A$, obtenha seus autovalores e autovetores com `np.linalg.eigh` e ordene-os em ordem decrescente. Os valores singulares são as raízes quadradas dos autovalores; verifique que $U \Sigma V^T$ reconstrói $A$ e compare o erro com `svd_from_scratch` e `np.linalg.svd`.

**Exercício 2.** Chame `truncated_svd` para cada posto, reconstrua a imagem com `reconstruct` e use `compression_ratio(m, n, k)` para o tamanho. O erro relativo deve cair conforme o posto cresce, e o primeiro posto em que você não vê blocos nítidos é a resposta.

**Exercício 3.** Marque as células ausentes, preencha-as com a média da linha e depois reconstrua uma aproximação de posto 3 com `truncated_svd` e `reconstruct`. Em seguida meça o resultado: conte as previsões fora da faixa de avaliação e imprima a maior mudança em uma célula conhecida. Uma aproximação de posto 3 não garante nenhuma das duas propriedades, portanto faça o recorte (clip) das previsões para a faixa se precisar de avaliações válidas.

**Exercício 4.** Dê a cada tópico um bloco de 5 termos com contagens altas para seus documentos, depois adicione um pequeno ruído. Imprima os valores singulares: os 3 primeiros devem ser muito maiores que o 4º. Depois pinte as coordenadas 3D por tópico e verifique que cada tópico forma um grupo.

**Exercício 5.** Crie a matriz limpa como o produto de uma matriz aleatória 50x3 por uma 3x40, depois adicione ruído para cada $\sigma$. Para cada $k$, compare a reconstrução de posto $k$ com a matriz limpa; espere o melhor $k$ perto de 3 para ruído baixo e menor para ruído alto.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| SVD | "Fatorar qualquer matriz" | Decompor $A$ em $U \Sigma V^T$ onde $U$ e $V$ são ortogonais e $\Sigma$ é diagonal com entradas não negativas. Funciona para qualquer matriz de qualquer formato. |
| Valor singular | "O quão importante é esse componente" | A $i$-ésima entrada diagonal de $\Sigma$. Mede o quanto a matriz estica ao longo da $i$-ésima direção principal. Sempre não negativo, ordenado em ordem decrescente. |
| Vetor singular à esquerda | "Direção de saída" | Uma coluna de $U$. A direção no espaço de saída para a qual o $i$-ésimo vetor singular à direita mapeia (após escalar por $\sigma_i$). |
| Vetor singular à direita | "Direção de entrada" | Uma coluna de $V$. A direção no espaço de entrada que a matriz mapeia para o $i$-ésimo vetor singular à esquerda (após escalar por $\sigma_i$). |
| SVD truncada | "Aproximação de posto baixo" | Manter apenas os $k$ maiores valores singulares e seus vetores. Produz a aproximação comprovadamente melhor de $\text{rank-}k$ para a matriz original (teorema de Eckart-Young). |
| Posto (Rank) | "Dimensionalidade verdadeira" | O número de valores singulares não nulos. Diz quantas direções independentes a matriz realmente usa. |
| Pseudoinversa | "Inversa generalizada" | $V \Sigma^+ U^T$. Inverte valores singulares não nulos, deixa zeros como zeros. Resolve problemas de mínimos quadrados para matrizes não quadradas ou singulares. |
| Número de condicionamento | "O quão sensível a erros" | $\sigma_{\max} / \sigma_{\min}$. Um número de condicionamento grande significa que pequenas mudanças na entrada causam grandes mudanças na saída. A SVD revela isso diretamente. |
| Fator latente | "Variável oculta" | Uma dimensão no espaço de posto baixo descoberta pela SVD. Em recomendações, um fator latente pode corresponder à preferência de gênero. Em NLP, pode corresponder a um tópico. |
| Norma de Frobenius | "Tamanho total da matriz" | Raiz quadrada da soma das entradas ao quadrado. É igual à raiz quadrada da soma dos valores singulares ao quadrado. Usada para medir erro de aproximação. |
| Teorema de Eckart-Young | "A SVD dá a melhor compressão" | Para qualquer posto alvo $k$, a SVD truncada minimiza o erro de aproximação sobre todas as possíveis matrizes de $\text{rank-}k$. |
| Iteração de potência | "Encontrar o maior autovetor" | Multiplicar repetidamente um vetor aleatório pela matriz e normalizar. Converge para o autovetor com o maior autovalor. O bloco de construção de muitos algoritmos de SVD. |

## Leitura complementar

- [Gilbert Strang: Linear Algebra and Its Applications, Chapter 7](https://math.mit.edu/~gs/linearalgebra/) - tratamento completo da SVD com aplicações
- [3Blue1Brown: But what is the SVD?](https://www.youtube.com/watch?v=vSczTbgc8Rc) - intuição geométrica para SVD
- [We Recommend a Singular Value Decomposition](https://www.ams.org/publicoutreach/feature-column/fcarc-svd) - visão geral acessível da American Mathematical Society
- [Netflix Prize and Matrix Factorization](https://sifter.org/~simon/journal/20061211.html) - post original de Simon Funk sobre SVD para recomendações
- [Latent Semantic Analysis](https://en.wikipedia.org/wiki/Latent_semantic_analysis) - a aplicação original de SVD em NLP
- [Numerical Linear Algebra by Trefethen and Bau](https://people.maths.ox.ac.uk/trefethen/text.html) - o padrão ouro para entender algoritmos de SVD e suas propriedades numéricas
