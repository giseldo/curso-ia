# Monitoramento de Modelos em Produção — Data Drift e Concept Drift

> Um modelo implantado falha sem mensagem de erro. Ele continua retornando pontuações enquanto o mundo se afasta dos seus dados de treinamento, e apenas o monitoramento mostra a lacuna.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 2, Lições 09 (Avaliação de Modelos), 16 (Detecção de Anomalias) e 19 (Design de Sistemas de ML)
**Tempo:** ~110 minutos

## Objetivos de aprendizagem

- Escolher sinais de monitoramento em quatro camadas: saúde do sistema, entradas, previsões e resultados
- Distinguir covariate drift, prior drift e concept drift pela parte da distribuição conjunta que muda
- Implementar o Population Stability Index, a estatística Kolmogorov-Smirnov de duas amostras e o teste qui-quadrado do zero
- Comparar uma janela de referência fixa com janelas atuais deslizantes e explicar como o tamanho da janela altera ruído e atraso
- Projetar uma política de alertas que limite falsos alarmes com tamanhos de efeito, uma correção para múltiplos testes e uma regra de persistência
- Decidir qual tipo de drift exige retreinamento, qual exige novos rótulos e qual não exige nenhuma ação

## O problema

Um modelo de risco de pagamento entra em produção com 95% de acurácia. Dois meses depois, uma campanha de marketing traz usuários de aplicativo com cestas maiores. Quatro meses depois, fraudadores mudam suas táticas e pagamentos que costumavam ser seguros passam a se tornar estornos (chargebacks).

O serviço do modelo retorna HTTP 200 para todas as requisições durante tudo isso. A latência está normal e os logs não mostram erros. O primeiro sinal de problema é um relatório financeiro sobre estornos, semanas após o prejuízo.

O monitoramento de software verifica se um serviço responde. O monitoramento de modelos verifica se as respostas ainda estão certas e se os dados ainda se parecem com os dados que treinaram o modelo. Esta lição constrói as estatísticas, as janelas e a política de alertas para esse segundo trabalho. Você os executa em um fluxo sintético com duas mudanças injetadas e observa qual monitor reage a qual mudança.

## O conceito

### O que monitorar

Monitore quatro camadas. As três primeiras dão avisos antecipados. Apenas a quarta mede corretude, e ela chega tarde.

| Camada | Sinais | Disponível | Pergunta que responde |
|---|---|---|---|
| Saúde do sistema | Latência p50 e p99, taxa de erro, vazão, memória | Imediatamente | O serviço responde? |
| Entradas (Inputs) | Distribuição de cada feature, taxa de valores ausentes, esquema, novas categorias | Imediatamente | Os dados ao vivo se parecem com os dados de treino? |
| Previsões | Distribuição de pontuações, taxa positiva, parcela de respostas padrão | Imediatamente | O modelo se comporta como antes? |
| Resultados (Outcomes) | Acurácia, precisão, calibração, métrica de negócio | Após o atraso do rótulo | O modelo ainda está certo? |

O monitoramento de entradas é o assunto principal desta lição, porque funciona antes de os rótulos chegarem. Ele tem uma limitação que a demonstração mostra: algumas mudanças deixam as entradas intactas.

### Três tipos de drift

Escreva a distribuição conjunta de entradas `x` e rótulos `y` de duas maneiras:

```math
P(x, y) = P(x) \cdot P(y \mid x) = P(y) \cdot P(x \mid y)
```

Cada tipo de drift altera um fator diferente:

| Drift | O que muda | O que permanece | Exemplo de pagamento | Qual monitor o vê |
|---|---|---|---|---|
| Covariate drift | `P(x)` | `P(y \| x)` | Mais usuários de app com cestas maiores | Monitores de entrada |
| Prior drift | `P(y)` | `P(x \| y)` | A taxa de fraude dobra durante um ataque, e a fraude parece igual | Monitores de previsão e resultado |
| Concept drift | `P(y \| x)` | Pode permanecer | A mesma cesta agora tem um risco de fraude diferente | Apenas monitores de resultado |

