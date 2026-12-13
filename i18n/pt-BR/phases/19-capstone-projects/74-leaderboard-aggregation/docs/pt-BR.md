# Agregação de Leaderboard

> Pontuações por tarefa são fáceis. Rankings por modelo entre tarefas heterogêneas são mais difíceis. Significância estatística em um leaderboard de mil predições é a parte que todo mundo pula. Esta lição não pula.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fundamentos da Trilha B da Fase 19, lições 70, 71, 73
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Agregar pontuações por tarefa entre múltiplos modelos e múltiplas tarefas em uma linha organizada por modelo.
- Normalizar pontuações heterogêneas para que taxas de aprovação e valores de BLEU não influenciem em excesso o agregado.
- Ranquear modelos por média e por taxa de vitória (win-rate), e explicar quando cada uma é o resumo correto.
- Calcular intervalos de confiança por bootstrap na pontuação média por modelo e em diferenças pareadas.
- Exportar o leaderboard como um relatório JSON e como uma tabela markdown que o executor da lição 75 possa colar em um comentário de CI.

```figure
ci-leaderboard-ci
```

## O formato da entrada

O agregador consome uma lista de registros `EvalRun`:

```python
@dataclass
class EvalRun:
    model_id: str
    task_id: str
    metric_name: str
    score: float          # in [0, 1]
    category: str
```

O executor da lição 75 emite um registro por par `(model, task)`. O agregador não se importa com como a pontuação foi produzida. Ele espera que a normalização já tenha acontecido: toda pontuação está em `[0, 1]`.

## A saída

Três tabelas saem:

```mermaid
flowchart LR
    A[list of EvalRun] --> B[per-task pivot model x task]
    B --> C[per-model mean]
    B --> D[per-model win rate]
    C --> E[bootstrap CI on mean]
    D --> F[pairwise CI on diff]
    E --> G[leaderboard rows]
    F --> G
    G --> H[JSON + markdown table]
```

A linha do leaderboard contém: `model_id`, `mean_score`, `mean_ci_lo`, `mean_ci_hi`, `win_rate`, `tasks_completed` e um mapa opcional `categories` para a média por categoria.

## Normalização

Se uma tarefa pontua em `[0, 1]` e outra em `[0, 100]`, a segunda domina silenciosamente a média. O agregador valida que toda pontuação de entrada esteja em `[0, 1]` e recusa a execução caso contrário. A correção mora antes no fluxo: a métrica já deve retornar uma fração. As lições 71 a 73 garantem esse contrato.

## Média e taxa de vitória

Os dois esquemas de ranqueamento servem a objetivos diferentes.

A pontuação média é a média das pontuações por tarefa de um modelo. É o número principal que os leaderboards reportam. Ela é sensível a outliers e ao desbalanceamento de tarefas.

A taxa de vitória (win-rate) conta quantas vezes um modelo vence todos os outros modelos na mesma tarefa. Para cada tarefa, o modelo com a maior pontuação vence (um empate dá uma vitória inteira para cada modelo empatado). A taxa de vitória é igual às vitórias divididas pelo número de tarefas em que o modelo tem pontuação. Ela é menos sensível a outliers e a diferenças de escala, mas perde informação.

```python
def win_rate(model_id, runs_by_task, all_models):
    wins, total = 0, 0
    for task_id, runs in runs_by_task.items():
        scores = {r.model_id: r.score for r in runs if r.model_id in all_models}
        if model_id not in scores:
            continue
        total += 1
        best = max(scores.values())
        if scores[model_id] >= best:
            wins += 1
    return wins / total if total else 0.0
```

O harness reporta ambos. O executor da lição 75 ranqueia por média por padrão; a coluna markdown para taxa de vitória já está ali caso o usuário a prefira.

## Intervalos de confiança por bootstrap

As médias por modelo vêm com um intervalo de confiança estimado por reamostragem bootstrap sobre as tarefas. Reamostramos IDs de tarefas com reposição, calculamos a média sobre o conjunto reamostrado, repetimos `B` vezes e pegamos o intervalo de percentil no nível `alpha`.

