# Loops de Feedback em Tempo de Execução

> Agentes que não enxergam a saída real dos comandos ficam no achismo. Um runner de feedback captura stdout, stderr, código de saída e tempo de execução em um registro estruturado que o próximo turno consegue ler. Assim, o agente reage a fatos em vez de reagir à própria previsão dos fatos.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 32 (Workbench Mínimo), Fase 14 · 35 (Script de Inicialização)
**Tempo:** ~50 minutos

## Objetivos de aprendizagem

- Distinguir feedback em tempo de execução de telemetria de observabilidade.
- Construir um runner de feedback que encapsula comandos de shell e persiste registros estruturados.
- Truncar saídas grandes de forma determinística para manter o loop dentro do orçamento de tokens.
- Recusar o avanço do loop quando o feedback estiver ausente.

## O problema

O agente diz "executando os testes agora". A mensagem seguinte diz "todos os testes passaram". A realidade é que nenhum teste rodou. O agente imaginou a saída, ou executou o comando e nunca leu o resultado, ou leu o resultado e truncou silenciosamente a linha de falha.

Um runner de feedback elimina essa lacuna. Todo comando passa pelo runner. Todo registro carrega o comando, o stdout e o stderr capturados, o código de saída, a duração em tempo real e uma nota de uma linha do agente. O agente lê o registro no próximo turno. O portão de verificação lê os registros ao final da tarefa.

## O conceito

```mermaid
flowchart LR
  Agent[Loop do Agente] --> Runner[run_with_feedback.py]
  Runner --> Shell[subprocess]
  Shell --> Capture[stdout / stderr / exit / duration]
  Capture --> Record[feedback_record.jsonl]
  Record --> Agent
  Record --> Gate[Portão de Verificação]
```

### O que entra em um registro de feedback

| Campo | Por que importa |
|-------|-----------------|
| `command` | `argv` exato, sem surpresas de expansão do shell |
| `stdout_tail` | Últimas N linhas, truncamento determinístico |
| `stderr_tail` | Últimas N linhas, separadas do stdout |
| `exit_code` | O sinal inequívoco de sucesso |
| `duration_ms` | Expõe sondagens lentas e processos fora de controle |
| `started_at` | Carimbo de data/hora para replay |
| `agent_note` | Uma linha que o agente escreve sobre o que esperava |

### O truncamento é determinístico

Um log de 50 MB destrói o loop. O runner trunca início e fim com um marcador `...truncated N lines...`, de forma determinística, para que a mesma saída sempre produza o mesmo registro. Sem amostragem; as partes que o agente precisa ver (erro final, resumo final) ficam no final.

### Feedback versus telemetria

Telemetria (Fase 14 · 23, convenções OTel GenAI) serve para operadores humanos revisarem execuções ao longo do tempo. Feedback serve para o próximo turno desta execução. Eles compartilham campos, mas vivem em arquivos diferentes com retenções diferentes.

### Recusar o avanço sem feedback

Se o runner falhar antes de capturar a saída, o registro traz `exit_code: null` e `error: <reason>`. O loop do agente deve se recusar a declarar sucesso diante de um código de saída `null`. Sem código de saída, sem progresso.

```figure
wb-feedback-loop
```

## Construa na prática

`code/main.py` implementa:

- `run_with_feedback(command, agent_note)` que encapsula `subprocess.run`, captura stdout/stderr/exit/duration, trunca de forma determinística e acrescenta em `feedback_record.jsonl`.
- Um pequeno carregador que lê o JSONL em streaming para uma lista Python.
- Uma demonstração que executa três comandos (sucesso, falha, lento) e imprime o último registro de cada comando.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: três registros de feedback acrescentados a `feedback_record.jsonl`, com o último de cada impresso diretamente no terminal. Acompanhe o arquivo entre reexecuções para ver o loop acumular registros.

## Padrões de produção na prática

Três padrões fortalecem o runner o suficiente para ir para produção.

**Ocultar segredos na escrita, não na leitura.** Qualquer registro que toque stdout ou stderr pode vazar segredos. O runner aplica uma etapa de ocultação antes de gravar no JSONL: remove linhas que correspondam a `^Bearer `, `password=`, `api[_-]?key=`, `AKIA[0-9A-Z]{16}` (AWS), `xox[baprs]-` (Slack). Ocultar apenas na leitura é uma armadilha; o arquivo em disco é o que um invasor alcança. Audite os padrões de ocultação trimestralmente em relação aos formatos de segredo observados no runtime de produção.

