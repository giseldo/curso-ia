# Estatística para Machine Learning

> Estatística é como você sabe se o seu modelo realmente funciona ou se apenas deu sorte.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 06 (Probabilidade e Distribuições), 07 (Teorema de Bayes)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Calcular estatísticas descritivas, correlação de Pearson/Spearman e matrizes de covariância do zero
- Realizar testes de hipóteses (teste t, qui-quadrado) e interpretar valores-p e intervalos de confiança corretamente
- Usar reamostragem bootstrap para construir intervalos de confiança para qualquer métrica sem suposições distribucionais
- Distinguir significância estatística de significância prática usando medidas de tamanho de efeito

## O problema

Você treinou dois modelos. O Modelo A pontua 0.87 no seu conjunto de teste. O Modelo B pontua 0.89. Você coloca o Modelo B em produção. Três semanas depois, as métricas de produção estão piores do que antes. O que aconteceu?

O Modelo B não superou de fato o Modelo A. A diferença de 0.02 era ruído. Seu conjunto de teste era pequeno demais, ou a variância alta demais, ou ambos. Você colocou aleatoriedade em produção disfarçada de melhoria.

Isso acontece constantemente. Reviravoltas em leaderboards do Kaggle. Artigos que falham ao reproduzir. Testes A/B que declaram vencedores com base em algumas centenas de amostras. A causa raiz é sempre a mesma: alguém pulou a estatística.

A estatística fornece as ferramentas para distinguir sinal de ruído. Ela diz quando uma diferença é real, quão confiante você deve estar e de quantos dados precisa antes de poder confiar em um resultado. Todo pipeline de ML, toda comparação de modelos e todo experimento precisa de estatística. Sem ela, você está chutando.

## O conceito

### Estatística descritiva: resumindo seus dados

Antes de modelar qualquer coisa, você precisa saber como são seus dados. A estatística descritiva comprime um conjunto de dados em alguns números que capturam seu formato.

**Medidas de tendência central** respondem "onde está o meio?"

```
Média:    soma de todos os valores / contagem
          mu = (1/n) * sum(x_i)

Mediana:  valor do meio quando ordenado
          Robusta a outliers. Se você tem [1, 2, 3, 4, 1000], a média é 202
          mas a mediana é 3.

Moda:     valor mais frequente
          Útil para dados categóricos. Para dados contínuos, raramente informativa.
```

A média é o ponto de equilíbrio. A mediana é a marca da metade. Quando elas divergem, sua distribuição é assimétrica (skewed). Distribuições de renda têm $\text{média} \gg \text{mediana}$ (assimetria à direita por causa de bilionários). Distribuições de perda durante o treinamento frequentemente têm $\text{média} \ll \text{mediana}$ (assimetria à esquerda por causa de amostras fáceis).

**Medidas de dispersão** respondem "quão dispersos estão os dados?"

```
Variância:          desvio quadrático médio em relação à média
                    sigma^2 = (1/n) * sum((x_i - mu)^2)

Desvio padrão:      raiz quadrada da variância
                    sigma = sqrt(sigma^2)
                    Mesmas unidades dos dados, portanto mais interpretável.

Amplitude (Range):  máx - mín
                    Sensível a outliers. Quase nunca útil sozinho.

IQR:                Q3 - Q1 (intervalo interquartil)
                    A amplitude dos 50% centrais dos dados.
                    Robusto a outliers. Usado para box plots e detecção de outliers.
```

**Percentis** dividem os dados ordenados em 100 partes iguais. O 25º percentil (Q1) significa que 25% dos valores caem abaixo desse ponto. O 50º percentil é a mediana. O 75º percentil é Q3.

```
Para monitoramento de latência:
  P50 = latência mediana        (experiência típica do usuário)
  P95 = 95º percentil           (ruim, mas não o pior caso)
  P99 = 99º percentil           (latência de cauda, muitas vezes 10x a mediana)
```

Em ML, você se importa com percentis para latência de inferência, distribuições de confiança das predições e compreensão das distribuições de erro. Um modelo com erro médio baixo, mas erro P99 terrível, pode ser inútil para aplicações críticas de segurança.

