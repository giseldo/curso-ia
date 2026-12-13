---
id: system-user-prefill
title: As três partes de uma chamada de chat e o prefill
card: prompting-structured-output
kind: concept
level: 1
roles: [applied-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [system-prompt, prefill, prompt-anatomy, constraints]
minutes: 6
lessons: [phases/11-llm-engineering/01-prompt-engineering]
manuals: []
practice: []
cheatsheet: [prompt-engineering]
related: [prompting-structured-output/json-mode-is-not-a-schema]
updated: 2026-11-03
---

Explique as três partes de uma chamada de API de chat e para que serve cada uma. Depois diga como você faria um modelo retornar um objeto JSON sem preâmbulo, sem uma API de saída estruturada.

## Short answer

A mensagem de sistema define identidade, regras e restrições de saída e persiste entre turnos. A mensagem do usuário carrega a tarefa e muda a cada turno. O prefill do assistente inicia a resposta do modelo para ele, então um prefill com uma chave de abertura faz o modelo continuar como JSON sem preâmbulo, nos provedores que aceitam um turno parcial de assistente.

## Full answer

### As três partes

| Parte | Papel | Tempo de vida |
|---|---|---|
| Mensagem de sistema | identidade, regras de comportamento, regras de saída; o modelo a trata como o contexto de maior prioridade | persiste entre turnos |
| Mensagem do usuário | a tarefa ou a pergunta | muda a cada turno |
| Prefill do assistente | os primeiros caracteres da resposta, escritos por você | um turno |

Sem uma mensagem de sistema, a mensagem do usuário fica sub-restrita e o modelo preenche as lacunas com palpites.

### O prefill

Envie uma mensagem final com o papel de assistente e o conteúdo `{`. O modelo continua dali, então a resposta é o restante do objeto, e seu código coloca a chave de volta na frente. Sem preâmbulo, sem bloco de código. Onde o provedor não aceita um turno parcial de assistente, use o modo de saída estruturada dele no lugar.

### Escreva a instrução, não o desejo

As regras da lição para uma instrução clara: nomeie o formato, o comprimento, o público, o que incluir e o que excluir, e dê um exemplo da saída. Três tipos de restrição funcionam: negativas que removem regiões do espaço de saída, positivas que garantem uma estrutura em toda resposta, e condicionais que tratam casos de borda.

### Não restrinja demais

Um prompt de sistema de 2,000 palavras de regras deixa ao modelo menos espaço para a tarefa. A lição mantém a maioria dos prompts de sistema abaixo de 500 tokens, e os verifica quanto a contradições, porque quando duas regras conflitam o modelo escolhe uma ao acaso.

## Follow-ups

- **Level 1:** Por que a mensagem de sistema vem primeiro? Expected: o modelo dá a ela a maior prioridade, e ela permanece constante enquanto os turnos do usuário mudam.
- **Level 2:** O que o prefill economiza em comparação com uma instrução para responder em JSON? Expected: o preâmbulo e o bloco de código; a resposta começa dentro do objeto, então o parser vê JSON desde o primeiro caractere.
- **Level 2:** Seu prompt de sistema chegou a 2,000 palavras em regras. O que a lição diz? Expected: restrição excessiva; o modelo gasta sua capacidade nas regras em vez da tarefa, e a maioria das tarefas pede um prompt de sistema abaixo de 500 tokens.
- **Level 3:** Como você escreve um prompt que se comporta igual em vários provedores? Expected: linguagem clara, um formato explícito, delimitadores no estilo XML, as instruções no início e no fim, temperatura zero durante os testes e dois ou três exemplos.

## Wrong answers

- "A mensagem de sistema é só a primeira mensagem do usuário." Ela é processada com prioridade maior e persiste enquanto os turnos do usuário mudam.
- "Um prefill funciona em todo provedor." Apenas alguns aceitam um turno parcial de assistente; nos demais use o modo de saída estruturada.
- "Mais regras no prompt de sistema significa mais controle." Passado um ponto o modelo gasta sua capacidade nas regras; a lição mantém a maioria dos prompts de sistema abaixo de 500 tokens.

## Taught in

A lição [engenharia de prompts](../../../phases/11-llm-engineering/01-prompt-engineering/) traz a anatomia de uma chamada, o prefill e as regras para instruções claras.
