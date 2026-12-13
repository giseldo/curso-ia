---
id: constrained-decoding-how
title: Como uma gramática edita os logits e pode ser mais rápida
card: tokenization-decoding
kind: concept
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [ml-depth, system-design]
tags: [constrained-decoding, logit-processor, json-schema, finite-state-machine, structured-output]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: []
updated: 2026-11-03
---

Um prompt de classificação pede um de três rótulos e o modelo responde com um parágrafo, fazendo o parser quebrar. Existem três camadas de correção. Explique como a mais forte funciona no nível dos logits e por que ela costuma ser mais rápida que a geração livre, e não mais lenta.

## Short answer

O prompting pede com educação, a API de saída estruturada de um provedor faz isso no servidor, e a decodificação restrita faz isso localmente editando os logits. A cada passo um processador de logits calcula quais tokens do vocabulário podem avançar a gramática alvo, um JSON schema, uma regex ou uma gramática livre de contexto compilada para uma máquina de estados, e define todos os outros logits como menos infinito, de modo que o softmax coloca probabilidade apenas em continuações válidas e uma saída inválida se torna inalcançável. Ela pode ser mais rápida porque o espaço de busca encolhe e porque tokens que a gramática força, como um nome de chave fixo, são emitidos sem um passo do modelo.

## Full answer

### As três camadas

1. **Prompting.** "Return only the JSON object." A lição coloca isso em cerca de 80 por cento de conformidade em modelos fortes e menos em modelos pequenos. Não é um contrato.
2. **Saída estruturada nativa.** O provedor executa a restrição do lado dele. Confiável para schemas suportados; preso àquele provedor.
3. **Decodificação restrita.** A restrição roda no seu próprio loop de decodificação e funciona com qualquer modelo local.

### O loop

```python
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

A máquina de estados acompanha quanto da gramática já foi satisfeito. `valid_tokens` retorna os tokens do vocabulário que mantêm a máquina em um caminho de aceitação; a máscara define o restante como menos infinito. O vocabulário tem cerca de 100k tokens, então a máscara é calculada por estado com antecedência.

### Máquina de estados ou motor de gramática

Uma regex ou um JSON schema plano compila para uma máquina de estados finitos com busca em tempo constante dos tokens válidos por estado. Schemas recursivos, comentários aninhados ou uma árvore sintática precisam de um motor de gramática livre de contexto, que lida com recursão com overhead de decodificação próximo de zero nas implementações atuais. Servidores de inferência expõem ambos como guided decoding.

### Por que pode ser mais rápido

Menos tokens candidatos significam uma busca efetiva menor a cada passo. Mais importante, longos trechos da saída são totalmente determinados pela gramática: a chave de abertura, um nome de chave entre aspas, os dois-pontos. Uma boa implementação pula o modelo para esses tokens e só o chama onde a gramática deixa uma escolha.

### A biblioteca que não toca nos logits

Um cliente baseado em retentativas formata o schema no prompt, faz o parse da saída e tenta novamente em caso de falha de validação, 3 vezes por padrão. Funciona entre provedores, e cada retentativa custa latência e dinheiro. É um mecanismo diferente, não uma versão mais fraca do mesmo mecanismo.

## Follow-ups

- **Level 2:** Quando um autômato finito não basta? Expected: para schemas recursivos; a máquina achata a recursão até uma profundidade fixa, e um motor de gramática livre de contexto é necessário.
- **Level 3:** O que o modo JSON simples de um provedor garante, e o que ele não garante? Expected: sintaxe JSON válida, não conformidade com o seu schema; envie sempre um schema completo.
- **Level 3:** Como a biblioteca de retentativas difere do processador de logits? Expected: ela nunca altera a distribuição do modelo; ela valida depois do fato e tenta novamente, o que adiciona latência e custo por falha.
- **Level 4:** O schema tem um enum com 10,000 opções e a compilação dá timeout. O que você faz? Expected: preveja uma lista curta de candidatos com um retriever primeiro, depois restrinja a decodificação a esses candidatos.

## Wrong answers

- "A decodificação restrita torna a resposta correta." Ela torna a resposta válida para a gramática; uma resposta errada bem formada ainda passa.
- "Verificar a gramática a cada token deixa a geração mais lenta." Os conjuntos de tokens válidos são pré-computados por estado, e tokens forçados pulam o modelo, então frequentemente é mais rápido.
- "Exemplos suficientes no prompt alcançam conformidade total." O número da lição para prompting sozinho é cerca de 80 por cento; um contrato precisa dos logits ou do servidor.

## Taught in

A [lição de saídas estruturadas](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) constrói o processador de logits e compara as três camadas.
