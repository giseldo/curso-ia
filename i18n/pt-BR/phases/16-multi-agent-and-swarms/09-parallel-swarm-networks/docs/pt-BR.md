# Arquiteturas paralelas / swarm / em rede

> Em contraste com o supervisor: não há decisor central. Os agentes leem um barramento de eventos compartilhado, pegam trabalho de forma assíncrona e escrevem os resultados de volta. O LangGraph oferece suporte explícito à "Swarm Architecture" para ambientes descentralizados e dinâmicos. O Matrix (arXiv:2511.21686) representa tanto o fluxo de controle quanto o de dados como mensagens serializadas passadas por filas distribuídas, eliminando o gargalo do orquestrador. A troca é explícita: determinismo e rastreabilidade em favor de escalabilidade. O swarm combina com tarefas com muitos subproblemas independentes; não combina com tarefas que precisam de um único plano coerente.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib, `threading`, `queue`), TypeScript
**Pré-requisitos:** Fase 16 · 05 (Padrão supervisor), Fase 16 · 04 (Modelo primitivo)
**Tempo:** ~75 minutos

## O problema

O supervisor escala para alguns workers. E para centenas? O próprio supervisor vira o gargalo: toda decisão sobre quem faz o quê passa por um único agente. Um passo lento de planejamento trava o sistema inteiro.

As arquiteturas swarm invertem o design. Em vez de um planejador central despachando trabalho, os workers pegam trabalho de uma fila compartilhada. A "coordenação" está embutida na semântica do barramento de eventos. Sem orquestrador; o sistema escala até a fila não aguentar mais.

## O conceito

### A forma

```
                ┌──── shared queue ────┐
                │                      │
       ┌────────┼────────┐  ◄──────┬───┘
       ▼        ▼        ▼         │
     Worker  Worker  Worker   Worker
      A       B       C        D
       │        │        │         │
       └────────┴────────┴─────────┘
                 │
                 ▼
            results pool
```

Sem orquestrador. Cada worker repete: puxa uma tarefa, processa, escreve o resultado (e, opcionalmente, enfileira tarefas seguintes).

### Quando o swarm se encaixa

- **Muitas tarefas independentes.** Scraping, transformação, classificação. As tarefas não dependem umas das outras.
- **Trabalho de duração variável.** Se algumas tarefas levam 100 ms e outras 10 s, um swarm balanceia a carga automaticamente — workers rápidos puxam os próximos trabalhos. Um supervisor precisa antecipar a duração.
- **Vazão acima de determinismo.** Você se importa com o tempo total de conclusão, não com ordenação estrita.

### Quando o swarm falha

- **Fluxos ordenados.** Se a etapa 3 precisa da saída da etapa 2, um swarm corre o risco de a etapa 3 disparar antes de a 2 terminar.
- **Tarefas com plano global.** Perguntas de pesquisa complexas se beneficiam de um planejador. Um swarm de pesquisadores produz fatos independentes, não um relatório coerente.
- **Depuração.** Sem log central e com trabalho assíncrono, reproduzir um bug é caro.

### Matrix (arXiv:2511.21686)

O Matrix é o artigo de 2025 que leva o swarm à sua conclusão natural: tanto o fluxo de controle quanto o de dados são mensagens serializadas em filas distribuídas. Sem coordenador central. A tolerância a falhas vem da durabilidade das mensagens. A escalabilidade é problema do message broker, não do sistema.

Contribuição: um modelo de programação em que a coordenação multiagente é "em qual tópico de mensagens este agente se inscreve?" em vez de "qual agente o supervisor escolhe a seguir?". Isso faz o sistema parecer uma malha de eventos pub/sub.

### Swarm em frameworks de grafos

A documentação do LangGraph de 2025 descreve explicitamente a "Swarm Architecture" como um dos padrões multiagente: agentes são nós, mas as arestas formam um grafo direcionado com ciclos e qualquer nó pode ser ativado a partir do pool. Um worker escolhe entre o trabalho disponível por condição, não por atribuição do supervisor.

### Modo de falha: starvation e hot-spotting

Se todos os workers puxam a tarefa disponível mais rápida, as tarefas de longa duração nunca são escolhidas até serem as únicas restantes. Starvation clássico de filas.

Mitigações:
- Filas de prioridade com envelhecimento explícito (aumentar a prioridade com o tempo de espera).
- Especialização de workers: alguns workers só pegam tarefas "longas".
- Back-pressure: limitar quantas tarefas rápidas entram na fila.

### A ligação com roteamento baseado em conteúdo

O swarm combina naturalmente com roteamento baseado em conteúdo (Lição 22). Em vez de uma fila genérica, tenha uma fila por tipo de mensagem. Workers especialistas se inscrevem apenas no seu tipo. Essa é a base de arquiteturas de barramento de mensagens que escalam para milhares de agentes.

