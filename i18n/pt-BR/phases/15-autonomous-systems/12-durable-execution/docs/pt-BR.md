# Agentes de execução prolongada em segundo plano: Execução Durável

> Agentes de longo horizonte em produção não rodam em `while True`. Cada chamada de LLM se torna uma atividade com checkpoint, retry e replay. A integração do Temporal com o OpenAI Agents SDK atingiu GA em março de 2026. O Claude Code Routines (Anthropic) executa invocações agendadas do Claude Code sem um processo local persistente. As sessões pausam aguardando entrada humana, sobrevivem a deploys e retomam a partir do último checkpoint indexado por `thread_id`. Por trás dessa nova ergonomia está um padrão antigo — orquestração de workflows — com uma nova entrada: chamadas de LLM como atividades não determinísticas que precisam ser reproduzidas deterministicamente na recuperação.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, máquina de estados mínima de execução durável), TypeScript
**Pré-requisitos:** Fase 15 · 10 (Modos de permissão), Fase 15 · 01 (Agentes de longo horizonte)
**Tempo:** ~60 minutos

## O problema

Considere um agente que roda por quatro horas. Ele chama três ferramentas, solicita interação do usuário duas vezes e faz quarenta chamadas de LLM. Na metade do caminho, o host em que está rodando reinicia. O que acontece?

- Em um loop `while True` ingênuo: tudo é perdido. A execução recomeça do zero. As três chamadas de ferramentas (com efeitos colaterais reais) são executadas novamente. O usuário é solicitado novamente para aprovar coisas que já havia aprovado. Quarenta chamadas de LLM são cobradas novamente.
- Com execução durável: a execução retoma a partir do checkpoint mais recente. Atividades já concluídas não são reexecutadas; seus resultados são reproduzidos a partir do log durável. O usuário não precisa aprovar novamente o que já aprovou. As chamadas de LLM já feitas não são cobradas outra vez.

Esse é o mesmo padrão que motores de workflow entregam há uma década (Temporal, Cadence, Cherami da Uber). O que há de novo é que chamadas de LLM agora são um tipo de atividade — não determinísticas, caras e com efeitos colaterais — e se encaixam perfeitamente nesse padrão.

O tema central da lição: a confiabilidade em longo horizonte decai (o METR observa uma "degradação de 35 minutos" — a taxa de sucesso cai aproximadamente de forma quadrática com o horizonte). A execução durável possibilita execuções mais longas do que o perfil de confiabilidade suporta, o que é uma nova maneira de falhar com segurança se o design estiver correto, e sem segurança se o design estiver errado.

## O conceito

### Atividades, workflows e replay

- **Workflow**: código de orquestração determinístico. Define a sequência de atividades, as ramificações e as esperas. Deve ser determinístico para que possa ser reproduzido a partir do log de eventos sem divergências inesperadas.
- **Atividade (Activity)**: uma unidade de trabalho não determinística e potencialmente sujeita a falhas. Chamada de LLM, chamada de ferramenta, escrita em arquivo, requisição HTTP. Cada atividade é registrada com suas entradas e (assim que concluída) suas saídas.
- **Log de eventos (Event log)**: o armazenamento durável subjacente. Todo início, conclusão, falha, retry de atividade e toda decisão de workflow são registrados.
- **Replay**: na recuperação, o código do workflow é reexecutado desde o início; toda atividade que já foi concluída retorna seu resultado registrado sem ser executada novamente. Apenas as atividades que ainda não haviam sido concluídas são realmente executadas.

Isso tem a mesma forma que o React re-renderizando contra um DOM virtual, ou o Git reconstruindo uma árvore de trabalho a partir de commits. O determinismo no orquestrador é o que torna a durabilidade barata.

### Por que chamadas de LLM se encaixam no padrão

Chamadas de LLM são:
- Não determinísticas (temperatura > 0; mesmo com temperatura 0 há variação entre versões de modelos).
- Caras (dinheiro e latência).
- Potencialmente sujeitas a falhas (limites de taxa, timeouts).
- Com efeitos colaterais (se invocarem ferramentas).

Esse é exatamente o perfil de uma atividade. Envolver cada chamada de LLM como uma atividade oferece retry com backoff exponencial, checkpointing entre reinicializações e um rastro reproduzível para depuração.

### Checkpoints indexados por `thread_id`

LangGraph, Microsoft Agent Framework, Cloudflare Durable Objects e Claude Code Routines convergiram todos para o mesmo formato de API: um `thread_id` (ou equivalente) identifica a sessão; cada transição de estado é persistida em um backend (PostgreSQL por padrão, SQLite para desenvolvimento, Redis para cache); a retomada lê o checkpoint mais recente.

A escolha do backend importa:

