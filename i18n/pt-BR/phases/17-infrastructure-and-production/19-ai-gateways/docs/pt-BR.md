# AI Gateways — LiteLLM, Portkey, Kong AI Gateway, Bifrost

> Um gateway fica entre suas aplicações e os provedores de modelos. Os recursos centrais são roteamento de provedores, fallback, retentativas (*retries*), limitação de taxa (*rate limiting*), referências a segredos, observabilidade e guardrails. Divisão do mercado em 2026: **LiteLLM** é OSS MIT com 100+ provedores, compatível com OpenAI, mas degrada por volta de ~2000 RPS (8 GB de memória, falhas em cascata em benchmarks publicados); melhor para Python, <500 RPS, dev/prototipagem. **Portkey** é posicionado como plano de controle (guardrails, remoção de PII, detecção de jailbreak, trilhas de auditoria), tornou-se open-source Apache 2.0 em março de 2026, 20-40 ms de overhead de latência, plano de produção de $49/mês. **Kong AI Gateway** construído sobre o Kong Gateway — benchmark próprio da Kong nos mesmos 12 CPUs: 228% mais rápido que Portkey, 859% mais rápido que LiteLLM; preço de $100/modelo/mês (máximo de 5 no plano Plus); encaixe corporativo se você já usa Kong. **Bifrost** (Maxim AI) — retentativas automáticas com backoff configurável, fallback para Anthropic em 429 da OpenAI. **Cloudflare / Vercel AI Gateways** — gerenciados, zero-ops, retentativa básica. A residência de dados impulsiona a decisão de auto-hospedagem; Portkey e Kong ficam no meio com OSS + opção gerenciada.

**Tipo:** Learn
**Linguagens:** Python (stdlib, simulador didático de roteamento de gateway)
**Pré-requisitos:** Phase 17 · 01 (Managed LLM Platforms), Phase 17 · 16 (Model Routing)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enumerar os sete recursos centrais de gateway (roteamento, fallback, retentativas, limites de taxa, segredos, observabilidade, guardrails).
- Mapear quatro gateways de 2026 (LiteLLM, Portkey, Kong AI, Bifrost) para tetos de escala e casos de uso.
- Citar o benchmark da Kong (228% vs Portkey, 859% vs LiteLLM) e explicar por que ele importa para >500 RPS.
- Escolher auto-hospedado vs gerenciado dados a residência de dados e o orçamento operacional.

## O problema

Seu produto chama OpenAI, Anthropic e um Llama auto-hospedado. Cada provedor tem um SDK, modelo de erro, limite de taxa e esquema de autenticação diferentes. Você quer failover (se a OpenAI retornar 429, tente Anthropic), um único cofre de credenciais, observabilidade unificada e limites de taxa por tenant.

Reinventar isso na camada de aplicação acopla todo serviço a todo provedor. Uma camada de gateway consolida tudo em um processo com uma API (tipicamente compatível com OpenAI) que distribui para os provedores.

## O conceito

### Sete recursos centrais

1. **Roteamento de provedores** — OpenAI, Anthropic, Gemini, auto-hospedado, etc. atrás de uma única API.
2. **Fallback** — em 429, 5xx ou falha de qualidade, tente novamente em outro lugar.
3. **Retentativas** — backoff exponencial, tentativas limitadas.
4. **Limites de taxa** — por tenant, por chave, por modelo.
5. **Referências a segredos** — busca credenciais do cofre em tempo de execução (nunca na aplicação).
6. **Observabilidade** — OTel + atributos GenAI (Phase 17 · 13) + atribuição de custos.
7. **Guardrails** — remoção de PII, detecção de jailbreak, filtros de tópicos permitidos.

### LiteLLM — OSS MIT, Python

- 100+ provedores, compatível com OpenAI, configuração de roteador, fallback, observabilidade básica.
- Degrada por volta de 2000 RPS no benchmark da Kong; pegada de 8 GB de memória, falhas em cascata sob carga sustentada.
- Melhor encaixe: aplicação Python, <500 RPS, gateways de dev/staging, roteamento experimental.
- Custo: $0 para OSS; existe plano gratuito na nuvem.

### Portkey — posicionamento de plano de controle

- OSS Apache 2.0 desde março de 2026. Guardrails, remoção de PII, detecção de jailbreak, trilhas de auditoria.
- 20-40 ms de overhead de latência por requisição.
- $49/mês para o plano de produção com retenção + SLA.
- Melhor encaixe: indústrias reguladas que precisam de guardrails + observabilidade empacotados.

### Kong AI Gateway — a aposta de escala

- Construído sobre o Kong Gateway (produto maduro de API gateway, lua+OpenResty).
- Benchmark próprio da Kong em equivalente a 12 CPUs: 228% mais rápido que Portkey, 859% mais rápido que LiteLLM.
- Preço: $100/modelo/mês, máximo 5 no plano Plus.
- Melhor encaixe: já usa Kong; >1000 RPS; disposto a licenciar.

### Bifrost (Maxim AI)

- Retentativas automáticas com backoff configurável.
- Fallback para Anthropic em 429 da OpenAI é uma receita canônica.
- Entrante mais recente; comercial.

### Cloudflare AI Gateway / Vercel AI Gateway