Gama et al. chamam uma mudança em `P(y | x)` de concept drift real. Eles chamam uma mudança em `P(x)` que deixa `P(y | x)` intacto de drift virtual. Seu levantamento também classifica o drift por como ele ocorre ao longo do tempo: repentino, incremental, gradual ou como um conceito que retorna.

O covariate drift nem sempre prejudica. Se o modelo aprendeu bem `P(y | x)`, ele continua certo para cada entrada. Ele ainda pode perder acurácia quando o tráfego se move para regiões com poucos dados de treinamento ou perto da fronteira de decisão.

### Rótulos atrasados (Delayed labels)

O resultado chega após a previsão. O atraso depende do problema:

| Problema | Quando o rótulo chega |
|---|---|
| Clique em anúncio | Segundos |
| Churn nos próximos 30 dias | 30 dias |
| Fraude de cartão | Quando o estorno chega, muitas vezes semanas depois |
| Inadimplência de empréstimo | Meses ou anos |

Durante o atraso, você tem entradas e previsões, mas não resultados. Monitore as entradas e previsões, junte os rótulos quando eles chegarem e calcule métricas de resultado apenas na parte rotulada. A demonstração usa um atraso de rótulo de 500 eventos, então o monitor de resultados sempre olha 500 eventos para o passado.

### Janelas de referência e atual

Todo teste de drift compara duas amostras:

- **Janela de referência.** Os dados de treinamento, ou um período de produção que você verificou manualmente. Ela permanece fixa até você retreinar.
- **Janela atual.** Os eventos mais recentes, sejam os últimos `N` eventos ou as últimas `T` horas.

Uma janela deslizante (sliding window) avança por um passo menor que seu tamanho, então janelas consecutivas se sobrepõem. Uma janela fixa/tumbling avança pelo seu tamanho completo. O tamanho da janela é um tradeoff. Uma janela pequena reage rapidamente, mas pontua ruído como drift. Uma janela grande é estável, mas relata uma mudança tarde.

A sazonalidade quebra janelas ingênuas. O tráfego de segunda-feira difere do tráfego de sábado em muitos produtos. Faça a referência cobrir um ciclo completo, ou compare cada janela com o mesmo período em um ciclo anterior.

### Population Stability Index (PSI)

O PSI vem da pontuação de crédito. Corte os valores de referência em compartimentos (bins), geralmente dez bins nos decis da referência, de modo que cada bin contenha 10% da referência. Conte a parcela de valores atuais em cada bin. Em seguida, some um termo por bin:

```math
\text{PSI} = \sum_{\text{bins}} (\text{current\_share} - \text{reference\_share}) \cdot \ln\left(\frac{\text{current\_share}}{\text{reference\_share}}\right)
```

Um bin com parcela zero torna o logaritmo infinito, então limite cada parcela a um valor pequeno como `0.0001`. O PSI é simétrico. Ele é igual à divergência KL do atual para a referência mais a divergência KL da referência para o atual.

Profissionais leem o PSI com faixas fixas: abaixo de 0.1 é estável, 0.1 a 0.25 é uma mudança moderada e acima de 0.25 é uma mudança significativa. Trate essas faixas como uma convenção, não um teste estatístico. O PSI cresce com o número de bins e encolhe com o tamanho da amostra. Na demonstração, janelas de 500 eventos sem drift pontuam entre 0.01 e 0.04.

### Estatística de Kolmogorov-Smirnov (KS)

A estatística KS de duas amostras `D` é a maior lacuna vertical entre as duas funções de distribuição acumulada empíricas:

```math
D = \max_x \left\lvert F_{\text{reference}}(x) - F_{\text{current}}(x) \right\rvert
```

`D` é 0 para amostras idênticas e 1 para amostras que não se sobrepõem. Não precisa de bins. O p-valor vem da distribuição de Kolmogorov com o tamanho efetivo da amostra `n * m / (n + m)`.

Com amostras grandes, o p-valor vai a zero para uma diferença com a qual ninguém se importa. Uma mudança de 0.02 desvios padrão é "significativa" com um milhão de eventos por janela. Use `D` em si como um tamanho de efeito e alerte apenas quando tanto `D` quanto o p-valor passarem seus limiares.

### Teste qui-quadrado para features categóricas

