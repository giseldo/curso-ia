# Perplexidade e Calibração

> Se o seu modelo diz estar 90 por cento confiante em mil respostas e acerta seiscentas, ele não está bem calibrado. A calibração é metade de uma avaliação confiável. A outra metade é a perplexidade, que diz se o modelo acha o texto reservado (held-out) minimamente plausível.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fundamentos da Trilha B da Fase 19, lições 70 e 71
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Calcular a perplexidade em nível de token em um corpus reservado a partir das log-probabilidades negativas por token fornecidas pelo adaptador do modelo.
- Calcular o erro de calibração esperado (ECE) de um classificador ou avaliação de múltipla escolha a partir de probabilidades preditas agrupadas em faixas (bins).
- Calcular o Brier score (erro quadrático médio contra o indicador de acerto) e explicar quando ele faz o que o ECE não faz.
- Construir os dados do diagrama de confiabilidade necessários para plotar uma curva de confiança versus acurácia.
- Conectar todos os três no harness de avaliação para que o executor possa anexar os números `perplexity`, `ece` e `brier` a um relatório de modelo.

```figure
cd-reliability-diagram
```

## O que a perplexidade diz

A perplexidade é a exponencial da log-verossimilhança negativa média por token. Quanto menor, melhor. Uma perplexidade de um significa que o modelo atribui probabilidade um a cada token real. Uma perplexidade igual ao tamanho do vocabulário significa que o modelo é uniforme e não aprendeu nada. Números reais ficam no meio do caminho: um modelo base forte de 2026 no WikiText-103 fica por volta de oito a doze. Um modelo ruim no mesmo texto fica em cinquenta ou mais.

O harness não calcula log-probabilidades por conta própria. Elas vêm do adaptador do modelo. O harness agrega: ele recebe uma lista de log-probabilidades por token, uma lista de contagens de tokens por sequência e retorna a perplexidade do corpus.

```python
def perplexity(neg_log_probs, token_counts):
    total_nll = sum(neg_log_probs)
    total_tokens = sum(token_counts)
    return math.exp(total_nll / total_tokens)
```

A implementação trata casos extremos de zero tokens e verifica que as log-probabilidades negativas sejam não negativas. Um erro comum é esquecer a negação: um adaptador que retorna `log p` em vez de `-log p` produz uma perplexidade menor que um, o que é impossível. A função captura isso como uma violação de contrato.

## O que o ECE mede

O erro de calibração esperado (expected calibration error — ECE) agrupa predições pela sua confiança em um número fixo de faixas (bins) e, então, mede a diferença média entre confiança e acurácia entre as faixas, ponderada pelo tamanho de cada faixa.

```mermaid
flowchart TD
    A[N predictions with confidence p and correctness y] --> B[bin by p into M bins]
    B --> C[for each bin compute avg confidence and avg accuracy]
    C --> D[gap = abs avg conf - avg acc]
    D --> E[weighted by bin size / N]
    E --> F[ECE = sum of weighted gaps]
```

A formulação padrão usa dez faixas de mesma largura em `[0, 1]`. A implementação suporta qualquer contagem inteira positiva. Expomos um parâmetro `bins` para que o executor possa escolher entre a convenção de publicação (10) e a convenção de comparação (15).

O ECE sofre viés pelo número de faixas e pelo tamanho da amostra. Com dez faixas e cem predições, você não consegue distinguir um ECE de 0.02 de ruído aleatório. A implementação retorna o número de faixas populadas junto com o ECE para que o executor possa se recusar a reportar um único número em amostras pequenas demais.

## O que o Brier score faz que o ECE não faz

O ECE só se importa com a diferença média em cada faixa. Ele usa a diferença absoluta por faixa, então diferenças em faixas distintas não se cancelam. Dentro de uma mesma faixa, porém, elas podem se cancelar: se algumas predições em uma faixa estão superconfiantes e outras subconfiantes, as médias da faixa podem bater e a faixa não adiciona quase nada ao ECE, enquanto cada predição individual está mal calibrada. O Brier score mede o erro quadrático contra o desfecho verdadeiro por predição, penalizando a dispersão diretamente.

Para desfechos binários, o Brier é `mean((p_i - y_i)^2)`. Ele se decompõe em confiabilidade (reliability), resolução (resolution) e incerteza (uncertainty). Calculamos a pontuação e a decomposição. O executor reporta o escalar, mas registra a decomposição para o painel (dashboard).

```python
def brier(p, y):
    return float(np.mean((p - y) ** 2))
```

## Dados do diagrama de confiabilidade

