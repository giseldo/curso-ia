---
id: lost-in-the-middle-order
title: Onde cada parte do contexto vai e por quê
card: prompting-structured-output
kind: concept
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [context-engineering, lost-in-the-middle, token-budget, ordering]
minutes: 8
lessons: [phases/11-llm-engineering/05-context-engineering]
manuals: []
practice: []
cheatsheet: [context-engineering]
related: [prompting-structured-output/tool-budget-fifty-tools, prompting-structured-output/timestamp-kills-the-cache]
updated: 2026-11-03
---

Você monta um prompt a partir de uma mensagem de sistema, dez documentos recuperados, o histórico do chat até agora e a pergunta do usuário. Em qual ordem você os posiciona, e qual evidência decide isso?

## Short answer

Coloque o prompt de sistema e as instruções críticas primeiro, a pergunta atual e o contexto mais relevante por último, e o material de menor prioridade no meio. A evidência é o achado de "perdido no meio" (lost-in-the-middle): com um documento relevante entre 20, a acurácia foi de 85 a 90 por cento quando ele ficou no início ou no fim e caiu para 60 a 70 por cento no meio. Se um ponto-chave precisar ficar no meio, repita-o no final.

## Full answer

### O achado

Modelos prestam atenção melhor no início e no fim do contexto. O estudo colocou um documento relevante entre 20 irrelevantes e o moveu. Primeiro ou último, 85 a 90 por cento de acurácia. No meio, 60 a 70 por cento. A lição generaliza isso como uma queda de 10 a 20 por cento para informação posicionada entre 40 e 70 por cento do caminho ao longo do contexto.

### O orçamento

| Componente | Tamanho típico |
|---|---|
| Prompt de sistema | cerca de 500 tokens |
| Especificações de ferramentas | 2K a 8K tokens |
| Contexto recuperado | 2K a 10K tokens |
| Histórico de conversa | 2K a 20K tokens |
| Exemplos few-shot | 1K a 3K tokens |
| Query do usuário | 100 a 500 tokens |
| Reserva de geração | 2K a 8K tokens |

Todo token na janela desloca um token que poderia carregar mais sinal. Um prompt de 10K que é 90 por cento sinal supera um prompt de 100K que é 10 por cento sinal.

### Não inclua todos os dez documentos

Recuperação ruim é pior que nenhuma; ela enche a janela de ruído e confunde o modelo. Pontue cada documento contra a query e descarte os que ficarem abaixo de um limiar. Se você recuperou 10 chunks e 3 são relevantes, mantenha os 3.

### A reordenação

A função da lição ordena os documentos por score, envia os ranks ímpares para a frente em ordem e os ranks pares para trás em ordem inversa, para que os melhores fiquem nas duas pontas e os mais fracos no meio. Depois o histórico, comprimido em um resumo quando passa de um limiar, depois a pergunta por último, com 2,000 a 4,000 tokens reservados para a resposta.

## Follow-ups

- **Level 2:** Por que não enviar os dez docs recuperados de uma vez? Expected: recuperação ruim é pior que nenhuma; pontue cada um contra a query, descarte os abaixo de um limiar e fique com os 3 relevantes em vez de 10 medíocres.
- **Level 2:** O que você reserva no fim da janela, e quanto? Expected: o orçamento de geração, pelo menos de 2,000 a 4,000 tokens, ou o modelo não tem espaço para responder.
- **Level 3:** Como a reordenação da lição posiciona cinco documentos pontuados? Expected: ordenados por score, os ranks ímpares vão para a frente em ordem e os pares vão para trás em ordem inversa, para que os melhores fiquem nas duas pontas.
- **Level 3:** O mesmo prompt de sistema é enviado em todo turno. O que isso implica para o seu tamanho? Expected: cada palavra é paga em toda chamada, então mantenha-o enxuto; a lição cita um assistente de código com cerca de 6,000 tokens de prompt de sistema e especificações das ferramentas.

## Wrong answers

- "A janela é enorme, mais contexto é sempre melhor." Um prompt de 10K com 90 por cento de sinal vence um de 100K com 10 por cento de sinal; mais contexto é mais ruído para a atenção filtrar.
- "Coloque a pergunta primeiro para o modelo saber o que procurar." O fim do contexto também recebe atenção alta; a lição coloca a query atual por último e as instruções primeiro.
- "Ordem não importa, a atenção vê tudo." A queda medida no meio é de 10 a 20 por cento.

## Taught in

A lição [engenharia de contexto](../../../phases/11-llm-engineering/05-context-engineering/) traz os números do lost-in-the-middle, a tabela de orçamento e a função de reordenação.