Para uma feature categórica, como o canal de pagamento, construa uma tabela com duas linhas (referência, atual) e uma coluna por categoria. A contagem esperada em cada célula vem dos totais das linhas e colunas:

```math
\begin{aligned}
\text{expected}[r][c] &= \text{row\_total}[r] \cdot \text{column\_total}[c] / \text{grand\_total} \\
\text{chi2} &= \sum_{\text{cells}} (\text{observed} - \text{expected})^2 / \text{expected}
\end{aligned}
```

O teste tem `k - 1` graus de liberdade para `k` categorias. Uma categoria que aparece apenas na janela atual adiciona um termo grande, então o teste reage a novos valores. O V de Cramér é o tamanho do efeito. Para uma tabela com duas linhas, ele é igual à raiz quadrada de `chi2 / grand_total`.

### Limiares de alerta e falsos alarmes

Cada teste tem uma taxa de falso alarme `alpha` quando nada mudou. O monitoramento executa muitos testes. Com 50 features verificadas a cada hora com `alpha = 0.05`, você espera cerca de 60 falsos alarmes por dia quando nada mudou. As pessoas param de ler alertas muito antes disso.

Quatro regras mantêm a taxa de alertas útil:

1. **Corrija para múltiplos testes.** A correção de Bonferroni divide `alpha` pelo número de testes. A demonstração usa um `alpha` da família de 0.01 sobre dois testes, então cada teste usa 0.005.
2. **Exija um tamanho de efeito.** Alerte apenas quando PSI, `D` ou V de Cramér também passar um limiar.
3. **Exija persistência.** Alerte apenas após `k` janelas consecutivas de drift. A demonstração usa `k = 2`.
4. **Separe avisos de alertas.** Um aviso vai para um painel. Um alerta vai para uma pessoa.

A demonstração mostra a regra 2 em ação. Uma janela limpa tem um p-valor qui-quadrado de 0.0009, abaixo do `alpha` por teste. Seu V de Cramér está abaixo de 0.1, então a política registra um aviso, não um alerta.

### Gatilhos de retreinamento

Existem três gatilhos comuns para retreinamento:

- **Agendamento (Schedule).** Retreinar toda semana ou mês. Isso é simples, mas retreina quando nada mudou e espera quando algo mudou.
- **Drift.** Retreinar quando o drift de entrada em features importantes permanece acima do limiar.
- **Desempenho.** Retreinar quando uma métrica de resultado cai abaixo do valor de referência menos uma tolerância.

O tipo de drift decide o que o retreinamento pode fazer:

| Drift | Ação útil |
|---|---|
| Covariate drift, acurácia estável | Muitas vezes nenhuma. Continue observando a métrica de resultado. |
| Covariate drift para regiões com poucos dados | Retreinar em dados recentes que incluam essas regiões |
| Prior drift | Recalibrar as pontuações ou mover o limiar de decisão |
| Concept drift | Coletar novos rótulos primeiro. Retreinar em rótulos antigos ensina o conceito antigo novamente. |

Após o retreinamento, teste o novo modelo nos dados rotulados mais recentes. Lance-o com os estágios shadow e canary da lição de design de sistemas. Em seguida, redefina a janela de referência para os novos dados de treinamento.

```figure
mlprod-drift-psi
```

## Construa na prática

O código em `code/main.py` usa apenas a biblioteca padrão.

### Passo 1: Bins quantílicos e PSI

As bordas dos bins são os decis da referência. `bisect_right` encontra o bin de cada valor.

```python
def quantile_edges(reference: list[float], bins: int = 10) -> list[float]:
    ordered = sorted(reference)
    n = len(ordered)
    edges = [ordered[min(n - 1, (n * i) // bins)] for i in range(1, bins)]
    return sorted(set(edges))


def psi_from_fractions(expected: list[float], actual: list[float], eps: float = 1e-4) -> float:
    total = 0.0
    for e, a in zip(expected, actual):
        e, a = max(e, eps), max(a, eps)
        total += (a - e) * math.log(a / e)
    return total
```

### Passo 2: A estatística KS e seu p-valor

Percorra ambas as amostras ordenadas juntas. Em cada valor distinto, avance além de todas as cópias dele em ambas as amostras e depois compare as duas parcelas acumuladas. Isso lida corretamente com empates.

