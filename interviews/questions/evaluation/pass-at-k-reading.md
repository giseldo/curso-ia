---
id: pass-at-k-reading
title: Pass at one de 0.6 e pass at five de 0.95
card: evaluation
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [ml-depth, design-review]
tags: [pass-at-k, agent-eval, verifier, variance]
minutes: 8
lessons: [phases/19-capstone-projects/27-eval-harness-fixture-tasks]
manuals: []
practice: []
cheatsheet: [eval-driven-agents, agent-benchmarks]
related: [evaluation/two-pass-at-k-formulas]
updated: 2026-11-03
---

Seu agente de código pontua um pass at one de 0.6 na suíte de fixtures e um pass at five de 0.95. Um gerente lê isso como um agente reprovado; outro lê como um agente aprovado. O que cada número diz a você e o que você coloca no relatório?

## Short answer

Pass at one diz que a primeira amostra resolve a tarefa em cerca de seis tarefas em dez. Pass at five diz que pelo menos uma de cinco amostras passa em quase toda tarefa, então a resposta certa geralmente está ao alcance e a lacuna está na seleção. Relate ambos, com as contagens brutas de aprovação por tarefa, porque pass at k isolado esconde um agente que acerta uma vez em vinte tentativas.

## Full answer

### O que o harness calcula

O harness roda cada tarefa de fixture k vezes. Cada amostra passa por um verificador determinístico: um arquivo é igual a um arquivo esperado, uma regex casa ou um comando shell sai com zero. A taxa de aprovação por tarefa p é aprovações sobre amostras. Pass at k é a chance de que k amostras contenham pelo menos uma aprovação. O harness também armazena as contagens brutas, para que um revisor veja a variância por trás da taxa.

### Lendo a diferença

Um pass at one baixo com um pass at five alto diz que o agente é estocástico, não incapaz. A solução é amostragem mais ranqueamento: gerar vários candidatos e deixar um verificador escolher. Nem sempre é mais treino. Sem um seletor em produção, o usuário recebe a primeira amostra, então pass at one é o número que ele sente.

### Por que os dois números ficam

Pass at k maquia uma falha real. Um agente que passa uma vez em vinte tentativas tem um pass at twenty respeitável e é inútil. O harness imprime ambos para que nenhum gerente leia o resultado isolado.

### O restante do relatório

O harness existe para barrar três falhas: uma aprovação não verificada, em que o agente declara sucesso e ninguém checa; uma regressão não detectada, em que uma mudança de prompt deixa a tarefa ruidosa 4 por cento melhor e a tarefa silenciosa 14 por cento pior; e drift por tarefa, em que segunda-feira rodou 100 tarefas e sexta-feira rodou 95 porque cinco foram renomeadas. Portanto, o relatório traz pass at one, pass at k, contagens por tarefa, latência média e no percentil 95, e custo médio, sobre a mesma lista fixa de tarefas em toda execução.

## Follow-ups

- **Level 2:** O que você precisa em produção para transformar um pass at five alto em um pass at one alto? Expected: um verificador que selecione a amostra aprovada, como testes que rodam; sem ele o usuário recebe a primeira amostra.
- **Level 2:** Por que o harness imprime contagens brutas de acertos ao lado da taxa? Expected: para mostrar a variância por tarefa e expor uma tarefa que passa uma vez em muitas tentativas.
- **Level 3:** A taxa de aprovação subiu de segunda para sexta enquanto cinco fixtures foram renomeadas. Isso é real? Expected: não; o conjunto de tarefas mudou, então as execuções não são comparáveis, e o harness precisa rodar toda fixture toda vez em ordem fixa.
- **Level 3:** Quais três modos de falha o harness existe para prevenir? Expected: aprovação não verificada, regressão não detectada entre tarefas e drift no conjunto de tarefas.

## Wrong answers

- "Pass at five é a pontuação real." Ele mede o teto com seleção; usuários recebem uma amostra a menos que você construa o seletor.
- "Um pass at one de 0.6 significa que o agente está quebrado." Significa que a primeira amostra falha em quatro tarefas de dez; o pass at five alto diz que a capacidade está lá e a lacuna é a seleção.
- "Confie no relato de sucesso do próprio agente." Sucesso auto-relatado é o primeiro modo de falha que o harness existe para eliminar; um verificador determinístico decide.

## Taught in

O [capstone de harness de avaliação com tarefas de fixture](../../../phases/19-capstone-projects/27-eval-harness-fixture-tasks/) define pass at one e pass at k e explica por que ambos são relatados.
