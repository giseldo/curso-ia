# OpenAI Agents SDK: Handoffs, Guardrails, Tracing

> O OpenAI Agents SDK é o framework multiagente leve construído sobre a Responses API. Cinco primitivas: Agent, Handoff, Guardrail, Session, Tracing. Handoffs são ferramentas nomeadas `transfer_to_<agent>`. Guardrails disparam na entrada ou na saída. Tracing vem ligado por padrão.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 06 (Uso de Ferramentas)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Nomear as cinco primitivas do OpenAI Agents SDK.
- Explicar handoffs: por que são modelados como ferramentas, qual formato de nome o modelo vê e como o contexto é transferido.
- Distinguir guardrails de entrada, guardrails de saída e guardrails de ferramenta; explicar o modo `run_in_parallel` vs bloqueante.
- Implementar um runtime em stdlib com handoffs + guardrails + rastreamento no estilo span.

## O problema

Agentes que não conseguem delegar de forma limpa acabam entupindo tudo em um único prompt. Agentes sem guardrails vazam PII, emitem saídas que violam políticas ou entram em loop para sempre. O SDK da OpenAI codifica as três primitivas que tornam o trabalho multiagente tratável.

## O conceito

### Cinco primitivas

1. **Agent.** LLM + instruções + ferramentas + handoffs.
2. **Handoff.** Delegação para outro agente. Representada para o modelo como uma ferramenta chamada `transfer_to_<agent_name>`.
3. **Guardrail.** Validação na entrada (apenas primeiro agente), saída (apenas último agente) ou invocação de ferramenta (por function tool).
4. **Session.** Histórico automático da conversa entre turnos.
5. **Tracing.** Spans embutidos para gerações de LLM, chamadas de ferramentas, handoffs e guardrails.

### Handoffs como ferramentas

O modelo vê `transfer_to_billing_agent` na sua lista de ferramentas. Chamá-la sinaliza ao runtime para:

1. Copiar o contexto da conversa (ou colapsá-lo via `nest_handoff_history` em beta).
2. Inicializar o agente de destino com suas instruções.
3. Continuar a execução com o agente de destino.

Esse é o padrão supervisor (Lição 13 / Lição 28) produtizado.

### Guardrails

Três sabores:

- **Guardrails de entrada.** Rodam na entrada do primeiro agente. Rejeitam requisições inseguras ou fora de escopo antes de qualquer chamada de LLM.
- **Guardrails de saída.** Rodam na saída do último agente. Capturam vazamentos de PII, violações de política e respostas malformadas.
- **Guardrails de ferramenta.** Rodam por function-tool. Validam argumentos, checam permissões e auditam execução.

Modo:

- **Paralelo** (padrão). O LLM do guardrail roda junto com o LLM principal. Menor latência de cauda. Se disparar, o trabalho do LLM principal é descartado (desperdício de tokens).
- **Bloqueante** (`run_in_parallel=False`). O LLM do guardrail roda primeiro. Se disparar, nenhum token é desperdiçado na chamada principal.

Disparos lançam `InputGuardrailTripwireTriggered` / `OutputGuardrailTripwireTriggered`.

### Tracing

Ligado por padrão. Toda geração de LLM, chamada de ferramenta, handoff e guardrail emite um span. `OPENAI_AGENTS_DISABLE_TRACING=1` desativa. `add_trace_processor(processor)` envia spans para o seu próprio backend junto com o da OpenAI.

### Sessions

`Session` armazena o histórico da conversa em um backend (SQLite, Redis, customizado). `Runner.run(agent, input, session=session)` carrega e anexa automaticamente.

### Onde esse padrão dá errado

- **Deriva de handoff.** O Agente A faz handoff para o Agente B que devolve para o Agente A. Adicione um contador de saltos (hop counter).
- **Contorno de guardrail.** Guardrails de ferramenta só disparam em function tools; ferramentas embutidas (leitor de arquivos, web fetch) precisam de política separada.
- **Rastreamento excessivo.** Conteúdo sensível em spans. Combine com regras de captura de conteúdo OTel GenAI (Lição 23) — armazene externamente, referencie por ID.

```figure
ae-agent-handoff
```

## Construa na prática

`code/main.py` implementa o formato do SDK em stdlib:

- `Agent`, `FunctionTool`, `Handoff` (como uma function tool com semântica de transferência).
- `Runner` com guardrails de entrada/saída/ferramenta, despacho de handoff e contador de saltos.
- Um emissor simples de spans para mostrar o formato do rastro.
- Um agente de triagem que faz handoff para cobrança ou suporte com base na consulta do usuário; o guardrail dispara em uma entrada.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra dois handoffs bem-sucedidos, um disparo de guardrail de entrada e uma árvore de spans espelhando o que o SDK real emite.

## Use na prática

- **OpenAI Agents SDK** para produtos centrados em OpenAI.
- **Claude Agent SDK** (Lição 17) para produtos centrados em Claude.
- **LangGraph** (Lição 13) quando você quer estado explícito e retomada durável.
- **Customizado** quando você precisa de controle exato (voz, multi-provedor, implantações federadas).

## Entregue

`outputs/skill-agents-sdk-scaffold.md` gera o esqueleto de uma aplicação Agents SDK com agente de triagem, handoffs, guardrails de entrada/saída/ferramenta, armazenamento de sessão e um processador de rastros.

## Exercícios

1. Adicione um contador de saltos de handoff: recuse após N transferências. Rastreie o comportamento.
2. Implemente `nest_handoff_history` como opção — colapse mensagens anteriores em um único resumo antes de transferir.
3. Escreva um guardrail de saída bloqueante. Compare a latência em prompts que o disparariam vs os que passam.
4. Conecte `add_trace_processor` a um logger JSON. Qual formato ele emite por span?
5. Leia a documentação do SDK. Porte seu exemplo de brinquedo em stdlib para `openai-agents-python`. O que você modelou errado?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Agent | "LLM + instruções" | Tipo Agent no SDK; detém ferramentas e handoffs |
| Handoff | "Transferência" | Ferramenta que o modelo chama para delegar a outro agente |
| Guardrail | "Checagem de política" | Validação na entrada / saída / invocação de ferramenta |
| Tripwire | "Disparo de guardrail" | Exceção lançada quando o guardrail rejeita |
| Session | "Armazenamento de histórico" | Memória de conversa persistida entre execuções |
| Tracing | "Spans" | Observabilidade embutida sobre LLM + ferramenta + handoff + guardrail |
| Guardrail bloqueante | "Checagem sequencial" | Guardrail roda primeiro; sem desperdício de tokens no disparo |
| Guardrail paralelo | "Checagem concorrente" | Guardrail roda em paralelo; menor latência, desperdiça tokens no disparo |

## Leitura adicional

- [OpenAI Agents SDK docs](https://openai.github.io/openai-agents-python/) — primitivas, handoffs, guardrails, tracing
- [Claude Agent SDK overview](https://platform.claude.com/docs/en/agent-sdk/overview) — contraparte no ecossistema Claude
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — quando sequer recorrer a handoffs
- [OpenTelemetry GenAI semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — o padrão para o qual os spans do Agents SDK mapeiam
