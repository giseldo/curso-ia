---
id: perplexity-padding-and-shift
title: A perplexidade melhora quando o lote cresce
card: evaluation
kind: code-reading
level: 3
roles: [ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [coding, debugging]
tags: [perplexity, padding, off-by-one, language-modeling]
minutes: 10
lessons: [phases/19-capstone-projects/41-eval-pipeline, phases/19-capstone-projects/73-perplexity-calibration]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/perplexity-health-check]
updated: 2026-11-03
---

A eval de perplexidade de um colega calcula a entropia cruzada em cada posição de cada lote com padding, tira a média no lote, aplica a exponencial e depois tira a média dos valores por lote. A perplexidade relatada parece muito boa e melhora sempre que o tamanho do lote cresce. Leia a descrição, nomeie os bugs e dê o cálculo correto.

## Short answer

Há três bugs: posições de padding ficam no denominador, então a loss é diluída e o número melhora com mais padding, que é o que um lote maior traz. Tirar a média por lote dá a cada token de um lote curto mais peso do que a cada token de um lote longo. E os alvos precisam ser deslocados em um passo, porque os logits em uma posição preveem o próximo token. Some a loss nas posições reais de alvo em todo o corpus, conte essas posições, divida uma vez e aplique a exponencial.

## Full answer

### A contabilidade correta

```python
pred = logits[:, :-1, :]
target = ids[:, 1:]
target_mask = attn[:, 1:]
loss_per_pos = cross_entropy(pred, target, reduction="none") * target_mask
total_nll += loss_per_pos.sum()
total_tokens += target_mask.sum()
ppl = exp(total_nll / total_tokens)
```

O deslocamento alinha uma predição com o token que a segue. A máscara remove alvos de padding do numerador e do denominador. A divisão acontece uma vez, no final, sobre todo o corpus. O capstone de calibração encapsula a mesma regra em uma função que recebe as log-verossimilhanças negativas por sequência e as contagens de tokens e divide as duas somas.

### Por que cada bug importa

- **Padding no denominador.** Um alvo de padding contribui com loss zero após a máscara, mas ainda conta como posição. A média cai conforme o padding cresce, então um lote maior com mais padding relata um modelo melhor.
- **Média de valores por lote.** Um lote de sequências curtas e um lote de sequências longas recebem peso igual, então sequências curtas contam mais por token do que sequências longas. A forma somar e depois dividir dá a todo token real o mesmo peso.
- **Sem deslocamento.** A loss ainda cai durante o treino se os alvos estiverem desalinhados, então o bug fica silencioso lá. Na métrica, isso significa que o número não é verossimilhança do próximo token.

### Verificações de contrato

Uma perplexidade abaixo de um é impossível; a loss total é negativa, o que na maioria das vezes significa que o adaptador retornou log p em vez de menos log p. Zero tokens reais não podem dividir; o capstone retorna não numérico para esse caso e deixa o executor decidir.

## Follow-ups

- **Level 3:** Por que o erro de deslocamento por um fica silencioso no treino mas é fatal na métrica? Expected: o modelo ainda aprende com alvos desalinhados e a loss continua caindo, mas a métrica deixa de medir a verossimilhança do próximo token.
- **Level 3:** O adaptador retorna médias por sequência. O harness consegue combiná-las? Expected: apenas com as contagens de tokens; uma média de médias dá peso igual às sequências em vez dos tokens.
- **Level 4:** A perplexidade no conjunto reservado é bem menor do que no texto de produção. Do que você suspeita? Expected: incompatibilidade de tokenizador ou vazamento do texto reservado para o treino; verifique ambos antes de afirmar qualidade.

## Wrong answers

- "Mascarar a loss já basta." A máscara também precisa sair do denominador; contar posições de padding dilui a média.
- "Tirar a média das perplexidades por lote já chega perto." Isso dá mais peso por token a sequências curtas e depende da composição do lote; a forma somar e depois dividir é a definição.
- "Um número menor é sempre um modelo melhor." É um ajuste melhor a este texto; não diz nada sobre a tarefa.

## Taught in

O [capstone de pipeline de avaliação](../../../phases/19-capstone-projects/41-eval-pipeline/) nomeia as duas armadilhas e a contabilidade correta, e o [capstone de perplexidade e calibração](../../../phases/19-capstone-projects/73-perplexity-calibration/) traz a função no nível do corpus e seu contrato.