**Estatísticas amostrais vs populacionais.** Ao calcular a variância a partir de uma amostra, divida por $(n-1)$ em vez de $n$. Essa é a correção de Bessel. Ela compensa o fato de que a média da sua amostra não é a verdadeira média populacional. Com $n$ no denominador, você subestima sistematicamente a variância verdadeira. Com $(n-1)$, a estimativa é não viesada.

```math
\begin{aligned}
\text{Variância populacional:} \quad \sigma^2 &= \frac{1}{N} \sum (x_i - \mu)^2 \\
\text{Variância amostral:} \quad s^2 &= \frac{1}{n-1} \sum (x_i - \bar{x})^2
\end{aligned}
```

Na prática: se $n$ for grande (milhares de amostras), a diferença é desprezível. Se $n$ for pequeno (dezenas de amostras), faz diferença.

### Correlação: como variáveis se movem juntas

A correlação mede a força e a direção de uma relação linear entre duas variáveis.

**O coeficiente de correlação de Pearson** mede a associação linear:

```
r = sum((x_i - x_bar)(y_i - y_bar)) / (n * s_x * s_y)

r = +1:  relação linear positiva perfeita
r = -1:  relação linear negativa perfeita
r =  0:  sem relação linear (mas pode haver uma não linear!)

Intervalo: [-1, 1]
```

Pearson assume que a relação é linear e que ambas as variáveis têm distribuição aproximadamente normal. Ele é sensível a outliers. Um único ponto extremo pode arrastar $r$ de 0.1 para 0.9.

**A correlação de postos (rank) de Spearman** mede a associação monotônica:

```
1. Substitua cada valor pelo seu posto/rank (1, 2, 3, ...)
2. Calcule a correlação de Pearson sobre os postos

Spearman captura qualquer relação monotônica, não apenas linear.
Se y = x^3, Pearson dá r < 1, mas Spearman dá rho = 1.
```

**Quando usar cada uma:**

```
Pearson:    Ambas as variáveis são contínuas e aproximadamente normais.
            Você se importa especificamente com a relação linear.
            Sem outliers extremos.

Spearman:   Dados ordinais (rankings, avaliações).
            Dados não têm distribuição normal.
            Você suspeita de uma relação monotônica, mas não linear.
            Há outliers presentes.
```

**A regra de ouro:** correlação não implica causalidade. Vendas de sorvete e mortes por afogamento são correlacionadas porque ambas aumentam no verão. A acurácia do seu modelo e o número de parâmetros são correlacionados, mas adicionar parâmetros não melhora automaticamente a acurácia (veja: overfitting).

### Matriz de covariância

A covariância entre duas variáveis mede como elas variam juntas:

```
Cov(X, Y) = (1/n) * sum((x_i - x_bar)(y_i - y_bar))

Cov(X, Y) > 0:  X e Y tendem a aumentar juntos
Cov(X, Y) < 0:  quando X aumenta, Y tende a diminuir
Cov(X, Y) = 0:  sem co-movimento linear
```

Para $d$ features, a matriz de covariância $C$ é uma matriz $d \times d$ onde $C[i][j] = \mathop{\mathrm{Cov}}(\text{feature}_i, \text{feature}_j)$. As entradas da diagonal $C[i][i]$ são as variâncias de cada feature.

```
C = | Var(x1)      Cov(x1,x2)  Cov(x1,x3) |
    | Cov(x2,x1)   Var(x2)     Cov(x2,x3) |
    | Cov(x3,x1)   Cov(x3,x2)  Var(x3)    |

Propriedades:
  - Simétrica: C[i][j] = C[j][i]
  - Semidefinida positiva: todos os autovalores >= 0
  - Diagonal = variâncias
  - Fora da diagonal = covariâncias
```

**Conexão com PCA.** O PCA faz a decomposição em autovalores da matriz de covariância. Os autovetores são os componentes principais (direções de variância máxima). Os autovalores informam quanta variância cada componente captura. Foi exatamente isso que a Lição 10 cobriu, mas agora você vê por que a matriz de covariância é a coisa certa a decompor: ela codifica todas as relações lineares aos pares nos seus dados.

