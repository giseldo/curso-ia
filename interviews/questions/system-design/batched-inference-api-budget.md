---
id: batched-inference-api-budget
title: Projete uma API de chat para dez mil usuários diários
card: system-design
kind: design
level: 3
roles: [applied-ai-engineer, inference-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [llm-api, gateway, semantic-cache, observability, capacity]
minutes: 25
lessons: [phases/11-llm-engineering/13-production-app, phases/10-llms-from-scratch/13-building-complete-llm-pipeline]
manuals: []
practice: []
cheatsheet: [production-llm-app, llm-cost-caching]
related: [system-design/llm-cost-projection, system-design/streaming-and-fallback, system-design/demo-to-product-signals]
updated: 2026-11-03
---

Projete o serviço por trás de um produto de chat com 10,000 usuários ativos diários que enviam cerca de 5 consultas cada, com aproximadamente 1,500 tokens de entrada e 400 tokens de saída por consulta. Os usuários precisam ver a resposta começar rápido, a cauda deve ficar limitada e o produto tem uma meta de custo unitário. Descreva o caminho da requisição, os componentes, os orçamentos de cada um e como você escalaria.

## Short answer

A requisição entra por um gateway que autentica e aplica rate limit por usuário, passa por guardrails de entrada, é comparada a um cache semântico e, em caso de miss, vai para o modelo com streaming, passando depois por guardrails de saída, um logger de avaliação e um rastreador de custos. Os orçamentos são mediana abaixo de 2s, p99 abaixo de 10s, taxa de acerto de cache acima de 30%, taxa de bloqueio de guardrails abaixo de 5% e custo por requisição abaixo de $0.01. Com 50,000 consultas por dia isso roda em alguns servidores assíncronos atrás de um load balancer; os servidores são limitados por I/O, então um único processo assíncrono sustenta cem ou mais requisições simultâneas e escalar significa mais servidores, não mais núcleos.

## Full answer

### O caminho

Gateway para autenticação, rate limits de 10-50 requisições por minuto por usuário e CORS; guardrails de entrada para padrões de injeção e dados pessoais; um roteador de prompts que escolhe template e versão; um cache semântico indexado pelo embedding da consulta com limiar de similaridade e tempo de vida; a chamada ao modelo com streaming e cadeia de fallback; guardrails de saída; um logger de avaliação; um rastreador de custos; uma resposta server-sent events. Sete componentes, cada um uma peça conhecida; a engenharia está na conexão e nos orçamentos.

### Orçamentos

| Métrica | Meta | Por quê |
|---|---|---|
| Latência mediana | Abaixo de 2s | A experiência típica |
| Latência p99 | Abaixo de 10s | A cauda gera churn |
| Taxa de acerto de cache | Acima de 30% | Economia direta de custo |
| Taxa de bloqueio de guardrail | Abaixo de 5% | Acima disso significa falsos positivos |
| Custo por requisição | Abaixo de $0.01 | Economia unitária |

O streaming coloca o primeiro token dentro do orçamento da mediana mesmo quando a resposta inteira leva segundos. Limites máximos de tokens na entrada e na saída limitam tanto o custo quanto a cauda. Toda chamada externa tem timeout.

### Carga e capacidade

O tráfego é de 50,000 consultas por dia e, com a taxa de acerto de cache medida, cerca de 32,500 chegam ao modelo. O pico importa mais que a média; dimensione para o minuto mais movimentado. Os servidores esperam por I/O de rede, então um processo assíncrono atende 100+ requisições simultâneas e uma máquina com quatro workers atende 400+. A tabela de escala da lição coloca essa faixa em alguns servidores assíncronos com um cache e uma fila, por cerca de $500 por mês de infraestrutura, com a conta do modelo por cima. Pool de conexões para o provedor evita um novo handshake TLS por requisição, que custa 100-200ms. Trabalho não interativo, como sumarização, vai para uma fila com workers e um id de job que o cliente consulta.

### Observabilidade

Toda requisição grava uma linha de log estruturada com id da requisição, usuário, template e versão, modelo, contagem de tokens de entrada e saída, latência, resultado do cache, resultados dos guardrails e custo. Traces entre os componentes mostram onde o tempo foi gasto. Os cinco números da tabela ficam em um único dashboard.

### Se o modelo for self-hosted

O estágio de serving da lição de pipeline adiciona continuous batching, speculative decoding e despejo de KV cache, com pesos quantizados para serving e o gate de avaliação reexecutado no modelo quantizado. O mesmo gateway, cache e guardrails ficam na frente dele.

### Antes do lançamento

O checklist de implantação tem quinze itens; os que as pessoas costumam pular são rate limits por usuário, limites máximos de tokens, um endpoint de saúde que reporta o status das dependências, timeouts em toda chamada externa e um teste de carga com 100 usuários simultâneos.

## Follow-ups

- **Level 3:** Um usuário cola um documento muito maior que a janela de contexto. Onde isso é barrado? Expected: no limite máximo de tokens de entrada antes da chamada ao modelo, com erro claro, e não no provedor.
- **Level 3:** Por que o custo por usuário importa quando o custo por requisição já está abaixo da meta? Expected: poucos usuários pesados dominam a conta; o rastreamento por usuário e um teto diário os movem para um modelo mais barato ou os interrompem.
- **Level 4:** O provedor sofre uma queda regional durante o pico diário. Percorra o caminho da requisição. Expected: backoff e retentativas no primário, queda pela cadeia para um segundo modelo, depois respostas em cache para consultas repetidas, depois mensagem de indisponível; o rastreador de custos mostra o preço do fallback e o dashboard mostra a etapa que respondeu.
- **Level 4:** Como você prova que o serviço cumpre seus orçamentos antes do primeiro usuário? Expected: um teste de carga com 100 usuários simultâneos contra a stack de staging com as métricas do dashboard como critério de aprovação, além de uma execução shadow dos prompts em tráfego registrado.

## Wrong answers

- "Escale os servidores de modelo primeiro." O serviço é limitado por I/O nesse tráfego; gateway, cache e servidores assíncronos são o design, e o modelo é uma dependência.
- "Pule o cache; o modelo é o produto." Um terço do tráfego se repete, e o cache é a maior economia isolada na conta.
- "O p99 é problema do fornecedor." Timeouts, máximo de tokens, streaming e a cadeia de fallback são o que limita a cauda do seu lado.

## Taught in

A [lição de aplicação LLM em produção](../../../phases/11-llm-engineering/13-production-app/) traz a arquitetura, os orçamentos, a tabela de escala e o checklist, e a [lição de pipeline completo de LLM](../../../phases/10-llms-from-scratch/13-building-complete-llm-pipeline/) descreve o estágio de serving por trás de um modelo self-hosted.
