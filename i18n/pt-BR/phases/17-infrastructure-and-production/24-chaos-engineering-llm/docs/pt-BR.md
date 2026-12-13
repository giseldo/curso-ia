# Engenharia do Caos para Produção de LLM

> A engenharia do caos para LLMs é uma disciplina própria em 2026. Pré-requisitos antes de rodar experimentos em produção: SLI/SLO definidos, observabilidade de traces+métricas+logs, rollback automatizado, runbooks e plantão. A arquitetura tem quatro planos: controle (agendador de experimentos), alvo (serviços, infra, armazenamentos de dados), segurança (guardas + aborto + filtros de tráfego), observabilidade (métricas + traces + logs) e feedback (para ajustes de SLO). Guardrails são obrigatórios: alertas de *burn-rate* pausam experimentos se a queima diária do orçamento de erro for > 2x o esperado; janelas de supressão + correlação por trace-ID desduplicam o ruído de alertas. Cadência: semanalmente pequeno canary + revisão de SLO; mensalmente *game day* + postmortem; trimestralmente auditoria de resiliência entre equipes + mapeamento de dependências. Experimentos específicos de LLM: sobrecarga de memória, falhas de rede, interrupções de provedores, prompts malformados, tempestades de despejo de KV cache. Ferramentas: Harness Chaos Engineering (recomendações derivadas de LLM, redução de raio de explosão, integração com ferramentas MCP); LitmusChaos (CNCF); Chaos Mesh (CNCF nativo de Kubernetes).

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, executor didático de experimentos de caos)
**Pré-requisitos:** Phase 17 · 23 (SRE for AI), Phase 17 · 13 (Observability)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os cinco pré-requisitos da engenharia do caos (SLI/SLO, observabilidade, rollback, runbooks, plantão) e explicar por que pular qualquer um quebra a prática.
- Diagramar os quatro planos (controle, alvo, segurança, observabilidade) e o ciclo de feedback para o SLO.
- Enumerar cinco experimentos específicos de LLM (sobrecarga de memória, falha de rede, interrupção de provedor, prompt malformado, tempestade de despejo de KV).
- Escolher uma ferramenta — Harness, LitmusChaos, Chaos Mesh — dado o stack.

## O problema

Testes de caos em stacks tradicionais são estabelecidos. Stacks de LLM adicionam novos modos de falha. Um prompt de 4K tokens com um caractere venenoso trava o tokenizador por 12 segundos. Um provedor upstream retorna 429; seu gateway tenta novamente; seu serviço sofre OOM com a concorrência amplificada pelas retentativas. Uma tempestade de despejo de KV cache sob carga em rajada causa cascatas de re-prefill que saturam a computação.

Nada disso aparece em testes unitários. A engenharia do caos é como você os descobre antes dos usuários.

## O conceito

### Pré-requisitos

Não rode caos em produção sem:

1. **SLI/SLO** — indicadores e objetivos de nível de serviço definidos.
2. **Observabilidade** — traces, métricas, logs, conectados a dashboards.
3. **Rollback automatizado** — rollback por policy-flag (Phase 17 · 20).
4. **Runbooks** — estruturados (Phase 17 · 23).
5. **Plantão** — alguém para responder.

Faltar qualquer um significa que o caos se torna um incidente real.

### Quatro planos + feedback

**Plano de controle** — agendador de experimentos (workflow Litmus, agendamento Chaos Mesh, UI do Harness).

**Plano alvo** — serviços, pods, nós, balanceadores de carga, armazenamentos de dados.

**Plano de segurança** — kill switch, janelas de supressão, limites de raio de explosão (*blast-radius*), portões de orçamento de erro.

**Plano de observabilidade** — métricas normais + correlação por trace-ID para distinguir falhas induzidas pelo caos de falhas naturais.

**Ciclo de feedback** — achados retroalimentam ajustes de SLO, atualizações de runbooks e correções de código.

### Guardrails são obrigatórios

- **Alerta de burn-rate**: pausa o experimento se a queima diária do orçamento de erro exceder 2x o esperado.
- **Janelas de supressão**: silenciam alertas não relacionados ao experimento no raio de explosão durante o experimento.
- **Correlação por trace-ID**: todos os erros induzidos pelo experimento carregam uma tag para que o plantão possa desduplicar.

### Cinco experimentos específicos de LLM

1. **Sobrecarga de memória** — força uma tempestade de preempção de KV cache enviando requisições de contexto longo com alta concorrência. Observe: o serviço descarta carga graciosamente ou trava?