**Conexão com correlação.** A matriz de correlação é a matriz de covariância de variáveis padronizadas (cada uma dividida pelo seu desvio padrão). A correlação normaliza a covariância para que todos os valores caiam em $[-1, 1]$.

### Testes de hipóteses

O teste de hipóteses é uma estrutura para tomar decisões sob incerteza. Você começa com uma afirmação, coleta dados e determina se os dados são consistentes com a afirmação.

**A configuração:**

```
Hipótese nula (H0):        a suposição padrão, geralmente "sem efeito"
Hipótese alternativa (H1): o que você está tentando mostrar

Exemplo:
  H0: Modelo A e Modelo B têm a mesma acurácia
  H1: Modelo B tem maior acurácia que o Modelo A
```

**O valor-p (p-value)** é a probabilidade de observar dados tão extremos quanto os que você observou, assumindo que H0 é verdadeira. NÃO é a probabilidade de H0 ser verdadeira. Esse é o mal-entendido mais comum em estatística.

```
p-value = P(dados tão extremos | H0 é verdadeira)

Se p-value < alpha (tipicamente 0.05):
    Rejeite H0. O resultado é "estatisticamente significativo".
Se p-value >= alpha:
    Falha em rejeitar H0. Você não tem evidência suficiente.
    Isso NÃO significa que H0 é verdadeira.
```

**Intervalos de confiança** fornecem um intervalo de valores plausíveis para um parâmetro:

```
Intervalo de confiança de 95% para a média:
    x_bar +/- z * (s / sqrt(n))

onde z = 1.96 para 95% de confiança

Interpretação: se você repetisse esse experimento muitas vezes, 95% dos
intervalos calculados conteriam a média verdadeira. Isso NÃO significa que há
95% de probabilidade de a média verdadeira estar neste intervalo específico.
```

A largura do intervalo de confiança informa sobre a precisão. Intervalos largos significam alta incerteza. Intervalos estreitos significam que sua estimativa é precisa (mas não necessariamente exata, se seus dados forem enviesados).

### O teste t

O teste t compara médias. Existem várias variantes.

**Teste t para uma amostra:** a média populacional é diferente de um valor hipotetizado?

```math
\begin{aligned}
t &= \frac{\bar{x} - \mu_0}{s / \sqrt{n}} \\[4pt]
\text{graus de liberdade} &= n - 1
\end{aligned}
```

**Teste t para duas amostras (independentes):** as médias de dois grupos são diferentes?

```
t = (x_bar_1 - x_bar_2) / sqrt(s1^2/n1 + s2^2/n2)

Este é o teste t de Welch, que não assume variâncias iguais.
Sempre use Welch, a menos que tenha uma razão específica para assumir variâncias iguais.
```

**Teste t pareado:** quando as medições vêm em pares (mesmo modelo avaliado nas mesmas divisões de dados):

```
Calcule d_i = x_i - y_i para cada par
Depois execute um teste t de uma amostra nos valores d_i contra mu_0 = 0
```

Em ML, o teste t pareado é comum: você executa ambos os modelos nos mesmos 10 folds de validação cruzada e compara suas pontuações aos pares.

### Teste qui-quadrado

O teste qui-quadrado verifica se as frequências observadas correspondem às frequências esperadas. Útil para dados categóricos.

```
chi^2 = sum((observado - esperado)^2 / esperado)

Exemplo: a distribuição de saída de um modelo de linguagem corresponde à
distribuição de treinamento entre as categorias?

Categoria   Observado  Esperado
Positivo       120        100
Negativo        80        100
chi^2 = (120-100)^2/100 + (80-100)^2/100 = 4 + 4 = 8

Com 1 grau de liberdade, chi^2 = 8 resulta em p < 0.005.
A diferença é significativa.
```

### Testes A/B para modelos de ML

Testes A/B em ML não são iguais a testes A/B na web. A comparação de modelos tem desafios específicos:

