# O Harness como Biblioteca — Subagentes e Armazenamento de Sessão

> Um harness que você pode importar: ferramentas embutidas, subagentes para isolamento de contexto, hooks, propagação de rastro W3C e persistência de sessão. O Claude Agent SDK é o exemplo de referência — a forma em biblioteca do harness do Claude Code — e o Claude Managed Agents é a alternativa hospedada para trabalho assíncrono de longa duração.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 10 (Bibliotecas de Skills)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar a diferença entre o Anthropic Client SDK (API bruta) e o Claude Agent SDK (formato de harness).
- Descrever subagentes — paralelização e isolamento de contexto — e quando recorrer a eles.
- Nomear a superfície de armazenamento de sessão do SDK em Python (`append`, `load`, `list_sessions`, `delete`, `list_subkeys`) e o papel de `--session-mirror`.
- Implementar um harness em stdlib com ferramentas embutidas, criação de subagentes com contexto isolado, hooks de ciclo de vida e um armazenamento de sessão.

## O problema

Uma API bruta de LLM lhe dá uma viagem de ida e volta. Um agente de produção precisa de execução de ferramentas, servidores MCP, hooks de ciclo de vida, criação de subagentes, persistência de sessão e propagação de rastros. O Claude Agent SDK entrega esse formato como uma biblioteca — o mesmo harness que o Claude Code usa, exposto para agentes customizados.

## O conceito

### Client SDK vs Agent SDK

- **Client SDK (`anthropic`).** API Messages bruta. Você é dono do loop, das ferramentas, do estado.
- **Agent SDK (`claude-agent-sdk`).** Execução embutida de ferramentas, conexões MCP, hooks, criação de subagentes, armazenamento de sessão. O loop do Claude Code como biblioteca.

### Ferramentas embutidas

O SDK traz mais de 10 ferramentas prontas: leitura/escrita de arquivos, shell, grep, glob, web fetch e mais. Ferramentas customizadas se registram pela interface padrão de schema de ferramenta.

### Subagentes

Dois propósitos documentados pela Anthropic:

1. **Paralelização.** Rodar trabalho independente concorrentemente. "Encontre o arquivo de teste para cada um destes 20 módulos" são 20 tarefas de subagentes em paralelo.
2. **Isolamento de contexto.** Subagentes usam sua própria janela de contexto; apenas os resultados retornam ao orquestrador. O orçamento do orquestrador é preservado.

Adições recentes do SDK em Python: `list_subagents()`, `get_subagent_messages()` para ler transcrições de subagentes.

### Armazenamento de sessão

Paridade de protocolo com TypeScript:

- `append(session_id, message)` — adiciona um turno.
- `load(session_id)` — restaura a conversa.
- `list_sessions()` — enumera.
- `delete(session_id)` — com cascata para sessões de subagentes.
- `list_subkeys(session_id)` — lista chaves de subagentes.

`--session-mirror` (flag de CLI) espelha a transcrição para um arquivo externo conforme ela é transmitida, para depuração.

### Hooks

Hooks de ciclo de vida que você pode registrar:

- `PreToolUse`, `PostToolUse` — barrar ou auditar chamadas de ferramentas.
- `SessionStart`, `SessionEnd` — inicializar e encerrar.
- `UserPromptSubmit` — agir na entrada do usuário antes que o modelo a veja.
- `PreCompact` — rodar antes da compactação de contexto.
- `Stop` — limpeza na saída do agente.
- `Notification` — alertas em canal lateral.

Hooks são como o pro-workflow (referência do currículo da Fase 14) e sistemas semelhantes adicionam comportamento transversal.

### Contexto de rastro W3C

Spans OTel ativos no chamador se propagam para o subprocesso da CLI via cabeçalhos de contexto de rastro W3C. Todo o rastro multiprocesso aparece como um único rastro no seu backend.

### Claude Managed Agents

A alternativa hospedada (cabeçalho beta `managed-agents-2026-04-01`). Trabalho assíncrono de longa duração, prompt caching embutido, compactação embutida. Troca controle por infraestrutura gerenciada.

