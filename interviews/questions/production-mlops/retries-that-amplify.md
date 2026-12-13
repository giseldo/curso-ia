---
id: retries-that-amplify
title: O provedor ficou lento e o seu serviço caiu
card: production-mlops
kind: debug
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer, applied-ai-engineer]
rounds: [debugging, system-design]
tags: [retries, backoff, fallback, rate-limits]
minutes: 12
lessons: [phases/11-llm-engineering/13-production-app, phases/17-infrastructure-and-production/24-chaos-engineering-llm]
manuals: []
practice: []
cheatsheet: [production-llm-app, sre-for-ai]
related: [production-mlops/budget-burn-pauses-chaos, production-mlops/checks-in-order-of-cost]
updated: 2026-11-03
---

Durante uma lentidão do provedor, ele começou a retornar erros de rate limit. Em minutos, o seu próprio serviço ficou sem memória e caiu, embora o tráfego de entrada não tenha mudado. Reconstrua o que aconteceu e corrija a política de retry.

## Short answer

O gateway tentou novamente toda chamada limitada por taxa, e cada retry em espera manteve sua conexão, seus buffers e o estado da requisição em memória. Os retries multiplicaram a concorrência em voo várias vezes acima do tráfego real, e a memória foi junto. Corrija a política com backoff exponencial e jitter, um número pequeno e fixo de tentativas, um teto para requisições em voo e uma cadeia de fallback que chaveia em vez de esperar.

## Full answer

### A cadeia de eventos

1. O provedor retorna 429 para uma fatia das chamadas.
2. O gateway faz retry de cada uma. Cada tentativa segura uma conexão, um buffer e o estado da requisição enquanto espera.
3. As requisições em voo viram o tráfego multiplicado pelas tentativas. A lição de caos chama isso de concorrência amplificada por retry.
4. A memória acompanha a contagem em voo, e o serviço que estava saudável há um minuto fica sem memória.

### A política de retry no projeto de app em produção

Backoff exponencial com jitter: aguarde cerca de 1 segundo, depois 2, depois 4, com uma dispersão aleatória adicionada a cada espera, e desista após 3 tentativas com uma resposta de fallback. A tabela da lição separa os casos:

| Falha | Retry | Fallback |
|---|---|---|
| 429, rate limit | sim, com backoff | enfileire a requisição e avise o usuário que está em andamento |
| 500, erro de servidor | sim, 3 tentativas | troque para o modelo de fallback |
| timeout acima de 30 segundos | sim, 1 tentativa | prompt mais curto ou modelo menor |

O jitter importa tanto quanto o backoff. Sem ele, todo cliente tenta de novo no mesmo instante e o provedor recebe uma onda a cada ciclo.

### Limite a concorrência, não só as tentativas

Tentativas limitam os retries de uma requisição. Nada limita quantas requisições esperam ao mesmo tempo. Adicione um teto de requisições em voo no gateway e um orçamento de retry como fatia do tráfego. Quando o teto for atingido, falhe rápido para a fila ou para o fallback em vez de segurar memória.

### A cadeia de fallback

Modelo primário, depois modelo secundário, depois resposta em cache e então uma mensagem curta de indisponibilidade. Cada degrau troca qualidade por disponibilidade, e o usuário sempre recebe algo.

### Teste antes da próxima lentidão

O experimento inicial específico de modelo da lição de caos injeta um rate limit de provedor por alguns minutos e observa o fallback. A maioria das equipes descobre ali que o fallback nunca havia sido exercitado por completo.

## Follow-ups

- **Level 3:** Por que o backoff sozinho não contém o crescimento de memória? Expected: o backoff espalha os retries no tempo, e cada retry em espera ainda segura seu estado. A correção exige um limite de requisições em voo.
- **Level 3:** O que uma fila faz que o retry não faz? Expected: ela guarda a requisição sem conexão ou worker e entrega ao usuário uma mensagem de progresso em vez de timeout.
- **Level 4:** O modelo de fallback é mais barato e mais fraco. Quem decide que ele é aceitável e como você acompanha? Expected: o product owner define os caminhos que podem degradar. Registre a taxa de fallback por caminho e alerte quando permanecer alta.

## Wrong answers

- "Tentar mais rápido para a fila esvaziar antes de acabar a memória." Retries mais rápidos aumentam a taxa de requisições contra um provedor que já está limitando você.
- "Aumentar o máximo de retries para o usuário nunca ver erro." Cada tentativa segura memória. Mais tentativas multiplicam o estado em voo.
- "O provedor causou a queda, não há nada para corrigir aqui." O provedor causou os erros. A política de retry os transformou em queda.

## Taught in

A [lição da aplicação de produção](../../../phases/11-llm-engineering/13-production-app/) traz o backoff, os limites de retry e a cadeia de fallback, e a [lição de engenharia do caos](../../../phases/17-infrastructure-and-production/24-chaos-engineering-llm/) aponta a tempestade de retries como a falha a testar.
