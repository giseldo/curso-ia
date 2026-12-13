---
id: structured-output-vs-function-call
title: Dados tipados ou uma ação, e por que isso importa
card: prompting-structured-output
kind: tradeoff
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, system-design]
tags: [structured-outputs, function-calling, tool-use, json-schema]
minutes: 7
lessons: [phases/11-llm-engineering/09-function-calling, phases/11-llm-engineering/03-structured-outputs]
manuals: []
practice: []
cheatsheet: [structured-outputs, tool-calling]
related: [prompting-structured-output/tool-description-is-a-prompt, prompting-structured-output/json-mode-is-not-a-schema]
updated: 2026-11-03
---

Você precisa de duas coisas do mesmo modelo: um resumo tipado de um chamado de suporte, e a capacidade de consultar a conta do cliente durante a conversa. Um colega quer construir ambos como ferramentas. Qual mecanismo serve para cada um, e por que essa separação importa?

## Short answer

O resumo do chamado é saída estruturada: o dado tipado é o produto final, então use o modo de schema e valide-o. A consulta à conta é uma chamada de função (function call): o modelo declara a intenção de agir, seu código executa e devolve o resultado, então a saída é um passo intermediário. Os dois compartilham a engrenagem do JSON Schema, mas diferem no que acontece depois, e misturá-los esconde quais saídas são dados e quais são ações que seu código executa.

## Full answer

### Dois usos de um mesmo mecanismo

| | Saída estruturada | Chamada de função |
|---|---|---|
| O que o modelo emite | um registro que bate com um schema | um nome de função e argumentos tipados |
| O que acontece depois | seu código valida e armazena | seu código executa e retorna o resultado ao modelo |
| A saída é | o produto final | um passo intermediário |
| Serve para | extração, classificação, resumos tipados | consultas, escritas, qualquer coisa que toca outro sistema |

A lição de chamadas de função estabelece a regra: use saídas estruturadas quando quiser dados, use chamadas de função quando quiser que o modelo interaja com um sistema externo. O modelo nunca executa nada; ele apenas decide o que chamar e com quais argumentos.

### Quando usar ferramenta é o jeito certo de obter dados

A lição de saídas estruturadas traz a exceção. Quando o modelo precisa escolher entre vários schemas com base na entrada, por exemplo 10 schemas de extração, o uso de ferramentas entrega a seleção e a estrutura em um único passo. Um provedor também entrega seu modo de schema por meio de uso de ferramentas, com o schema na entrada da ferramenta. Nesse caso nomeie a ferramenta pelo dado que ela retorna, nunca a execute e roteie seus argumentos direto para o validador.

### Por que a distinção importa no código

Um registro recebe validação de schema e uma checagem semântica. Uma ação recebe validação de argumentos, uma allowlist, sanitização de resultado e um orçamento de chamadas antes de qualquer execução, porque o modelo escolheu o que executar. Se o resumo e a consulta vivem no mesmo registro de ferramentas, as regras de segurança para ações ou cobrem dados sem necessidade, ou deixam escapar uma ação que deveriam cobrir.

## Follow-ups

- **Level 2:** Quando o uso de ferramentas serve para obter dados estruturados? Expected: quando o modelo precisa escolher um de vários schemas a partir da entrada; o exemplo da lição são 10 schemas de extração, em que o uso de ferramentas entrega a seleção e a estrutura juntos.
- **Level 2:** No caso da consulta, quem executa a função? Expected: o seu código; o modelo emite o nome e os argumentos, e o resultado volta como mensagem.
- **Level 3:** O que muda na validação entre os dois? Expected: dados recebem validação de schema e uma checagem semântica; uma ação recebe validação de argumentos, uma allowlist e um orçamento de chamadas antes de rodar.
- **Level 3:** Um provedor oferece saída em schema apenas via uso de ferramentas. Como você mantém a distinção? Expected: nomeie a ferramenta pelo dado que retorna, nunca a execute, envie seus argumentos ao validador como registro final e mantenha ações reais em um registro separado.

## Wrong answers

- "São a mesma coisa com nomes diferentes." Eles compartilham a engrenagem de schema; um produz os dados finais, o outro solicita uma ação que seu código executa.
- "Use chamadas de função para tudo, é mais flexível." Toda ferramenta é uma superfície executável com regras de segurança; extração de dados não precisa de uma.
- "O modelo roda a consulta ele mesmo." O modelo nunca executa nada; ele emite uma chamada e seu código é o executor.

## Taught in

A lição [chamadas de função](../../../phases/11-llm-engineering/09-function-calling/) separa dados de ação e traz o laço de cinco passos, e a lição [saídas estruturadas](../../../phases/11-llm-engineering/03-structured-outputs/) cobre o uso de ferramentas como forma de escolher entre schemas.
