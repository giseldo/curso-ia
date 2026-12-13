# O Workbench Mínimo de Agente

> O menor workbench útil tem três arquivos: um roteador raiz de instruções, um arquivo de estado e um quadro de tarefas. Todo o resto é empilhado por cima. Se um repositório não consegue sustentar esses três, nenhum modelo o salvará.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 31 (Por Que Modelos Capazes Ainda Falham)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Definir os três arquivos que formam o workbench mínimo viável.
- Explicar por que um roteador raiz curto supera um `AGENTS.md` longo e monolítico.
- Construir um arquivo de estado que o agente possa ler a cada turno e escrever ao final.
- Construir um quadro de tarefas que sobreviva a trabalhos multi-sessão sem histórico de chat.

## O problema

A maioria das equipes tenta criar um workbench escrevendo um `AGENTS.md` de 3.000 linhas e dando o assunto por encerrado. O modelo carrega o arquivo, ignora as partes que não consegue resumir e continua falhando nas mesmas superfícies em que sempre falhou.

Você precisa do oposto. Um arquivo raiz minúsculo que roteia o agente para arquivos mais profundos apenas quando relevante. Estado durável que o agente lê antes de agir e escreve depois. Um quadro de tarefas que diz o que está em andamento, o que está bloqueado e o que vem a seguir.

Três arquivos. Cada um com uma função. Cada um legível por máquina o suficiente para evoluir para um sistema real depois.

## O conceito

```mermaid
flowchart LR
  Agent[Agent Loop] --> Router[AGENTS.md]
  Router --> State[agent_state.json]
  Router --> Board[task_board.json]
  State --> Agent
  Board --> Agent
```

### AGENTS.md é um roteador, não um manual

Um bom `AGENTS.md` é curto. Ele aponta o agente para:

- O arquivo de estado (onde você está).
- O quadro de tarefas (o que falta).
- As regras mais profundas (em `docs/agent-rules.md`).
- O comando de verificação (como saber se funciona).

Qualquer coisa mais longa vai para documentos mais profundos, carregados apenas quando necessário. Manuais longos são ignorados. Roteadores curtos são seguidos.

### agent_state.json é o sistema de registro

O estado carrega: o ID da tarefa ativa, os arquivos tocados, as premissas assumidas, os bloqueios e a próxima ação. O agente o lê a cada turno. A próxima sessão o lê em vez de reproduzir o chat.

O estado vive em um arquivo porque o histórico de chat não é confiável. Sessões morrem. Conversas são truncadas. O arquivo não.

### task_board.json é a fila

O quadro de tarefas carrega cada tarefa com status `todo | in_progress | done | blocked`. É a fila da qual o agente puxa quando o estado está vazio, e a fila que você lê quando quer saber se o agente está no caminho certo.

Uma tarefa no quadro tem um id, um objetivo, um dono (`builder`, `reviewer` ou `human`) e critérios de aceitação. O quadro é pequeno de propósito: quando ele cresce além de uma tela, você tem um problema de planejamento, não um problema de quadro.

### Três arquivos são o piso, não o teto

Lições posteriores adicionam contratos de escopo, executores de feedback, barreiras de verificação, checklists de revisão e pacotes de handoff. Os três arquivos aqui são o que todos eles pressupõem.

```figure
wb-three-files
```

## Construa na prática

`code/main.py` grava o workbench mínimo em um repositório vazio e demonstra um único turno de agente que:

1. Lê `agent_state.json`.
2. Puxa a próxima tarefa de `task_board.json` se o estado estiver vazio.
3. Toca um único arquivo dentro do escopo.
4. Grava o estado atualizado de volta.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O script cria `workdir/` ao lado de si mesmo, cria os três arquivos, executa um turno e imprime o diff. Execute novamente para ver como o segundo turno continua de onde o primeiro parou.

## Use na prática

Dentro de produtos de agentes em produção, os mesmos três arquivos aparecem com nomes diferentes:

- **Claude Code:** `AGENTS.md` ou `CLAUDE.md` para o roteador, armazenamentos estilo `.claude/state.json` para estado, hooks para o quadro.
- **Codex / Cursor:** regras do workspace para o roteador, memória de sessão para estado, tarefas enfileiradas na barra lateral do chat para o quadro.
- **Agente Python customizado:** os mesmos arquivos que você acabou de escrever.

Os nomes mudam. O formato não.

## Padrões de produção na prática

O workbench mínimo sobrevive ao contato com monorepos reais quando três padrões são empilhados sobre ele. Eles são independentes; escolha os que o seu repositório realmente precisa.

