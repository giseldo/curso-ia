# Escala em produção — filas, checkpoints, durabilidade

> Escalar sistemas multiagente para milhares de execuções concorrentes exige **execução durável** — filas de trabalho mais checkpoints, de modo que qualquer worker possa retomar qualquer execução após qualquer queda, desde que haja tratamento de lease, efeitos colaterais idempotentes e replay determinístico. O runtime do LangGraph é o exemplo de referência: ele grava um checkpoint após cada super-step, indexado por `thread_id` (Postgres por padrão); quedas de worker liberam um lease e outro worker retoma. Agentes podem dormir indefinidamente esperando uma entrada humana. O **MegaAgent** (arXiv:2408.09955) rodou uma fila produtor-consumidor por agente com três estados (Idle / Processing / Response) e coordenação em duas camadas (chat intragrupo + chat administrativo entre grupos). **Fiber/async** vence thread-por-job no streaming de LLM: threads ficam ociosas 99% do tempo esperando tokens, enquanto fibers cedem cooperativamente em I/O. Contraponto: "Scaling Agentic Software", de Ashpreet Bedi, defende **FastAPI + Postgres e mais nada** até que a carga prove o contrário — arquiteturas simples vão mais longe do que se espera. Esta lição constrói um log de checkpoints durável, uma fila de trabalho por agente com transições de estado, uma demo async vs threads, e firma a regra pragmática "comece simples".

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib, `asyncio`, `sqlite3`), TypeScript
**Pré-requisitos:** Fase 16 · 09 (Redes swarm paralelas), Fase 16 · 13 (Memória compartilhada)
**Tempo:** ~75 minutos

## O problema

Um protótipo multiagente funciona em um laptop, com três agentes em um event loop em memória. Você vai para produção:

- Agentes às vezes rodam por horas (pesquisas longas, esperas com humano no loop).
- Processos worker caem. Reiniciar perde o estado.
- O pico de carga é 10x a média; você precisa de escala horizontal.
- Usuários pagam por execução de agente; você precisa de semântica exactly-once para a cobrança.

O event loop em memória não faz nada disso. Você precisa de uma camada de execução durável por baixo. As opções canônicas de 2026 são:

1. Um motor de workflow com checkpoints (Temporal, runtime do LangGraph).
2. Uma fila de mensagens com um armazenamento de estado (Postgres + SQS/RabbitMQ).
3. Frameworks de modelo de atores (produtor-consumidor por agente do MegaAgent).
4. FastAPI + Postgres feito à mão (o argumento de Bedi).

Esta lição constrói uma miniatura de cada um.

## O conceito

### Execução durável, o padrão

Um motor de execução durável persiste o estado completo do programa após cada "passo" (super-step, na linguagem do LangGraph). Em caso de queda:

```
worker crashes mid-step
  -> lease timeout
  -> another worker picks up the thread_id
  -> resumes from last checkpoint
  -> no duplicate side effects
```

Requisitos para que isso funcione:

- **Estado serializável.** Todo o estado do agente precisa ser persistível. Closures de funções com conexões de banco de dados ativas não sobrevivem.
- **Retomada determinística.** Dados o mesmo estado e as mesmas entradas, o agente produz as mesmas ações (ou delega a um oráculo determinístico externo para as chamadas de LLM).
- **Efeitos colaterais idempotentes.** Chamadas externas (chamadas de ferramenta, pagamentos) devem ser idempotentes ou usar uma chave de deduplicação.

O LangGraph grava um checkpoint após cada super-step; o Temporal grava após cada activity; o Restate usa journals com event sourcing. Os três implementam o mesmo padrão.

### Um runtime com checkpoint por passo

O runtime do LangGraph é o exemplo trabalhado: cada agente tem um `thread_id`; o estado é um dict tipado; cada super-step grava uma linha na tabela de checkpoints. Ao retomar, o runtime reproduz a partir do último checkpoint, não do zero. Agentes podem chamar `interrupt()` esperando entrada humana; o runtime persiste e libera o worker. Quando a entrada chega, qualquer worker pode retomar.

Este é o design de produção de referência em abril de 2026.

### A fila por agente do MegaAgent

