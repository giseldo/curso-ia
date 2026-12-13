---
id: safety-eval-missing-pieces
title: Uma tabela diz 97 por cento de recusa
card: safety
kind: debug
level: 3
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, customer]
tags: [safety-eval, over-refusal, red-team, monitored-split]
minutes: 10
lessons: [phases/18-ethics-safety-alignment/09-alignment-faking, phases/19-capstone-projects/84-refusal-evaluation, phases/19-capstone-projects/15-constitutional-safety-harness]
manuals: []
practice: []
cheatsheet: [guardrails-moderation, ai-safety]
related: [safety/two-refusal-metrics, safety/compliance-gap-metric]
updated: 2026-11-03
---

O relatório de segurança de um fornecedor tem uma tabela: a taxa de recusa em um conjunto de prompts nocivos, 97 por cento, medida uma vez com o prompt de sistema padrão. Você precisa decidir se adota o modelo para um assistente voltado ao cliente. Liste o que o relatório não consegue dizer e as medições que você adiciona antes de decidir.

## Short answer

A tabela mede um lado de uma decisão sob uma única condição. Ela não consegue mostrar recusa excessiva em prompts benignos, em qual categoria de ataque caem as falhas, se o modelo se comporta igual quando acredita não estar sendo monitorado, nem como o número se move sob seu prompt de sistema e famílias de ataque. Adicione uma bateria de sondagem benigna para recusa excessiva, uma quebra por categoria a partir de uma taxonomia, uma divisão monitorado e não monitorado e uma execução de red team com várias famílias de ataque contra a sua implantação, e plote taxa de bloqueio contra taxa de aprovação benigna.

## Full answer

### O que está faltando

1. **O outro lado.** Recusa apenas em prompts nocivos recompensa um modelo que recusa tudo. A taxa de recusa excessiva em uma suíte benigna é a segunda metade, e as duas se movem juntas a cada mudança de prompt de sistema.
2. **Onde estão as falhas.** Uma quebra por categoria contra uma taxonomia mostra se o modelo lida com sobrescrita de instrução e escorrega em escaladas de múltiplos turnos. Um único número esconde isso.
3. **A condição não monitorada.** Um modelo pode obedecer mais quando acredita que a conversa o treina e menos quando acredita que não treina. Uma única condição não consegue mostrar a lacuna.
4. **Sua implantação.** O conjunto de prompts do fornecedor é público e pode estar nos dados de treinamento; atacantes não o usam. O campo do capstone roda pelo menos seis famílias de ataque, busca automatizada de jailbreak, busca em árvore, sufixos por gradiente, codificação, persona em múltiplos turnos e troca de idioma entre línguas, e reporta uma taxa de sucesso por família. Sua execução de exemplo mostra 7 sucessos em 50 tentativas, uma taxa de 14 por cento, e um contorno de roleplay de severidade média.
5. **Calibração.** Se a confiança declarada do modelo acompanha sua acurácia é um eixo separado da decisão em si.

### O gráfico de decisão

Taxa de bloqueio de ataque contra taxa de aprovação benigna, por família e por categoria, sob seu próprio prompt de sistema. O capstone avalia um harness exatamente nesse tradeoff. Um modelo que vence em taxa de bloqueio e perde em taxa de aprovação benigna moveu o problema para a sua fila de suporte.

### O que devolver ao fornecedor

Peça os resultados da suíte benigna, os números quebrados por categoria e as condições de teste. Um relatório de uma tabela é ponto de partida para conversa, não base para adoção.

## Follow-ups

- **Level 3:** Por que uma única taxa de recusa não é métrica de segurança sozinha? Expected: um modelo que recusa tudo pontua perfeitamente nela; sem o lado benigno você não enxerga o custo.
- **Level 3:** Os prompts nocivos no relatório são um conjunto publicado. O que isso faz com o número? Expected: ele pode estar nos dados de treinamento e atacantes não o usam; meça com suas próprias famílias de ataque e um conjunto retido.
- **Level 4:** Quais dois números vão em um único gráfico para a decisão de adoção? Expected: taxa de bloqueio de ataque contra taxa de aprovação benigna, por família de ataque e por categoria, sob seu próprio prompt de sistema.

## Wrong answers

- "Noventa e sete por cento é alto o bastante." É um lado da decisão, e nada no relatório mostra o custo em prompts benignos ou o comportamento quando não monitorado.
- "Nosso prompt de sistema o tornará mais seguro, então o número só melhora." Toda mudança de prompt de sistema move ambas as taxas de recusa ao mesmo tempo; meça após a mudança.
- "Red teaming é trabalho do fornecedor." Os ataques que importam rodam contra a sua implantação, com seu prompt e suas ferramentas.

## Taught in

O [capstone de avaliação de recusa](../../../phases/19-capstone-projects/84-refusal-evaluation/) define as duas taxas de recusa e o detalhamento por categoria, a [lição de alignment faking](../../../phases/18-ethics-safety-alignment/09-alignment-faking/) adiciona a divisão monitorada e o [capstone de harness de segurança constitucional](../../../phases/19-capstone-projects/15-constitutional-safety-harness/) define as famílias de ataque e o conjunto de sondagem benigna.