**`AGENTS.md` aninhados com precedência do mais próximo.** A OpenAI mantém 88 arquivos `AGENTS.md` em seu repositório principal, um por subcomponente. Codex, Cursor, Claude Code e Copilot todos caminham do arquivo em edição em direção à raiz do repositório e concatenam cada `AGENTS.md` que encontram no caminho. Arquivos em subdiretórios estendem o arquivo raiz. O Codex adiciona `AGENTS.override.md` para substituir em vez de estender; o mecanismo de override é específico do Codex e deve ser evitado para trabalho multi-ferramenta. A medição da Augment Code é a frase que importa: os melhores arquivos `AGENTS.md` dão um salto de qualidade equivalente a subir de Haiku para Opus; os piores tornam a saída pior do que não ter arquivo algum.

**Antipadrões a recusar, mesmo quando parecem cobertura.** Instruções conflitantes derrubam silenciosamente o agente do modo interativo para o modo guloso (ICLR 2026 AMBIG-SWE: 48,8% → 28% de taxa de resolução); numere prioridades em vez de empilhá-las sem ordem. Regras de estilo não verificáveis ("siga o Google Python Style Guide") sem comando de aplicação deixam o agente inventar conformidade; pareie cada regra de estilo com o comando exato de lint. Começar com estilo em vez de comandos enterra o caminho de verificação; comandos primeiro, estilo por último. Escrever para humanos em vez de agentes desperdiça orçamento de contexto; concisão é uma qualidade.

**Symlinks entre ferramentas.** Um único arquivo raiz com symlinks (`ln -s AGENTS.md CLAUDE.md`, `ln -s AGENTS.md .github/copilot-instructions.md`, `ln -s AGENTS.md .cursorrules`) mantém cada agente de código na mesma fonte da verdade. O `nx ai-setup` do Nx automatiza isso entre Claude Code, Cursor, Copilot, Gemini, Codex e OpenCode a partir de uma única configuração.

## Entregue

`outputs/skill-minimal-workbench.md` gera o workbench de três arquivos para qualquer novo repositório: um roteador `AGENTS.md` ajustado ao projeto, um `agent_state.json` com as chaves certas e um `task_board.json` semeado com o backlog atual.

## Exercícios

1. Adicione um timestamp `last_run` ao `agent_state.json`. Recuse executar se o arquivo tiver mais de 24 horas, a menos que um operador confirme.
2. Adicione um campo `priority` ao quadro de tarefas e altere o puxador para sempre escolher o `todo` de maior prioridade.
3. Migre `task_board.json` para JSON Lines para que cada tarefa seja uma linha e os diffs fiquem limpos no controle de versão.
4. Escreva um `lint_workbench.py` que falhe se `AGENTS.md` tiver mais de 80 linhas ou referenciar um arquivo que não existe.
5. Decida qual dos três arquivos doeria mais perder. Defenda sua escolha.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Roteador | `AGENTS.md` | Arquivo raiz curto que aponta o agente para docs e arquivos mais profundos |
| Arquivo de estado | "As notas" | Registro legível por máquina de onde o agente está, escrito a cada turno |
| Quadro de tarefas | "O backlog" | Fila JSON de trabalho com status, dono e aceitação |
| Sistema de registro | "Fonte da verdade" | O arquivo que o workbench trata como autoritativo quando o chat acaba |

## Leitura complementar

- [agents.md — the open spec](https://agents.md/) — adotado por Cursor, Codex, Claude Code, Copilot, Gemini, OpenCode
- [Augment Code, A good AGENTS.md is a model upgrade. A bad one is worse than no docs at all](https://www.augmentcode.com/blog/how-to-write-good-agents-dot-md-files) — saltos de qualidade medidos
- [Blake Crosley, AGENTS.md Patterns: What Actually Changes Agent Behavior](https://blakecrosley.com/blog/agents-md-patterns) — o que funciona empiricamente e o que não funciona
- [Datadog Frontend, Steering AI Agents in Monorepos with AGENTS.md](https://dev.to/datadog-frontend-dev/steering-ai-agents-in-monorepos-with-agentsmd-13g0) — precedência aninhada na prática
- [Nx Blog, Teach Your AI Agent How to Work in a Monorepo](https://nx.dev/blog/nx-ai-agent-skills) — geração de fonte única em seis ferramentas
- [The Prompt Shelf, AGENTS.md Best Practices: Structure, Scope, and Real Examples](https://thepromptshelf.dev/blog/agents-md-best-practices/) — ordenação de seções que sobrevive à revisão
- [Anthropic, Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- Fase 14 · 31 — os modos de falha que este mínimo absorve
- Fase 14 · 34 — o esquema de estado durável que esta lição antecipa
