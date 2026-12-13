# FinOps para LLMs — Economia unitária e atribuição multi-tenant

> O FinOps tradicional quebra no gasto com LLMs. Os custos são transações de tokens, não tempo de atividade de recursos. Tags não mapeiam — uma chamada de API é uma transação, não um ativo. Decisões de engenharia (design de prompt, janela de contexto, tamanho da saída) são decisões financeiras. O playbook de 2026 tem três dimensões de atribuição para instrumentar no dia um: por usuário (`user_id`) para precificação por assento e expansão, por tarefa (`task_id` + `route`) para custo por superfície de produto e priorização, por tenant (`tenant_id`) para economia unitária e renovação. Quatro camadas de tokens — prompt, ferramenta (*tool*), memória (*memory*), resposta (*response*) — um único balde esconde o gasto. Escada de imposição (*enforcement ladder*) para produtos multi-tenant: limites de taxa por tenant (2–3x o pico esperado, 429 claro + `Retry-After`); teto de gasto diário (1,5–3x o teto contratado; dispara aperto de taxa + alerta); kill switches em z-score de gasto > 4 (pausa automática + acionamento do plantão). Padrões de atribuição: tag-and-aggregate, telemetry-joiner (trace-ID → faturamento; maior acurácia), amostragem e extrapolação, alocação baseada em modelo, event-sourced, streaming em tempo real. Métrica unitária: custo por consulta resolvida, custo por artefato gerado — não $/M tokens. Tagueamento retroativo sempre deixa lacunas; instrumente na criação da requisição.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, simulador simples de atribuição de custos com kill switch)
**Pré-requisitos:** Fase 17 · 13 (Observabilidade), Fase 17 · 14 (Caching)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar por que o FinOps tradicional (tags + tiers) quebra no gasto com LLMs e nomear as três novas dimensões de atribuição.
- Enumerar as quatro camadas de tokens (prompt, ferramenta, memória, resposta) e por que o faturamento em balde único esconde o custo.
- Projetar uma escada de imposição (taxa → teto de gasto → kill switch) para um produto multi-tenant.
- Escolher uma métrica unitária (custo por consulta resolvida / artefato) em vez de $/M tokens.

## O problema

Sua fatura diz $40.000. Você não sabe:
- Qual tenant gastou isso.
- Qual funcionalidade do produto gerou o gasto.
- Se algum usuário individual foi abusivo.
- Se o culpado foi inchaço de prompt, chamadas de ferramentas ou amplificação de memória.

Tag-and-aggregate do lado do provedor funciona para recursos em nuvem (EC2, S3) onde tags se propagam para itens de fatura. Chamadas de API de LLM não se autotagueiam — você precisa carimbar usuário/tarefa/tenant no local da chamada e propagar adiante. Atribuição retroativa sempre perde casos de borda.

## O conceito

### Três dimensões de atribuição

**Por usuário** (`user_id`): quem está custando quanto. Direciona precificação por assento, conversas de expansão e identifica *power users*.

**Por tarefa** (`task_id` + `route`): qual superfície de produto custa quanto. Direciona priorização de funcionalidades e decisões de descontinuar funcionalidades caras.

**Por tenant** (`tenant_id`): qual cliente é lucrativo. Direciona economia unitária, precificação de renovação e limiares de plano.

Instrumente todas as três no local da chamada no dia um. Retroativo é sempre pior.

### Quatro camadas de tokens

| Camada | Exemplo | % típico do total |
|--------|---------|-------------------|
| Prompt | sistema + entrada do usuário | 40–60% |
| Ferramenta (Tool) | resultados de chamadas de ferramenta devolvidos | 20–40% (cargas de agentes) |
| Memória | conversa anterior / docs recuperados | 10–30% |
| Resposta | saída do modelo | 10–30% |

Agrupar todas as quatro em um único balde deixa a otimização cega. Separe-as no seu schema de atribuição.

### Escada de imposição

1. **Limite de taxa (*rate limit*)** por tenant. 2–3x o pico esperado. Retorne 429 com `Retry-After`. O tenant sente atrito; sem fatura surpresa.

2. **Teto de gasto diário** por tenant. 1,5–3x o teto contratado. Gatilho: apertar o limite de taxa + alertar customer success.

3. **Kill switch** em z-score de gasto > 4 relativo à linha de base do tenant. Pausa automática do tenant; aciona o plantão; escala para ops + CS.

### Padrões de atribuição

- **Tag-and-aggregate**: carimbar cabeçalhos de metadados; agregar depois. Simples; aproximado.
- **Telemetry joiner**: juntar traces ao faturamento via trace IDs. Maior acurácia. O que equipes maduras fazem.
- **Amostragem + extrapolação**: amostrar 5–10%, multiplicar. Econômico para gasto aproximado; perde caudas.
- **Alocação baseada em modelo**: regressão para inferir o direcionador de custo. Para dados legados sem tags.
- **Event-sourced**: custo como eventos em um stream (Kafka / Kinesis). Tempo real.
- **Streaming em tempo real**: dashboard atualiza em sub-segundo.

