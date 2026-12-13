---
id: speedup-from-alpha
title: Da taxa de aceitação aos tokens por passada
card: tokenization-decoding
kind: estimate
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, system-design]
tags: [speculative-decoding, acceptance-rate, draft-length, speedup, estimation]
minutes: 10
lessons: [phases/10-llms-from-scratch/25-speculative-decoding, phases/10-llms-from-scratch/15-speculative-decoding-eagle3, phases/07-transformers-deep-dive/16-speculative-decoding, phases/17-infrastructure-and-production/05-eagle3-speculative-decoding]
manuals: []
practice: [speculative-decoding-acceptance]
cheatsheet: [speculative-decoding]
related: [tokenization-decoding/read-the-speculative-step]
updated: 2026-11-03
---

Um draft é aceito 80 por cento das vezes por token e propõe quatro tokens por passo. Quantos tokens uma passada do modelo grande produz em média, como o custo do próprio draft entra na conta e quando um draft mais longo deixa de compensar?

## Short answer

Os tokens esperados por passada do verificador são `(1 - alpha^(K + 1)) / (1 - alpha)`; a uma aceitação de 0.8 e K de 4 isso dá 3.36, então cerca de 3.36 vezes menos chamadas ao modelo grande. O tempo de relógio por token é `(K c + 1)` sobre essa esperança, onde c é o custo do draft relativo ao verificador, então um draft mais longo adiciona custo linearmente enquanto a série geométrica satura; a 0.8 de aceitação e c de 0.05 o ótimo fica em torno de 5 a 7 drafts para cerca de 3.2 vezes. A alavanca que importa é a taxa de aceitação: para um K fixo, um aumento de 0.6 para 0.9 quase dobra os tokens esperados por passada.

## Full answer

### A fórmula

Cada token rascunhado é aceito de forma independente com probabilidade alpha, e o passo termina no primeiro token rejeitado, então o número de drafts aceitos é uma variável geométrica truncada. Some o token bônus na aceitação total e a esperança é

```text
E[tokens per verifier pass] = (1 - alpha^(K + 1)) / (1 - alpha)
```

| alpha | K | tokens per pass |
|---|---|---|
| 0.8 | 4 | 3.36 |

Para um K fixo, um alpha maior eleva cada termo da série, então a esperança sobe rápido conforme alpha se aproxima de um.

### Onde o custo do draft entra

Um passo custa K forwards do draft mais um forward do verificador, `K c + 1` em unidades do verificador. Divida pelos tokens esperados e você tem o tempo por token. Para um verificador em cerca de 30 ms e um draft em cerca de 3 ms, cinco drafts mais uma verificação dão cerca de 45 ms por passo. O passo emite entre um e seis tokens, então divida os 45 ms pelos tokens esperados por passada e compare o resultado com 30 ms para um token simples. Conforme K cresce o numerador cresce linearmente e a esperança achata em direção a `1 / (1 - alpha)`, portanto há um ótimo.

| alpha | c | best K | speedup |
|---|---|---|---|
| 0.8 | 0.05 | about 5 to 7 | about 3.2 times |
| 0.95 | 0.02 | about 8 to 10 | toward 5 times |

### O que move alpha

O quão próxima a distribuição do draft está da do verificador, o que é função de como o draft foi construído; a temperatura de amostragem, onde greedy contra greedy aceita mais; e a tarefa, onde código e saída estruturada aceitam mais do que prosa livre.

### Onde a fórmula deixa de ser a história toda

Em alta concorrência a passada de verificação não é mais gratuita: o batch de decodificação já preenche a largura de banda de memória, e um draft rejeitado custa uma verificação e uma nova geração. A regra da lição de produção é que abaixo de uma aceitação de cerca de 0.55 a especulação é negativa no saldo em alta concorrência, então meça alpha em tráfego real antes de definir K.

## Follow-ups

- **Level 3:** A uma aceitação de 0.95 e custo de draft de 0.02, onde fica o ótimo? Expected: em torno de 8 a 10 drafts, com o speedup avançando para 5 vezes.
- **Level 3:** Por que a esperança satura conforme K cresce? Expected: é uma série geométrica; a probabilidade de que todos os drafts até a posição K sejam aceitos cai como alpha elevado a K, então posições tardias quase não adicionam nada.
- **Level 4:** Como o tamanho do batch altera a aritmética? Expected: o trabalho extra do verificador por draft não fica mais escondido atrás de largura de banda ociosa, então o custo efetivo da verificação e de uma rejeição sobe, e a aceitação de equilíbrio sobe para 0.45 a 0.55.
- **Level 4:** Qual medição única você adiciona ao painel? Expected: tokens de draft aceitos divididos por tokens de draft propostos, por fatia de tráfego, para que alpha fique visível onde a fórmula precisa dele.

## Wrong answers

- "O speedup é igual ao comprimento do draft." Só se todo draft fosse aceito; a série geométrica e o custo do draft cortam isso bem abaixo de K.
- "Dobrar K dobra o throughput." Além do ótimo os drafts extras são em sua maioria rejeitados e seu custo é pago mesmo assim.
- "Um draft dez vezes mais barato dá dez vezes mais speedup." O custo do draft define c; a taxa de aceitação define a esperança, e um draft barato que erra com frequência ganha pouco.

## Taught in

A [lição de decodificação especulativa da Fase 10](../../../phases/10-llms-from-scratch/25-speculative-decoding/) deriva a esperança, a [lição de EAGLE-3](../../../phases/10-llms-from-scratch/15-speculative-decoding-eagle3/) adiciona o custo do draft e o ótimo, a [lição de decodificação especulativa da Fase 7](../../../phases/07-transformers-deep-dive/16-speculative-decoding/) traz o exemplo em milissegundos, e a [lição de EAGLE-3 em produção](../../../phases/17-infrastructure-and-production/05-eagle3-speculative-decoding/) define o ponto de equilíbrio.