```figure
sw-work-stealing
```

## Construa na prática

`code/main.py` implementa um swarm de 4 threads worker puxando de uma `queue.Queue` compartilhada. As tarefas têm durações variáveis (algumas rápidas, outras lentas). A demo contrasta:

- **Baseline sequencial:** um worker processa todas as tarefas em série.
- **Atribuição fixa:** cada tarefa é pré-atribuída a um worker específico (estilo supervisor).
- **Swarm:** workers puxam de uma fila compartilhada.

O swarm balanceia a carga automaticamente; a atribuição fixa deixa workers rápidos ociosos quando a tarefa atribuída a eles é lenta.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

A saída mostra a contagem de tarefas por worker (o swarm distribui de forma desigual, mas ótima) e os tempos de relógio.

## Use na prática

`outputs/skill-swarm-fit.md` avalia se uma tarefa deve usar swarm ou supervisor. Entradas: independência das tarefas, variância de duração, requisitos de ordenação, necessidades de depuração.

## Entregue

Checklist:

- **Fila de prioridade com envelhecimento.** Evita o starvation de tarefas longas.
- **Idempotência dos workers.** Uma tarefa pode ser puxada mais de uma vez se um worker travar no meio da execução. Os workers devem ser idempotentes.
- **Fila durável.** Use Kafka, Redis Streams ou uma fila baseada em banco de dados em produção. `queue.Queue` existe apenas em memória.
- **Observabilidade por tarefa.** Toda tarefa tem um trace ID; todo worker registra início/fim com ele.
- **Back-pressure.** Se a fila cresce mais rápido do que os workers a drenam, desacelere o produtor.

## Exercícios

1. Execute `code/main.py`. Quão mais rápido é o swarm do que o sequencial na carga de duração variável? E em relação à atribuição fixa?
2. Adicione uma variante com fila de prioridade (use `queue.PriorityQueue`). Atribua prioridade pelo campo de "importância" da tarefa. Observe se tarefas de baixa prioridade sofrem starvation sob carga contínua.
3. Implemente um detector de hot-spot: registre quando qualquer worker processar 3× mais tarefas que o worker mais lento. O que isso indica sobre a distribuição das durações das tarefas?
4. Leia o resumo e a Seção 3 do artigo Matrix (arXiv:2511.21686). Identifique uma troca específica que o Matrix aceita (ganho de escalabilidade) e uma que ele abre mão (rastreabilidade, determinismo).
5. Converta a demo do swarm para usar uma `queue.Queue` de tuplas (task_type, payload), com workers se inscrevendo apenas em tipos específicos. Que regras de roteamento fazem sentido quando as tarefas são heterogêneas?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Arquitetura swarm | "Agentes descentralizados" | Workers puxam de uma fila compartilhada; sem orquestrador central. |
| Barramento de eventos | "Agentes se inscrevem em tópicos" | Message broker que roteia tarefas para workers por tipo ou conteúdo. |
| Starvation | "A tarefa nunca roda" | Uma tarefa de baixa prioridade nunca é escolhida porque trabalho de prioridade maior chega continuamente. |
| Hot-spotting | "Um worker se afoga" | Desequilíbrio de carga em que um worker recebe a maioria das tarefas. |
| Back-pressure | "Desacelere o produtor" | Mecanismo que sinaliza a montante para parar de produzir quando a fila enche. |
| Worker idempotente | "Seguro para reexecutar" | Uma tarefa processada duas vezes produz o mesmo resultado. Necessário porque workers podem travar no meio da execução. |
| Fila durável | "Sobrevive a quedas" | Fila apoiada em disco ou armazenamento replicado; tarefas não se perdem quando um worker cai. |
| Framework Matrix | "Swarm de passagem de mensagens completa" | Tanto os dados quanto o fluxo de controle são mensagens serializadas em filas distribuídas. |

## Leitura complementar

- [LangGraph workflows and agents — Swarm Architecture](https://docs.langchain.com/oss/python/langgraph/workflows-agents) — suporte explícito a swarm
- [Matrix — A Decentralized Framework for Multi-Agent Systems](https://arxiv.org/abs/2511.21686) — swarm completo com passagem de mensagens
- [Anthropic engineering — why supervisor not swarm in Research](https://www.anthropic.com/engineering/multi-agent-research-system) — por que um sistema de produção específico escolheu explicitamente supervisor em vez de swarm
- [AutoGen v0.4 actor-model docs](https://microsoft.github.io/autogen/stable/) — a reescrita orientada a eventos com modelo de atores, mais próxima de swarm do que o GroupChat da v0.2