```mermaid
flowchart TD
    A[per-task scores for model M] --> B[loop B times]
    B --> C[sample N tasks with replacement]
    C --> D[mean of sampled scores]
    D --> E[record bootstrap mean]
    E --> B
    E --> F[sort B means]
    F --> G[take alpha/2 and 1 - alpha/2 percentiles]
    G --> H[CI lo, CI hi]
```

Para comparações pareadas, fazemos o bootstrap da diferença por tarefa `score_A - score_B`, pegamos o intervalo de percentil e o reportamos. O usuário verifica se o intervalo exclui o zero. Se excluir, a diferença é significativa no nível alpha. Se não excluir, o leaderboard trata os modelos como empatados.

Os auxiliares de baixo nível (`bootstrap_mean_ci`, `bootstrap_pairwise_diff`) têm padrão `B=1000`; os agregadores públicos (`aggregate`, `pairwise_diffs`) têm padrão `b=500` para que a demonstração e os testes permaneçam rápidos. O alpha padrão é 0.05. A lição mantém o bootstrap em numpy puro, sem scipy.

## Categorias

Se `EvalRun.category` estiver definido, o agregador também reporta a média por categoria. Essa é a coluna em todo leaderboard que diz `math`, `reasoning`, `code`, `safety`. Ela permite que o executor identifique se um modelo é bom no geral, mas fraco em código, informação que a média principal esconde.

## Renderização em markdown

O leaderboard é renderizado como uma tabela markdown:

```text
| Rank | Model | Mean | 95% CI | Win rate | Tasks |
|------|-------|------|--------|----------|-------|
| 1    | gpt   | 0.78 | 0.74-0.82 | 0.62 | 50 |
| 2    | claude| 0.75 | 0.71-0.79 | 0.34 | 50 |
| 3    | random| 0.10 | 0.07-0.13 | 0.04 | 50 |
```

A tabela é ordenada pela pontuação média. O IC é renderizado com duas casas decimais. IDs de modelo longos são truncados em vinte caracteres.

## O que esta lição não faz

Ela não executa modelos. Não chama a camada de métricas. Não implementa ECE adaptativo ou outras variantes de calibração; essas estão na lição 73. Não implementa ponderação de tarefas. Toda tarefa conta igual aqui. Leaderboards de produção ponderam tarefas; deixamos esse gancho aberto por meio do campo `weight`, mas o ignoramos no agregador. Adicione ponderação em uma lição posterior se precisar.

## Como ler o código

`main.py` define `EvalRun`, `LeaderboardRow`, `aggregate`, `bootstrap_mean_ci`, `bootstrap_pairwise_diff` e `render_markdown`. A demonstração constrói uma suíte sintética de três modelos e doze tarefas, agrega e imprime o leaderboard mais a tabela de diferenças pareadas. Os testes em `code/tests/test_leaderboard.py` fixam o bootstrap, a renderização markdown, os casos extremos de taxa de vitória e o comportamento para entrada vazia.

Leia `main.py` de cima para baixo. O formato dos dados (`EvalRun`, `LeaderboardRow`) vem primeiro, o agregador em seguida, o bootstrap em terceiro, a renderização por último. Cada função tem um contrato focado.

## Indo além

Os intervalos por modelo são não pareados, mas comparações entre modelos devem ser pareadas. Se o modelo A e o B rodaram ambos as mesmas cem tarefas, o teste apropriado é o bootstrap pareado sobre as diferenças tarefa a tarefa, que `bootstrap_pairwise_diff` já implementa. Além disso, você vai querer um bootstrap hierárquico que respeite famílias de tarefas (problemas de matemática não são independentes entre si; um padrão de erro aritmético afeta dez deles). Isso fica para uma etapa seguinte. O ponto desta lição é acertar a base para que a avaliação reporte um número que você consiga defender.