```python
def ks_statistic(sample_a: list[float], sample_b: list[float]) -> float:
    a, b = sorted(sample_a), sorted(sample_b)
    n, m = len(a), len(b)
    i = j = 0
    d = 0.0
    while i < n and j < m:
        x = min(a[i], b[j])
        while i < n and a[i] <= x:
            i += 1
        while j < m and b[j] <= x:
            j += 1
        d = max(d, abs(i / n - j / m))
    return d
```

O p-valor usa a série para a distribuição de Kolmogorov, `2 * sum((-1)^(k-1) * exp(-2 k^2 lambda^2))`, com `lambda = sqrt(n * m / (n + m)) * D`.

### Passo 3: O teste qui-quadrado

`chi2_sf` calcula a função de sobrevivência qui-quadrado por meio da função gama incompleta superior regularizada. Ela usa uma série para argumentos pequenos e uma fração contínua para argumentos grandes. `chi_square_test` constrói a tabela de duas linhas, calcula a estatística e retorna o p-valor e o V de Cramér.

```python
def chi_square_test(reference_counts: dict[str, int], current_counts: dict[str, int]) -> ChiSquareResult:
    categories = [c for c in sorted(set(reference_counts) | set(current_counts))
                  if reference_counts.get(c, 0) + current_counts.get(c, 0) > 0]
    rows = [[reference_counts.get(c, 0) for c in categories], [current_counts.get(c, 0) for c in categories]]
    row_totals = [sum(r) for r in rows]
    grand = sum(row_totals)
    if len(categories) < 2 or 0 in row_totals:
        return ChiSquareResult(0.0, 0, 1.0, 0.0)
    statistic = 0.0
    for col, _ in enumerate(categories):
        col_total = rows[0][col] + rows[1][col]
        for r in range(2):
            expected = row_totals[r] * col_total / grand
            statistic += (rows[r][col] - expected) ** 2 / expected
    dof = len(categories) - 1
    return ChiSquareResult(statistic, dof, chi2_sf(statistic, dof), math.sqrt(statistic / grand))
```

### Passo 4: Janelas e o monitor de drift

`SlidingWindow` mantém os últimos `size` eventos em uma `deque`. `DriftMonitor` calcula os bins e contagens de referência uma única vez. Seu método `check` retorna PSI, `D` e o p-valor KS para cada feature numérica, e o resultado qui-quadrado para cada feature categórica.

### Passo 5: A política de alertas

A política transforma cada conjunto de métricas em um nível e conta janelas consecutivas de drift por sinal:

```python
def level(self, metrics: dict[str, float]) -> str:
    if "psi" in metrics:
        if metrics["psi"] >= self.psi_drift or (metrics["ks"] >= self.ks_drift and metrics["ks_p"] < self.alpha):
            return "drift"
        return "warn" if metrics["psi"] >= self.psi_warn else "ok"
    if metrics["p"] < self.alpha and metrics["v"] >= self.min_cramers_v:
        return "drift"
    return "warn" if metrics["p"] < self.alpha else "ok"
```

`update` retorna `ALERT` na janela que completa a sequência e `resolved` na primeira janela limpa após um alerta.

### Passo 6: Um fluxo com drift injetado

O fluxo tem 9000 eventos de pagamento com um `amount`, um `channel` e um `label` de fraude. Quatro segmentos o definem:

| Eventos | Amount | Mix de canais (app, store, web) | Fronteira do rótulo | Mudança |
|---|---|---|---|---|
| 0 a 2999 | média 100, dp 20 | 35, 15, 50 por cento | 120 | Período de referência |
| 3000 a 4999 | média 118, dp 24 | 60, 10, 30 por cento | 120 | Covariate drift |
| 5000 a 6499 | média 100, dp 20 | 35, 15, 50 por cento | 120 | Volta ao normal |
| 6500 a 8999 | média 100, dp 20 | 35, 15, 50 por cento | 105 | Concept drift |

O modelo é um limiar em `amount`, ajustado nos primeiros 2000 eventos. As janelas contêm 500 eventos e avançam de 250 em 250. Os rótulos chegam com 500 eventos de atraso.

