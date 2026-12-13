---
id: effective-context-spec-sheet
title: Uma bateria de contexto longo para cada troca de modelo
card: evaluation
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [long-context, niah, multi-hop, regression, spec-sheet]
minutes: 12
lessons: [phases/05-nlp-foundations-to-advanced/28-long-context-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/niah-is-not-enough]
updated: 2026-11-03
---

Sua equipe vai adotar um novo modelo no próximo trimestre e precisa de uma avaliação de contexto longo que rode novamente a cada atualização futura. Desenhe a bateria para um produto que responde perguntas sobre documentos longos e às vezes precisa combinar fatos de vários trechos: os testes, a grade de amostragem, as métricas, os pontos de corte e o procedimento de regressão.

## Short answer

Construa um harness interno fixo com três partes: uma grade de agulha no palheiro por profundidade e comprimento nos seus próprios documentos, uma tarefa de rastreamento de variáveis multi-hop nos mesmos comprimentos e uma fatia de perguntas reais sobre documentos longos. Amostre cinco profundidades em cada comprimento e registre taxas de aprovação, tempo até o primeiro token e custo por consulta. Publique dois pontos de corte, o comprimento efetivo de recuperação a 90 por cento de aprovação e o comprimento efetivo de raciocínio a 70 por cento, e rode o mesmo harness a cada atualização.

## Full answer

### Os testes

1. **Agulha de domínio.** Plante um fato do seu domínio em preenchimento montado a partir dos seus documentos em uma razão de profundidade e comprimento total escolhidos. Use agulhas que não compartilhem palavras com o preenchimento, para que a recuperação exija um passo de raciocínio em vez de busca por palavra-chave.
2. **Múltiplas agulhas.** Plante três fatos em profundidades diferentes e peça os três. Sucesso com uma única agulha não prevê esse resultado.
3. **Rastreamento de variáveis.** Plante uma cadeia como um primeiro valor, um segundo definido a partir do primeiro e um terceiro definido a partir do segundo, e peça o último. Essa é a tarefa que falha primeiro, e é a que o produto executa quando combina fatos.
4. **Perguntas reais.** Um subconjunto fixo dos seus documentos longos com respostas, avaliado por categoria.

### A grade

Profundidades 0, 0.25, 0.5, 0.75 e 1.0 em cada comprimento, porque modelos dão menos atenção ao meio. Comprimentos 1k, 4k, 16k, 64k e o seu alvo. Plote a taxa de aprovação como um mapa de calor por tipo de tarefa.

### As métricas

Taxa de aprovação em recuperação, taxa de aprovação em raciocínio, tempo até o primeiro token e custo por consulta em cada comprimento. Um prompt de um milhão de tokens pode levar de 30 a 120 segundos no prefill, então o orçamento de comprimento do produto vem tanto da latência quanto da acurácia.

### Os pontos de corte

O comprimento efetivo de recuperação é o maior comprimento em que a grade de agulha passa em 90 por cento. O comprimento efetivo de raciocínio é o maior comprimento em que o rastreamento passa em 70 por cento. Espere que o segundo fique entre 25 e 50 por cento da janela anunciada, e coloque ambos na ficha técnica.

### A regra de regressão

Mantenha o harness fixo e versionado. Rode-o em cada modelo candidato e publique os deltas por tipo de tarefa. Recuse o model card como evidência, recuse pontuações auto-relatadas pelo fornecedor e recuse um resultado apenas de agulha para uma carga multi-hop.

## Follow-ups

- **Level 3:** Por que um harness fixo em vez do benchmark público mais recente a cada vez? Expected: uma regressão precisa do mesmo teste nos dois modelos; um benchmark que muda confunde a mudança do modelo com a mudança do teste.
- **Level 3:** O novo modelo passa na grade de agulha no comprimento alvo, mas falha no rastreamento a um quarto dele. O que você entrega em produção? Expected: o comprimento efetivo de raciocínio como limite do produto; faça chunking ou recuperação além dele e deixe isso explícito na ficha técnica.
- **Level 4:** O prefill no comprimento alvo leva dois minutos. Isso muda o design? Expected: sim; o orçamento de comprimento é o que o produto comporta em latência e custo, não o máximo que o modelo consegue ler.

## Wrong answers

- "Rode o teste da agulha no comprimento anunciado e pare por aí." Só a agulha não diz nada sobre multi-hop; a lição recusa isso para qualquer carga multi-hop.
- "Use as pontuações de contexto longo publicadas pelo fornecedor." Elas são auto-relatadas; rode novamente de forma independente no seu caso de uso.
- "Teste a profundidade do meio em um comprimento." Modelos dão menos atenção ao meio e degradam com o comprimento; um único ponto esconde ambos os efeitos.

## Taught in

A [lição de avaliação de contexto longo](../../../phases/05-nlp-foundations-to-advanced/28-long-context-evaluation/) apresenta a bateria, a grade de amostragem, os dois pontos de corte e a regra de regressão.
