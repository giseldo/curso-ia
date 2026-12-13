---
id: gateway-latency-budget
title: Quais gateways cabem em um orçamento de cauda de 20 ms
card: cost-capacity
kind: estimate
level: 2
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [ai-gateway, latency-budget, ttft, p99]
minutes: 8
lessons: [phases/17-infrastructure-and-production/19-ai-gateways]
manuals: []
practice: []
cheatsheet: [llm-routing-gateways]
related: [cost-capacity/budget-circuit-breaker]
updated: 2026-11-03
---

Seu SLA é um P99 de time to first token abaixo de 320 ms. O modelo sozinho mede 300 ms no P99. Você está escolhendo um gateway para colocar na frente dele. Quais classes de gateway cabem no orçamento e o que você faz quando a que você quer não cabe?

## Short answer

O gateway tem no máximo 20 ms na cauda. Um gateway gerenciado na borda de 1 a 3 ms e um gateway de alto desempenho de 3 a 8 ms cabem, um proxy leve de 5 a 15 ms cabe com pouca margem e um gateway de plano de controle de 20 a 40 ms não cabe. Se você precisa dos recursos do mais lento, divida os papéis: mantenha o gateway rápido no caminho da requisição, rode os recursos pesados fora da banda ou recupere orçamento do modelo acelerando a entrega do primeiro token.

## Full answer

### O orçamento

A meta é 320 ms e o modelo consome 300 ms, então o gateway pode acrescentar 20 ms, e isso na cauda. Uma meta de P99 significa o próprio P99 do gateway, não sua mediana, e um gateway rápido quando ocioso pode ficar lento sob carga. A soma das duas caudas é apenas uma estimativa de triagem. Antes de firmar o SLA, meça o P99 de primeiro token ponta a ponta passando pelo gateway sob carga.

### As classes

| Classe | Overhead na lição | Cabe |
|---|---|---|
| gerenciado na borda, zero-ops | 1 a 3 ms | sim |
| alto desempenho, sobre um API gateway maduro | 3 a 8 ms | sim |
| proxy open source leve | 5 a 15 ms | com pouca margem |
| plano de controle com guardrails e auditoria | 20 a 40 ms | não |

A regra prática da lição combina: para um P99 abaixo de 100 ms, escolha a classe de borda ou a de alto desempenho. Para um P99 abaixo de 500 ms, qualquer classe serve.

### Quando você quer o lento

A classe de plano de controle traz redação de PII, detecção de jailbreak e trilhas de auditoria. Três formas de mantê-las dentro do orçamento:

1. Divida os papéis. Coloque o gateway rápido no caminho da requisição e rode observabilidade e auditoria fora do caminho. A lição observa que implantações em produção combinam uma ferramenta de observabilidade com um gateway de escala exatamente nessa divisão.
2. Mantenha inline apenas o que precisa ser inline. A redação precisa rodar antes de o provedor ver o prompt, então fica no caminho. Auditoria e tracing não precisam.
3. Compre orçamento de volta do modelo. Prefix caching reduz o tempo de primeiro token, e uma camada de modelo mais rápida também.

### A escala também decide

O proxy leve quebra por volta de 2000 requisições por segundo com consumo de 8 GB no benchmark publicado, e a lição o posiciona abaixo de 500 requisições por segundo. Se o tráfego for crescer além disso, a classe de alto desempenho é a única que atende tanto à latência quanto à escala.

## Follow-ups

- **Level 2:** Por que medir o gateway no P99 e não na mediana? Expected: o SLA é um P99, e a cauda do gateway se soma à cauda do modelo.
- **Level 3:** O valor do gateway lento é a redação de PII. Como mantê-la dentro do orçamento? Expected: mantenha a redação inline porque precisa rodar antes de o provedor ver o prompt, mova observabilidade e auditoria para fora do caminho e então meça se o overhead restante cabe.
- **Level 3:** O tráfego vai triplicar no próximo ano. Qual classe sobrevive? Expected: o proxy leve quebra por volta de 2000 requisições por segundo, então planeje a mudança para a classe de alto desempenho antes disso.

## Wrong answers

- "Todo gateway acrescenta alguns milissegundos, escolha pelos recursos." Os overheads da lição vão de 1 a 40 ms, e 40 ms é o dobro desse orçamento.
- "Coloque o gateway atrás do modelo, não na frente." O gateway roteia e faz fallback antes do modelo. Atrás do modelo ele não protege nada.
- "Some a mediana do gateway ao P99 do modelo." Duas caudas não se somam assim. Meça a própria cauda do gateway sob carga.

## Taught in

A [lição de AI gateways](../../../phases/17-infrastructure-and-production/19-ai-gateways/) traz o overhead de latência por classe de gateway e os tetos de escala.
