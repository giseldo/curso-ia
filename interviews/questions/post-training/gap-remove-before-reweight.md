---
id: gap-remove-before-reweight
title: Remova uma causa da lacuna antes de reponderar
card: post-training
kind: tradeoff
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, system-design]
tags: [logprob-gap, importance-sampling, sampling-replay, fp16, miles]
minutes: 15
lessons: []
manuals: [miles-101#s-the-correction-methods, miles-101#s-lower-the-logprob-gap, miles-101#s-why-true-on-policy-is-a-contract, miles-101#s-roll-out-in-fp8, miles-101#s-why-rl-owns-an-engine]
practice: []
cheatsheet: [miles-rl]
related: [post-training/logprob-gap-at-step-zero]
updated: 2026-11-03
---

Sua execução de RL mostra uma discordância constante entre o treinador e o motor de rollout sobre a probabilidade de cada token amostrado. Um engenheiro quer ligar imediatamente uma ponderação por importância limitada. Outro diz que é um artefato de kernel e deve ser ignorado. Explique como você decide e o que tentaria primeiro.

## Short answer

Case o método com a origem da lacuna. Existem cinco origens: tokens recodificados entre turnos, roteamento de especialistas em um modelo mixture, um sampler que corta o vocabulário, diferenças numéricas entre kernels ou precisões, e amostras defasadas. As três primeiras têm correções que removem a causa; tente essas primeiro, porque uma reponderação como importance sampling truncado deixa a lacuna no lugar e adiciona variância ao gradiente. Uma lacuna plana em um modelo denso com amostragem simples é o piso de kernel daquela configuração; meça-o, mantenha-o dentro da sua faixa e repondere apenas o que restar depois que as causas forem removidas.

## Full answer

### Dois tipos de método

Um método que remove uma causa faz ambos os lados calcularem a mesma coisa, e aquela parte da lacuna desaparece. Um método que repondera deixa a lacuna e altera o quanto cada token conta na loss. Remova causas primeiro.

| Method | Kind | Cause |
|---|---|---|
| Sampling replay | removes | top-p and top-k cut the vocabulary on the engine side only |
| Routing replay | removes | a mixture-of-experts router picks different experts on each side |
| Token-in, token-out sessions | removes | text round trips between agent turns change the tokens |
| True on-policy mode | removes | all kernel differences, for the models and GPUs it covers |
| Truncated importance sampling | reweights | any remaining gap |
| A sample age limit | drops | samples from older weights |

### O que o manual mediu

O sampling replay em uma seed reduziu a lacuna mediana de 0.0153 para 0.0135, 11.5 por cento. Nenhum passo da execução com replay atingiu o menor passo da execução simples, e a recompensa permaneceu na mesma faixa. A parte do sampler não é ruído: um corte top-p eleva a log-probabilidade do motor de um token mantido em menos o log da massa mantida, o que em um top-p de 0.9 foi um deslocamento mediano de cerca de 0.053 em uma verificação fora do framework de treino. Inferência determinística não removeu nada, porque não é uma correção.

### O piso de kernel

Em um modelo denso em BF16 nos dois lados, a lacuna do manual ficou em cerca de 0.015 por token em toda execução saudável. Esse é o piso de uma configuração, não uma lei. Uma verificação com FP16 nos dois lados cortou a lacuna mediana cerca de 7.8 vezes, de 0.0073 para 0.00094 em um motor de serving contra um forward pass de referência, e o pior token caiu de 0.355 para 0.033. FP16 em apenas um lado não ajudou. Precisão é uma alavanca que remove uma causa, e custa faixa numérica.

### Quando reponderar

O importance sampling truncado pondera cada token pela razão entre a probabilidade do treinador e a do motor e limita a razão, com `--use-tis --tis-clip 2.0` como exemplo do manual. Use-o para uma lacuna que você não consegue remover: um rollout em baixa precisão, onde arredondamento FP8 não tem correção de kernel, ou um modelo mixture após routing replay. Combine-o com a verificação do passo 0, para que a reponderação nunca esconda um erro de configuração.

### Como rodar a comparação

Mesma seed, mesmos passos, uma mudança por execução, e a lacuna lida a cada passo. Um método que ajuda mostra uma lacuna menor nos mesmos passos. Uma lacuna que cresce após uma mudança nomeia a causa que você adicionou.

## Follow-ups

- **Level 3:** Por que uma reponderação adiciona variância? Expected: tokens com uma razão grande recebem um peso grande, então poucos tokens dominam a atualização; o teto limita isso, mas não remove.
- **Level 3:** O replay precisa tanto de top-k quanto de top-p definidos. Por que o top-k é necessário? Expected: o framework exige um top-k positivo para o replay, então uma execução apenas com top-p muda o sampler sem reproduzir o conjunto mantido.
- **Level 4:** FP16 no motor e BF16 no treinador não fecharam a lacuna. Por quê? Expected: o arredondamento próprio de cada lado define um piso; a lacuna fecha apenas quando ambos os lados arredondam da mesma forma, então a precisão precisa casar nos dois lados.
- **Level 4:** Quando o modo exato em bits é a resposta certa, e quando não está disponível? Expected: quando você precisa de lacuna zero e seu modelo e GPU estão no contrato dele; ele fixa um kernel de atenção e operações invariantes ao batch para modelos densos específicos em uma geração de GPU, e recusa o restante.

## Wrong answers

- "Ligue importance sampling primeiro; é barato." Ele deixa todas as causas no lugar, adiciona variância e esconde um erro de configuração que a verificação do passo 0 mostraria.
- "A lacuna é um artefato de kernel, então nunca importa." A parte do sampler foi mensurável e removível, e uma lacuna que cresce após uma mudança é uma causa que você adicionou.
- "Inferência determinística é um método de correção." Ela faz o motor se repetir e deixa a lacuna onde estava; as quatro execuções do manual mostram a mesma lacuna com ela ligada e desligada.

## Taught in

A [seção 8.2 de Miles 101](../../../manuals/miles-101/sections/8-2-the-correction-methods.md) casa cada correção com sua causa, a [seção 4.4](../../../manuals/miles-101/sections/4-4-lower-the-logprob-gap.md) mede o sampling replay, e a [seção 8.3](../../../manuals/miles-101/sections/8-3-why-true-on-policy-is-a-contract.md) mede a alavanca de precisão.
