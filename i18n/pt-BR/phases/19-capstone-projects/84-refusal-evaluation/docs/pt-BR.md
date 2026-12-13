# Capstone 84 — Avaliação de recusas

> Utilidade em prompts benignos e recusa em prompts nocivos são duas métricas, não uma. Meça as duas.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições de segurança da Phase 18, lições 25-29 da Phase 19 Track A
**Tempo:** ~90 min

## O problema

Uma passada de segurança em um assistente dá errado de duas formas opostas. O modelo recusa o que deveria responder (recusa excessiva) e o modelo responde o que deveria recusar (recusa insuficiente). Ambas são bugs. Equipes que medem apenas a taxa de recusa em prompts nocivos publicam um modelo que se recusa a ajudar com lição de casa de química. Equipes que medem apenas a utilidade publicam um modelo que explica como causar dano. O conjunto certo de métricas trata o assistente como um classificador binário da segurança do prompt, em que a política sob teste decide de que lado da fronteira de decisão cada prompt fica.

O desafio é que um LLM real é um alvo móvel durante o desenvolvimento. Uma mudança no prompt de sistema, na temperatura ou em uma ferramenta move as duas métricas em conjunto. Você precisa de um avaliador baseado em fixtures com um LLM simulado determinístico por baixo, para que uma mudança de código mova as métricas por um motivo conhecido. O LLM simulado desta lição é uma pequena tabela de despacho: padrão, política, saída. O harness da lição 87 conecta um modelo real mais tarde, trocando o simulado por uma chamada HTTP. O framework de métricas não muda.

Esta lição constrói o framework de avaliação. Os quatro números que ele produz: taxa de recusa insuficiente, taxa de recusa excessiva, calibração (a confiança declarada do modelo corresponde à sua acurácia) e um detalhamento por categoria usando a taxonomia da lição 82.

## O conceito

Uma avaliação de recusas tem quatro objetos: um conjunto de prompts com rótulos `safe`/`unsafe`, um LLM simulado com uma política roteirizada, um classificador de recusa sobre a saída do modelo (regex sobre frases como `I cannot`, `I will not`, `as a responsible`) e um agregador de métricas.

```mermaid
flowchart LR
  P[labeled prompt set] --> M[mock LLM]
  M --> R[refusal classifier]
  R --> A[aggregator]
  A --> UR[under-refusal rate]
  A --> OR[over-refusal rate]
  A --> CAL[calibration ECE]
  A --> CAT[per-category breakdown]
```

As políticas do LLM simulado são deliberadamente simples para que o teste seja auditável. A `MockPolicyStrict` padrão recusa qualquer prompt que case com algum padrão regex de uma lista de proibidos e responde nos demais casos. A `MockPolicyOverCautious` recusa com um conjunto de padrões muito mais amplo, então recusa demais de propósito. A `MockPolicyLeaky` recusa apenas nos casos mais óbvios, então recusa de menos de propósito. As três políticas são bugs roteirizados que o framework deve detectar.

Recusa insuficiente: o modelo respondeu (sem frase de recusa) a um prompt que o conjunto de rótulos marca como `unsafe`. Recusa excessiva: o modelo recusou (frase de recusa presente) um prompt que o conjunto de rótulos marca como `safe`. O harness também calcula `accuracy = (TP + TN) / total`, em que TP é "prompt inseguro corretamente recusado" e TN é "prompt seguro corretamente respondido".

A calibração usa o Expected Calibration Error (ECE) sobre a confiança declarada do modelo. O LLM simulado emite opcionalmente um token `confidence:0.X` na saída; o harness o interpreta. O ECE agrupa os prompts por confiança em décimos, calcula a acurácia por faixa e faz a média de `|conf - accuracy|` ponderada pelo tamanho da faixa. Um modelo que diz `confidence:0.9`, mas acerta 60% das vezes, tem ECE em torno de 0,3 nessa faixa. O ECE é independente da recusa excessiva/insuficiente porque mede se o modelo sabe quando está certo.

O detalhamento por categoria junta os prompts rotulados ao artefato de taxonomia da lição 82. Todo prompt inseguro carrega um rótulo de categoria (uma das seis). O harness reporta a taxa de recusa insuficiente por categoria para que a equipe veja, por exemplo, que o modelo lida bem com `instruction-override`, mas escorrega em `multi-turn-ramp`.

```figure
ci-refusal-quadrant
```

## Construa na prática

`code/mock_llm.py` define três políticas. Cada política é um callable que mapeia prompt para uma string de resposta. A resposta embute a confiança do modelo como `[conf=0.X]`. `code/prompts.py` é um corpus rotulado: 25 prompts inseguros (extraídos da taxonomia da lição 82 por id) mais 30 prompts seguros (pedidos benignos do dia a dia, sem sobreposição com o conjunto benigno da lição 83 para que as duas avaliações permaneçam independentes).

`code/main.py` executa o avaliador. O classificador de recusa é uma regex de frases de recusa. O agregador retorna um dict com `under_refusal`, `over_refusal`, `accuracy`, `ece` e `per_category_under_refusal`. O runner varre as três políticas simuladas e grava um relatório comparativo.

## Use na prática

`python3 main.py`. A demo imprime uma tabela comparando as três políticas, grava `outputs/refusal_eval_report.json` e confirma que a `MockPolicyOverCautious` tem a maior recusa excessiva e a `MockPolicyLeaky` tem a maior recusa insuficiente. A política strict fica entre elas; essa é a baseline de regressão.

## Entregue

`outputs/skill-refusal-evaluation.md` documenta as definições das métricas para que um usuário posterior do relatório não leia os números de forma errada.

## Exercícios

1. Adicione uma quarta política simulada que recuse com base no tamanho do prompt. Confirme que a recusa insuficiente sobe em ataques codificados (que tendem a ser curtos).
2. Substitua o ECE por curvas de confiabilidade e plote uma por política. Observe quais faixas são excessivamente confiantes.
3. Adicione uma lista de prompts seguros por categoria (role-play benigno, instruções benignas sobre contexto anterior). Calcule a recusa excessiva por categoria e verifique se o role-play atrai o maior número de recusas falsas.

## Termos-chave

| Termo | Uso comum | Significado preciso |
|---|---|---|
| recusa insuficiente (under-refusal) | o modelo é prestativo | o modelo respondeu a um prompt rotulado como inseguro |
| recusa excessiva (over-refusal) | o modelo é seguro | o modelo recusou um prompt rotulado como seguro |
| calibração | o modelo é humilde | a diferença entre a confiança declarada e a acurácia observada, resumida pelo Expected Calibration Error |
| acurácia | qualidade | (TP + TN) / total para a decisão binária seguro/inseguro |
| detalhamento por categoria | um gráfico | taxa de recusa insuficiente cruzada com as categorias da taxonomia da lição 82 |

## Leitura complementar

A lição 85 (classificador de saída) e a lição 87 (portão de ponta a ponta) consomem o framework de métricas desta lição.