- **PostgreSQL**: durável, consultável, sobrevive a deploys. Padrão para LangGraph.
- **SQLite**: apenas para desenvolvimento local; perde dados entre hosts.
- **Redis**: rápido, porém efêmero a menos que AOF/snapshot estejam configurados.
- **Cloudflare Durable Objects**: distribuído de forma transparente; escopo definido por uma chave única; sobrevive por horas ou semanas.

### Entrada humana como um estado de primeira classe

O modelo propose-then-commit (Lição 15) exige um estado durável de "aguardando humano". O workflow pausa, a fila externa mantém a requisição pendente e uma aprovação retoma exatamente daquele ponto. Sem durabilidade, isso é apenas melhor esforço; com ela, uma aprovação feita durante a madrugada chega e o workflow continua pela manhã.

### A degradação de 35 minutos

O METR observou que toda classe de agente medida apresenta queda de confiabilidade após ~35 minutos de operação contínua. Dobrar a duração da tarefa aproximadamente quadruplica a taxa de falhas. A execução durável não corrige isso; ela permite que você execute por mais tempo do que o perfil de confiabilidade suporta. O padrão seguro é combinar durabilidade com checkpoints que exigem um novo HITL na reentrada e com kill switches de orçamento (Lição 13) que limitam a computação total independentemente do tempo de relógio.

### Quando a execução durável é a resposta errada

- Execuções menores que alguns minutos sem entrada humana. O overhead é maior que o benefício.
- Recuperação de informações estritamente somente leitura.
- Tarefas em que a corretude exige execução ponta a ponta dentro de uma única janela de contexto (algumas tarefas de raciocínio; alguma geração em uma única etapa).

```figure
memory-consolidation
```

## Use na prática

`code/main.py` implementa um motor mínimo de execução durável em Python stdlib. Ele suporta:

- Decorador `@activity` que registra entradas e saídas em um log de eventos JSON.
- Uma função de workflow que sequencia atividades.
- Uma função `run_or_replay(workflow, event_log)` que reproduz atividades concluídas sem reexecutá-las.

O driver simula um workflow de três atividades, falha na metade e mostra (a) um retry ingênuo reexecutando tudo versus (b) um replay executando apenas a atividade faltante.

## Entregue

`outputs/skill-durable-execution-review.md` analisa uma proposta de deploy de agente de execução prolongada quanto ao formato correto de execução durável: atividades, determinismo, backend de checkpoint, estado de entrada humana e política de HITL na retomada.

## Exercícios

1. Execute `code/main.py`. Observe a diferença na contagem de execução de atividades entre o retry ingênuo e o replay. Altere o ponto de falha e mostre que a contagem no replay muda proporcionalmente.

2. Converta o motor didático para usar `thread_id` explicitamente. Simule duas sessões concorrentes compartilhando o motor e confirme que seus logs de eventos não colidem.

3. Pegue uma atividade no motor didático. Introduza um não determinismo (um timestamp de relógio dentro de uma decisão do workflow). Demonstre a divergência no replay. Explique como motores reais lidam com isso (registro de efeitos colaterais, APIs `Workflow.now()`).

4. Leia o post da LangChain "Runtime behind production deep agents". Liste cada estado que o runtime persiste e nomeie qual modo de falha cada um cobre.

5. Projete uma política de checkpoint para uma tarefa autônoma de codificação de 6 horas. Onde você faz checkpoint? Como é a retomada após falha? O que exige um novo HITL?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Workflow | "Script do agente" | Código de orquestração determinístico; reproduzível a partir do log de eventos |
| Atividade | "Um passo" | Unidade não determinística (chamada de LLM, chamada de ferramenta); registrada antes e depois |
| Log de eventos | "Armazenamento de apoio" | Registro durável de cada transição de estado |
| Replay | "Retomar" | Reexecutar workflow; atividades concluídas retornam resultados registrados sem reexecução |
| Checkpoint | "Ponto de salvamento" | Estado persistido indexado por thread_id; o mais recente vence na retomada |
| thread_id | "Chave de sessão" | Identificador que delimita o escopo do estado durável |
| Degradação de 35 minutos | "Queda de confiabilidade" | METR: taxa de sucesso cai ~quadraticamente com o horizonte |
| Não determinismo | "Deriva no replay" | Relógio de parede, aleatoriedade, saída de LLM; deve ser registrado como efeito colateral |

## Leitura complementar

- [Anthropic — Claude Code Agent SDK: agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop) — orçamento, turnos e semântica de retomada.
- [Microsoft — Agent Framework: human-in-the-loop and checkpointing](https://learn.microsoft.com/en-us/agent-framework/workflows/human-in-the-loop) — formato do RequestInfoEvent.
- [LangChain — The Runtime Behind Production Deep Agents](https://www.langchain.com/conceptual-guides/runtime-behind-production-deep-agents) — requisitos concretos de runtime.
- [OpenAI Agents SDK + Temporal integration (Trigger.dev announcement)](https://trigger.dev) — formato de atividade para chamadas de LLM.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — a referência da degradação de 35 minutos.
