# Contratos de Escopo e Fronteiras de Tarefa

> O modelo não sabe onde o trabalho termina. Um contrato de escopo é um arquivo por tarefa que diz onde o trabalho começa, onde termina e como reverter se transbordar. O contrato transforma "mantenha-se no escopo" de um desejo em uma checagem.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 32 (Workbench Mínimo), Fase 14 · 33 (Regras como Restrições)
**Tempo:** ~50 minutos

## Objetivos de aprendizagem

- Escrever um contrato de escopo que o agente lê no início da tarefa e um verificador lê no final da tarefa.
- Especificar arquivos permitidos, arquivos proibidos, critérios de aceitação, plano de rollback e fronteiras de aprovação.
- Implementar um verificador de escopo que compara um diff contra o contrato e sinaliza violações.
- Tornar o aumento de escopo (scope creep) visível, automático e revisável.

## O problema

Agentes transbordam. A tarefa é "corrija o bug de login". O diff toca a rota de login, o helper de e-mail, o driver de banco de dados, o README e o script de release. Cada toque teve um motivo plausível no momento. Juntos, eles são uma mudança diferente daquela que foi revisada.

O scope creep é o modo de falha menos monitorado no trabalho de agentes porque o agente narra cada passo de boa-fé. A solução não é um prompt mais rígido. A solução é um contrato em disco que diz o que foi prometido e uma checagem que compara o resultado contra a promessa.

## O conceito

```mermaid
flowchart LR
  Task[Task] --> Contract[scope_contract.json]
  Contract --> Agent[Agent Loop]
  Agent --> Diff[final diff]
  Diff --> Checker[scope_checker.py]
  Contract --> Checker
  Checker --> Verdict{in scope?}
  Verdict -- yes --> Verify[Verification Gate]
  Verdict -- no --> Block[block + open question]
```

### O que vai em um contrato de escopo

| Campo | Propósito |
|-------|-----------|
| `task_id` | Vincula à tarefa no quadro |
| `goal` | Uma frase que o revisor pode verificar |
| `allowed_files` | Globs que o agente pode escrever |
| `forbidden_files` | Globs que o agente não deve tocar nem por acidente |
| `acceptance_criteria` | Comandos de teste ou linhas de asserção que provam conclusão |
| `rollback_plan` | Um parágrafo que o operador pode executar se uma parada for necessária |
| `approvals_required` | Ações fora do escopo que exigem aprovação humana explícita |

Um contrato sem `forbidden_files` está incompleto. O espaço negativo é metade do contrato.

### Globs, não caminhos fixos

Repositórios reais movem arquivos. Fixe contratos em globs (`app/**/*.py`, `tests/test_signup*.py`) para que uma refatoração entre sessões não invalide o contrato.

### Rollback faz parte do escopo

Listar como reverter força o autor do contrato a pensar sobre o que pode dar errado. Um contrato do qual você não consegue fazer rollback é um contrato que não deveria ser aprovado.

### Verificação de escopo é uma verificação de diff

O agente escreve um diff. O verificador lê o diff, os globs permitidos, os globs proibidos e uma lista de quaisquer comandos de aceitação que rodaram. Cada violação é um achado rotulado que a barreira de verificação pode recusar.

### Duas altitudes de escopo: a lista de features e o contrato de tarefa

O contrato de escopo delimita uma tarefa. Ele não delimita o projeto. Um agente pode permanecer perfeitamente dentro de um contrato para a correção do login e ainda assim, no turno seguinte, decidir que o projeto também precisa de uma página de configurações, um botão de modo escuro e uma reescrita do roteador. Nunca se perguntou ao contrato qual trabalho estava no escopo do projeto, apenas quais arquivos estavam no escopo da tarefa.

Essa segunda altitude precisa de sua própria primitiva: um `feature_list.json` que o agente lê no início da sessão. É o backlog do projeto como um arquivo ordenado e legível por máquina. O agente escolhe exatamente uma feature cujo `status` seja `todo`, grava seu `id` no contrato de escopo ativo e fica proibido de iniciar uma segunda feature na mesma sessão. "Uma feature por vez" deixa de ser uma linha no prompt que o agente consegue contornar racionalizando e passa a ser um valor que ele lê do disco e uma checagem que a barreira impõe.