```bash
python3 code/main.py
npx tsx code/main.ts
```

```console
  end    PSI   KS D   chi2 p    acc  levels (amount/channel/accuracy)  events
 3000  0.010  0.041  3.0e-01  0.932  ok/ok/ok
 3250  0.152  0.163  7.6e-06  0.924  drift/warn/ok
 3500  0.463  0.298  2.8e-26  0.936  drift/drift/ok                     ALERT amount
 3750  0.609  0.343  3.5e-35  0.942  drift/drift/ok                     ALERT channel
 ...
 5500  0.026  0.044  2.6e-01  0.898  ok/ok/ok                           resolved amount, resolved channel
 ...
 7250  0.040  0.048  7.1e-01  0.848  ok/ok/drift
 7500  0.022  0.039  6.1e-01  0.778  ok/ok/drift                        ALERT accuracy
```

Leia o resultado em três partes:

- **Covariate drift.** O drift começa no evento 3000, e o alerta de `amount` segue em 3500. A acurácia permanece entre 0.89 e 0.95, porque a regra do rótulo não mudou.
- **Recuperação.** As entradas voltam ao normal em 5000, e ambos os alertas são resolvidos em 5500.
- **Concept drift.** O drift começa em 6500, e os monitores de entrada ficam silenciosos porque as entradas não mudaram. A acurácia cai de 0.946 para entre 0.76 e 0.79. O alerta de acurácia chega em 7500, 1000 eventos após a mudança, e o atraso do rótulo explica 500 deles.

## Use na prática

**scipy.** `scipy.stats` implementa ambos os testes. As estatísticas correspondem ao código do zero. O scipy não é necessário para executar esta lição.

```python
from scipy import stats

result = stats.ks_2samp(reference_amounts, current_amounts)
print(result.statistic, result.pvalue)

table = [[1000, 700, 300], [140, 290, 70]]
chi2 = stats.chi2_contingency(table)
print(chi2.statistic, chi2.pvalue, chi2.dof)
```

Verificamos `ks_statistic` e `chi_square_test` contra o scipy 1.18.1 em amostras aleatórias. A estatística KS, a estatística qui-quadrado e o p-valor qui-quadrado corresponderam até a precisão de ponto flutuante. Em 200 pares aleatórios de amostras, os p-valores KS diferiram dos do scipy em até 18% do valor do scipy. As maiores lacunas ocorreram em p-valores muito pequenos.

A diferença vem do método. Nosso código usa a distribuição limite de Kolmogorov. Por padrão, `ks_2samp` usa um método exato quando ambas as amostras têm no máximo 10.000 valores. Seu modo assintótico usa uma distribuição de amostra finita com o tamanho efetivo de amostra arredondado. Com duas categorias, `chi2_contingency` aplica a correção de continuidade de Yates por padrão, portanto as estatísticas diferem nesse caso.

**Bibliotecas de monitoramento.** Várias bibliotecas open-source empacotam esses testes com relatórios e painéis:

- **Evidently** escolhe um teste de drift por coluna. Para uma referência com 1000 linhas ou menos, usa o teste KS para colunas numéricas e o teste qui-quadrado para colunas categóricas. Para dados maiores, usa a distância de Wasserstein e a divergência de Jensen-Shannon com um limiar de 0.1. O PSI é um dos outros métodos que você pode selecionar.
- **NannyML** estima o desempenho do modelo antes que os rótulos cheguem. Sua Estimativa de Desempenho Baseada em Confiança (CBPE) usa as probabilidades previstas do modelo, que devem estar bem calibradas. A documentação do NannyML afirma que o CBPE lida com covariate shift, mas não lida com concept drift. O fluxo de demonstração mostra o porquê: apenas os rótulos revelaram o concept drift.
- **TensorFlow Data Validation** compara intervalos consecutivos de dados. Ele usa a distância L-infinito para features categóricas e uma divergência de Jensen-Shannon aproximada para features numéricas. Ele também compara dados de treinamento com dados de serving, assunto da lição de feature stores.

O código do zero mostra o que cada uma dessas ferramentas calcula. As ferramentas adicionam armazenamento, agendamento, painéis e muitos outros testes.

