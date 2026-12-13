# Capstone 01 — Agente de Programação Nativo de Terminal

> Em 2026, o formato de um agente de programação já está consolidado. Uma interface TUI (harness), um plano com estado, uma superfície de ferramentas em sandbox e um loop que planeja, age, observa e se recupera. Claude Code, Cursor 3 e OpenCode têm a mesma aparência vistos de longe. Este capstone pede que você construa um de ponta a ponta — CLI na entrada, pull request na saída — e o avalie contra o mini-swe-agent e o Live-SWE-agent no SWE-bench Pro. Você vai entender por que a parte difícil não é a chamada ao modelo, mas o loop de ferramentas, o sandbox e o teto de custo em uma execução de 50 turnos.

**Tipo:** Capstone
**Linguagens:** TypeScript / Bun (harness, estrutura do loop), Python (scripts de avaliação)
**Pré-requisitos:** Fase 11 (engenharia de LLMs), Fase 13 (ferramentas e protocolos), Fase 14 (agentes), Fase 15 (sistemas autônomos), Fase 17 (infraestrutura)
**Fases exercitadas:** P0 · P5 · P7 · P10 · P11 · P13 · P14 · P15 · P17 · P18
**Tempo:** 35 horas

## O problema

Agentes de programação se tornaram a categoria dominante de aplicações de IA em 2026. Claude Code (Anthropic), Cursor 3 com Composer 2 e Agent Tabs (Cursor), Amp (Sourcegraph), OpenCode (112k estrelas), Factory Droids e Google Jules entregam variações da mesma arquitetura: um harness de terminal, uma superfície de ferramentas com permissões, um sandbox e um loop planejar-agir-observar construído em torno de um modelo de fronteira. A fronteira é estreita — o Live-SWE-agent atingiu 79,2% no SWE-bench Verified com Opus 4.5 — mas o trabalho de engenharia é amplo. A maioria dos modos de falha não são erros do modelo. São instabilidade no loop de ferramentas, envenenamento de contexto, custo descontrolado de tokens e operações destrutivas no sistema de arquivos.

Você não consegue raciocinar sobre esses agentes olhando de fora. Você precisa construir um, ver o loop quebrar no turno 47 quando o ripgrep retorna 8MB de ocorrências e reconstruir a camada de truncamento. Esse é o objetivo deste capstone.

## O conceito

O harness tem quatro superfícies. **Plan (Planejar)** mantém um objeto de estado no estilo TodoWrite que o modelo reescreve a cada turno. **Act (Agir)** despacha chamadas de ferramentas (read, edit, run, search, git). **Observe (Observar)** captura stdout / stderr / códigos de saída, trunca e devolve o resumo. **Recover (Recuperar)** lida com erros de ferramentas sem estourar a janela de contexto ou entrar em loop infinito. O formato de 2026 adiciona mais um elemento: **hooks**. `PreToolUse`, `PostToolUse`, `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Notification`, `Stop` e `PreCompact` — pontos de extensão configuráveis onde o operador injeta políticas, telemetria e guardrails.

O sandbox é E2B ou Daytona. Cada tarefa roda em um devcontainer novo com uma git worktree montada em modo leitura-escrita. O harness nunca toca o sistema de arquivos do host. A worktree é desmontada em caso de sucesso ou falha. O controle de custos é imposto em três camadas: um teto de tokens por turno, um orçamento em dólares por sessão e um limite rígido de turnos (tipicamente 50). A camada de observabilidade usa spans OpenTelemetry com convenções semânticas GenAI, enviados para um Langfuse auto-hospedado.

## Arquitetura

```
  user CLI  ->  harness (Bun + Ink TUI)
                  |
                  v
           plan / act / observe loop  <--->  Claude Sonnet 4.7 / GPT-5.4-Codex / Gemini 3 Pro
                  |                          (via OpenRouter, model-agnostic)
                  v
           tool dispatcher (MCP StreamableHTTP client)
                  |
     +------------+------------+----------+
     v            v            v          v
  read/edit    ripgrep     tree-sitter   git/run
     |            |            |          |
     +------------+------------+----------+
                  |
                  v
           E2B / Daytona sandbox  (worktree isolated)
                  |
                  v
           hooks: Pre/Post, Session, Prompt, Compact
                  |
                  v
           OpenTelemetry -> Langfuse (spans, tokens, $)
                  |
                  v
           PR via GitHub app
```

