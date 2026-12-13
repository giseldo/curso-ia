# Runtimes de Produção: Fila, Evento, Cron

> Agentes em produção executam em seis formatos de runtime: requisição-resposta, streaming, execução durável, fila em segundo plano, orientado a eventos e agendado. Escolha o formato antes de escolher o framework. A observabilidade é estrutural (load-bearing) em todos os formatos.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 13 (LangGraph), Fase 14 · 22 (Voz)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os seis formatos de runtime de produção e associar cada um a um framework / padrão de produto.
- Explicar por que a execução durável (LangGraph) importa para tarefas de longo horizonte.
- Descrever o runtime orientado a eventos e quando o Claude Managed Agents se encaixa.
- Explicar a afirmação de que a observabilidade é estrutural (load-bearing) para agentes multi-passo.

## O problema

Agentes em produção falham de maneiras que um Jupyter notebook não expõe: timeouts de rede no passo 37, usuário desliga no meio da chamada de voz, job cron morre na reinicialização da máquina, worker em segundo plano fica sem memória. O formato do runtime determina quais falhas são sobrevivíveis.

## O conceito

### Requisição-resposta (Request-response)

- HTTP síncrono. O usuário espera pela conclusão.
- Viável apenas para tarefas curtas (<30s).
- Stacks: Agno (Python + FastAPI), Mastra (TypeScript + Express/Hono/Fastify/Koa).
- Observabilidade: logs padrão de acesso HTTP + spans OTel.

### Streaming

- SSE ou WebSocket para saída progressiva.
- O LiveKit estende isso para WebRTC em voz/vídeo (Lição 22).
- Stacks: qualquer framework com suporte a streaming + um frontend que lide com SSE/WS.
- Observabilidade: temporização por chunk, latência do primeiro token, latência de cauda.

### Execução durável (Durable execution)

- Estado salvo em checkpoint após cada passo; retoma automaticamente em caso de falha.
- O modelo de atores do AutoGen v0.4 isola falhas a um único agente (Lição 14).
- O principal diferencial do LangGraph (Lição 13).
- Essencial quando a contagem de passos é desconhecida e o custo de recuperação é alto.

### Baseado em fila / segundo plano (Queue-based / background)

- O job entra em uma fila, workers pegam, resultados voltam via webhooks ou pub/sub.
- Essencial para agentes de longo horizonte (dezenas a centenas de passos por tarefa, segundo o anúncio de computer use da Anthropic).
- Stacks: Celery (Python), BullMQ (Node), SQS + Lambda (AWS), customizado.
- Observabilidade: profundidade da fila, distribuição de latência por job, tamanho da DLQ.

### Orientado a eventos (Event-driven)

- Agentes assinam gatilhos: novo e-mail, PR aberto, disparo de cron.
- O Claude Managed Agents cobre isso pronto para uso (Lição 17).
- O CrewAI Flows (Lição 15) estrutura workflows determinísticos orientados a eventos.
- Observabilidade: origem do gatilho, latência evento-até-início, latência do agente.

### Agendado (Scheduled)

- Agentes em formato cron que executam periodicamente.
- Combine com execução durável para que uma execução noturna com falha retome no próximo ciclo.
- Stacks: Kubernetes CronJob + um framework durável; hospedado (Render cron, Vercel cron).

### Padrões de implantação em 2026

- **CrewAI Flows** para produção orientada a eventos.
- **Agno** FastAPI stateless para microsserviços Python.
- **Mastra** adaptadores de servidor (Express, Hono, Fastify, Koa) para embarcar em apps existentes.
- **Pipecat Cloud / LiveKit Cloud** para voz gerenciada (Lição 22).
- **Claude Managed Agents** para execução assíncrona longa hospedada.

### Observabilidade é estrutural (load-bearing)

Sem spans OpenTelemetry GenAI (Lição 23) mais um backend Langfuse/Phoenix/Opik (Lição 24), você não consegue depurar um agente multi-passo que falhou no passo 40. Isso não é opcional para produção. É a diferença entre "depuramos rápido" e "reexecutamos do zero com mais logs".

### Onde runtimes de produção falham

- **Escolha errada do formato.** Escolher requisição-resposta para uma tarefa de 5 minutos. Usuários desconectam; workers se acumulam; retentativas se agravam.
- **Sem DLQ.** Workers de fila sem dead-letter. Jobs com falha desaparecem.
- **Trabalho em segundo plano opaco.** Agente em segundo plano roda sem exportação de traces. Falhas ficam invisíveis até o usuário reportar.
- **Pular estado durável.** Qualquer execução > 30 segundos em que você não pode se dar ao luxo de reiniciar precisa de execução durável.

```figure
wb-runtime-shapes
```

## Construa na prática

`code/main.py` é uma demonstração multi-formato em stdlib:

- Endpoint requisição-resposta (função simples).
- Handler de streaming (gerador).
- Worker baseado em fila com DLQ.
- Registro de gatilhos de eventos.
- Agendador em formato cron.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída: cinco traces mostrando o comportamento de cada formato na mesma tarefa. Mesma lógica de agente, invólucros externos diferentes. A execução durável (o sexto formato) é intencionalmente coberta na Lição 13 com checkpointing do LangGraph.

## Use na prática

- **Requisição-resposta** para UX estilo chat.
- **Streaming** para respostas progressivas.
- **Durável** para tarefas de longo horizonte.
- **Fila** para processamento em lote / assíncrono / longa duração.
- **Evento** para reatividade de agentes.
- **Cron** para manutenção (consolidação de memória, avaliações, relatórios de custo).

## Entregue

`outputs/skill-runtime-shape.md` escolhe um formato de runtime para uma tarefa e conecta os requisitos de observabilidade.

## Exercícios

1. Porte seu loop ReAct da Lição 01 para todos os seis formatos na sua stack. Qual formato combina com qual superfície do produto?
2. Adicione uma DLQ à demonstração baseada em fila. Simule 10% de falha nos jobs; exponha o tamanho da DLQ.
3. Escreva um agente de avaliação disparado por cron que roda toda noite contra os 20 principais traces do dia.
4. Implemente streaming com backpressure: se o cliente estiver lento, pause o agente. Como isso interage com um orçamento de turnos?
5. Leia a documentação do Claude Managed Agents. Quando você moveria um agente de longo horizonte auto-hospedado para um serviço gerenciado?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Requisição-resposta | "Síncrono" | Usuário espera; apenas tarefas curtas |
| Streaming | "SSE / WS" | Saída progressiva; melhor UX; latência observável por chunk |
| Execução durável | "Retomar de falha" | Estado em checkpoint; reinicia no último passo |
| Baseado em fila | "Jobs em segundo plano" | Produtor / pool de workers / DLQ |
| Orientado a eventos | "Baseado em gatilhos" | Agente reage a eventos externos |
| DLQ | "Dead-letter queue" | Estacionamento para jobs que falharam |
| Claude Managed Agents | "Harness hospedado" | Async de longa duração hospedado pela Anthropic com cache + compactação |

## Leitura complementar

- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — detalhes de execução durável
- [Claude Managed Agents overview](https://platform.claude.com/docs/en/managed-agents/overview) — async de longa duração hospedado
- [Anthropic, Introducing computer use](https://www.anthropic.com/news/3-5-models-and-computer-use) — "dezenas a centenas de passos por tarefa"
- [AutoGen v0.4 (Microsoft Research)](https://www.microsoft.com/en-us/research/articles/autogen-v0-4-reimagining-the-foundation-of-agentic-ai-for-scale-extensibility-and-robustness/) — isolamento de falhas pelo modelo de atores