```json
{
  "project": "knowledge-base",
  "active": "import-pdf",
  "features": [
    { "id": "import-pdf",   "status": "in_progress", "goal": "import a PDF into the library",        "done_when": "pytest tests/test_import.py && a sample PDF appears in the library view" },
    { "id": "full-text-search", "status": "todo",     "goal": "search document text and rank hits",   "done_when": "query returns ranked results with snippets" },
    { "id": "cite-answers", "status": "todo",         "goal": "answers carry source citations",        "done_when": "every answer renders at least one clickable citation" }
  ]
}
```

| Campo | Propósito |
|-------|-----------|
| `active` | A única feature que a sessão atual pode tocar; vazio significa escolher uma e defini-la |
| `features[].id` | Slug estável para o qual o `task_id` do contrato de escopo aponta |
| `features[].status` | `todo`, `in_progress`, `done`, `blocked`; apenas uma `in_progress` por vez |
| `features[].goal` | Uma frase que o revisor pode verificar |
| `features[].done_when` | A linha de aceitação que muda `in_progress` para `done` |

Duas regras tornam a lista estrutural (load-bearing) em vez de decorativa. Primeiro, o invariante "no máximo uma `in_progress`" é ele próprio uma checagem de inicialização (Fase 14 · 33): se a lista mostrar duas, a sessão recusa iniciar até que um humano resolva. Segundo, a lista de features é um arquivo, não uma mensagem de chat, porque o chat rola para fora do contexto e o arquivo persiste entre sessões e entre agentes. O handoff (Fase 14 · 40) grava o status da feature concluída de volta para `done` para que a próxima sessão abra com um quadro preciso em vez de redescobrir o que falta.

O contrato e a lista compõem-se por menor privilégio, a mesma fusão descrita abaixo: os `allowed_files` do contrato de tarefa devem ficar dentro do que quer que a feature ativa toque, nunca fora dela.

```figure
wb-scope-bounce
```

## Construa na prática

`code/main.py` implementa:

- Esquema de `scope_contract.json` (subconjunto de JSON Schema, arrays de globs).
- Um parser de diff que transforma uma lista de arquivos tocados mais uma lista de comandos executados em um `RunSummary`.
- Um `scope_check` que retorna `(violations, in_scope, off_scope)` contra o contrato.
- Duas execuções de demonstração: uma que permanece no escopo, outra que transborda. O verificador sinaliza o transbordamento com o arquivo exato e o motivo.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: o contrato, as duas execuções, os vereditos por execução e um `scope_report.json` salvo.

## Padrões de produção na prática

Um praticante rodando "specsmaxxing" (contratos de escopo em YAML antes de invocar o agente) relata que a taxa de desvios (rabbit-hole rate) caiu de 52% para 21% em três semanas sem mudar o agente. O contrato fez o trabalho, não o modelo. Três padrões fazem o ganho se manter.

**Orçamentos de violação, não falhas binárias.** O `agent-guardrails` (a barreira de merge OSS usada por Claude Code, Cursor, Windsurf e Codex via MCP) entrega um `violationBudget` por tarefa: pequenos deslizes de escopo dentro do orçamento são exibidos como avisos; apenas quando o orçamento é excedido a barreira de merge recusa. Combine com `violationSeverity: "error" | "warning"`. O orçamento é a diferença entre uma barreira que vai para produção e uma barreira que é desativada pela equipe que a odiou.

**Assimetria de severidade por família de caminhos.** Escritas fora do escopo em `docs/**` são normalmente `warn`; escritas fora do escopo em `scripts/**`, `migrations/**`, `config/prod/**` são sempre `block`. Essa assimetria precisa viver no contrato, não no runtime, porque é específica do projeto e muda por tarefa.

**Orçamentos de tempo e rede ao lado de orçamentos de arquivos.** Um campo `time_budget_minutes` limita o tempo de relógio; o runtime recusa continuar além dele sem nova aprovação. Uma allowlist `network_egress` em hostnames impede que o agente acesse silenciosamente uma API externa que não fazia parte da tarefa. Essas também são dimensões de escopo; os globs de arquivos são necessários, não suficientes.

