---
id: benchmark-jump-capability-or-leak
title: Oito pontos após um novo corpus de treino
card: evaluation
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [design-review, ml-depth]
tags: [contamination, benchmarks, model-diff, custom-eval]
minutes: 12
lessons: [phases/10-llms-from-scratch/10-evaluation, phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/benchmarks-stop-discriminating]
updated: 2026-11-03
---

Um modelo que você ajustou com fine-tuning saltou oito pontos em um benchmark público depois que você adicionou um novo corpus raspado da web à mistura de treino. A liderança quer anunciar o resultado. Desenhe a auditoria que diz se o salto é capacidade real ou vazamento, e diga o que você publicaria no lugar se for vazamento.

## Short answer

Audite contaminação antes que alguém anuncie qualquer coisa. Busque no novo corpus as perguntas do benchmark e suas paráfrases próximas e relate a parcela encontrada, depois rode o modelo novamente em uma eval customizada versionada que o corpus não possa conter e compare os casos de teste individuais com o modelo anterior. Se a sobreposição for relevante e a eval customizada não se mover, o salto é memorização, e você publica o resultado da eval customizada com a taxa de contaminação.

## Full answer

### Por que o salto é suspeito

Corpora de treino raspam a web e as perguntas de benchmark vivem na web. Ninguém precisa ter essa intenção. Um novo corpus raspado é o caminho mais provável para o teste entrar no treino, e um benchmark saturado recompensa a memorização com grandes saltos. A mesma lição lista ensinar para a prova e saturação como os outros dois mecanismos que movem uma pontuação sem mover a capacidade.

### A auditoria

1. **Busca de contaminação.** Verifique qual parcela das perguntas da eval, ou paráfrases próximas delas, aparece no novo corpus. Relate correspondências exatas e aproximadas separadamente junto com o método.
2. **Diff entre modelos.** Compare as duas versões do modelo caso a caso: quais itens melhoraram, quais regrediram e quais ficaram iguais. Se as melhorias se concentrarem nos itens que a busca encontrou, o diff aponta o vazamento.
3. **Eval customizada.** Rode ambos os modelos na sua própria suíte versionada de pelo menos 200 casos com casos extremos, mantida separada de qualquer exemplo de treino e de prompt. Um ganho real aparece ali com um intervalo; um vazamento não.
4. **Verificação de separação.** Confirme que nenhum caso da eval se sobrepõe aos exemplos de prompt ou aos dados de fine-tuning, porque um caso de teste que também foi exemplo de treino mede memorização.

### O que publicar

Os números da eval customizada com intervalos, a parcela de contaminação e o método, e a pontuação do benchmark com essa ressalva anexada. Nunca um número de benchmark isolado. E adicione a etapa de deduplicação ao pipeline de treino para que o próximo corpus seja verificado contra todos os conjuntos de eval antes do início do treino.

## Follow-ups

- **Level 3:** A busca acha ocorrências idênticas em uma parcela pequena e paráfrases em mais casos. Quais contam? Expected: ambos; paráfrases também vazam a resposta, então relate correspondências exatas e aproximadas separadamente com o método.
- **Level 3:** A eval customizada também subiu. O salto é real? Expected: mais provável, se a suíte for versionada, separada dos dados de treino e grande o suficiente para que a alta exceda seu intervalo.
- **Level 4:** Como evitar essa dúvida na próxima vez? Expected: faça a deduplicação dos corpora de treino contra todos os conjuntos de eval antes do treino, mantenha dados de eval fora dos prompts e dos dados de fine-tuning, e registre a verificação no relatório de treino.

## Wrong answers

- "Não incluímos o benchmark de propósito, então está limpo." A raspagem em escala web inclui sem intenção; a lição chama isso de caminho normal para a contaminação.
- "Oito pontos é grande demais para ser ruído." Ruído não é a alternativa; memorização é, e ela produz saltos grandes.
- "Anuncie o benchmark e adicione a ressalva depois." Publique a eval customizada com intervalos e a parcela de contaminação; um número de benchmark isolado é uma afirmação que você não consegue defender.

## Taught in

A [lição de avaliação](../../../phases/10-llms-from-scratch/10-evaluation/) explica contaminação e define os exercícios de detecção de contaminação e diff entre modelos, e a [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) alerta contra testar em exemplos de treino.