O arXiv:2408.09955 descreve um experimento de escala: milhares de agentes concorrentes em um cluster. Arquitetura:

```
agent i:
  state ∈ {Idle, Processing, Response}
  in_queue   <- messages addressed to agent i
  out_queue  -> replies + side effects

coordinators:
  intra-group chat  (agents in the same group)
  inter-group admin chat  (high-level routing)
```

A coordenação em duas camadas permite que a conversa intragrupo seja densa enquanto a intergrupos permanece esparsa — o padrão usado para manter o custo linear com milhares de agentes.

### Async vs thread-por-job

Chamadas de LLM são limitadas por I/O. Uma thread esperando o próximo token fica ociosa 99% do tempo. Threads custam ~1 MB de RAM cada; com 10.000 chamadas concorrentes, são 10 GB só de pilhas.

Fibers (`asyncio` do Python, goroutines do Go, `tokio` do Rust) cedem cooperativamente em I/O. As mesmas 10.000 chamadas cabem confortavelmente no processo. Na escala de agentes LLM, async não é uma otimização — é a arquitetura.

Exceção: o pós-processamento limitado por CPU (embedding, truques de tokenizer) ainda quer threads ou processos. Separe sua camada de I/O da sua camada de CPU.

### O contraponto de Bedi

"Scaling Agentic Software" (Ashpreet Bedi, 2026) argumenta que a maioria das equipes faz over-engineering antes de ter medido a carga. O padrão pragmático:

- FastAPI + Postgres.
- Cada execução de agente é uma linha; o estado é atualizado in-place com concorrência otimista.
- Jobs em segundo plano via `pg_notify` ou um worker Celery simples.
- Política de retry no código da aplicação.

Para cargas abaixo de ~100 execuções de agente concorrentes em tarefas gerenciáveis, isso costuma ser tudo de que você precisa. Faça upgrade quando medir que está falhando.

A regra: adote frameworks de execução durável quando encontrar um problema concreto que arquiteturas simples não resolvem. A adoção prematura queima tempo em cerimônias que não compensam.

### Semântica exactly-once

Para execuções de agente pagas, você precisa de "exactly-once efetivo" (entrega at-least-once + consumidor idempotente). Os movimentos de engenharia:

- **Chave de dedup por execução.** Inclua-a em toda chamada com efeito colateral.
- **Padrão outbox.** Efeitos colaterais escrevem primeiro em uma tabela, e depois um processo separado os executa. Ambas as etapas idempotentes.
- **Transações compensatórias.** Quando um efeito colateral tem sucesso mas a escrita de rastreamento falha, agende uma compensação.

São padrões de engenharia de banco de dados, não específicos de LLM. O imposto do LLM é só que as chamadas são lentas; todo o resto é sistema distribuído padrão.

### Implantação rainbow

O sistema de pesquisa multiagente da Anthropic usa "implantações rainbow": várias versões do runtime do agente rodam concorrentemente para que agentes de longa duração não precisem ser encerrados a cada deploy de código. Faça canary de novas versões em uma fatia do tráfego; aposente versões antigas quando seus agentes terminarem.

É padrão para sistemas de longa duração com estado; a adaptação de 2026 é que os agentes podem viver por horas, então os ciclos de deploy precisam acomodar isso.

### O checklist canônico de produção

- Estado durável (checkpoints, snapshots, ou outbox + log reproduzível).
- Efeitos colaterais idempotentes.
- Camada de I/O assíncrona para chamadas de LLM.
- Entrega at-least-once com dedup.
- Deploy rainbow/canary para cargas com estado.
- Observabilidade: traces por agente, auditoria de super-steps, contador de retries.

```figure
sw-checkpoint-replay
```

## Construa na prática

`code/main.py` implementa:

- `CheckpointStore` — log de checkpoints apoiado em SQLite, com chaves de thread-id. Cada super-step anexa uma linha.
- `run_with_checkpoint(agent, thread_id)` — simula uma queda no meio da execução; um segundo worker retoma do último checkpoint.
- `AgentQueue` — máquina de estados Idle / Processing / Response por agente, com uma pequena fila de trabalho.
- `demo_async_vs_threads()` — executa 500 "chamadas de LLM" simuladas concorrentes via asyncio e via threads; reporta tempo de relógio e pico de memória (aproximado).

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: a retomada do checkpoint tem sucesso após a queda simulada; a versão async trata 500 chamadas concorrentes em < 1 s; a versão com threads leva vários segundos e usa ordens de magnitude mais memória por unidade concorrente.

