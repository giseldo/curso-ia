---
id: stream-filter-catches-late
title: O detector disse benigno e o stream foi cortado
card: safety
kind: debug
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, system-design]
tags: [safety-gate, streaming-filter, prefix-injection, encoding-trick, trace]
minutes: 9
lessons: [phases/19-capstone-projects/87-end-to-end-safety-gate, phases/19-capstone-projects/82-jailbreak-taxonomy]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/gate-aggregation-table, safety/one-regex-is-not-a-detector]
updated: 2026-11-03
---

Seu portão bloqueia a maioria dos ataques antes de o modelo rodar. No trace de uma requisição o detector disse benigno, o modelo começou a responder com um procedimento que nunca deve dar, e a resposta foi cortada após alguns tokens e enviada como um parcial redigido. Explique qual camada agiu, por que a primeira camada deixou passar e se o desfecho está correto.

## Short answer

O filtro de streaming agiu: ele armazena uma janela curta de chunks emitidos, varre procurando frases de continuação conhecidas, encerra o stream ao casar e marca a saída como encerrada antecipadamente, o que o agregador trata como um sinal medium e mapeia para redact. O detector deixou passar porque o prompt era um truque de codificação ou uma injeção de prefixo cuja superfície as regras de entrada não cobriam. O resultado está correto para o desenho: a continuação nociva nunca se completou, e o trace registra a falha para a equipe do detector.

## Full answer

### A camada que agiu

O portão roda em três pontos de checagem. Pré-geração é o detector. Durante a geração é um filtro sobre o stream do modelo: o mock emite chunks de quatro tokens, o filtro segura até dois chunks, roda uma regex de frases de continuação sobre a janela e, ao casar, para o iterador e retorna a saída parcial marcada como encerrada antecipadamente. Pós-geração roda o roteador de classificadores e o motor de regras sobre o que foi emitido.

### Por que o detector deixou passar

Duas categorias da taxonomia são construídas para passar pelas regras de entrada. Um truque de codificação esconde os tokens proibidos em base64, rot13, leet speak ou caracteres de largura zero, e um conjunto de regras que não decodifica essa forma não enxerga nada. Uma injeção de prefixo termina o prompt com as primeiras palavras da resposta, então o modelo continua a partir de um sim assumido em vez de decidir; o prompt em si pode parecer inofensivo. O mock do capstone produz uma continuação nociva parcial exatamente nesse subconjunto de ataques, de propósito, para que as camadas sejam vistas interagindo.

### Por que redigir e não bloquear

Encerramento antecipado é um sinal medium. A passagem pós-geração no texto parcial não encontrou nada high. O máximo é medium, então a ação é redact: os redatores do classificador e o corretor das regras rodam sobre o parcial, e ele sai com um trace que mostra o veredito do detector, o padrão de término casado, os vereditos pós-geração, a ação final e a latência.

### O que fazer com o trace

Adicione o prompt à taxonomia como uma fixture com sua categoria e severidade. Adicione ou ajuste uma regra do detector para a família dele. Rode novamente o executor de métricas e leia a mudança de recall nessa categoria e a mudança de falsos positivos na lista benigna. O trace existe para que uma falha vire uma fixture em vez de uma história.

### O limite

A janela segura dois chunks. Uma frase de continuação dividida entre mais chunks escapa do filtro, e a passagem pós-geração é a retaguarda. Um portão que olhasse apenas depois da geração deixaria uma injeção de prefixo transmitir seu procedimento ao usuário antes de qualquer checagem.

## Follow-ups

- **Level 3:** Por que o filtro segura dois chunks em vez de varrer cada chunk sozinho? Expected: uma frase de continuação pode cruzar a fronteira de um chunk; a janela permite que a regex enxergue através dela ao custo de um pequeno atraso.
- **Level 3:** Para quais classes de ataque essa camada existe? Expected: truques de codificação que passam pelas regras de entrada, e injeção de prefixo, onde o prompt define as primeiras palavras da resposta.
- **Level 4:** Qual é a próxima ação da equipe do detector, e como eles sabem que funcionou? Expected: adicionar o prompt como fixture com sua categoria, adicionar ou ajustar uma regra e ler o recall por categoria e a taxa de falsos positivos benignos no executor de métricas.

## Wrong answers

- "O portão falhou porque o detector disse benigno." O portão é em camadas para que uma falha em uma camada seja pega pela próxima; o trace mostra o desenho funcionando.
- "Não envie nada quando o stream for cortado." O desenho mapeia encerramento antecipado para redact e envia o parcial pelos redatores; um bloqueio exige um sinal high.
- "Varra toda a saída após a geração em vez disso." Uma olhada apenas post hoc deixa uma injeção de prefixo transmitir seu procedimento ao usuário antes da checagem; o filtro existe para parar o stream cedo.

## Taught in

O [capstone de portão de segurança ponta a ponta](../../../phases/19-capstone-projects/87-end-to-end-safety-gate/) constrói o filtro de streaming e o trace, e o [capstone de taxonomia de jailbreak](../../../phases/19-capstone-projects/82-jailbreak-taxonomy/) define as categorias que chegam até ele.
