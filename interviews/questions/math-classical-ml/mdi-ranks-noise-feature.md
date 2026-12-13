---
id: mdi-ranks-noise-feature
title: Uma floresta que coloca o id de usuário no topo
card: math-classical-ml
kind: debug
level: 3
roles: [ai-data-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [random-forest, feature-importance, permutation-importance, leakage]
minutes: 12
lessons: [phases/02-ml-fundamentals/04-decision-trees]
manuals: []
practice: [gini-best-split]
cheatsheet: [classical-ml]
related: [math-classical-ml/gini-for-a-mixed-node, math-classical-ml/bag-or-boost-the-base-model]
updated: 2026-11-03
---

A importância de features de uma random forest coloca uma coluna de id de usuário perto do topo da lista. A coluna é um inteiro com um valor diferente em quase todas as linhas. A equipe quer construir uma regra de produto em torno dela. O que você diz a eles, e como você verifica?

## Short answer

A importância padrão é a redução média na impureza, somada sobre cada divisão que usou a feature. Uma coluna distinta em quase toda linha oferece um número enorme de limiares candidatos, então as árvores dividem nela para isolar pequenos grupos puros por acaso, e essas quedas de impureza se acumulam nos dados de treino. Execute uma verificação de importância por permutação em vez disso: embaralhe a coluna em dados reservados, meça a queda na acurácia e espere algo próximo de zero para um id.

## Full answer

### O que o número padrão mede

```text
importance(feature) = sum over nodes that split on it of
                      (samples at node / total samples) * impurity decrease
```

O número é um subproduto do treino, então não custa nada, e é enviesado de duas maneiras que a lição nomeia: em direção a features com muitos valores distintos, e em direção a features com muitos pontos de divisão possíveis. Uma coluna de id é o caso extremo de ambas. Cada árvore consegue encontrar um limiar que isola um punhado de linhas com o mesmo rótulo, o ganho parece real na amostra bootstrap e nada na fórmula pergunta se ele se transfere.

### A verificação que realmente pergunta

O método de permutação embaralha os valores de uma feature em dados nos quais o modelo não treinou e mede quanto a pontuação cai. Uma feature de que o modelo precisa produz uma queda grande. Uma feature que apenas absorveu ruído de treino não produz nenhuma. Custa uma avaliação por feature por repetição, o que é mais lento que o padrão, mas responde à pergunta que a equipe está fazendo. A lição traz exatamente esse caso como exercício: uma feature de ruído de alta cardinalidade que o método de impureza coloca no alto e o método de permutação não.

### O que dizer à equipe

1. O ranking que eles viram não significa que o id prevê alguma coisa.
2. Execute a verificação por permutação em um conjunto de validação com vários embaralhamentos e tire a média.
3. Retreine sem o id e compare as pontuações de validação. Se a pontuação se mantiver, o id não carregava nada.
4. Se a verificação por permutação também pontuar o id alto, trate como vazamento: ids que se correlacionam com o alvo através do tempo ou da fonte de dados não se sustentam em produção, e nenhuma regra de produto deve depender deles.

## Follow-ups

- **Level 3:** Por que alta cardinalidade facilita para uma árvore encontrar uma divisão aparentemente boa? Expected: mais limiares significam mais chances de um deles separar algumas linhas por sorte; o ganho é real na amostra de treino e ausente em dados novos.
- **Level 3:** O teste por embaralhamento do id é quase zero e a pontuação de validação está boa. O que isso diz? Expected: o id não carregava nenhum sinal do qual o modelo dependa; ele absorveu ruído de treino, e as outras features fazem o trabalho.
- **Level 4:** O teste por embaralhamento do id também é grande. E agora? Expected: suspeite de vazamento; o id acompanha o alvo através do tempo ou da fonte, e esse vínculo quebra em produção.
- **Level 4:** Como calcular o escore por embaralhamento para que não seja otimista? Expected: em dados reservados, embaralhe apenas aquela coluna, repita várias vezes e tire a média, mantendo todas as outras colunas fixas.

## Wrong answers

- "A floresta achou o id útil, então ele é útil." A soma de impureza conta divisões que ajustam ruído de treino; uma coluna com muitos valores distintos acumula essas divisões.
- "Descarte toda coluna inteira por segurança." Inteiros como contagens carregam sinal real. Teste aquela coluna com uma permutação.
- "Os dois métodos de importância sempre concordam." O exercício da lição constrói um caso em que o método de impureza classifica alto uma feature de ruído e o método de permutação não.

## Taught in

A [lição de árvores de decisão](../../../phases/02-ml-fundamentals/04-decision-trees/) define ambas as medidas de importância e nomeia o viés do método de impureza.
