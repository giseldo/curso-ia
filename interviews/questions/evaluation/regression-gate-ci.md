---
id: regression-gate-ci
title: Um portão de eval em cada pull request
card: evaluation
kind: design
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [system-design, design-review]
tags: [ci, regression, llm-as-judge, cost, golden-set]
minutes: 12
lessons: [phases/11-llm-engineering/10-evaluation, phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/fifty-cases-is-not-enough, evaluation/judge-upgrade-moved-every-score, evaluation/anchored-rubric]
updated: 2026-11-03
---

Desenhe o portão de avaliação que roda em todo pull request que altera instruções de prompt ou código de inferência para um assistente de suporte. Diga o que roda, o que bloqueia o merge, quanto custa por mês e como impedir que o portão bloqueie por ruído.

## Short answer

Dispare em mudanças nos caminhos de prompt e modelo, rode uma suíte fixa versionada de cerca de 200 casos no prompt proposto, pontue quatro critérios ancorados com um juiz congelado e calibrado, e compare com as pontuações armazenadas da última baseline aprovada. Bloqueie quando qualquer critério cair além do limiar e o intervalo na diferença excluir zero, e salve os resultados como artefatos. Com um juiz de nível pequeno, uma execução de 200 casos custa cerca de 4 dólares, então dez merges por semana custam cerca de 160 dólares por mês.

## Full answer

### O que roda

- **Gatilho.** Um filtro de caminho no diretório de prompts e no código do modelo, para que commits de documentação não paguem por uma execução.
- **Suíte.** Um núcleo ouro de 50 a 100 casos curados, 20 a 50 casos adversariais como injeções, perguntas fora de domínio e pedidos prejudiciais, e 100 a 200 amostras de tráfego real. Versione a suíte e marque toda alteração.
- **Pontuação.** Asserções determinísticas primeiro, como verificação de conteúdo ou regex, porque são gratuitas. Depois o juiz em relevância, correção, utilidade e segurança, cada um em uma escala ancorada de 1 a 5, com o modelo e a versão do juiz congelados e calibrados contra rótulos manuais.

### O que bloqueia

Pontue a baseline uma vez, quando ela se tornar a última versão boa conhecida, e armazene suas notas. Cada pull request pontua apenas o novo prompt na mesma versão da suíte. Para cada critério calcule a diferença média e a taxa de aprovação em 4 ou mais com intervalo de Wilson. O código da lição bloqueia em qualquer queda média maior que 0.3. Ele calcula um intervalo de bootstrap para cada execução separadamente, não um intervalo na diferença, então uma queda ruidosa pode bloquear. O fluxo escrito pede um teste estatístico, um teste t pareado ou um bootstrap. Adicione um bootstrap pareado nas diferenças por caso ao código, e bloqueie apenas quando ambos valerem: uma queda maior que 0.3 e um intervalo na diferença que exclui zero. O relatório lista os casos que degradaram para que o autor possa lê-los.

### Quanto custa

| Suíte | Juiz nível pequeno | Tempo |
|---|---|---|
| 100 casos, 4 critérios | cerca de 2 dólares | cerca de 2 minutos |
| 200 casos, 4 critérios | cerca de 4 dólares | cerca de 4 minutos |
| 500 casos, 4 critérios | cerca de 10 dólares | cerca de 10 minutos |
| 1000 casos, 4 critérios | cerca de 20 dólares | cerca de 20 minutos |

Dez pull requests por semana a 200 casos dão cerca de 160 dólares por mês, porque cada pull request paga por uma execução e reutiliza as notas armazenadas da baseline. Se você pontuar a baseline novamente a cada pull request, o custo dobra. O contraexemplo da lição é uma mudança de prompt que reduziu a completude da resposta em 34 por cento e passou despercebida por 11 dias.

### Como manter o ruído fora

Em 50 casos o intervalo tem 19 pontos de largura e uma regressão de 5 por cento é invisível, então a suíte precisa de cerca de 200 casos. Congele o juiz, porque uma atualização de juiz move todas as pontuações. Mantenha a suíte versionada e nunca a edite dentro do pull request que falhou nela. Adicione um alerta no quantil inferior e uma quebra por categoria, porque um prompt pode melhorar no geral e regredir em segurança.

## Follow-ups

- **Level 3:** Por que restringir o gatilho por caminho? Expected: a eval custa dinheiro e minutos; rode-a quando prompts ou código de modelo mudarem, não em todo commit.
- **Level 3:** Um critério moveu 0.1 e o autor chama de regressão. Expected: o limiar é 0.3 na média com intervalos; 0.1 está dentro do ruído em 200 casos, então relate e não bloqueie.
- **Level 4:** O portão bloqueia o merge e o autor diz que a suíte está desatualizada. Qual é o processo? Expected: mudanças na suíte são uma alteração própria revisada e versionada; rode a baseline novamente quando a versão da suíte mudar, e nunca edite a suíte dentro do pull request que está falhando.
- **Level 4:** Como detectar uma melhoria agregada que regride uma categoria? Expected: um relatório estratificado por categoria com intervalos e uma regra de bloqueio em qualquer categoria.

## Wrong answers

- "Rode a eval de madrugada no lugar." Rodar de madrugada encontra a regressão depois do merge; a história da lição é de 11 dias com uma queda em produção. Rode antes do merge.
- "Cinquenta casos ouro bastam para um portão." Em 50 casos o intervalo tem 19 pontos de largura, e uma regressão de 5 por cento não pode ser detectada.
- "Use o modelo de juiz mais novo em cada execução." Mudanças de juiz movem todas as notas; congele o juiz e troque-o apenas com uma baseline em paralelo.

## Taught in

A [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) apresenta o pipeline, os limiares e a tabela de custos, e a [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) traz o padrão de portão de teste e as regras de calibração.
