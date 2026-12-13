---
id: hidden-state-drafts
title: Por que um draft que lê estados ocultos aceita mais
card: tokenization-decoding
kind: concept
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, design-review]
tags: [speculative-decoding, eagle, draft-model, tree-attention, exposure-bias]
minutes: 10
lessons: [phases/10-llms-from-scratch/15-speculative-decoding-eagle3, phases/10-llms-from-scratch/25-speculative-decoding, phases/07-transformers-deep-dive/16-speculative-decoding, phases/17-infrastructure-and-production/05-eagle3-speculative-decoding]
manuals: []
practice: []
cheatsheet: [speculative-decoding]
related: [tokenization-decoding/speedup-from-alpha]
updated: 2026-11-03
---

Percorra a evolução de um modelo draft pequeno separado até a geração atual de drafts de estado oculto. Qual limitação cada etapa removeu, e por que alimentar o draft com as features internas do verificador ajuda tanto?

## Short answer

Um modelo pequeno separado da mesma família aceita em torno de 0.6 dos seus tokens, porque sua distribuição diverge da do verificador. O primeiro draft de estado oculto o substitui por uma rede de uma ou duas camadas que lê as features da última camada do verificador, fazendo o draft partir da própria representação do verificador e elevando a aceitação para 0.7 a 0.8. A segunda geração propõe uma árvore de candidatos e verifica todos os ramos em uma passada com uma máscara de atenção em árvore, elevando a aceitação por token de caminho aceito acima de 0.85. A terceira abandona a loss de casamento de features, treina em predição direta de tokens e alimenta o draft com suas próprias saídas anteriores durante o treino, o que remove o exposure bias e atinge de 0.88 a 0.92.

## Full answer

### A progressão

| Generation | Draft | Acceptance | Training cost |
|---|---|---|---|
| Separate small model | an independently trained smaller model | 0.55 to 0.70 | none |
| Extra heads on the verifier | several output heads predicting positions ahead | 0.65 to 0.75 | about 1B supervised tokens |
| First hidden-state draft | one transformer layer on the verifier's last hidden state | 0.70 to 0.80 | about 60B tokens |
| Dynamic draft tree | the same plus a tree of candidates | 0.80 to 0.88 | about 60B tokens |
| Multi-layer features plus training-time test | fuses several verifier layers; trained on its own outputs | 0.88 to 0.92 | about 60 to 200B tokens |

### Por que o estado oculto ajuda

Um draft separado rederiva a partir de tokens brutos o que o verificador já calculou. O último estado oculto do verificador na posição t é um resumo rico do prefixo, e uma rede minúscula que o lê prevê o próximo token do verificador muito melhor do que um modelo pequeno que lê apenas os ids dos tokens. O draft se torna um leitor do verificador em vez de uma imitação dele.

### O que a árvore adiciona

Uma cadeia linear de drafts morre no primeiro erro. Uma árvore propõe vários candidatos em cada profundidade, cresce mais larga onde o draft está incerto e permanece estreita onde está confiante, e o verificador pontua cada nó em um único forward pass com uma máscara que permite que cada nó atenda apenas aos seus ancestrais. O caminho aceito mais longo vence. O custo de verificação mal se move, porque continua sendo um único forward pass.

### O que a terceira geração corrige

Os drafts de estado oculto anteriores eram treinados para casar com as features do verificador, o que limitava o quanto dados extras conseguiam ajudar. A terceira geração treina diretamente em predição de tokens e, durante o treino, alimenta o draft com suas próprias predições anteriores ao longo de vários passos, da mesma forma como roda na inferência. Isso alinha as entradas de treino com as de inferência e interrompe o acúmulo de erros, a mesma correção que scheduled sampling deu a modelos sequenciais. O artigo relata até 6.5 vezes ponta a ponta em chat e um ganho de 38 por cento de throughput em batch de 64 em um motor de produção.

### O draft é tão bom quanto seu tráfego

Uma cabeça de draft de propósito geral treinada em dados de chat cai para 0.4 a 0.6 de aceitação em tráfego de código, médico ou jurídico. Uma cabeça específica de domínio recupera isso, e treinar uma é um job leve perto de fazer fine-tuning no verificador.

## Follow-ups

- **Level 3:** Por que imitar os estados do verificador limitou as primeiras gerações? Expected: a loss de features pede que o draft reproduza estados ocultos em vez de prever tokens, então mais dados de treino pararam de ajudar; a terceira geração treina em tokens.
- **Level 3:** O que é exposure bias nesse contexto? Expected: o draft foi treinado em entradas do verificador com teacher forcing e executado sobre suas próprias saídas; a incompatibilidade se acumula ao longo dos passos do draft.
- **Level 4:** O que a árvore custa? Expected: uma máscara de atenção não causal que segue a topologia da árvore, chaves e valores extras armazenados para os nós da árvore e complexidade no scheduler; o verificador ainda roda uma vez.
- **Level 4:** Como você compara o design de cabeças extras com o draft de estado oculto? Expected: nenhum segundo modelo para implantar e serving mais simples, contra uma aceitação um pouco menor e um estágio de fine-tuning supervisionado no verificador.

## Wrong answers

- "Um modelo draft separado maior é a alavanca principal." O alinhamento com o verificador importa mais que o tamanho; um draft de uma camada sobre estados ocultos vence um modelo independente muito maior.
- "O draft de estado oculto altera a distribuição de saída do verificador para ganhar aceitação." A regra de rejeição mantém a saída exata; o draft só muda com que frequência ele acerta.
- "Uma árvore precisa de uma passada do verificador por ramo." Todos os ramos são verificados em uma passada sob a máscara em árvore.

## Taught in

A [lição de EAGLE-3](../../../phases/10-llms-from-scratch/15-speculative-decoding-eagle3/) percorre a progressão e o teste em tempo de treino, a [lição de decodificação especulativa da Fase 10](../../../phases/10-llms-from-scratch/25-speculative-decoding/) explica o reuso de features e a verificação em árvore, a [lição da Fase 7](../../../phases/07-transformers-deep-dive/16-speculative-decoding/) apresenta as famílias de draft, e a [lição de EAGLE-3 em produção](../../../phases/17-infrastructure-and-production/05-eagle3-speculative-decoding/) cobre o drift de domínio.
