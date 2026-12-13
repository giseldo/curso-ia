---
id: design-doc-blocking-review
title: Revise um design doc de ML e aponte os bloqueadores
card: system-design
kind: design
level: 4
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [design-review, design-document, blocking-items, serving-fit]
minutes: 20
lessons: [phases/02-ml-fundamentals/19-ml-system-design]
manuals: []
practice: []
cheatsheet: [ml-system-design]
related: [system-design/when-not-ml, system-design/ab-test-prompt-rollout, system-design/churn-model-system]
updated: 2026-11-03
---

Você é o revisor de design documents de ML antes de qualquer treino começar. Um time entrega um documento para verificação de fraude em pagamentos que propõe pontuação em batch, onde um job leva uma hora, com limite de defasagem de três minutos, reporta uma AUC offline, lista um baseline de classe majoritária e não tem seção de rollout. Conduza sua revisão: as seções esperadas, quais lacunas bloqueiam, como você pontua e o que diz ao time.

## Short answer

O documento precisa de nove seções, e seis itens bloqueiam uma revisão porque cada um torna o sistema inseguro ou inútil: a decisão que usa a predição, uma métrica de negócio, um baseline heurístico ou do sistema atual, confirmação de que toda feature existe no momento da predição, um estágio shadow ou canary com rollback e uma ação padrão para cada falha. Este documento falha em pelo menos três deles: o único baseline é trivial, não há rollout nem rollback, e a escolha de serving falha na análise de encaixe porque batch não atende a um limite de três minutos quando um job leva uma hora. Devolvo com a lista de bloqueios primeiro e peço precisão no limiar de decisão em vez de AUC.

## Full answer

### As nove seções

| Seção | Pergunta que responde | Item bloqueador |
|---|---|---|
| Problema | O que é predito, qual decisão usa, por que regras não bastam | A decisão |
| Métricas | Métricas offline, online, de negócio e guardrails | A métrica de negócio |
| Baselines | Baselines trivial, heurístico e do sistema atual | Um baseline heurístico ou atual |
| Dados | Fonte do rótulo, atraso, disponibilidade de features na predição | Sem vazamento |
| Orçamentos e serving | Latência, QPS de pico, custo, defasagem e o modo que cabe | Nenhum |
| Rollout | Shadow, canary, A/B e o rollback | Shadow ou canary mais rollback |
| Ciclos de feedback | Como as decisões do modelo alteram dados futuros de treino | Nenhum |
| Modos de falha | A ação padrão para cada falha | Um padrão para cada falha |
| Monitoramento | O que é acompanhado após o lançamento | Nenhum |

### Pontuação

Cada item do checklist tem um peso, uma flag de bloqueio e uma verificação. Itens bloqueadores pesam 2. A pontuação é a soma dos pesos aprovados sobre o total, e o veredito fica pronto para revisão apenas quando a pontuação atinge 0.85 e nenhum item bloqueador falha. Um documento pode pontuar alto nos itens não bloqueadores e ainda assim ser devolvido por um bloqueador; esse é o propósito da flag.

### A análise de encaixe no serving

Essa verificação reutiliza o modelo de custo. Ela lê os números de carga do documento, precifica o modo escolhido e reprova quando esse modo perde o limite de defasagem, o orçamento de latência ou o orçamento de custo diário. Um job batch que leva uma hora não atende a um limite de três minutos a nenhum preço, então um documento que diz batch com esse limite falha na verificação. Para uma decisão de pagamento feita no momento da requisição o ajuste é online, e o documento precisa declarar o QPS de pico e o orçamento de p99 que o dimensionam.

### O que eu digo ao time

1. Bloqueadores primeiro: nomeiem a ação que cada pontuação dispara; adicionem a regra que o time de fraude usa hoje como baseline heurístico e definam o ganho mínimo; adicionem estágios shadow e canary com rollback por configuração; escrevam um padrão para timeout, feature ausente, cartão novo e mudança brusca de pontuação.
2. Depois a seção de serving: mudem para online, deem os orçamentos e precifiquem.
3. Depois a métrica: AUC faz média de limiares que ninguém usa; reportem precisão e recall nos limiares de aprovação, revisão e bloqueio, e nomeiem a métrica de negócio e os guardrails.
4. Por último o ciclo de feedback e o monitoramento, que não bloqueiam, mas vão decidir o segundo trimestre.

### Por que a revisão acontece antes do treino

Toda falha na história de churn no início da lição de design aconteceu antes do treino: nenhuma decisão, cadência defasada, feature vazada, nenhuma comparação com a regra existente. Um documento de uma página pergunta sobre cada ponto, e a revisão custa um dia onde as falhas custam um trimestre.

## Follow-ups

- **Level 3:** O time diz que o baseline majoritário basta porque pontua zero em F1. Por que esse é o baseline errado? Expected: é o trivial e geralmente fraco; a heurística ou o sistema atual é o competidor real contra o qual o ganho é medido.
- **Level 4:** Por que a checagem de aderência de serving pertence à revisão de documento e não ao teste de carga? Expected: é aritmética sobre orçamentos declarados e preços, então pega um design inviável antes que exista uma linha de código de serving.
- **Level 4:** O documento propõe um modo de serving híbrido. O que o verificador faz e o que você faz? Expected: o modelo de custo da lição não tem plano híbrido, então a verificação falha até que um plano híbrido seja adicionado; peça ao time para precificar as partes batch e online e adicionar o plano.
- **Level 4:** Qual seção não bloqueadora você ainda se recusaria a pular em um sistema de fraude? Expected: ciclos de feedback, porque pagamentos bloqueados nunca recebem rótulo e o modelo deriva para as próprias decisões sem uma amostra limpa.

## Wrong answers

- "Uma métrica offline forte compensa a falta de rollout." Um modelo sem estágio shadow e sem rollback chega aos usuários sem caminho de volta; por isso rollout bloqueia.
- "Pontue o documento e aprove se o total for alto o bastante." Um bloqueador reprovado reprova a revisão independentemente do total.
- "Modo de serving é detalhe de implementação para depois." A análise de encaixe mostra que batch não atende ao limite de jeito nenhum, o que muda a arquitetura e o custo.

## Taught in

A [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) define o design document, seus seis itens bloqueadores, o limiar de pontuação e a verificação de adequação de serving.
