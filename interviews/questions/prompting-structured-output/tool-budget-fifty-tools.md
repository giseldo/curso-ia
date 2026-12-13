---
id: tool-budget-fifty-tools
title: O que cinquenta definições de ferramentas custam por chamada
card: prompting-structured-output
kind: estimate
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, screen]
tags: [context-engineering, tool-pruning, token-budget, estimate]
minutes: 9
lessons: [phases/11-llm-engineering/05-context-engineering]
manuals: []
practice: []
cheatsheet: [context-engineering]
related: [prompting-structured-output/lost-in-the-middle-order, prompting-structured-output/tool-description-is-a-prompt]
updated: 2026-11-03
---

Um assistente de código expõe 50 ferramentas, cada uma definida com um nome, uma descrição e um schema de parâmetros. Estime quanto custa enviar esses schemas de ferramentas em toda chamada, e diga como você cortaria esse custo sem remover uma única ferramenta do produto.

## Short answer

Cada definição custa de 50 a 200 tokens, então 50 ferramentas a 150 tokens cada dão 7,500 tokens antes de a conversa começar, repetidos em toda chamada. Classifique a intenção da query e inclua apenas as ferramentas que combinam com ela; a lição coloca a redução entre 60 e 80 por cento, de cerca de 8,000 tokens para cerca de 1,000. O produto mantém todas as ferramentas; apenas a lista de definições por chamada muda.

## Full answer

### A contagem no contexto

O detalhamento da lição para um assistente de código: prompt de sistema 500 tokens, especificações de ferramentas para 50 ferramentas 8,000, documentação recuperada 4,000, histórico de dez turnos 6,000, a query 200 e orçamento de geração de 4,000, totalizando 22,700 tokens. O bloco de ferramentas é o maior item e, diferente do histórico, não depende de quão longa a conversa está.

### Por que se repete

As definições vivem no contexto, então uma conversa de 50 turnos paga o bloco inteiro 50 vezes. Cada token dele também desloca um token que poderia carregar sinal, que é o ponto da engenharia de contexto: a janela é um recurso escasso, não um depósito.

### Podando sem remover

1. Classifique a intenção da query. A lição faz isso com listas de palavras-chave por intenção: código, calendário, e-mail, pesquisa, dados.
2. Marque cada ferramenta com as categorias que ela atende.
3. Inclua ferramentas cujas categorias batem com as intenções, em ordem, até atingir um orçamento de tokens; o seletor da lição para em 2,000 tokens.
4. Uma pergunta de código nunca vê as ferramentas de calendário, e uma pergunta de agendamento nunca vê as ferramentas de sistema de arquivos.

### Verifique o custo de errar

Podar arrisca deixar de fora uma ferramenta que o classificador não previu. O exercício da lição mede o sucesso na tarefa com 5, 10, 20 e 50 ferramentas incluídas e compara as curvas; um score de prioridade por ferramenta, preenchido em ordem decrescente até gastar o orçamento, é o refinamento sobre incluir ou excluir de forma binária.

## Follow-ups

- **Level 3:** Por que o custo se repete? Expected: as definições ficam no contexto em toda chamada, então uma conversa de 50 turnos paga o bloco inteiro 50 vezes.
- **Level 3:** Como a lição escolhe quais ferramentas enviar? Expected: classificação de intenção por palavras-chave sobre a query, depois as ferramentas cujas categorias combinam, adicionadas até atingir um orçamento de 2,000 tokens.
- **Level 4:** O que a poda arrisca, e como você verifica? Expected: uma ferramenta necessária deixada de fora por uma query mal interpretada; meça sucesso na tarefa com 5, 10, 20 e 50 ferramentas incluídas e monitore os erros por intenção.
- **Level 4:** Como os 7,500 tokens se comparam com o resto do detalhamento da lição? Expected: o detalhamento soma 22,700 tokens, e o bloco de ferramentas em cerca de 8,000 é o maior item, à frente do histórico em 6,000 e texto recuperado em 4,000.

## Wrong answers

- "Tokens são baratos, envie todas as 50." É o maior bloco no detalhamento da lição e se repete em toda chamada; também desloca contexto que carrega sinal.
- "Encurte toda descrição para uma palavra." Aí o modelo não consegue diferenciar as ferramentas; pode por relevância e mantenha cada descrição precisa.
- "Remova as ferramentas raramente usadas do produto." O produto não precisa mudar; a lista de definições por chamada sim.

## Taught in

A lição [engenharia de contexto](../../../phases/11-llm-engineering/05-context-engineering/) traz o detalhamento de tokens, os números de poda de ferramentas e o seletor dinâmico de ferramentas.
