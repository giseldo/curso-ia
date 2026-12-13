# Avaliador de resultados

> O runner produziu números. O avaliador decide se esses números são uma melhoria, uma regressão ou ruído. Construa o caminho de veredito que transforma métricas em uma conclusão de uma linha.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Phase 19 Track A, lições 20-29
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Comparar uma execução candidata com uma baseline usando melhoria sensível à direção e um limiar fixo.
- Implementar do zero um teste t pareado sobre métricas por seed e interpretar o valor-p resultante.
- Normalizar métricas em escala logarítmica para que um relatório posterior possa combiná-las com métricas lineares.
- Emitir um veredito por hipótese que o orquestrador possa anexar à fila da lição cinquenta.
- Manter cada etapa pura, de modo que as mesmas entradas sempre produzam o mesmo veredito.

## Por que um teste pareado

Um único número vindo do runner não diz se a mudança é real. A mesma configuração com outra seed gera uma perplexidade diferente. A mudança pode ser ruído. A comparação correta é pareada: as mesmas seeds com os mesmos dados, executadas uma vez com o candidato e outra com a baseline. Cada seed contribui com uma diferença. A média dessas diferenças é o efeito. O erro padrão dessas diferenças é o piso de ruído.

A lição implementa o teste do zero. Não há `scipy.stats`. A matemática é pequena o bastante para caber em uma tela.

```text
diffs    = [a_i - b_i for i in seeds]
mean     = sum(diffs) / n
variance = sum((d - mean) ** 2 for d in diffs) / (n - 1)
t_stat   = mean / sqrt(variance / n)
df       = n - 1
p_value  = two_sided_p(t_stat, df)
```

O valor-p bicaudal usa uma função beta incompleta regularizada. A lição traz uma implementação pequena que usa a fração contínua de Lentz. Tudo isso dá sessenta linhas de matemática da stdlib.

## Melhoria sensível à direção

Algumas métricas melhoram quando sobem (acurácia, throughput). Outras melhoram quando descem (perda, perplexidade, tempo de execução). O avaliador carrega um campo `direction` em cada métrica.

```text
if direction == "higher_is_better":
    improvement = (candidate - baseline) / abs(baseline)
elif direction == "lower_is_better":
    improvement = (baseline - candidate) / abs(baseline)
```

A melhoria tem sinal. Uma melhoria negativa em uma métrica em que "maior é melhor" significa que o candidato é pior. O caminho de veredito lê o sinal e a magnitude em conjunto.

Um limiar fixo (`improvement_threshold=0.02`, dois por cento) decide se a mudança é grande o suficiente para ser considerada. Abaixo disso, o veredito é "noise" (ruído), independentemente do valor-p; o loop não se interessa por mudanças que o usuário não conseguiria medir.

```figure
cg-paired-verdict
```

## Arquitetura

```mermaid
flowchart TD
    A[ExperimentResult candidate] --> N[normalise metrics]
    B[ExperimentResult baseline] --> N
    N --> I[direction aware improvement]
    N --> T[paired t test]
    I --> V[verdict path]
    T --> V
    V --> O[Verdict record]
    O --> Q[attach to hypothesis queue]
```

O avaliador executa três cálculos independentes e os une no caminho de veredito. Cada cálculo é uma função pura, sem estado compartilhado.

## Normalização logarítmica

A perplexidade é exponencial na perda. Uma queda de 0,1 na perda é uma queda muito maior na perplexidade. Comparar a perplexidade diretamente entre duas configurações não tem problema, mas combiná-la com métricas lineares em um único relatório exige normalização.

A lição normaliza qualquer métrica cujo campo `scale` seja `"log"`, aplicando o log natural antes de calcular a melhoria. O limiar é então aplicado no espaço logarítmico. Uma queda de perplexidade de 32 para 28 vira `log(32) = 3.466` contra `log(28) = 3.332`. A melhoria relativa em uma métrica em que "menor é melhor" é `(3.466 - 3.332) / 3.466 = 0.039`, o que supera o limiar de dois por cento.

```text
if scale == "log":
    a = log(candidate)
    b = log(baseline)
else:
    a = candidate
    b = baseline
```

Métricas com `scale="linear"` (o padrão) pulam a transformação. O mesmo caminho de código trata os dois casos.

## Teste pareado por seed

O runner da lição cinquenta e dois emite um blob final de métricas por execução. Para o teste pareado, o avaliador precisa de um blob por seed para o candidato e um por seed para a baseline. O orquestrador executa o mesmo experimento sob as duas configurações em uma lista de seeds e entrega ao avaliador duas listas de registros `ExperimentResult`.

O avaliador as pareia por seed (a seed fica em `result.metrics["seed"]`) e percorre a métrica solicitada. Se as seeds não coincidirem entre as duas listas, o avaliador levanta um `PairingError`. O orquestrador deve executar de novo.

## O formato do Verdict

```text
Verdict
  hypothesis_id          : int
  metric                 : str
  direction              : "higher_is_better" | "lower_is_better"
  scale                  : "linear" | "log"
  candidate_mean         : float
  baseline_mean          : float
  improvement            : float       (signed, fraction; see direction rules)
  p_value                : float | None  (None if n < 2)
  significance_threshold : float
  improvement_threshold  : float
  verdict                : "improved" | "regressed" | "noise" | "failed"
  rationale              : str
```

O caminho de veredito é uma pequena tabela de decisão:

```text
1. If any candidate result has terminal != "ok": verdict = "failed"
2. else if |improvement| < improvement_threshold:  verdict = "noise"
3. else if p_value is None or p_value > significance: verdict = "noise"
4. else if improvement > 0:                          verdict = "improved"
5. else:                                             verdict = "regressed"
```

A justificativa (rationale) é uma frase legível de uma linha que o orquestrador pode registrar no log junto ao id da hipótese.

## Como ler o código

`code/main.py` define `MetricSpec`, `Verdict`, `Evaluator`, os auxiliares da estatística t e da beta incompleta, e uma demo determinística. O teste t é implementado em matemática pura da stdlib; o numpy é usado apenas para ler a lista de métricas e calcular médias e variâncias.

`code/tests/test_evaluator.py` cobre o caminho "improved", o caminho "regressed", o caminho "noise" (melhoria pequena), o caminho "noise" (n baixo), o caminho terminal "failed", o caminho com normalização logarítmica, o teste t contra um valor de referência conhecido e o erro de pareamento.

## Onde isto se encaixa

A lição cinquenta produziu a fila de hipóteses. A lição cinquenta e um filtrou tudo o que a literatura já havia resolvido. A lição cinquenta e dois executou o experimento sob as configurações candidata e baseline em várias seeds. A lição cinquenta e três lê essas execuções e escreve o veredito. O orquestrador costura as quatro:

```text
for hypothesis in queue:
    literature = retrieval.search(hypothesis.text)
    if literature_settles(hypothesis, literature):
        attach(hypothesis, verdict="settled")
        continue
    candidates = runner.run_all(specs_for(hypothesis))
    baselines  = runner.run_all(baseline_specs_for(hypothesis))
    metric_spec = MetricSpec("perplexity", direction=LOWER, scale=LOG)
    verdict = evaluator.evaluate(hypothesis.id, metric_spec, candidates, baselines)
    attach(hypothesis, verdict)
```

Esse orquestrador não faz parte desta lição; as quatro lições se compõem nele sem nenhuma cola além das dataclasses que cada uma define.