Para aplicações com LLMs, a [lição de observabilidade de LLMs](../../../17-infrastructure-and-production/13-llm-observability/docs/en.md) na fase de infraestrutura aborda ferramentas de rastreamento e avaliação. As ideias desta lição ainda se aplicam às entradas e saídas desses sistemas.

## Entregue

Esta lição produz `outputs/skill-drift-monitoring.md`. A skill planeja os monitores para um novo modelo e faz a triagem de um alerta de drift. Ela pergunta qual camada disparou, qual tipo de drift se encaixa nas evidências e se a ação certa é esperar, recalibrar, coletar rótulos ou retreinar.

## Exercícios

1. Execute o fluxo com janelas de 200 e 2000 eventos. Registre os falsos avisos antes do evento 3000 e o atraso do alerta.
2. Defina `n_tests=1`, `patience=1` e `min_cramers_v=0`. Conte os alertas no período limpo de 5000 a 6500.
3. Adicione uma feature cuja média cresça 0.01 a cada 100 eventos. Descubra qual sinal, PSI ou KS, reage primeiro.
4. Implemente a distância de Jensen-Shannon nos mesmos bins decis. Compare-a com o PSI em cada janela.
5. Adicione um monitor para a taxa de previsões positivas do modelo. Explique por que ele permanece silencioso durante o concept drift.

## Termos-chave

| Termo | O que dizem | O que significa |
|-------|-------------|-----------------|
| Data drift | "Os dados mudaram" | Uma mudança na distribuição de entradas, previsões ou rótulos em comparação com uma janela de referência |
| Covariate drift | "Novos tipos de usuários" | `P(x)` muda enquanto `P(y \| x)` permanece o mesmo |
| Prior drift | "Mais positivos que antes" | `P(y)` muda enquanto `P(x \| y)` permanece o mesmo, também chamado de label shift |
| Concept drift | "As regras do jogo mudaram" | `P(y \| x)` muda, então a mesma entrada agora tem uma resposta correta diferente |
| Janela de referência | "Os dados de baseline" | Uma amostra fixa, geralmente os dados de treinamento, com a qual cada janela atual é comparada |
| PSI | "A pontuação de estabilidade" | Uma soma simétrica sobre bins de (parcela atual menos parcela de referência) vezes o logaritmo de sua razão |
| Estatística KS | "O teste KS" | A maior lacuna entre duas funções de distribuição acumulada empíricas |
| V de Cramér | "Tamanho do efeito para categorias" | A estatística qui-quadrado escalonada para a faixa de 0 a 1 |
| Atraso do rótulo (Label delay) | "O gabarito chega depois" | O tempo entre uma previsão e a chegada do seu resultado verdadeiro |
| Fadiga de alertas | "Muitos chamados" | As pessoas ignoram alertas porque a maioria deles eram falsos alarmes |

## Leitura complementar

- [Gama et al., A Survey on Concept Drift Adaptation (ACM Computing Surveys, 2014)](https://research.tue.nl/en/publications/a-survey-on-concept-drift-adaptation): drift real e virtual, padrões de drift e métodos de adaptação
- [Rabanser, Günnemann, and Lipton, Failing Loudly: An Empirical Study of Methods for Detecting Dataset Shift (NeurIPS 2019)](https://arxiv.org/abs/1810.11953): testes de duas amostras para detecção de mudança de distribuição
- [Lu et al., Learning under Concept Drift: A Review (2020)](https://arxiv.org/abs/2004.05785): métodos de detecção, compreensão e adaptação de drift
- [Yurdakul, Statistical Properties of Population Stability Index (Western Michigan University, 2018)](https://scholarworks.wmich.edu/dissertations/3208/): como o PSI se comporta com o tamanho da amostra e contagem de bins
- [Documentação scipy.stats.ks_2samp](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.ks_2samp.html): métodos exato e assintótico de p-valor para o teste KS de duas amostras
- [Evidently, How data drift detection works](https://docs.evidentlyai.com/metrics/explainer_drift): seleção padrão de teste por tipo de coluna e tamanho de dados
- [NannyML, Performance estimation](https://nannyml.readthedocs.io/en/stable/how_it_works/performance_estimation.html): CBPE e suas suposições
