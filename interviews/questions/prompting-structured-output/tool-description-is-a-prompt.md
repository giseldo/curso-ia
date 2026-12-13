---
id: tool-description-is-a-prompt
title: Descrições de ferramentas decidem qual delas é chamada
card: prompting-structured-output
kind: concept
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-depth]
tags: [function-calling, tool-schema, tool-choice, error-handling]
minutes: 7
lessons: [phases/11-llm-engineering/09-function-calling]
manuals: []
practice: [tool-call-parser]
cheatsheet: [tool-calling]
related: [prompting-structured-output/structured-output-vs-function-call, prompting-structured-output/tool-call-security-rules]
updated: 2026-11-03
---

Um agente tem oito ferramentas e continua chamando a errada. As descrições das ferramentas têm uma ou duas palavras cada, como "obtém clima". O que a descrição faz, e como você reescreve uma?

## Short answer

O modelo lê a descrição para decidir quando e como chamar a ferramenta, então a descrição é um prompt para seleção de ferramenta. Reescreva-a como uma frase completa que diz o que a ferramenta faz e o que retorna, por exemplo que ela obtém o clima atual para uma cidade e retorna a temperatura em Celsius e as condições, e descreva cada parâmetro com um valor de exemplo e um enum quando o conjunto for fechado. Depois valide os argumentos contra o schema antes que qualquer coisa execute.

## Full answer

### O que o modelo vê

Uma definição de ferramenta é um contrato JSON Schema: um nome, uma descrição e os parâmetros com seus tipos, suas próprias descrições e a lista de obrigatórios. O modelo nunca vê seu código. Ele escolhe uma ferramenta e preenche os argumentos apenas com base nesse texto, então uma descrição vaga produz seleção pior que uma precisa, e um parâmetro com um exemplo como um nome de cidade é preenchido de forma mais confiável do que uma string vazia.

### Além da descrição

- **Escolha de ferramenta (tool choice).** Auto deixa o modelo decidir. Required força pelo menos uma chamada, o que impede o modelo de chutar quando você sabe que uma consulta é necessária. Uma ferramenta nomeada força aquela específica, para roteamento quando a lógica a montante já sabe.
- **Chamadas paralelas.** Duas cidades em uma pergunta podem voltar como duas chamadas em um turno; execute ambas e retorne ambos os resultados.
- **Erros estruturados.** Retorne falhas como resultados com uma mensagem, um código e sugestões, como cidade não encontrada e os nomes mais próximos. Modelos se autocorrigem a partir de erros estruturados e não a partir de erros vazios ou genéricos.
- **Um orçamento de chamadas.** Defina um máximo de 10 a 20 chamadas por conversa para que um laço não saia do controle.

### Meça

Escreva um conjunto de queries com a ferramenta esperada para cada uma; o exercício da lição usa 30. Rode a seleção e reporte a fatia que escolheu a ferramenta certa, e liste os pares que se confundem.

## Follow-ups

- **Level 2:** Onde mais uma descrição ajuda além da própria ferramenta? Expected: em cada parâmetro, com um valor de exemplo e um enum quando o conjunto é fechado, para que os argumentos saiam certos.
- **Level 2:** O modelo ainda chuta em vez de chamar uma ferramenta quando deveria. Qual configuração muda isso? Expected: escolha de ferramenta definida como required, ou para uma ferramenta nomeada quando a lógica a montante já sabe qual é.
- **Level 3:** Como você comprova que a reescrita funcionou? Expected: um conjunto de queries de teste com nomes de ferramentas esperados, 30 na lição, a fatia que seleciona a ferramenta certa e os pares confundidos listados.
- **Level 3:** Uma ferramenta falha. O que ela deve retornar para o modelo se recuperar? Expected: um erro estruturado com uma mensagem, um código e sugestões, não uma exceção ou uma resposta vazia.

## Wrong answers

- "O modelo infere o propósito pelo nome da função." Ele lê a descrição; uma vaga produz seleção pior do que uma frase completa.
- "Descreva cada ferramenta em um parágrafo por segurança." Definições viajam em toda requisição; uma frase precisa mais descrições de parâmetros é o alvo.
- "Deixe o modelo chamar qualquer função pelo nome." A regra da lição é uma allowlist das ferramentas que você define, nunca uma ferramenta genérica de executar por nome.

## Taught in

A lição [chamadas de função](../../../phases/11-llm-engineering/09-function-calling/) traz o contrato de definição de ferramenta, os modos de escolha de ferramenta, erros estruturados e o exercício de acurácia de seleção.
