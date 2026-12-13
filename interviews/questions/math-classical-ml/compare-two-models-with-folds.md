---
id: compare-two-models-with-folds
title: Decidir se um ganho pequeno em um split é real
card: math-classical-ml
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [system-design, ml-depth]
tags: [cross-validation, model-comparison, paired-test, evaluation]
minutes: 15
lessons: [phases/02-ml-fundamentals/09-model-evaluation]
manuals: []
practice: []
cheatsheet: [classical-ml]
related: [math-classical-ml/scaler-fit-before-split, math-classical-ml/threshold-precision-or-recall]
updated: 2026-11-03
---

Duas variantes de um classificador diferem por um hiperparâmetro. Em um split reservado, a variante B supera a variante A por uma margem pequena, e a equipe quer colocar B em produção. Projete a avaliação que decide se B é melhor e diga o que você relataria.

## Short answer

Um único split dá um número ruidoso, logo a diferença pode ser acaso. Execute validação cruzada k-fold com os mesmos folds para ambas as variantes, guarde as diferenças por fold e teste se a média delas está longe de zero com uma estatística t pareada. Relate a média e a dispersão das pontuações de fold de cada variante, a diferença média e a estatística, e mantenha o conjunto de teste fora da comparação.

## Full answer

### Por que um split não basta

Um único split depende de quais linhas caíram em cada parte. Uma semente diferente dá uma diferença diferente, e nada em um único número diz quão grande é essa oscilação. Os folds mostram a dispersão.

### O design

1. Separe o conjunto de teste antes de qualquer outra coisa. Ele serve para o relatório final, uma única vez.
2. Construa K folds nos dados de treino. A lição usa K igual a 5 e nomeia 5 ou 10 como escolhas padrão. Estratifique quando as classes forem desbalanceadas, para que cada fold mantenha a proporção das classes.
3. Treine e pontue ambas as variantes nos mesmos folds, de modo que as duas pontuações em cada fold formem um par. O pareamento remove a variação entre folds da diferença.
4. Calcule as diferenças por fold, sua média e seu desvio padrão, e a estatística t pareada: diferença média dividida pelo desvio padrão sobre a raiz quadrada de K. O limiar da lição para 5 folds é uma estatística t cuja magnitude excede 2.78, para significância em p abaixo de 0.05 com 4 graus de liberdade.
5. Se o hiperparâmetro foi escolhido nesses folds, envolva tudo em validação cruzada aninhada: um loop interno escolhe o valor, um loop externo o mede.
6. Repita com algumas sementes de fold e verifique se a conclusão se mantém.

### O que relatar

- A pontuação média nos folds de cada variante com sua dispersão.
- A diferença média, a estatística e a contagem de folds.
- O tamanho de efeito em termos de produto, para que a equipe possa pesá-lo contra o custo da mudança.
- Um número no conjunto de teste para a variante que você entrega, medido uma vez no final.

### Ressalvas para dizer em voz alta

Os folds compartilham linhas de treino, então o teste t é uma aproximação, não uma amostra independente limpa. Uma diferença significativa ainda pode ser pequena demais para importar. E uma comparação feita no conjunto de teste o transforma em conjunto de validação, que é o erro que o design foi feito para evitar.

## Follow-ups

- **Level 3:** Por que ambas as variantes devem usar os mesmos folds? Expected: o pareamento remove a variação entre folds da diferença, então o teste pergunta apenas sobre as variantes.
- **Level 4:** O que um t absoluto acima de 2.78 significa com cinco folds? Expected: com 4 graus de liberdade é improvável que a diferença média seja zero no nível de 5 por cento, então a diferença provavelmente é real.
- **Level 4:** Como evitar ajustar hiperparâmetros nos folds que você relata? Expected: validação cruzada aninhada; o loop interno escolhe o hiperparâmetro e o loop externo o mede, logo os folds relatados nunca viram a escolha.
- **Level 4:** A diferença é significativa e minúscula. Você entrega B? Expected: pese o tamanho de efeito contra o custo da mudança; significância diz que o sinal é confiável, não que importa.

## Wrong answers

- "Um split reservado basta se for grande." Um único split ainda depende de quais linhas caíram onde; folds mostram a dispersão.
- "Compare as duas pontuações médias e escolha a maior." Sem o pareamento por fold e a dispersão, uma diferença menor que o ruído do fold parece uma vitória.
- "Use o conjunto de teste para desempatar." O conjunto de teste é de uso único; uma escolha feita nele o transforma em conjunto de validação.

## Taught in

A [lição de avaliação de modelos](../../../phases/02-ml-fundamentals/09-model-evaluation/) constrói k-fold e k-fold estratificado do zero e termina com uma comparação pareada de dois modelos.
