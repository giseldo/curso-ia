# Memória de Repositório e Estado Durável

> O histórico de chat é volátil. O repositório é durável. O workbench armazena o estado do agente em arquivos versionados para que a próxima sessão, o próximo agente e o próximo revisor leiam todos da mesma fonte da verdade.

**Tipo:** Construção
**Linguagens:** Python (stdlib + `jsonschema` opcional), TypeScript
**Pré-requisitos:** Fase 14 · 32 (Workbench Mínimo)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Definir o que pertence à memória de repositório e o que pertence ao histórico de chat.
- Criar JSON Schemas para `agent_state.json` e `task_board.json`.
- Construir um gerenciador de estado que carrega, valida, altera e persiste o estado de forma atômica.
- Usar o esquema para recusar escritas inválidas antes que elas corrompam o workbench.

## O problema

O agente termina uma sessão. O chat fecha. A próxima sessão abre e pergunta por onde começar. O modelo diz "deixe-me verificar os arquivos", lê notas obsoletas e refaz trabalho que já estava concluído. Ou pior, reescreve um arquivo finalizado porque ninguém avisou que ele estava pronto.

A solução do workbench é a memória de repositório: o estado vive em arquivos JSON no repositório, escritos sob um esquema, persistidos atomicamente e amigáveis a diffs na revisão de código. O chat é um feed transitório; o repositório é o sistema de registro.

## O conceito

```mermaid
flowchart LR
  Agent[Agent Loop] --> Manager[StateManager]
  Manager --> Schema[agent_state.schema.json]
  Schema --> Validate{valid?}
  Validate -- yes --> Write[agent_state.json]
  Validate -- no --> Reject[refuse + raise]
  Write --> Manager
```

### O que pertence à memória de repositório

| Pertence | Não pertence |
|----------|--------------|
| ID da tarefa ativa | Transcrições brutas de chat |
| Arquivos tocados nesta sessão | Traces de raciocínio em nível de token |
| Premissas assumidas pelo agente | "O usuário pareceu frustrado" |
| Bloqueios em aberto | Completações amostradas |
| Próxima ação | IDs de modelo específicos de fornecedor |

O teste é a durabilidade: isso seria útil daqui a três meses em uma reexecução de CI? Se sim, repositório. Se não, telemetria.

### Estado orientado a esquema (Schema-first)

O JSON Schema é o contrato. Sem ele, cada agente inventa novos campos, cada revisor aprende um novo formato e cada script de CI precisa tratar versões antigas como exceção. Com ele, uma escrita ruim é uma escrita recusada.

O esquema cobre:

- Chaves obrigatórias.
- Valores permitidos de `status`.
- Valores proibidos (ex.: `null` para arrays).
- Restrições de padrão (IDs de tarefa casam com `T-\d{3,}`).
- Campo de versão para migrações.

### Escritas atômicas

Escritas de estado precisam sobreviver a falhas parciais: escreva em um arquivo temporário, faça `fsync` e renomeie sobre o destino. O arquivo de estado é a fonte da verdade; um arquivo escrito pela metade é pior do que nenhum arquivo.

### Migrações

Quando o esquema mudar, entregue um script de migração junto com a atualização do esquema. O arquivo de estado carrega um campo `schema_version`; o gerenciador recusa carregar um arquivo de uma versão que ele não consegue migrar.

```figure
wb-state-persist
```

## Construa na prática

`code/main.py` implementa:

- `agent_state.schema.json` e `task_board.schema.json`.
- Um validador apenas em stdlib (subconjunto de JSON Schema: `required`, `type`, `enum`, `pattern`, `items`).
- `StateManager.load`, `StateManager.update`, `StateManager.commit` com escritas atômicas via arquivo temporário e renomeação.
- Uma demonstração que altera o estado, persiste, recarrega e comprova o ciclo completo.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O script escreve `workdir/agent_state.json` e `workdir/task_board.json`, altera-os ao longo de dois turnos e imprime o estado validado em cada passo.

## Padrões de produção na prática

Quatro padrões transformam o mínimo da lição em algo capaz de sobreviver a um monorepo multi-agente.

**Temp-and-rename atômico não é opcional.** Um relatório de bug de março de 2026 no projeto Hive documenta o modo de falha com clareza: `state.json` era escrito via `write_text()` e exceções eram capturadas e silenciadas. Escritas parciais deixavam sessões retomando sobre estado corrompido sem nenhum sinal. A correção é sempre: `tempfile.mkstemp` no mesmo diretório do destino, escrever, `fsync`, `os.replace` (renomeação atômica no POSIX e no Windows). O `atomic_write` desta lição faz exatamente isso.

**Chaves de idempotência em toda chamada de ferramenta não idempotente.** Se um agente quebra após chamar uma ferramenta, mas antes de salvar o checkpoint do resultado, a recuperação tenta a chamada novamente. Seguro para leituras; perigoso para e-mails, inserções em banco e uploads de arquivos. O padrão: registre cada ID de chamada de ferramenta antes da execução em um `pending_calls.jsonl`. Na retentativa, verifique o ID; se presente, pule a chamada e use o resultado em cache. Anthropic e LangChain destacam isso nas orientações de 2026; o checkpointer do LangGraph persiste escritas pendentes pelo mesmo motivo.