**Política de rotação, não um único arquivo.** Limite `feedback_record.jsonl` a 1 MB por arquivo; ao exceder, rotacione para `.1`, `.2` e descarte `.5`. O loop do agente lê apenas o arquivo atual, mantendo o custo em tempo de execução limitado. O armazenamento de artefatos de CI recebe o conjunto rotacionado completo. Sem rotação, o arquivo vira um gargalo a cada chamada do carregador.

**ID de comando pai para cadeias de retentativa.** Todo registro recebe `command_id`; retentativas carregam `parent_command_id` apontando para a tentativa anterior. Tanto a lista de "tentativas falhas" do revisor (Fase 14 · 40) quanto a auditoria do portão de verificação seguem essa cadeia. Sem esse vínculo, retentativas parecem sucessos independentes e a auditoria esconde o histórico de falhas.

## Use na prática

Padrões de produção:

- **Ferramenta Bash do Claude Code.** A ferramenta já captura stdout, stderr, código de saída e duração. O runner desta lição é o equivalente agnóstico de framework para qualquer produto de agente.
- **Nós do LangGraph.** Encapsule qualquer nó de shell no runner para que o registro persista fora do estado do grafo.
- **Logs de CI.** Envie o JSONL para o armazenamento de artefatos do seu CI; revisores podem reproduzir qualquer comando sem reexecutar a sessão.

O runner é um wrapper fino que sobrevive a qualquer migração de framework porque é dono do formato do registro.

## Entregue

`outputs/skill-feedback-runner.md` gera um `run_with_feedback.py` específico do projeto com o orçamento de truncamento adequado, um escritor JSONL conectado ao workbench e um carregador que o agente lê a cada turno.

## Exercícios

1. Adicione um campo `cwd` por registro para que o mesmo comando executado a partir de diretórios diferentes seja distinguível.
2. Adicione uma etapa de `redaction` que remova linhas correspondentes a `^Bearer ` ou `password=`. Teste com um registro de fixture.
3. Limite o tamanho total de `feedback_record.jsonl` a 1 MB rotacionando para arquivos `.1`, `.2`. Defenda a política de rotação.
4. Adicione um `parent_command_id` para que cadeias de retentativa fiquem visíveis: qual comando produziu a entrada que o comando seguinte consumiu.
5. Envie o JSONL para uma pequena TUI que destaque o último código de saída diferente de zero. Liste oito recursos essenciais que a TUI precisa mostrar para ser útil em uma revisão.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Registro de feedback | "Log de execução" | Entrada JSONL estruturada com comando, saída, código de saída e duração |
| Truncamento de cauda | "Cortar o log" | Captura determinística de início+fim para que os registros caibam no orçamento de tokens |
| Recusa em nulo | "Bloquear se faltar dado" | O loop não deve avançar quando `exit_code` for nulo |
| Nota do agente | "Tag de expectativa" | A previsão de uma linha que o agente escreve antes de ler o resultado |
| Separação de telemetria | "Dois arquivos de log" | Feedback para o próximo turno, telemetria para o operador |

## Leitura complementar

- [OpenTelemetry GenAI semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/)
- [Anthropic, Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- [Guardrails AI x MLflow — deterministic safety, PII, quality validators](https://guardrailsai.com/blog/guardrails-mlflow) — padrões de ocultação como testes de regressão
- [Aport.io, Best AI Agent Guardrails 2026: Pre-Action Authorization Compared](https://aport.io/blog/best-ai-agent-guardrails-2026-pre-action-authorization-compared/) — captura pré/pós-ferramenta
- [Andrii Furmanets, AI Agents in 2026: Practical Architecture for Tools, Memory, Evals, Guardrails](https://andriifurmanets.com/blogs/ai-agents-2026-practical-architecture-tools-memory-evals-guardrails) — superfícies de observabilidade
- Fase 14 · 23 — convenções OTel GenAI para o lado de telemetria
- Fase 14 · 24 — plataformas de observabilidade de agentes (Langfuse, Phoenix, Opik)
- Fase 14 · 33 — a regra que exige feedback antes de declarar conclusão
- Fase 14 · 38 — o portão de verificação que lê o JSONL
