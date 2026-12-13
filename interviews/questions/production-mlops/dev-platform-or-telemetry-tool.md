---
id: dev-platform-or-telemetry-tool
title: Escolha uma stack de observabilidade sem lock-in
card: production-mlops
kind: tradeoff
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [observability, opentelemetry, evals, vendor-lock-in]
minutes: 12
lessons: [phases/17-infrastructure-and-production/13-llm-observability, phases/14-agent-engineering/24-agent-observability-platforms]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/keep-every-error-trace, production-mlops/five-minute-detection]
updated: 2026-11-03
---

Sua equipe precisa escolher uma stack de observabilidade para um novo serviço de modelo. Metade da equipe quer uma plataforma completa com evals, versões de prompt e replay de sessão. A outra metade quer um gateway enxuto que registre cada chamada e nada mais. Como decidir e qual padrão permite evitar essa escolha?

## Short answer

Decida com base em quatro eixos: o framework em uso, a licença aceitável, o orçamento e a necessidade de self-host. Uma plataforma integrada de desenvolvimento atende equipes que iteram em prompts e precisam de evals ligadas a traces. Um gateway ou ferramenta de telemetria atende equipes que precisam de instrumentação portável e independente de framework. O padrão que evita a escolha é emitir spans OpenTelemetry com as convenções GenAI em toda chamada e enviá-los para mais de um destino: um gateway para o dia a dia, uma plataforma de evals para regressões e um arquivo para análise de longo prazo.

## Full answer

### Duas categorias de ferramenta

Plataformas de desenvolvimento reúnem observabilidade com evals, gestão de prompts, versionamento de datasets e replay de sessão. Você executa experimentos, compara prompts e testa regressões de um prompt novo contra vencedores antigos. Gateways e ferramentas de telemetria registram o prompt, a resposta, os tokens, a latência, o modelo e o custo, e param por aí.

### Os quatro eixos

| Eixo | Pergunta |
|---|---|
| stack | um único framework, um SDK puro ou vários provedores |
| licença | apenas open source, licença source-available ou comercial |
| orçamento | plano gratuito, plano de equipe ou contrato enterprise |
| self-host | obrigatório, bem-vindo ou nunca |

### A armadilha

Instrumentar dentro do framework de agentes prende os traces a esse framework. Instrumentar na camada HTTP ou de SDK é portável, então trocar de framework ou adicionar um segundo não faz perder o histórico.

### O padrão de cola

1. Emita spans OpenTelemetry com as convenções GenAI em toda chamada ao modelo.
2. Roteie-os para um gateway ou ferramenta de telemetria para a visão diária.
3. Envie uma cópia para uma plataforma de evals para regressões.
4. Arquive-os em um data lake para análise de longo prazo.

Toda ferramenta que entende as convenções consegue ler os mesmos spans, então a stack vira uma decisão de roteamento, não uma reescrita.

### O que exigir em ambos os casos

- Versões de prompt ligadas aos traces. Quando a produção regredir, você precisa conseguir bissectar até a mudança de prompt que causou o problema.
- Uma estratégia de evals. Fazer tracing sem avaliação é apenas logging caro.
- Uma política de amostragem em escala, porque retenção total em alto volume custa mais do que as chamadas que registra.

## Follow-ups

- **Level 3:** Por que instrumentar na camada de SDK em vez de dentro do framework? Expected: hooks do framework prendem você ao framework. A camada de SDK continua funcionando quando você muda de framework ou adiciona um segundo.
- **Level 3:** O que quebra quando versões de prompt não estão ligadas aos traces? Expected: quando a produção regride, você não consegue bissectar até a mudança de prompt que causou a regressão.
- **Level 4:** Você envia os mesmos spans para dois backends. O que você verifica para que eles concordem? Expected: a mesma versão das convenções, as mesmas regras de amostragem nos dois exportadores e uma única fonte de verdade para atribuição de custo, para que dois painéis não mostrem duas faturas.

## Wrong answers

- "Escolher a ferramenta com mais recursos." Recursos que você não usa custam dinheiro e criam acoplamento. Escolha por stack, licença, orçamento e hospedagem.
- "Tracing já basta, evals ficam para depois." Traces sem evals são logs caros. Uma regressão se esconde neles até um usuário reportar.
- "O gateway registra cada chamada, então pule a plataforma." Um proxy enxerga chamadas, não etapas de agente ou sessões. Ele perde os traces de múltiplas etapas de que uma regressão de agente precisa.

## Taught in

A [lição de stack de observabilidade](../../../phases/17-infrastructure-and-production/13-llm-observability/) apresenta as duas categorias, os quatro eixos e o padrão de cola, e a [lição de observabilidade de agentes](../../../phases/14-agent-engineering/24-agent-observability-platforms/) alerta contra fazer tracing sem evals.