**Separe artefatos grandes do estado.** Não armazene CSVs, transcrições longas ou arquivos gerados dentro de `agent_state.json`. Salve o artefato como um arquivo separado (ou envie para armazenamento de objetos) e mantenha apenas o caminho no estado. Os checkpoints continuam pequenos e rápidos; os artefatos crescem de forma independente.

**Event sourcing para auditoria, snapshots para retomada.** Acrescente a um log de eventos (`state.events.jsonl`) a cada mutação; periodicamente tire um snapshot em `state.json`. A retomada lê o snapshot e reproduz quaisquer eventos após o timestamp do snapshot. Isso custa mais disco, mas permite reproduzir decisões do agente literalmente — essencial ao depurar execuções de longo horizonte. O Postgres usa a mesma ideia de log mais checkpoint na camada de armazenamento com seu WAL, embora em um nível muito mais baixo do que eventos de aplicação.

**Migrações de esquema ou recusa ao carregar.** O inteiro `schema_version` é o contrato. Quando o gerenciador carrega um arquivo em uma versão desconhecida, ele recusa a leitura. Entregue um script de migração junto com a subida do esquema; `tools/migrate_state.py` roda de forma idempotente a cada inicialização.

## Use na prática

Em produção:

- **Checkpointers do LangGraph.** Mesma ideia, armazenamento diferente. O checkpointer persiste o estado do grafo no SQLite, Postgres ou um backend customizado. O esquema que esta lição ensina é o que você usa quando o checkpointer falha e você precisa ler o estado manualmente.
- **Blocos de memória do Letta.** Blocos persistentes com esquemas estruturados (Fase 14 · 08). Mesma disciplina aplicada a personas de longa duração.
- **Session store do OpenAI Agents SDK.** Backends plugáveis, conscientes de esquema. O arquivo de estado desta lição é o backend de arquivo local.

## Entregue

`outputs/skill-state-schema.md` gera um par de JSON Schemas específico do projeto (estado + quadro), um `StateManager` em Python conectado a escritas atômicas e uma estrutura de migração para que a próxima atualização de esquema não quebre o workbench.

## Exercícios

1. Adicione um timestamp `last_human_touch`. Recuse qualquer escrita do agente dentro de cinco segundos após uma edição humana.
2. Estenda o validador para suportar `oneOf` para que uma tarefa possa ser uma tarefa de construção ou uma tarefa de revisão com campos obrigatórios diferentes.
3. Adicione um campo `schema_version` e escreva a migração da v1 para a v2 (renomear `blockers` para `risks`).
4. Mova o backend de armazenamento de um arquivo local para o SQLite. Mantenha a API do `StateManager` idêntica.
5. Execute dois agentes contra o mesmo arquivo de estado com uma corrida de escrita de 50 ms. O que dá errado e como a renomeação atômica salva você?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Memória de repositório | "Arquivo de notas" | Estado armazenado em arquivos rastreados no repo, sob esquema |
| Schema-first | "Validar entradas" | Definir o contrato antes do escritor, recusar deriva |
| Escrita atômica | "Apenas renomear" | Escrever em temp, fsync, renomear, para que falhas parciais não corrompam |
| Migração | "Subida de esquema" | Um script que transforma estado vN em estado v(N+1) |
| Sistema de registro | "Fonte da verdade" | O artefato que o workbench trata como autoritativo |

## Leitura complementar

- [JSON Schema specification](https://json-schema.org/specification.html)
- [LangGraph checkpointers](https://langchain-ai.github.io/langgraph/concepts/persistence/)
- [Letta memory blocks](https://docs.letta.com/v1-sdk/memory/memory-blocks)
- [Fast.io, AI Agent State Checkpointing: A Practical Guide](https://fast.io/resources/ai-agent-state-checkpointing/) — checkpointing schema-first com idempotência
- [Fast.io, AI Agent Workflow State Persistence: Best Practices 2026](https://fast.io/resources/ai-agent-workflow-state-persistence/) — controle de concorrência, TTL, event sourcing
- [Hive Issue #6263 — non-atomic state.json writes silently ignored](https://github.com/aden-hive/hive/issues/6263) — o modo de falha em um projeto real
- [eunomia, Checkpoint/Restore Systems: Evolution, Techniques, Applications](https://eunomia.dev/blog/2025/05/11/checkpointrestore-systems-evolution-techniques-and-applications-in-ai-agents/) — primitivas de CR da história de SOs aplicadas a agentes
- [Indium, 7 State Persistence Strategies for Long-Running AI Agents in 2026](https://www.indium.tech/blog/7-state-persistence-strategies-ai-agents-2026/)
- [Microsoft Agent Framework, Compaction](https://learn.microsoft.com/en-us/agent-framework/agents/conversations/compaction) — gerenciador de checkpoints de fornecedor
- Fase 14 · 08 — blocos de memória e computação em tempo de sono (sleep-time compute)
- Fase 14 · 32 — o mínimo de três arquivos que esta lição esquematiza
- Fase 14 · 40 — pacotes de handoff leem a partir do mesmo esquema