Um diagrama de confiabilidade plota a confiança predita contra a acurácia empírica em cada faixa. A diagonal representa calibração perfeita. A função retorna três arrays: confiança média por faixa, acurácia média por faixa e contagem por faixa. O código de plotagem fica em camadas posteriores; esta lição para no formato dos dados.

```mermaid
flowchart LR
    A[predictions, confidences] --> B[bin edges 0 to 1]
    B --> C[per-bin mean confidence]
    B --> D[per-bin mean accuracy]
    B --> E[per-bin count]
    C --> R[reliability data triple]
    D --> R
    E --> R
```

A tupla retornada é o que uma camada chamadora precisa para desenhar o gráfico ou calcular uma variante personalizada de ECE (ECE adaptativo, sweep ECE, etc.). Retornamos arrays numpy para que o código posterior não precise converter.

## Fontes de confiança

O harness não assume que a confiança vem de um softmax. Ele aceita qualquer número em `[0, 1]` por predição. Para tarefas de múltipla escolha, a confiança natural é o `softmax sobre as log-verossimilhanças das opções`. Para texto livre, a confiança natural é a probabilidade autorreportada pelo modelo ou a exponencial da log-verossimilhança média. A avaliação apenas consome o número. De onde ele vem é trabalho do adaptador.

## Casos extremos

- Todas as predições erradas: o ECE é a confiança média, o Brier é alto, a perplexidade é o que quer que o modelo ache do texto.
- Todas as predições certas com alta confiança: ECE próximo de zero, Brier próximo de zero.
- Preditor perfeitamente incerto em p=0.5: toda predição cai em uma única faixa, então o ECE é `|0.5 - accuracy|`. O Brier é exatamente 0.25, porque `(0.5 - y)^2 = 0.25` seja `y` igual a 0 ou 1.
- Entrada vazia: ECE, Brier e confiabilidade retornam `0.0` (ou arrays preenchidos com zeros). A perplexidade retorna `NaN` para o caso de zero tokens. Nenhum desses caminhos emite aviso; o executor inspeciona os valores e decide se reporta ou pula.

Esses casos estão embutidos nos testes. Um modelo real em um benchmark real não vai atingi-los, mas um adaptador com bug ou uma amostra minúscula sim, e o executor não deve quebrar.

## Despacho

A calibração não é uma métrica por tarefa como F1. É um relatório por modelo. O executor acumula pares `(confidence, correct)` ao longo de toda a avaliação e calcula ECE, Brier e os dados de confiabilidade uma única vez. A perplexidade é calculada sobre um corpus de texto reservado, separado da pontuação tarefa a tarefa.

A interface é:

```python
report = CalibrationReport.from_predictions(confidences, correct)
report.ece          # float
report.brier        # float
report.reliability  # tuple of three numpy arrays
report.populated_bins  # int
```

`PerplexityResult.from_token_nll(neg_log_probs, token_counts)` retorna a perplexidade e a log-verossimilhança negativa média por token.

## O que esta lição não faz

Ela não chama um modelo. Não implementa softmax. Não estima confiança a partir de tokens de saída; isso é trabalho do adaptador. Não faz temperature scaling ou Platt scaling; essas são correções pós-hoc que vivem em outra lição. O ponto desta lição é tornar os três números (perplexidade, ECE, Brier) confiáveis e reproduzíveis.

## Como ler o código

`main.py` define `perplexity`, `expected_calibration_error`, `brier_score`, `reliability_diagram` e as dataclasses `CalibrationReport` / `PerplexityResult`. A demonstração roda em predições sintéticas onde a verdade fundamental (ground truth) é conhecida: um modelo bem calibrado, um superconfiante e um subconfiante. Os testes em `code/tests/test_calibration.py` fixam todos os casos extremos além de valores de referência para os preditores sintéticos.

Leia `main.py` de cima para baixo. A ordenação das funções vai de escalar para vetor e depois para relatório. Cada função tem uma docstring curta com a matemática e o contrato.

## Indo além

A calibração é o eixo mais ignorado nas avaliações publicadas. A maioria dos leaderboards reporta um único número de acurácia e dá por encerrado. Um modelo que vence em acurácia e perde em Brier é uma implantação em produção pior do que um modelo que pontua alguns pontos abaixo em acurácia, mas reporta sua incerteza de forma confiável. Assim que você tiver a estrutura de calibração no lugar, adicione temperature scaling em uma fatia de validação reservada, recalcule o ECE e veja a diferença encolher. Isso é uma lição separada, mas a base mora aqui.
