---
id: temperature-and-acceptance
title: Especulação voa em código e trava em escrita criativa
card: tokenization-decoding
kind: tradeoff
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, screen]
tags: [speculative-decoding, temperature, sampling, acceptance-rate, greedy]
minutes: 8
lessons: [phases/07-transformers-deep-dive/16-speculative-decoding, phases/10-llms-from-scratch/25-speculative-decoding, phases/10-llms-from-scratch/15-speculative-decoding-eagle3, phases/17-infrastructure-and-production/05-eagle3-speculative-decoding]
manuals: []
practice: [lab-sampling-temperature]
cheatsheet: [speculative-decoding]
related: [tokenization-decoding/speedup-from-alpha]
updated: 2026-11-03
---

Seu produto de escrita criativa amostra em temperatura alta e a decodificação especulativa não lhe dá speedup algum, enquanto a mesma configuração voa em autocompletar código. Explique a diferença e descreva o que o teste de aceitação se torna na temperatura zero.

## Short answer

A aceitação depende de com que frequência o verificador concorda com o que o draft amostrou. Em temperatura alta a distribuição alvo é achatada, as amostras do draft se espalham por muitos tokens, e a razão de aceitação entre probabilidade do verificador e do draft cai em direção a um sobre o tamanho do vocabulário, fazendo quase todo draft ser rejeitado e o custo do draft ser pago à toa. Código e saída estruturada são previsíveis, então a aceitação sobe acima de 0.9. Na temperatura zero a regra vira uma comparação: aceite se o token rascunhado for igual ao token mais provável do verificador, caso contrário emita esse token e pare.

## Full answer

### Por que a temperatura é a alavanca

O teste de aceitação é `u < min(1, q(d) / p(d))`. Quando ambas as distribuições têm pico no mesmo token a razão é próxima de um e o draft é aceito. Aumente a temperatura e ambas as distribuições achatam: o draft agora amostra tokens aos quais o verificador dá pouca probabilidade, as razões encolhem e as rejeições se acumulam. O exercício da lição executa o loop a uma temperatura de 1.5 para mostrar o colapso, onde o algoritmo fica mais lento que a decodificação simples porque o overhead do draft permanece e os tokens aceitos somem.

### Por que a tarefa importa

| Workload | Measured speedup in the lesson |
|---|---|
| chat | 2 to 3 times |
| code generation | 3 to 5 times |
| creative writing | near zero |

Código e saída estruturada têm um próximo token altamente previsível, então mesmo um draft imperfeito concorda com o verificador na maior parte do tempo; a lição de EAGLE-3 coloca a aceitação acima de 0.9 nesse tipo de saída. Prosa aberta em temperatura alta tem muitas continuações aceitáveis, e o draft raramente escolhe a que o verificador escolheria.

### O caso greedy

Com temperatura zero ambos os modelos são determinísticos. O teste se reduz a `argmax(q) == d`: aceite se bater, caso contrário emita `argmax(q)` e pare. A distribuição residual não é necessária, porque a escolha do verificador é um único token.

### O que fazer a respeito

- Desligue a especulação por requisição quando a temperatura for alta, ou roteie essas requisições para um pool de decodificação simples; a lição de EAGLE-3 lista a comutação sensível à temperatura como um botão de ajuste.
- Também não gaste o draft em saídas muito curtas de 1 a 5 tokens; o overhead domina.
- Meça a taxa de aceitação por superfície de produto e mantenha a especulação onde ela compensa; o piso da lição de produção é cerca de 0.55 em alta concorrência.

## Follow-ups

- **Level 2:** O que a razão de aceitação se torna quando o draft e o verificador concordam exatamente? Expected: um, então todo draft é aceito e cada passada rende o draft completo mais o token bônus.
- **Level 3:** O draft pode amostrar em uma temperatura diferente da do verificador? Expected: sim, desde que p seja a distribuição da qual o draft realmente amostrou; a saída ainda segue a distribuição do verificador, mas um descasamento reduz a aceitação.
- **Level 3:** Como você implementaria a chave seletora em uma camada de serving? Expected: leia a temperatura e o comprimento de saída da requisição e desative a especulação acima de um limiar de temperatura ou abaixo de um limiar de comprimento, com os limiares definidos a partir da aceitação medida.
- **Level 4:** Por que a perda é pior em alta concorrência do que a fórmula sugere? Expected: um draft rejeitado custa uma verificação e uma nova geração que se serializam sob um batch cheio, e o batch já preenche a largura de banda de memória que a especulação estava explorando, então a latência de cauda sofre.

## Wrong answers

- "Abaixe a temperatura para que a especulação funcione." O produto escolheu a temperatura por um motivo; mude o caminho de decodificação para essas requisições, não o produto.
- "O draft é pequeno demais; use um draft maior." O tamanho não é o problema quando a distribuição alvo é achatada; um draft maior ainda não consegue adivinhar qual entre muitos tokens aceitáveis o verificador amostra.
- "Em temperatura alta a especulação altera a saída." A regra de rejeição mantém a distribuição de saída exata em qualquer temperatura; o que muda é a velocidade.

## Taught in

A [lição de decodificação especulativa da Fase 7](../../../phases/07-transformers-deep-dive/16-speculative-decoding/) liga a aceitação à estratégia de decodificação, a [lição de decodificação especulativa da Fase 10](../../../phases/10-llms-from-scratch/25-speculative-decoding/) traz o caso greedy e a tabela de cargas, a [lição de EAGLE-3](../../../phases/10-llms-from-scratch/15-speculative-decoding-eagle3/) nomeia o botão de comutação, e a [lição de EAGLE-3 em produção](../../../phases/17-infrastructure-and-production/05-eagle3-speculative-decoding/) define o piso de aceitação.