2. **Falha de rede** — corta a conectividade entre o gateway de inferência e o provedor. Observe: o fallback entra em ação dentro do SLA? (Phase 17 · 19)

3. **Simulação de interrupção de provedor** — 100% de 429 da OpenAI. Observe: o roteamento faz failover para a Anthropic? (Phase 17 · 16, 19)

4. **Prompt malformado** — injeta payload que trava o tokenizador (ex.: unicode profundamente aninhado, codepoint UTF-8 enorme). Observe: uma única requisição trava um worker?

5. **Tempestade de despejo de KV** — força o despejo saturando o orçamento de blocos do vLLM. Observe: o LMCache recupera ou o serviço degrada?

### Cadência

- **Semanal** — pequenos experimentos canary em staging, talvez 5% em produção.
- **Mensal** — *game day* agendado em um cenário específico; participação entre equipes; postmortem.
- **Trimestral** — auditoria de resiliência entre equipes; atualização do mapa de dependências.

### Ferramentas

- **Harness Chaos Engineering** — comercial; recomendações de experimentos derivadas de IA; redução de raio de explosão; integração com ferramentas MCP.
- **LitmusChaos** — graduado pela CNCF; baseado em workflows Kubernetes.
- **Chaos Mesh** — sandbox da CNCF; estilo CRD nativo de Kubernetes.
- **Gremlin** — comercial; amplo suporte.
- **AWS FIS** / **Azure Chaos Studio** — ofertas gerenciadas na nuvem.

### Começando pequeno

Primeiro experimento: matar um pod de réplica de decode sob tráfego estável. Observe o rerroteamento e a recuperação. Se funcionar e parecer seguro, evolua para caos de rede.

Primeiro experimento específico de LLM: injetar um 429 de provedor por 5 minutos. Observe o fallback. A maioria das equipes descobre que seu fallback não estava totalmente testado.

### Números que você deve lembrar

- Quatro planos: controle, alvo, segurança, observabilidade.
- Pausa por burn-rate: 2x a queima diária esperada do orçamento.
- Cadência: canary semanal, game day mensal, auditoria trimestral.
- Cinco experimentos de LLM: memória, rede, provedor, prompt malformado, tempestade de KV.

```figure
i4-chaos-guard
```

## Use na prática

`code/main.py` simula três experimentos de caos com portões do plano de segurança. Reporta quais experimentos disparariam o aborto por burn-rate.

## Entregue

Esta lição produz `outputs/skill-chaos-plan.md`. Dados stack e maturidade, escolhe os três primeiros experimentos e as ferramentas.

## Exercícios

1. Execute `code/main.py`. Qual experimento dispara o portão de burn-rate e por quê?
2. Projete os cinco primeiros experimentos de caos para um serviço RAG baseado em vLLM. Inclua critérios de sucesso.
3. Seu alerta de burn-rate pausou um experimento. Como você determina a causa raiz — caos ou natural?
4. Argumente se o caos deve rodar em produção ou apenas em staging. Quando produção é a resposta certa?
5. Nomeie três modos de falha específicos de LLM que o caos de rede genérico não consegue reproduzir.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| SLI / SLO | "metas de serviço" | Indicador + objetivo; pré-requisito obrigatório |
| Blast radius | "escopo" | Conjunto de serviços / usuários afetados pelo experimento |
| Burn-rate alert | "portão de orçamento" | Dispara quando a taxa de queima do orçamento de erro > 2x o esperado |
| Game day | "simulado mensal" | Exercício de caos agendado entre equipes |
| LitmusChaos | "workflow CNCF" | Ferramenta de caos Kubernetes graduada da CNCF |
| Chaos Mesh | "CRD CNCF" | Caos nativo de Kubernetes sandbox da CNCF |
| Harness CE | "comercial assistido por IA" | Caos Harness com recomendações de IA |
| Malformed prompt | "bomba de tokenizador" | Entrada que trava a tokenização |
| KV eviction storm | "cascata de preempção" | Despejo em massa disparando re-prefills |

## Leitura complementar

- [DevSecOps School — Chaos Engineering 2026 Guide](https://devsecopsschool.com/blog/chaos-engineering/)
- [Ankush Sharma — Observability for Large Language Models (Apress, 2026)](https://link.springer.com/book/10.1007/979-8-8688-2827-0)
- [LitmusChaos (CNCF)](https://litmuschaos.io/)
- [Chaos Mesh (CNCF)](https://chaos-mesh.org/)
- [Harness Chaos Engineering](https://www.harness.io/products/chaos-engineering)
- [AWS FIS](https://aws.amazon.com/fis/)