```
1. Mesmo conjunto de teste: Ambos os modelos devem ser avaliados em dados idênticos.
                             Conjuntos de teste diferentes tornam a comparação sem sentido.

2. Múltiplas métricas:       Acurácia sozinha não basta. Você precisa de precisão,
                             revocação (recall), F1, latência e métricas de equidade.

3. Variância:                Use validação cruzada ou bootstrap para estimar
                             a variância de cada métrica, não apenas estimativas pontuais.

4. Vazamento de dados:       Se o conjunto de teste foi usado durante a seleção de modelos,
                             sua comparação é enviesada. Separe um conjunto de teste final.
```

**O procedimento:**

```
1. Defina sua métrica e nível de significância (alpha = 0.05)
2. Execute ambos os modelos nas mesmas divisões de validação cruzada k-fold
3. Colete pontuações pareadas: [(a1, b1), (a2, b2), ..., (ak, bk)]
4. Calcule as diferenças: d_i = b_i - a_i
5. Execute um teste t pareado nas diferenças
6. Verifique: a diferença média é significativamente diferente de 0?
7. Calcule um intervalo de confiança para a diferença média
8. Calcule o tamanho de efeito (d de Cohen) para julgar a significância prática
```

### Significância estatística vs significância prática

Um resultado pode ser estatisticamente significativo, mas praticamente irrelevante. Com dados suficientes, até uma diferença trivial se torna estatisticamente significativa.

```
Exemplo:
  Acurácia do Modelo A: 0.9234
  Acurácia do Modelo B: 0.9237
  n = 1,000,000 amostras de teste
  p-value = 0.001

Estatisticamente significativo? Sim.
Praticamente significativo? Uma melhoria de 0.03% não vale o
custo de engenharia de implantar um novo modelo.
```

**O tamanho de efeito** quantifica quão grande é a diferença, independentemente do tamanho da amostra:

```math
\begin{aligned}
\text{d de Cohen} &= \frac{\text{média}_1 - \text{média}_2}{\text{desvio\_padrão\_agrupado}} \\[4pt]
d &= 0.2: \quad \text{efeito pequeno} \\
d &= 0.5: \quad \text{efeito médio} \\
d &= 0.8: \quad \text{efeito grande}
\end{aligned}
```

Sempre relate tanto o valor-p quanto o tamanho de efeito. O valor-p diz se a diferença é real. O tamanho de efeito diz se ela importa.

### Problema das comparações múltiplas

Quando você testa muitas hipóteses, algumas serão "significativas" por puro acaso. Se você testar 20 coisas com $\alpha = 0.05$, espera 1 falso positivo mesmo quando nada é real.

```
P(pelo menos um falso positivo) = 1 - (1 - alpha)^m

m = 20 testes, alpha = 0.05:
P(falso positivo) = 1 - 0.95^20 = 0.64

Você tem 64% de chance de ter pelo menos um falso positivo.
```

**Correção de Bonferroni:** divida $\alpha$ pelo número de testes.

```
Alpha ajustado = alpha / m = 0.05 / 20 = 0.0025

Só rejeite H0 se p-value < 0.0025.
Conservadora, mas simples. Funciona quando os testes são independentes.
```

Em ML, isso importa quando você compara um modelo em várias métricas, testa muitas configurações de hiperparâmetros ou avalia em vários conjuntos de dados.

### Métodos de Bootstrap

O bootstrap estima a distribuição amostral de uma estatística reamostrando seus dados com reposição. Não requer suposições sobre a distribuição subjacente.

**O algoritmo:**

```
1. Você tem n pontos de dados
2. Sorteie n amostras COM reposição (alguns pontos aparecem várias vezes,
   outros nenhuma vez)
3. Calcule sua estatística nessa amostra bootstrap
4. Repita B vezes (tipicamente B = 1000 a 10000)
5. A distribuição das estatísticas bootstrap aproxima a
   distribuição amostral
```

**Intervalo de confiança bootstrap (método dos percentis):**

```
Ordene as B estatísticas bootstrap
IC de 95% = [2.5º percentil, 97.5º percentil]
```

**Por que o bootstrap importa para ML:**