### Onde esse padrão dá errado

- **Criação excessiva de subagentes.** Criar 100 subagentes para 100 tarefas minúsculas. A sobrecarga domina. Agrupe em lotes (batch) em vez disso.
- **Inchaço de hooks.** Toda equipe adiciona hooks; o tempo de inicialização dispara. Revise hooks trimestralmente.
- **Inchaço de sessões.** Sessões se acumulam; o tamanho cresce. Use `list_sessions` + política de expiração.

```figure
ae-subagent-isolation
```

## Construa na prática

`code/main.py` implementa o formato do SDK em stdlib:

- `Tool`, `ToolRegistry` com `read_file`, `write_file`, `list_dir` embutidos.
- `Subagent` — contexto privado, execução isolada, resultados retornados.
- `SessionStore` — append, load, list, delete, list_subkeys.
- `Hooks` — `pre_tool_use`, `post_tool_use`, `session_start`, `session_end`.
- Uma demo: agente principal cria 3 subagentes em paralelo (cada um isolado), agrega resultados e persiste a sessão.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra isolamento de contexto de subagentes (o tamanho do contexto do orquestrador permanece limitado), execução de hooks e persistência de sessão.

## Use na prática

- **Claude Agent SDK** para produtos centrados em Claude que querem o formato de harness do Claude Code.
- **Claude Managed Agents** para trabalho assíncrono hospedado de longa duração.
- **OpenAI Agents SDK** (Lição 16) para contrapartes centradas em OpenAI.
- **LangGraph + ferramentas customizadas** se você quiser a máquina de estados em formato de grafo em vez disso.

## Entregue

`outputs/skill-claude-agent-scaffold.md` gera o esqueleto de uma aplicação Claude Agent SDK com subagentes, hooks, armazenamento de sessão, anexo de servidor MCP e propagação de rastro W3C.

## Exercícios

1. Adicione um criador de subagentes que agrupa 20 tarefas em lotes de 5 subagentes paralelos. Meça o tamanho do contexto do orquestrador vs um por tarefa.
2. Implemente um hook `PreToolUse` que limita a taxa de chamadas `write_file` (5 por minuto por sessão). Rastreie o comportamento.
3. Conecte `list_subkeys` para renderizar uma árvore de subagentes. Como fica um aninhamento profundo?
4. Porte o exemplo de brinquedo para o pacote Python real `claude-agent-sdk`. O que muda no registro de ferramentas?
5. Leia a documentação do Claude Managed Agents. Quando você migraria de auto-hospedado para gerenciado?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Agent SDK | "Claude Code como biblioteca" | Formato de harness: ferramentas, MCP, hooks, subagentes, armazenamento de sessão |
| Subagente | "Agente filho" | Contexto separado, orçamento próprio; resultados sobem |
| Session store | "BD de conversas" | Persistir, carregar, listar, deletar turnos com cascata para subagentes |
| Hook | "Callback de ciclo de vida" | Pré/pós ferramenta, sessão, envio de prompt, compactação, parada |
| Contexto de rastro W3C | "Rastro entre processos" | Span pai propaga para dentro do subprocesso da CLI |
| Managed Agents | "Harness hospedado" | Trabalho assíncrono de longa duração hospedado pela Anthropic |
| `--session-mirror` | "Espelho de transcrição" | Escreve turnos da sessão em um arquivo externo conforme são transmitidos |
| Servidor MCP | "Superfície de ferramentas" | Fonte externa de ferramentas/recursos anexada ao agente |

## Leitura adicional

- [Claude Agent SDK overview](https://platform.claude.com/docs/en/agent-sdk/overview) — a forma em biblioteca do Claude Code
- [Anthropic, Building agents with the Claude Agent SDK](https://www.anthropic.com/engineering/building-agents-with-the-claude-agent-sdk) — padrões de produção
- [Claude Managed Agents overview](https://platform.claude.com/docs/en/managed-agents/overview) — alternativa hospedada
- [OpenAI Agents SDK](https://openai.github.io/openai-agents-python/) — contraparte
