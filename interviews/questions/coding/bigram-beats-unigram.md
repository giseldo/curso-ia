---
id: bigram-beats-unigram
title: Treine o menor modelo de linguagem acima do baseline
card: coding
kind: take-home
level: 3
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, take-home]
tags: [training-loop, baseline, held-out-loss, bigram]
minutes: 30
lessons: [phases/19-capstone-projects/36-training-loop-eval]
manuals: []
practice: [train-char-bigram]
cheatsheet: [gpt-from-scratch-training, text-processing-classic]
related: [coding/loss-shift-flatten, coding/lr-peak-sweep]
updated: 2026-11-03
---

Escreva um loop de treino para uma tabela de logits de próximo caractere: uma linha por caractere de contexto, uma coluna por próximo caractere. Treine com gradiente descendente em um texto, sob um orçamento fixo de passos e um gerador com seed, até que sua NLL em dados separados seja menor que a de um modelo que ignora o contexto. Diga como deve ser feita a checagem no conjunto separado para que a comparação signifique algo.

## Short answer

Monte os pares de modo que o caractere atual seja o contexto e o caractere seguinte seja o alvo, calcule o log-softmax sobre cada linha e desça pela média das log-probabilidades negativas dos alvos nos pares de treino dentro do orçamento de passos. A verificação em dados separados pontua um split fixo que o treino nunca viu, com a mesma definição de perda para o bigrama e o baseline de unigrama, e o modelo só passa quando seu valor separado é menor que o do baseline. A reprodutibilidade vem de sortear a tabela inicial do gerador que o chamador passa, não de um gerador global.

## Full answer

### O modelo e o loop

```python
def train(text, rng, steps, lr):
    pairs = [(ord(a), ord(b)) for a, b in zip(text, text[1:])]
    W = rng.normal(0, 1, (V, V))
    for _ in range(steps):
        logits = W[[a for a, _ in pairs]]
        logp = log_softmax(logits)
        grad = softmax(logits)
        grad[np.arange(len(pairs)), [b for _, b in pairs]] -= 1
        gW = np.zeros_like(W)
        np.add.at(gW, [a for a, _ in pairs], grad / len(pairs))
        W = W - lr * gW
    return W


def next_log_probs(W, context):
    return log_softmax(W[context])
```

A direção do par é o modelo inteiro: contexto primeiro, alvo depois. Invertê-los treina um modelo que prevê o caractere anterior, e contar cada próximo caractere como seu próprio contexto não treina nada sobre o que vem depois do quê.

### O sinal do gradiente

A atualização subtrai o gradiente. Somá-lo faz a perda subir, o que fica visível na primeira avaliação, e é o primeiro mutante que a prática verifica.

### A verificação em dados separados

A regra da lição do loop é que a avaliação roda em uma fatia separada fixa sem gradiente, e o número precisa ser comparável entre execuções. Para esta tarefa isso significa três coisas. O split é fixo antes do treino e nunca tocado pelo loop. O baseline de unigrama, que atribui a cada caractere sua frequência no texto de treino independentemente do contexto, é pontuado nos mesmos caracteres separados com a mesma definição de perda. O bigrama passa apenas quando seu valor separado é estritamente menor. Um modelo que vence no texto de treino e não no texto separado memorizou o texto de treino.

### O orçamento

Um orçamento de passos faz parte do contrato. Um loop que roda mais passos que o orçamento pode atingir a meta, mas falha na tarefa, e em uma execução real é a diferença entre um job planejado e um estouro.

## Follow-ups

- **Level 3:** Por que retornar log-probabilidades e não logits brutos da função de pontuação? Expected: a perda precisa de uma distribuição normalizada por linha; logits brutos não são comparáveis entre contextos.
- **Level 3:** O modelo vence o baseline no texto de treino e perde no texto separado. O que aconteceu? Expected: ele memorizou os pares de treino; um split separado existe para pegar exatamente isso.
- **Level 4:** Como esse loop simples se mapeia para o loop de treino completo na lição? Expected: a construção de pares é o deslocamento por um, a consulta à linha é o forward, a verificação separada é a avaliação fixa e o orçamento é a contagem de passos do schedule.

## Wrong answers

- "Avalie no texto de treino para economizar tempo." A comparação então mede memorização e a comparação com o baseline não significa nada.
- "Sorteie a tabela inicial do estado aleatório global." Duas execuções com uma mesma seed então diferem, e o teste de reprodutibilidade falha.
- "Treine até a perda parar de melhorar." O orçamento faz parte do contrato e um loop sem fim esconde uma execução lenta ou travada.

## Taught in

A [lição de loop de treino](../../../phases/19-capstone-projects/36-training-loop-eval/) define as regras de avaliação separada e alinhamento de perda, e a [prática de bigrama de caracteres](../../../practice/train-char-bigram/) treina o menor modelo sob um orçamento de passos.
