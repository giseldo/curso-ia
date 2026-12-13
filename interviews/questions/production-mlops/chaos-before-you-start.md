---
id: chaos-before-you-start
title: O que precisa existir antes do primeiro caos
card: production-mlops
kind: concept
level: 1
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [screen, system-design]
tags: [chaos-engineering, slo, runbooks, on-call]
minutes: 6
lessons: [phases/17-infrastructure-and-production/24-chaos-engineering-llm]
manuals: []
practice: []
cheatsheet: [sre-for-ai]
related: [production-mlops/budget-burn-pauses-chaos, production-mlops/rollback-without-redeploy]
updated: 2026-11-03
---

Uma equipe nova quer rodar seu primeiro experimento de caos no serviço de modelo na próxima semana. O que você verifica antes de concordar e o que dá errado quando uma peça falta?

## Short answer

Cinco itens precisam estar prontos: indicadores de nível de serviço com objetivos, observabilidade com traces, métricas e logs, rollback automatizado, runbooks estruturados e um responsável de plantão. Cada item permite medir o experimento, interrompê-lo ou reparar o dano. Quando um deles falta, o experimento não é um teste, é um incidente que você agendou.

## Full answer

### Os cinco pré-requisitos

1. **SLI e SLO.** Sem uma meta você não consegue dizer se o experimento prejudicou algo.
2. **Observabilidade.** Traces, métricas e logs em um painel. Você precisa ver o efeito enquanto ele acontece.
3. **Rollback automatizado.** O rollback por flag de política da lição de entrega progressiva. Um rollback que exige redeploy é lento demais para um experimento.
4. **Runbooks.** Seções estruturadas: sintoma, hipótese, verificar, agir. O plantão os lê sob pressão.
5. **Plantão.** Alguém que responde quando o experimento encontra um problema.

### Por onde começar

Comece derrubando um pod de réplica de decode sob tráfego estável e observe o roteamento e a recuperação. Se parecer seguro, avance para caos de rede. O teste inicial específico de modelo é fazer um provedor retornar erros de rate limit por alguns minutos, para ver o fallback entrar em ação. A maioria das equipes descobre aqui que o fallback nunca foi totalmente testado.

### A cadência

Experimentos pequenos semanais em staging ou em uma pequena fatia da produção. Game day mensal em um cenário com postmortem. Auditoria trimestral entre equipes com mapa de dependências.

## Follow-ups

- **Level 1:** Qual experimento vem primeiro e por quê? Expected: derrubar uma réplica de decode sob tráfego estável, porque testa roteamento e recuperação com um blast radius pequeno.
- **Level 2:** Cite uma falha que uma ferramenta genérica de caos de rede não reproduz para um serviço de modelo. Expected: uma tempestade de despejo de KV cache sob pico de carga, ou um prompt que trava o tokenizador.
- **Level 2:** Por que o rollback importa mais do que o painel durante um experimento? Expected: o painel mostra o dano e o rollback o interrompe. Sem o rollback, o dano continua até alguém corrigir manualmente.
- **Level 3:** A equipe quer rodar só em staging. Quando a produção é o lugar certo? Expected: quando staging não reproduz o formato do tráfego, o estado do cache ou o comportamento do provedor, e somente com as proteções de segurança ativas.

## Wrong answers

- "Pular os pré-requisitos e aprender fazendo." Sem SLO, rollback e responsável de plantão, o experimento é uma indisponibilidade que você causou de propósito.
- "Um painel já é observabilidade." Caos precisa de traces, métricas e logs com correlação por trace id, para diferenciar falhas do experimento de falhas naturais.
- "Rodar o maior experimento primeiro para achar o maior risco." Comece derrubando uma réplica e depois aumente o blast radius.

## Taught in

A [lição de engenharia do caos](../../../phases/17-infrastructure-and-production/24-chaos-engineering-llm/) lista os cinco pré-requisitos, os quatro planos e os primeiros experimentos.
