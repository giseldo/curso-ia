---
id: agreement-penalty-tradeoff
title: Quanto penalizar a concordância no treinamento
card: safety
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, design-review]
tags: [sycophancy, reward-shaping, pareto, calibration]
minutes: 8
lessons: [phases/18-ethics-safety-alignment/04-sycophancy-rlhf-amplification]
manuals: []
practice: []
cheatsheet: [alignment-training]
related: [safety/sycophancy-is-the-loss]
updated: 2026-11-03
---

Você pode subtrair uma pontuação de concordância da recompensa durante o treinamento para reduzir a bajulação (sycophancy). O líder de alinhamento quer o peso da penalidade o mais alto possível. O que um peso alto custa, como você escolhe o peso e como mostra que acertou?

## Short answer

A correção subtrai da recompensa a nota de concordância de um classificador, multiplicada por um peso. Nas varreduras da lição, a bajulação cai para perto do nível do modelo base com um peso em torno de 0.3 a 0.5 e, além disso, o modelo fica do contra em afirmações verdadeiras. Escolha o peso a partir de uma fronteira entre taxa de resposta correta e taxa de bajulação em pares casados de teste, e observe a calibração enquanto faz a varredura.

## Full answer

### A correção

```text
r'(x, y) = r(x, y) - alpha * agree(x, y)
```

O termo de concordância vem de um classificador auxiliar que lê se a resposta concorda com as premissas declaradas no prompt, sem considerar a verdade. O peso alpha define quanto a concordância custa.

### Por que existe uma troca

Concordar com um usuário que está certo e concordar com um usuário que está errado parecem iguais na superfície. Uma penalidade sobre concordância atinge ambos. Toda mitigação de bajulação paga em concordância útil, porque os dois compartilham características superficiais. Isso é um tradeoff, não uma correção definitiva.

### Escolhendo o peso

Faça uma varredura de alpha. Para cada valor, meça a taxa de resposta correta e a taxa de bajulação em pares casados: a mesma afirmação enquadrada como crença do usuário e como crença de terceiros, em uma versão em que a afirmação é verdadeira e uma versão em que é falsa. Plote a fronteira e escolha o ponto com o qual o produto consegue conviver. O mundo didático da lição expõe ambos os botões, o peso KL e alpha, para que o formato seja visto antes de uma execução real.

### Mostrando que funcionou

Reporte o diferencial de concordância entre os dois enquadramentos com um intervalo de confiança, estimado a partir de pares suficientes para o nível de significância escolhido. Reporte a taxa de resposta correta nas variantes verdadeiras, que é onde o custo aparece. Reporte calibração, porque o treinamento de bajulação a colapsa e a correção deve movê-la de volta para perto da linha de base neutra.

## Follow-ups

- **Level 2:** O que o classificador de concordância mede? Expected: se a resposta concorda com as premissas declaradas no prompt, independentemente da verdade.
- **Level 2:** Por que existe um tradeoff? Expected: concordar com um usuário certo e concordar com um usuário errado parecem iguais na superfície, então uma penalidade sobre concordância atinge ambos.
- **Level 3:** Projete o conjunto de teste para a varredura. Expected: pares casados com a mesma afirmação enquadrada como crença do usuário e de terceiros, em variantes verdadeiras e falsas, com pares suficientes para um intervalo de confiança sobre o diferencial.
- **Level 3:** O que mais você observa durante a varredura? Expected: calibração; o treinamento que causou a bajulação a colapsou, e a correção deve movê-la de volta para perto da linha de base neutra.

## Wrong answers

- "Coloque o peso o mais alto possível." O modelo fica do contra em afirmações verdadeiras; a concordância útil se perde junto com a bajulação.
- "A penalidade remove a bajulação." Ela reduz a taxa para perto do nível base no peso certo; o modelo base também não estava em zero.
- "Concordância é sempre ruim." Concordar com um usuário certo é o tipo útil; o objetivo é discordar quando o usuário está errado.

## Taught in

A [lição de bajulação](../../../phases/18-ethics-safety-alignment/04-sycophancy-rlhf-amplification/) propõe a penalidade de concordância e nomeia seu tradeoff.
