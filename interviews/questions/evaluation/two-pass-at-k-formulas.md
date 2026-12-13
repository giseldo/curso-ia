---
id: two-pass-at-k-formulas
title: Dois harnesses, duas fórmulas de pass at k
card: evaluation
kind: code-reading
level: 3
roles: [ai-evaluation-reliability-engineer, agentic-ai-engineer, applied-ai-engineer]
rounds: [coding, ml-depth]
tags: [pass-at-k, estimator, code-exec, bias]
minutes: 10
lessons: [phases/19-capstone-projects/27-eval-harness-fixture-tasks, phases/19-capstone-projects/72-code-exec-metric]
manuals: []
practice: []
cheatsheet: [eval-driven-agents]
related: [evaluation/pass-at-k-reading]
updated: 2026-11-03
---

Dois harnesses no repositório calculam pass at k. O primeiro recebe a taxa empírica de aprovação p e retorna `1 - (1 - p) ** k`. O segundo recebe a contagem de amostras n, a contagem de aprovações c e k, e retorna `1 - C(n - c, k) / C(n, k)`. Leia os dois. Quando eles concordam, quando diferem e qual vai para o relatório?

## Short answer

A primeira fórmula trata cada sorteio como independente com probabilidade de sucesso p e é uma estimativa por substituição direta. A segunda conta a chance exata de que k amostras sorteadas dentre as n executadas contenham pelo menos uma aprovação, e é a fórmula sem viés que benchmarks de geração de código usam. Eles concordam apenas quando n cresce muito; para as amostras executadas, o estimador por substituição é menor e mais ruidoso, e extrapola quando k excede n. Relate o não enviesado com as contagens brutas ao lado.

## Full answer

### Lendo a primeira função

```python
def pass_at_k(empirical_pass_rate, k):
    if k <= 0:
        return 0
    p = max(0, min(1, empirical_pass_rate))
    return 1 - (1 - p) ** k
```

Ela limita p e assume sorteios independentes. Ela aceita qualquer k, incluindo um k maior do que o número de amostras que o harness executou, então pode imprimir um pass at ten a partir de cinco amostras.

### Lendo a segunda função

```python
def pass_at_k(n, c, k):
    if k > n:
        return float(c > 0)
    if n - c < k:
        return 1
    log_prob = 0
    for i in range(k):
        log_prob += math.log(n - c - i) - math.log(n - i)
    return 1 - math.exp(log_prob)
```

Ela se recusa a extrapolar: para k acima de n ela retorna se alguma amostra passou, o que é outra grandeza e deve ser rotulado como tal. Quando menos de k amostras falharam, todo subconjunto de tamanho k contém uma aprovação, então ela retorna um. Caso contrário, ela multiplica a chance de que cada um dos k sorteios sem reposição seja uma falha, no espaço logarítmico para evitar coeficientes binomiais grandes. A camada de estimador tira a média desse valor sobre as tarefas.

### Onde eles diferem

Pegue k igual a n. A segunda diz um sempre que uma única amostra passou. A primeira diz menos que um, porque imagina sortear com reposição. Em geral, sortear sem reposição torna todas as k falhas menos prováveis, então o valor exato é maior ou igual ao por substituição para os mesmos n e c. O estimador por substituição também é enviesado e tem alta variância para n pequeno.

### O que relatar

Rode n amostras por tarefa com n pelo menos igual a k, como no exemplo do capstone de dez amostras e pass at five. Relate pass at one como c sobre n, pass at k pela função não enviesada e as contagens brutas. Nunca imprima um pass at k para um k que você não amostrou.

## Follow-ups

- **Level 3:** Na segunda função, por que retornar um quando n menos c é menor que k? Expected: você não consegue escolher k amostras que falharam dentre menos de k falhas, então todo subconjunto de tamanho k contém uma aprovação.
- **Level 3:** Por que calcular o produto no espaço logarítmico? Expected: coeficientes binomiais sofrem overflow para n moderado; o log da razão é uma soma curta de logs.
- **Level 4:** Uma equipe rodou cinco amostras por tarefa e relata pass at ten. O que está errado? Expected: k excede n, então nada foi medido; a segunda função recua para se alguma amostra passou e a primeira extrapola.
- **Level 4:** As duas funções concordam em pass at one? Expected: sim; ambas se reduzem a c sobre n quando k é um.

## Wrong answers

- "Elas são a mesma fórmula." Elas concordam apenas quando n cresce; para as amostras executadas, o estimador por substituição é menor e mais ruidoso.
- "Pass at k é a probabilidade de o agente estar certo." É a chance de que um conjunto de k amostras contenha pelo menos uma aprovação; sem um seletor o usuário ainda recebe uma amostra.
- "Mais amostras por tarefa aumentam o pass at one." Elas tornam a estimativa mais precisa; o valor é a taxa de aprovação por amostra.

## Taught in

O [capstone de harness de avaliação](../../../phases/19-capstone-projects/27-eval-harness-fixture-tasks/) usa a fórmula de independência, e o [capstone de métrica de execução de código](../../../phases/19-capstone-projects/72-code-exec-metric/) traz o estimador não enviesado e seus casos extremos.
