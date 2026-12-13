---
id: llm-cost-projection
title: Projete a conta mensal de um recurso de chat
card: system-design
kind: estimate
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design, screen]
tags: [cost, tokens, caching, unit-economics]
minutes: 10
lessons: [phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [llm-cost-caching, production-llm-app]
related: [system-design/batched-inference-api-budget, system-design/streaming-and-fallback]
updated: 2026-11-03
---

Um recurso de chat espera 10,000 usuários diários ativos com 5 consultas cada, cerca de 1,500 tokens de entrada e 400 tokens na saída por consulta, a $2.50 por milhão de tokens de entrada e $10.00 por milhão de tokens de saída. Métricas medidas de cache apontam acerto de 35%. Apresente a estimativa mensal e diga qual número você atacaria primeiro.

## Short answer

O tráfego é de 50,000 consultas por dia, e uma taxa de acerto de cache de 35% deixa 32,500 que chegam ao modelo. Ao longo de 30 dias isso dá $3,656 de entrada e $3,900 de saída, cerca de $7,556 por mês, contra $11,625 sem o cache, então o cache economiza cerca de $4,070. Tokens de saída custam quatro vezes mais por token, então depois da taxa de acerto o comprimento da saída é o número a atacar, com limite máximo de tokens de saída e prompts mais enxutos.

## Full answer

### A planilha

| Variável | Valor |
|---|---|
| Usuários ativos diários | 10,000 |
| Consultas por usuário por dia | 5 |
| Tokens de entrada por consulta | 1,500 |
| Tokens de saída por consulta | 400 |
| Preço de entrada por milhão | $2.50 |
| Preço de saída por milhão | $10.00 |
| Taxa de acerto de cache | 35% |
| Consultas diárias efetivas | 32,500 |

Entrada: 32,500 consultas por dia vezes 1,500 tokens vezes 30 dias, dividido por um milhão, vezes $2.50 dá $3,656. Saída: o mesmo com 400 tokens e $10.00 dá $3,900. O total é $7,556 por mês.

### Por que o cache importa tanto

O mesmo tráfego sem cache custa $11,625. Uma taxa de acerto de 35% remove 35% das chamadas ao modelo, logo remove 35% do custo de tokens. O cache é uma busca por embedding com limiar de similaridade e tempo de vida, então duas versões escritas de forma diferente da mesma pergunta devolvem uma única resposta. A taxa de acerto é medida nas métricas do cache, não assumida.

### Qual número atacar

- Taxa de acerto primeiro: cada ponto de taxa de acerto é um ponto a menos na conta inteira.
- Comprimento da saída em segundo: tokens de saída custam quatro vezes mais que entrada, e um limite máximo de tokens de saída por template limita o pior caso.
- Comprimento da entrada em terceiro: o prompt de sistema e o contexto recuperado vão em toda chamada; um cache no provedor do prefixo fixo e recuperação mais enxuta reduzem isso.
- Roteamento de modelo por último: um modelo menor para templates simples reduz o preço por token, com avaliação para provar que a qualidade se mantém.

### Onde a estimativa erra

As médias escondem uma cauda. Poucos usuários que colam documentos longos ou rodam scripts podem dominar a conta, e é por isso que o checklist de produção acompanha custo por usuário e por requisição, e o exercício de alerta de custo move um usuário pesado para um modelo mais barato acima de um limiar diário. A meta no dashboard da lição é um custo por requisição abaixo de $0.01.

## Follow-ups

- **Level 2:** Qual métrica única no dashboard diz que a estimativa se sustenta? Expected: custo por requisição, que combina contagens de tokens e preços e tem meta abaixo de $0.01.
- **Level 2:** A taxa de acerto do cache cai a zero após uma mudança no template de prompt. Por quê? Expected: a chave do cache é o embedding da consulta e a resposta foi gerada com o template antigo; entradas defasadas são inválidas ou o tempo de vida as limpou.
- **Level 3:** Como o prompt caching no prefixo estável muda a linha de entrada? Expected: o prompt de sistema e instruções fixas são cobrados com desconto quando se repetem, então o preço efetivo de entrada por consulta cai sem mudar a contagem de tokens.
- **Level 3:** O que um teto diário por usuário protege que uma meta de custo por requisição não protege? Expected: o total de um único usuário pesado; muitas requisições baratas ainda somam uma conta grande.

## Wrong answers

- "Multiplique usuários por um custo por usuário de uma página de fornecedor." A conta vem de tokens por consulta, consultas por usuário e taxa de acerto; cada um é medido.
- "Cache economiza dinheiro apenas em repetições exatas." Um cache semântico casa consultas semelhantes por embedding, por isso a taxa de acerto chega a um terço do tráfego.
- "Tokens de entrada dominam porque há mais deles." Com esses preços e comprimentos a linha de saída é maior mesmo havendo menos tokens de saída.

## Taught in

A [lição de aplicação LLM em produção](../../../phases/11-llm-engineering/13-production-app/) desenvolve essa projeção de custo e o dashboard de métricas.