```
- A acurácia no conjunto de teste é uma estimativa pontual. O bootstrap fornece
  intervalos de confiança.
- Você não pode assumir que as distribuições de métricas são normais (especialmente
  para AUC, F1, precision@k).
- O bootstrap funciona para QUALQUER estatística: mediana, razão entre duas médias,
  diferença de AUC entre dois modelos.
- Nenhuma fórmula fechada é necessária.
```

**Bootstrap para comparação de modelos:**

```
1. Você tem predições do Modelo A e do Modelo B no mesmo conjunto de teste
2. Para cada iteração bootstrap:
   a. Reamostre os índices de teste com reposição
   b. Calcule metric_A e metric_B no conjunto reamostrado
   c. Armazene diff = metric_B - metric_A
3. IC de 95% para a diferença:
   [2.5º percentil de diffs, 97.5º percentil de diffs]
4. Se o IC não contiver 0, a diferença é significativa
```

Isso é mais robusto que o teste t pareado porque não faz suposições distribucionais.

### Testes paramétricos vs não paramétricos

**Testes paramétricos** assumem uma distribuição específica (geralmente normal):

```
teste t:         assume dados com distribuição normal (ou n grande pelo TLC)
ANOVA:           assume normalidade e variâncias iguais
r de Pearson:    assume normalidade bivariada
```

**Testes não paramétricos** não fazem suposições distribucionais:

```
Mann-Whitney U:       compara dois grupos (substitui o teste t independente)
Postos sinalizados    compara dados pareados (substitui o teste t pareado)
de Wilcoxon:
rho de Spearman:      correlação sobre postos (substitui Pearson)
Kruskal-Wallis:       compara múltiplos grupos (substitui ANOVA)
```

**Quando usar não paramétricos:**

```
- Tamanho de amostra pequeno (n < 30) e dados claramente não normais
- Dados ordinais (avaliações, rankings)
- Outliers pesados que você não pode remover
- Distribuições assimétricas
```

**Quando usar paramétricos:**

```
- Tamanho de amostra grande (TLC torna a estatística de teste aproximadamente normal)
- Dados aproximadamente simétricos sem outliers extremos
- Maior poder estatístico (melhor em detectar diferenças reais)
```

Em experimentos de ML, você tipicamente tem $n$ pequeno (5 ou 10 folds de validação cruzada), então testes não paramétricos como o de postos sinalizados de Wilcoxon são frequentemente mais apropriados que testes t.

### Teorema do Limite Central: implicações práticas

O TLC diz que a distribuição das médias amostrais se aproxima de uma distribuição normal conforme $n$ cresce, independentemente da distribuição populacional subjacente.

```
Se X_1, X_2, ..., X_n são iid com média mu e variância sigma^2:

    X_bar ~ Normal(mu, sigma^2 / n)    quando n -> infinito

Funciona para n >= 30 na maioria dos casos.
Para distribuições muito assimétricas, você pode precisar de n >= 100.
```

**Por que isso importa para ML:**

```
1. Justifica intervalos de confiança e testes t sobre métricas agregadas
2. Explica por que tirar a média sobre folds de validação cruzada dá
   estimativas estáveis mesmo quando folds individuais variam muito
3. Mini-batch gradient descent funciona porque o gradiente médio
   sobre um lote aproxima o gradiente verdadeiro (TLC em ação)
4. Métodos de ensemble: tirar a média das predições de muitos modelos dá
   saídas mais estáveis do que qualquer modelo individual
```

**O que o TLC NÃO faz:**

```
- NÃO torna seus dados normais. Ele torna a MÉDIA das amostras normal.
- NÃO funciona para distribuições de cauda pesada com variância infinita
  (distribuição de Cauchy).
- NÃO se aplica a dados dependentes (séries temporais sem correção).
```

### Erros estatísticos comuns em artigos de ML

1. **Testar no conjunto de treinamento.** Garante overfitting. Sempre separe dados que o modelo nunca vê durante o treinamento.

2. **Sem intervalos de confiança.** Relatar um único número de acurácia sem incerteza torna os resultados irreprodutíveis e inverificáveis.

3. **Ignorar comparações múltiplas.** Testar 50 configurações e relatar apenas a melhor sem correção inflaciona as taxas de falsos positivos.