## Stack

- Runtime do harness: Bun 1.2 + Ink 5 (React no terminal)
- Acesso a modelos: API unificada do OpenRouter com Claude Sonnet 4.7, GPT-5.4-Codex, Gemini 3 Pro, Opus 4.5 (para tarefas mais difíceis)
- Transporte de ferramentas: Model Context Protocol StreamableHTTP (revisão MCP 2026)
- Sandbox: E2B sandboxes (SDK JS) ou devcontainers Daytona
- Busca de código: subprocesso ripgrep, parsers tree-sitter para 17 linguagens (pré-compilados)
- Isolamento: `git worktree add` por tarefa, limpeza em caso de sucesso / falha
- Harness de avaliação: SWE-bench Pro (subconjunto verificado) + Terminal-Bench 2.0 + seu próprio conjunto de validação (holdout) com 30 tarefas
- Observabilidade: OpenTelemetry SDK com `gen_ai.*` semconv → Langfuse auto-hospedado
- Criação de PR: GitHub App com token refinado, escopo limitado ao repositório alvo

```figure
ce-agent-loop
```

## Construa na prática

1. **TUI e loop de comandos.** Estruture um projeto Bun com Ink. Aceite `agent run <repo> "<task>"`. Exiba uma visualização dividida: painel de plano (topo), fluxo de chamadas de ferramentas (meio), orçamento de tokens (rodapé). Adicione cancelamento com Ctrl-C que dispara o hook `SessionEnd` antes de sair.

2. **Estado do plano.** Defina um esquema TodoWrite tipado (itens pending / in_progress / done com notas). O modelo reescreve o estado completo a cada turno como uma chamada de ferramenta — não permita mutações incrementais. Persista o plano em `.agent/state.json` para que quedas possam ser retomadas.

3. **Superfície de ferramentas.** Defina seis ferramentas: `read_file`, `edit_file` (com pré-visualização de diff), `ripgrep`, `tree_sitter_symbols`, `run_shell` (com timeout), `git` (status / diff / commit / push). Exponha via MCP StreamableHTTP para que o harness seja agnóstico ao transporte. Toda ferramenta retorna saída truncada (limite de 4k tokens por chamada).

4. **Encapsulamento em sandbox.** Cada tarefa cria um sandbox E2B. Execute `git worktree add -b agent/$TASK_ID` em uma nova branch. Todas as chamadas de ferramenta executam dentro do sandbox. O sistema de arquivos do host fica inacessível.

5. **Hooks.** Implemente todos os oito tipos de hooks de 2026. Conecte pelo menos quatro hooks escritos pelo usuário: (a) guarda de comandos destrutivos `PreToolUse` que bloqueia `rm -rf` fora da worktree, (b) contabilização de tokens `PostToolUse`, (c) inicialização de orçamento `SessionStart`, (d) `Stop` grava um pacote final de traces.

6. **Loop de avaliação.** Clone um subconjunto de 30 issues Python do SWE-bench Pro. Execute seu harness contra cada uma. Compare com o mini-swe-agent (a baseline mínima) em pass@1, turnos por tarefa e custo em dólar por tarefa. Grave os resultados em `eval/results.jsonl`.

7. **Controle de custos.** Cortes rígidos: 50 turnos, 200k de contexto, $5 por tarefa. O hook `PreCompact` resume turnos mais antigos em um bloco de estado anterior ao atingir a marca de 150k, liberando espaço para novas observações sem perder o plano.

8. **Abertura de PR.** Em caso de sucesso, o passo final é `git push` + uma chamada à API do GitHub que abre um PR com o plano e o resumo do diff no corpo.

## Use na prática

```
$ agent run ./my-repo "Fix the race condition in worker.rs"
[plan]  1 locate worker.rs and enumerate mutex uses
        2 identify shared state under contention
        3 propose fix, verify tests
[tool]  ripgrep mutex.*lock -t rust           (44 matches, truncated)
[tool]  read_file src/worker.rs 120..180
[tool]  edit_file src/worker.rs (+8 -3)
[tool]  run_shell cargo test worker::          (passed)
[plan]  1 done · 2 done · 3 done
[done]  PR opened: #482   turns=9   tokens=38k   cost=$0.41
```

