---
id: read-the-constrained-decoder
title: Leia o laço de geração restrita
card: prompting-structured-output
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, agentic-ai-engineer]
rounds: [coding, ml-depth]
tags: [constrained-decoding, logit-processor, fsm, code-reading]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [prompting-structured-output/answer-before-reasoning, prompting-structured-output/json-mode-is-not-a-schema]
updated: 2026-11-03
---

Leia este laço de geração restrita da lição. Explique o que a máscara faz com as probabilidades, o que o estado da máquina registra e por que o laço pode acabar mais rápido do que a geração sem restrições.

```python
def mask_logits(logits, valid_token_ids):
    mask = [float("-inf")] * len(logits)
    for tid in valid_token_ids:
        mask[tid] = logits[tid]
    return mask


def generate_constrained(model, tokenizer, prompt, fsm):
    ids = tokenizer.encode(prompt)
    state = fsm.initial_state
    while not fsm.is_accept(state):
        logits = model.next_token_logits(ids)
        valid = fsm.valid_tokens(state, tokenizer)
        logits = mask_logits(logits, valid)
        tok = sample(logits)
        ids.append(tok)
        state = fsm.transition(state, tok)
    return tokenizer.decode(ids)
```

## Short answer

A máscara define o logit de todo token inválido como infinito negativo, então após o softmax esses tokens ficam com probabilidade zero e o amostrador só consegue escolher um token que mantém a saída dentro da gramática. A máquina guarda a posição alcançada na gramática até agora, e `valid_tokens` retorna os tokens que avançam essa posição sem sair de um caminho de aceitação. Ele pode ser mais rápido porque o espaço de busca encolhe, e porque uma posição em que apenas um token é válido não precisa de chamada ao modelo.

## Full answer

### Passo a passo do laço

1. Codifique o prompt e inicie a máquina em seu estado inicial.
2. Até a máquina aceitar: peça ao modelo os logits do próximo token sobre todo o vocabulário.
3. Pergunte à máquina quais ids de token são válidos no estado atual.
4. Substitua todos os outros logits por infinito negativo; os válidos mantêm seu valor.
5. Amostre a partir dos logits mascarados, anexe o token e mova a máquina para o próximo estado.
6. Decodifique os ids.

A peça entre o modelo e o amostrador é o processador de logits. Nada no modelo muda; a edição é nos logits de um único passo.

### De onde vem o conjunto válido

Uma gramática compilada. Uma máquina de estados finitos construída a partir de uma regex ou de um JSON Schema oferece consulta em tempo constante dos tokens válidos por estado. Um motor de gramática livre de contexto lida com recursão que uma máquina finita não consegue expressar. Servidores de inferência entregam a mesma ideia como decodificação guiada, com modos JSON, regex, escolha e gramática.

### Por que pode rodar mais rápido

Dois motivos da lição. O espaço de busca do próximo token encolhe. E uma implementação esperta pula a chamada ao modelo para tokens forçados: quando a gramática deixa exatamente um token válido, como a estrutura fixa de um nome de chave, o token é anexado sem geração. Este código ainda não faz isso.

### O que este código não conserta

Uma gramática estrita demais faz o modelo inventar um valor, porque nenhum token válido permite dizer desconhecido. Um enum enorme compila devagar. Um schema recursivo não cabe em uma máquina finita. E uma biblioteca de retentativa que valida após a geração não faz nada disso; ela nunca toca nos logits.

## Follow-ups

- **Level 2:** De onde `valid_tokens` tira sua resposta? Expected: da gramática compilada; uma máquina de estados finitos dá uma consulta em tempo constante por estado.
- **Level 2:** O que uma implementação de produção faz que este laço não faz? Expected: pula tokens forçados; quando exatamente um token é válido ele é anexado sem chamada ao modelo.
- **Level 3:** Quais schemas derrotam uma FSM? Expected: schemas recursivos, como comentários aninhados ou uma árvore sintática, que precisam de um motor de gramática livre de contexto.
- **Level 3:** A gramática força um padrão estrito de data e a fonte não tem data. O que o laço produz? Expected: uma data inventada bem-formada, porque nenhum token válido deixa o modelo dizer desconhecido; permita null ou um sentinela na gramática.

## Wrong answers

- "A máscara muda os pesos do modelo." Ela não muda nada no modelo; ela edita os logits de um passo antes da amostragem.
- "Decodificação restrita sempre deixa a geração mais lenta." A lição a chama de frequentemente mais rápida: um espaço de busca menor, e tokens forçados que pulam a chamada ao modelo.
- "Uma biblioteca de retentativa faz a mesma coisa." Ela formata o schema no prompt e valida depois do fato; ela não toca nos logits.

## Taught in

A lição [decodificação restrita](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) traz este laço, o processador de logits, o argumento de velocidade e as armadilhas de gramática.