4. **Confundir significância estatística e prática.** Um valor-p de 0.001 em uma melhoria de acurácia de 0.01% não é significativo na prática.

5. **Usar acurácia em dados desbalanceados.** 99% de acurácia em um conjunto com 99% da classe negativa significa que o modelo não aprendeu nada. Use precisão, revocação, F1 ou AUC.

6. **Selecionar métricas a dedo (cherry-picking).** Relatar apenas a métrica em que seu modelo vence. Uma avaliação honesta relata todas as métricas relevantes.

7. **Vazar informação entre divisões de treino/teste.** Normalizar antes de dividir, ou usar dados futuros para prever o passado.

8. **Conjuntos de teste pequenos sem estimativas de variância.** Avaliar em 100 amostras e afirmar 2% de melhoria é ruído, não sinal.

9. **Assumir independência quando os dados não são independentes.** Imagens médicas do mesmo paciente, múltiplas frases do mesmo documento. Observações dentro de um grupo são correlacionadas.

10. **P-hacking.** Tentar testes, subconjuntos ou critérios de exclusão diferentes até conseguir $p < 0.05$. O resultado é um artefato da busca.

## Construa na prática

Você implementará:

1. **Estatísticas descritivas do zero** (média, mediana, moda, desvio padrão, percentis, IQR)
2. **Funções de correlação** (Pearson e Spearman, com a matriz de covariância)
3. **Testes de hipóteses** (teste t de uma amostra, teste t de duas amostras, teste qui-quadrado)
4. **Intervalos de confiança bootstrap** (para qualquer estatística, sem suposições necessárias)
5. **Simulador de teste A/B** (gerar dados, testar, verificar erros Tipo I e Tipo II)
6. **Demonstração de significância estatística vs prática** (mostrando que $n$ grande torna tudo "significativo")

Tudo do zero, usando apenas `math` e `random`. Sem numpy, sem scipy.

```figure
f3-bootstrap-resample
```

## Termos-chave

| Termo | Definição |
|---|---|
| Média | Soma dos valores dividida pela contagem. Sensível a outliers. |
| Mediana | Valor do meio dos dados ordenados. Robusta a outliers. |
| Desvio padrão | Raiz quadrada da variância. Mede a dispersão nas unidades originais. |
| Percentil | Valor abaixo do qual uma dada porcentagem dos dados cai. |
| IQR | Intervalo interquartil. Q3 menos Q1. A dispersão dos 50% centrais. |
| Correlação de Pearson | Mede associação linear entre duas variáveis. Intervalo $[-1, 1]$. |
| Correlação de Spearman | Mede associação monotônica usando postos (ranks). |
| Matriz de covariância | Matriz das covariâncias aos pares entre todas as features. |
| Hipótese nula | Suposição padrão de nenhum efeito ou nenhuma diferença. |
| Valor-p (p-value) | Probabilidade de dados tão extremos dado que a hipótese nula é verdadeira. |
| Intervalo de confiança | Intervalo de valores plausíveis para um parâmetro em um dado nível de confiança. |
| Teste t | Testa se médias diferem significativamente. Usa a distribuição t. |
| Teste qui-quadrado | Testa se frequências observadas diferem das frequências esperadas. |
| Tamanho de efeito | Magnitude de uma diferença, independente do tamanho da amostra. O d de Cohen é comum. |
| Correção de Bonferroni | Divide o limiar de significância pelo número de testes para controlar falsos positivos. |
| Bootstrap | Reamostragem com reposição para estimar distribuições amostrais. |
| Erro Tipo I | Falso positivo. Rejeitar H0 quando ela é verdadeira. |
| Erro Tipo II | Falso negativo. Falhar em rejeitar H0 quando ela é falsa. |
| Poder estatístico | Probabilidade de rejeitar corretamente uma H0 falsa. Poder = 1 menos taxa de erro Tipo II. |
| Teorema do limite central | Médias amostrais convergem para uma distribuição normal conforme o tamanho da amostra cresce. |
| Teste paramétrico | Assume uma distribuição específica para os dados (geralmente normal). |
| Teste não paramétrico | Não faz suposições distribucionais. Trabalha com postos ou sinais. |