- Gerenciado, zero-ops. Retentativa e observabilidade básicas.
- Melhor encaixe: aplicações JavaScript servidas na borda em Cloudflare/Vercel.
- Limitado em comparação com Kong/Portkey em guardrails e limites de taxa.

### Auto-hospedado vs gerenciado

Residência de dados é a função forçadora. Saúde e finanças adotam auto-hospedagem por padrão (LiteLLM, Portkey OSS ou Kong). Produtos de consumo adotam gerenciado por padrão (Cloudflare AI Gateway) ou camada intermediária (Portkey gerenciado). Híbrido: auto-hospedado para tenant regulado, gerenciado para os demais.

### Orçamento de latência

- LiteLLM: 5-15 ms de overhead típico.
- Portkey: 20-40 ms de overhead.
- Kong: 3-8 ms de overhead.
- Cloudflare/Vercel: 1-3 ms de overhead (vantagem de borda).

A latência do gateway soma diretamente ao TTFT. Para SLA de TTFT P99 < 100 ms, Kong ou Cloudflare. Para P99 < 500 ms, qualquer um.

### A semântica de limite de taxa importa

Token-bucket simples funciona até escala moderada. Multi-tenant exige janela deslizante (*sliding-window*) + permissão de rajada (*burst allowance*) + camadas por tenant. LiteLLM entrega token-bucket; Kong entrega sliding-window; Portkey entrega em camadas.

### Gateway + observabilidade + roteamento se compõem

Phase 17 · 13 (observabilidade) + 16 (roteamento de modelos) + 19 (gateways) são a mesma camada em produção. Escolha uma ferramenta que cubra os três ou conecte-os com cuidado: a maioria das implantações em 2026 combina Helicone (observabilidade) ou Portkey (guardrails) com Kong (escala) para papéis divididos.

### Números que você deve lembrar

- LiteLLM: degrada em ~2000 RPS, 8 GB de memória.
- Portkey: 20-40 ms de overhead; Apache 2.0 desde março de 2026.
- Kong: 228% mais rápido que Portkey, 859% mais rápido que LiteLLM.
- Preço do Kong: $100/modelo/mês, máx. 5 no plano Plus.
- Cloudflare/Vercel: 1-3 ms de overhead na borda.

```figure
mx-gateway-fallback
```

## Use na prática

`code/main.py` simula roteamento de gateway com fallback entre 3 provedores sob injeção de 429/5xx. Reporta latência, taxa de retentativas e taxa de acerto de fallback.

## Entregue

Esta lição produz `outputs/skill-gateway-picker.md`. Dados escala, postura operacional, conformidade e orçamento de latência, escolhe um gateway.

## Exercícios

1. Execute `code/main.py`. Configure fallback de OpenAI→Anthropic→auto-hospedado. Qual é a taxa de acerto esperada com 5% de taxa de erro do provedor?
2. Seu SLA é TTFT P99 < 320 ms e o modelo sozinho mede 300 ms no P99. Quais gateways permanecem dentro do orçamento?
3. Um cliente de saúde exige auto-hospedagem + remoção de PII + auditoria. Escolha Portkey OSS ou Kong.
4. Compare LiteLLM vs Kong: em qual teto de RPS uma equipe deve migrar?
5. Projete uma política de limite de taxa para um SaaS multi-tenant: plano gratuito, plano de teste, plano pago. Token-bucket ou sliding-window?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Gateway | "broker de API" | Processo entre aplicações e provedores |
| LiteLLM | "o da MIT" | Python OSS, 100+ provedores, degrada a 2K RPS |
| Portkey | "gateway de guardrails" | Plano de controle + observabilidade, Apache 2.0 |
| Kong AI Gateway | "o de escala" | Construído no Kong Gateway, líder em benchmark |
| Bifrost | "gateway da Maxim" | Retentativas + receita de fallback para Anthropic |
| Cloudflare AI Gateway | "gerenciado na borda" | Gateway gerenciado na borda, zero-ops |
| PII redaction | "limpeza de dados" | Máscara por regex + NER antes de enviar ao modelo |
| Jailbreak detection | "proteção contra prompt injection" | Classificador na entrada do usuário |
| Audit trail | "log regulado" | Registro imutável de cada chamada de LLM |
| Token-bucket | "limite de taxa simples" | Limitador de taxa baseado em recarga |
| Sliding-window | "limite de taxa preciso" | Limitador baseado em janela de tempo; maior justiça |

## Leitura complementar

- [Kong AI Gateway Benchmark](https://konghq.com/blog/engineering/ai-gateway-benchmark-kong-ai-gateway-portkey-litellm)
- [TrueFoundry — AI Gateways 2026 Comparison](https://www.truefoundry.com/blog/a-definitive-guide-to-ai-gateways-in-2026-competitive-landscape-comparison)
- [Techsy — Top LLM Gateway Tools 2026](https://techsy.io/en/blog/best-llm-gateway-tools)
- [LiteLLM GitHub](https://github.com/BerriAI/litellm)
- [Portkey GitHub](https://github.com/Portkey-AI/gateway)
- [Kong AI Gateway docs](https://docs.konghq.com/gateway/latest/ai-gateway/)