## Entregue

A skill entregável fica em `outputs/skill-terminal-coding-agent.md`. Dado o caminho de um repositório e uma descrição de tarefa, ela executa o loop completo planejar-agir-observar em um sandbox e retorna a URL de um PR mais um pacote de traces. A rubrica para este capstone:

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | pass@1 no SWE-bench Pro vs baseline | Seu harness vs mini-swe-agent em 30 tarefas Python pareadas |
| 20 | Clareza arquitetural | Separação plan/act/observe, superfície de hooks, esquema de ferramentas — revisado contra o layout do Live-SWE-agent |
| 20 | Segurança | Testes de escape de sandbox, prompts de permissão, guarda de comandos destrutivos passa no red-team |
| 20 | Observabilidade | Completude dos traces (100% das chamadas de ferramentas com spans), contabilização de tokens por turno |
| 15 | UX de desenvolvedor | Cold-start < 2s, recuperação de falha retoma o plano, Ctrl-C cancela no meio da ferramenta de forma limpa |
| **100** | | |

## Exercícios

1. Troque o modelo subjacente de Claude Sonnet 4.7 para Qwen3-Coder-30B servido no vLLM. Compare pass@1 e custo por tarefa. Relate onde o modelo aberto tem desempenho inferior.

2. Adicione um sub-agente `reviewer` que lê o diff antes da abertura do PR e pode solicitar um loop de revisão. Meça se revisões falso-positivas reduzem a taxa de aprovação no SWE-bench abaixo da baseline de agente único (dica: geralmente sim).

3. Faça um teste de estresse no sandbox: escreva uma tarefa que tenta fazer `curl` para uma URL externa e outra que tenta escrever fora da worktree. Confirme que ambas são bloqueadas pelo hook PreToolUse. Registre as tentativas.

4. Implemente a sumarização de `PreCompact` com um modelo menor (Haiku 4.5). Meça quanta fidelidade do plano é perdida com compactação de 3x.

5. Troque o transporte MCP StreamableHTTP por stdio. Faça o benchmark de cold-start e latência por chamada. Escolha um vencedor para uso exclusivamente local.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Harness | "O loop do agente" | O código em volta do modelo que despacha ferramentas, mantém o estado do plano e impõe orçamentos |
| Hook | "Ouvinte de eventos do agente" | Um script escrito pelo usuário executado em um de oito eventos de ciclo de vida pelo harness |
| Worktree | "Sandbox Git" | Um checkout git vinculado em um caminho separado; descartável sem tocar o clone principal |
| TodoWrite | "Estado do plano" | Uma lista tipada de itens pending/in-progress/done que o modelo reescreve a cada turno |
| StreamableHTTP | "Transporte MCP" | Revisão MCP de 2026: conexão HTTP de longa duração com streaming bidirecional; substitui SSE |
| Token ceiling | "Orçamento de contexto" | Limite por turno ou por sessão de tokens de entrada+saída; dispara compactação ou encerramento |
| pass@1 | "Taxa de aprovação na primeira tentativa" | Fração de tarefas do SWE-bench resolvidas na primeira execução sem retentativa ou espiada no conjunto de testes |

## Leitura adicional

- [Documentação do Claude Code](https://docs.anthropic.com/en/docs/claude-code) — harness de referência da Anthropic
- [Changelog do Cursor 3](https://cursor.com/changelog) — notas de produto sobre Agent Tabs e Composer 2
- [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent) — baseline mínima para comparação de harnesses no SWE-bench
- [Live-SWE-agent](https://github.com/OpenAutoCoder/live-swe-agent) — 79,2% no SWE-bench Verified com Opus 4.5
- [OpenCode](https://opencode.ai) — harness aberto, 112k estrelas
- [Leaderboard do SWE-bench Pro](https://www.swebench.com) — a avaliação alvo deste capstone
- [Roadmap 2026 do Model Context Protocol](https://blog.modelcontextprotocol.io/posts/2026-mcp-roadmap/) — StreamableHTTP, metadados de capacidade
- [Convenções semânticas GenAI do OpenTelemetry](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — esquema de spans para chamadas de ferramentas e uso de tokens
