---
id: acceptance-length-on-long-answers
title: Aceitação por posição de rascunho, tokens por passo
card: inference-serving
kind: estimate
level: 3
roles: [inference-engineer]
rounds: [ml-depth, debugging]
tags: [speculative-decoding, eagle3, acceptance-length, long-outputs]
minutes: 8
lessons: []
manuals: [vllm-101#s-speed-up-decode-with-eagle3, sglang-101#s-speculative-decoding]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um servidor vLLM roda Qwen/Qwen3-8B com um rascunho EAGLE3 de profundidade 3. Em uma execução com respostas próximas de 2,000 tokens com 8 usuários, os contadores mostram que o rascunho na posição um foi aceito com probabilidade 0.77, na posição dois com 0.54 e na posição três com 0.38. Estime a média de tokens confirmados por verificação e diga o que você verificaria antes de confiar nesse ganho para respostas longas.

## Short answer

Cada passo de verificação confirma os rascunhos aceitos mais um token bônus do alvo, então o comprimento médio de aceitação é um mais a soma das taxas de aceitação em cada etapa de rascunho. Com 0.77, 0.54 e 0.38 isso dá cerca de 2.69 tokens por passo, que é o valor que o vLLM reportou no GSM8K naquela execução. Antes de confiar nisso em respostas longas eu leria a aceitação apenas das respostas mais longas, com comprimentos de saída reais e sem ignore-eos, porque outro estudo viu a aceitação cair de cerca de 3.7 para cerca de 1.5 em respostas que chegavam perto de 20,000 tokens.

## Full answer

### A aritmética

As taxas por posição já incluem a ordem da cadeia: a posição dois só pode ser aceita quando a posição um foi, e 0.54 é a parcela de todos os passos em que a posição dois foi aceita. O número esperado de rascunhos aceitos é a soma das taxas, e o alvo sempre soma um token próprio, então:

```text
mean acceptance length = 1 + 0.77 + 0.54 + 0.38 = 2.69
```

No ShareGPT a mesma execução deu 0.67, 0.42 e 0.26, o que dá 2.35. Ambos batem com o comprimento médio de aceitação que o vLLM reportou a partir de seus contadores.

### O que o manual mediu em respostas longas

Qwen/Qwen3-8B em BF16 com 8 usuários, respostas de até 2,048 tokens, sem ignore-eos, resposta mediana de 1,800 a 2,000 tokens:

| Motor | Dataset | Comprimento médio de aceitação | Aceitos por posição de rascunho 1 / 2 / 3 |
|---|---|---|---|
| SGLang EAGLE3 | GSM8K | 2.68 | |
| SGLang EAGLE3 | ShareGPT | 2.32 | |
| vLLM EAGLE3 | GSM8K | 2.69 | 0.77 / 0.54 / 0.38 |
| vLLM EAGLE3 | ShareGPT | 2.35 | 0.67 / 0.42 / 0.26 |

Em respostas curtas de 128 tokens na mesma sessão, o SGLang deu 2.69 a 2.78 no GSM8K e 2.33 a 2.43 no ShareGPT. Suas respostas longas ficaram dentro de 0.01 dessas faixas.

### Por posição dentro da resposta

Um segundo teste rodou 8 prompts com thinking ligado, greedy, com um usuário, até 4,096 tokens, e leu a aceitação em segmentos:

| Segmento da saída | SGLang | vLLM |
|---|---|---|
| 0 to 256 | 2.05 to 2.64 (8) | 2.14 to 2.51 (8) |
| 256 to 512 | 1.95 to 2.64 (8) | 2.09 to 2.55 (8) |
| 512 to 1,024 | 2.11 to 2.77 (8) | 2.12 to 2.79 (8) |
| 1,024 to 2,048 | 2.09 to 2.47 (5) | 1.72 to 2.66 (5) |
| 2,048 to 4,096 | 2.33 and 2.48 (2) | 2.35 and 2.60 (2) |

Até 4,096 tokens a aceitação não caiu de forma contínua. Apenas 2 dos 8 prompts passaram de 2,048 tokens, então o último segmento se apoia em duas respostas, e o limite de 4,096 veio da memória naquela GPU. Portanto o teste não alcançou a faixa do estudo que viu a queda.

### Quando a aceitação de fato cai

Um incidente mostra uma causa diferente. Uma configuração de rascunho com 2,048 posições e sem escalonamento de rope aceitou 3.2 tokens com 1k tokens de entrada, 1.6 em 3k e 1.2 em 10k. Em 10k o servidor produziu 63.9 tokens por segundo contra 102.7 sem especulação. O rascunho não conseguia ler além do seu limite de posição. Adicionar o escalonamento de rope e 131,072 posições à configuração do rascunho corrigiu. A variável de override que pula a checagem de contexto apenas remove a checagem e não ensina o rascunho a ler prompts longos.

### O que ler

- vLLM: `spec_decode_num_draft_tokens` e `spec_decode_num_accepted_tokens` em `/metrics`, e a linha `SpecDecoding metrics` no log.
- SGLang: `accept len` e `accept rate` em cada linha de log de decode, `sglang:spec_accept_length` em `/metrics`, e `spec_accept_length` no `meta_info` de cada resposta `/generate`, que dá o valor por resposta.
- Compare o ITL P99 e o TTFT P99 com e sem o rascunho, e compare `max_position_embeddings` do rascunho com seus prompts mais longos.

## Follow-ups

- **Level 3:** Por que o token bônus está sempre lá? Expected: o alvo calcula uma distribuição uma posição além do último rascunho aceito, então mesmo quando todo rascunho é rejeitado o passo ainda escreve um token próprio, como a decodificação comum faria.
- **Level 3:** As taxas no ShareGPT foram 0.67, 0.42 e 0.26. Qual comprimento você obtém e por que fica abaixo do GSM8K? Expected: 2.35; chat aberto é mais difícil para o rascunho prever do que passos matemáticos e código, então menos rascunhos batem com o alvo.
- **Level 4:** A aceitação caiu de 3.2 em prompts de 1k para 1.2 em entradas de 10k em um modelo de rascunho limitado a 2,048 posições. Causa e correção? Expected: o rascunho não conseguia ler além do seu limite de posição, então seus palpites degradam com o comprimento do prompt; o escalonamento de rope e a contagem maior de posições na configuração do rascunho corrigiram, e a variável de override apenas remove a checagem.

## Wrong answers

- "O comprimento médio de aceitação é a média das três taxas." Ele é a contagem esperada de rascunhos aceitos, a soma das taxas, mais o token bônus; 0.77 mais 0.54 mais 0.38 mais um dá 2.69, não um valor abaixo de um.
- "Um comprimento de aceitação de 2.69 significa 2.69 vezes a velocidade." Cada passo também paga os passos do rascunho e a checagem; na L4 o modelo denso entregou cada token de 1.6 a 2.3 vezes mais rápido e nenhuma vazão extra com 32 usuários, porque o rascunho ocupou espaço do pool.
- "Uma resposta longa mantém a aceitação de uma curta." No teste do próprio manual até 4,096 tokens manteve, mas outro estudo viu cair de cerca de 3.7 para cerca de 1.5 perto de 20,000 tokens, e um rascunho com poucas posições caiu de 3.2 para 1.2 com o comprimento do prompt; meça suas próprias respostas longas.

## Taught in

[Acelere o decode com EAGLE3](../../../manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md) e [a seção de decodificação especulativa do SGLang](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md) trazem as tabelas de aceitação por posição e por comprimento de resposta.