**Semântica de fusão multi-contrato (menor privilégio).** Quando dois contratos de escopo se aplicam (por exemplo, um contrato do projeto inteiro mais um específico da tarefa), a fusão é: **interseção** de `allowed_files` (ambos os contratos devem permitir o caminho), **união** de `forbidden_files` (qualquer um pode proibir), `time_budget_minutes` é o mais restritivo (`min`), `approvals_required` acumula. `network_egress` é `None` para nenhuma imposição, `[]` para negar-tudo, `[...]` como uma allowlist; na fusão, `None` cede ao outro lado, duas listas fazem interseção e negar-tudo continua negar-tudo. Declare isso no esquema do contrato para que a fusão seja mecânica e revisável.

## Use na prática

Padrões de produção:

- **Comandos de barra do Claude Code.** Um comando `/scope` grava o contrato e o fixa como contexto da sessão. Subagentes leem o contrato antes de agir.
- **GitHub PRs.** Envie o contrato como um arquivo JSON no corpo do PR ou como um artefato commitado. O CI executa o verificador de escopo contra o diff de merge.
- **Interrupções do LangGraph.** Uma violação de escopo dispara uma interrupção; o handler pergunta ao humano se o contrato precisa crescer ou se o agente precisa recuar.

O contrato viaja com a tarefa. Quando a tarefa fecha, o contrato é arquivado em `outputs/scope/closed/`.

## Entregue

`outputs/skill-scope-contract.md` gera um contrato de escopo para a descrição de uma tarefa e um verificador consciente de globs que roda no CI em todo diff de agente.

## Exercícios

1. Adicione um campo `network_egress` listando hosts externos permitidos. Recuse execuções que toquem outros hosts.
2. Estenda o verificador para falhar de forma branda em `docs/**` e rígida em `scripts/**`. Justifique a assimetria.
3. Faça o contrato derivar `allowed_files` a partir de um campo `goal` usando um conjunto estático de regras (sem LLM). O que dá errado no primeiro caso de borda?
4. Adicione um `time_budget_minutes` e recuse continuar quando o tempo de relógio o exceder.
5. Execute dois contratos contra o mesmo diff. Qual é a semântica de fusão correta quando ambos se aplicam?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Contrato de escopo | "O briefing da tarefa" | JSON por tarefa listando arquivos permitidos/proibidos, aceitação, rollback |
| Scope creep | "Ele também tocou..." | Arquivos fora do contrato alterados na mesma tarefa |
| Plano de rollback | "Podemos reverter" | O runbook de um parágrafo do operador para interromper e reverter |
| Fronteira de aprovação | "Precisa de assinatura" | Uma ação listada no contrato como exigindo aprovação humana explícita |
| Verificação de diff | "Auditoria de caminhos" | Comparar arquivos tocados contra os globs do contrato |

## Leitura complementar

- [LangGraph human-in-the-loop interrupts](https://langchain-ai.github.io/langgraph/concepts/human_in_the_loop/)
- [OpenAI Agents SDK tool approval policies](https://platform.openai.com/docs/guides/agents-sdk)
- [logi-cmd/agent-guardrails — merge gates and scope validation](https://github.com/logi-cmd/agent-guardrails) — orçamentos de violação, níveis de severidade
- [Dev|Journal, Preventing AI Agent Configuration Drift with Agent Contract Testing](https://earezki.com/ai-news/2026-05-05-i-built-a-tiny-ci-tool-to-keep-ai-agent-configs-from-drifting-in-my-repo/) — modo `--strict` sem dependências externas
- [Agentic Coding Is Not a Trap (production logs)](https://dev.to/jtorchia/agentic-coding-is-not-a-trap-i-answered-the-viral-hn-post-with-my-own-production-logs-33d9) — evidências de specsmaxxing: 52% → 21%
- [OpenCode permission globs](https://opencode.ai/docs/agents/) — escopo granular por permissão
- [Knostic, AI Coding Agent Security: Threat Models and Protection Strategies](https://www.knostic.ai/blog/ai-coding-agent-security) — escopo como parte do menor privilégio
- [Augment Code, AI Spec Template](https://www.augmentcode.com/guides/ai-spec-template) — sistema de fronteiras em três níveis (must/ask/never)
- Fase 14 · 27 — defesas contra prompt injection que se combinam com travas de escopo
- Fase 14 · 33 — o conjunto de regras que este contrato especializa por tarefa
- Fase 14 · 38 — a barreira de verificação para a qual o verificador reporta