### Custo por X é a métrica unitária

$/M tokens é jargão de fornecedor. Métricas de produto:

- Custo por ticket de suporte resolvido.
- Custo por artigo gerado.
- Custo por tarefa de agente bem-sucedida.
- Custo por minuto de sessão de usuário.

Vincule o custo a um resultado de produto. Caso contrário, a otimização fica sem âncora.

### Formato de trace de atribuição de custo

```text
trace_id: abc123
  user_id: u_42
  tenant_id: t_7
  task_id: task_classify_doc
  route: model_haiku
  layers:
    prompt_tokens: 1800
    tool_tokens: 600
    memory_tokens: 400
    response_tokens: 150
  cost_usd: 0.0135
  cached_input: true
  batch: false
```

Emita em toda chamada. Armazene no data lake. Agregue por dimensão. A stack de observabilidade da Fase 17 · 13 é onde isso vive.

### A stack de economia composta

Stack: cache + batch + roteamento + gateway. Com os quatro juntos:
- Cache L2 (Fase 17 · 14): entrada ~10x mais barata.
- Batch (Fase 17 · 15): 50% de desconto.
- Rotear para modelo barato (Fase 17 · 16): 60% de redução de custo.
- Eficiência de gateway (Fase 17 · 19): redundância + retentativas.

Melhor caso empilhado: ~5–10% da linha de base ingênua. A maioria das equipes tem 2–3 alavancas ativadas; poucas empilham todas as quatro.

### Números que você deve lembrar

- Dimensões de atribuição: por usuário, por tarefa, por tenant.
- Quatro camadas de tokens: prompt, ferramenta, memória, resposta.
- Kill switch: z-score de gasto > 4.
- Métrica unitária: custo por consulta resolvida, não $/M tokens.
- Otimizações empilhadas: ~5–10% da linha de base possível.

```figure
i4-spend-ladder
```

## Use na prática

`code/main.py` simula um serviço de LLM multi-tenant com a escada de imposição em três níveis. Injeta um tenant abusivo e demonstra o disparo do kill switch.

## Entregue

Esta lição produz `outputs/skill-finops-plan.md`. Dados o produto e a escala, projeta o schema de atribuição e a escada de imposição.

## Exercícios

1. Execute `code/main.py`. Em qual z-score o kill switch dispara? Como você escolhe o limiar?
2. Projete um dashboard de custo por tenant e por tarefa. Quais são as 5 visões que você constrói primeiro?
3. Seu maior tenant está com economia unitária negativa. Proponha três intervenções ordenadas por impacto no cliente.
4. Calcule o custo por ticket resolvido para um produto de suporte: 3M de tokens/ticket, ~800 tickets/dia, toda a entrada na tarifa em cache do GPT-5 de $0,125/M (preço de tabela no lançamento; confira a tabela vigente).
5. Argumente se o tagueamento retroativo pode funcionar algum dia. Quando ele é aceitável?

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| Atribuição por usuário | "custo por usuário" | `user_id` carimbado em toda chamada |
| Atribuição por tarefa | "custo de funcionalidade" | `task_id` + `route` identificam superfície do produto |
| Atribuição por tenant | "custo de cliente" | `tenant_id`; direciona economia unitária |
| Quatro camadas de tokens | "camadas de custo" | prompt + ferramenta + memória + resposta |
| Limite de taxa (Rate limit) | "proteção 429" | Teto por tenant aplicado no gateway |
| Teto de gasto diário | "teto diário" | Orçamento no escopo do tenant com alerta |
| Kill switch | "pausa automática" | Z-score de gasto > 4 dispara suspensão automática |
| Custo por resolvido | "métrica unitária de produto" | Custo vinculado ao resultado do produto, não a tokens |
| Telemetry joiner | "trace para faturamento" | Padrão de atribuição de maior acurácia |
| Otimização empilhada | "cache+batch+roteamento+gateway" | Economia composta para ~5–10% da linha de base |

## Leitura complementar

- [FinOps Foundation — FinOps for AI Overview](https://www.finops.org/wg/finops-for-ai-overview/)
- [FinOps School — Cost per Unit 2026 Guide](https://finopsschool.com/blog/cost-per-unit/)
- [Digital Applied — LLM Agent Cost Attribution 2026](https://www.digitalapplied.com/blog/llm-agent-cost-attribution-guide-production-2026)
- [PointFive — Managed LLMs in Azure OpenAI](https://www.pointfive.co/blog/finops-for-ai-economics-of-managed-llms-in-azure-open-ai)