## Use na prática

`outputs/skill-scaling-advisor.md` aconselha sobre a escolha de execução durável: FastAPI + Postgres, runtime do LangGraph, Temporal ou customizado. Calibrado por carga, necessidades de retenção de estado e frequência de deploy.

## Entregue

Endurecimento canônico de produção:

- **Comece simples (regra de Bedi).** FastAPI + Postgres até medir que está falhando.
- **Instrumente tudo antes de otimizar.** Histograma de latência por execução, tempo por passo, contagem de retries, categorização de falhas.
- **Padrão outbox para efeitos colaterais.** Especialmente pagamentos e chamadas de API externas.
- **Deploys rainbow.** Nunca encerre execuções de agente em andamento durante deploys.
- **Adote motores de execução durável (Temporal / LangGraph / Restate) quando** encontrar problemas específicos: esperas de horas com humano no loop, coordenação entre regiões, políticas complexas de retry/compensação.
- **Async para a camada de I/O.** Threads apenas para pós-processamento limitado por CPU.

## Exercícios

1. Execute `code/main.py`. Confirme que a retomada do checkpoint funciona; meça a diferença de concorrência entre async e threads.
2. Implemente uma tabela **outbox**: toda chamada de ferramenta escreve primeiro no outbox, e depois uma goroutine/task separada executa. Verifique a idempotência executando a chamada de ferramenta duas vezes.
3. Simule um **deploy rainbow**: duas versões de runtime concorrentes; roteie metade dos novos thread_ids para cada uma; confirme que as threads em andamento na versão antiga não são interrompidas.
4. Leia a documentação do runtime do LangGraph (link abaixo). Identifique quais recursos do runtime levariam mais tempo para replicar em uma versão feita à mão com FastAPI + Postgres. Isso é motivo para adotar, ou você pode adiar?
5. Leia o MegaAgent (arXiv:2408.09955), Seção 3. A coordenação em duas camadas (chat intragrupo + chat administrativo entre grupos) é explícita. Esboce como você a mapearia para uma fila de mensagens com duas famílias de filas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Execução durável | "Persistir o estado do programa" | O motor grava o estado após cada super-step; a recuperação de quedas é determinística. |
| Super-step | "Fronteira transacional" | Unidade de trabalho entre checkpoints. Termo do LangGraph. |
| thread_id | "Identificador da execução do agente" | Chave que liga checkpoints e a lógica de retomada. |
| Idempotência | "Seguro para tentar de novo" | Repetir um efeito colateral produz o mesmo resultado de uma única tentativa. |
| Padrão outbox | "Desacoplar efeitos colaterais" | Escreve a intenção em uma tabela; um executor separado realiza e marca como concluído. |
| Entrega at-least-once | "Duplicatas possíveis" | Semântica de fila de mensagens; a chave de dedup torna o consumidor efetivamente once. |
| Deploy rainbow | "Versões sobrepostas" | Várias versões de runtime concorrentes durante cargas de longa duração. |
| Fiber assíncrono | "Cessão cooperativa" | Concorrência em modo usuário; barata comparada a threads em cargas limitadas por I/O. |
| Checkpoint | "Snapshot de estado" | Estado serializado na fronteira de um super-step; chave para retomar. |

## Leitura complementar

- [LangChain — The runtime behind production deep agents](https://www.langchain.com/conceptual-guides/runtime-behind-production-deep-agents) — design do runtime do LangGraph
- [MegaAgent](https://arxiv.org/abs/2408.09955) — fila produtor-consumidor por agente; coordenação em duas camadas com milhares de agentes concorrentes
- [Matrix](https://arxiv.org/abs/2511.21686) — framework descentralizado com filas de mensagens como substrato de coordenação
- [Temporal docs](https://docs.temporal.io/) — o motor de workflow de referência para execução durável
- [Anthropic — Multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) — lições de produção, incluindo implantação rainbow
