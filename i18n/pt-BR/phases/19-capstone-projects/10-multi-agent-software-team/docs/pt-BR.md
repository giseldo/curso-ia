# Capstone 10 — Time de engenharia de software multiagente

> O formato de 2026 de um time de engenharia multiagente convergiu: um arquiteto planeja, N programadores trabalham em paralelo em worktrees, um revisor faz o gate e um testador verifica. A arquitetura de fábrica do SWE-AF, o prompting baseado em papéis do MetaGPT, o grafo de atores tipado do AutoGen 0.4, o Devin da Cognition e os Droids da Factory chegaram a ele de forma independente. Worktrees paralelos convertem tempo de relógio em vazão. O estado compartilhado e os protocolos de handoff viram a superfície de falha. O capstone é construir o time, avaliar no SWE-bench Pro e relatar quais handoffs quebram e com que frequência.

**Tipo:** Capstone
**Linguagens:** Python / TypeScript (agentes, scaffold do quadro de tarefas), Shell (scripts de worktree)
**Pré-requisitos:** Fase 11 (engenharia de LLMs), Fase 13 (ferramentas), Fase 14 (agentes), Fase 15 (autônomos), Fase 16 (multiagente), Fase 17 (infraestrutura)
**Fases exercitadas:** P11 · P13 · P14 · P15 · P16 · P17
**Tempo:** 40 horas

## O problema

Harnesses de código com um único agente atingem um teto em tarefas grandes. Não porque algum agente individual seja fraco, mas porque um contexto de 200k tokens não comporta um plano de arquitetura mais quatro fatias paralelas do código mais comentários do revisor mais a saída dos testes. As fábricas multiagente dividem o problema: um arquiteto cuida do plano, programadores cuidam da implementação em worktrees paralelos, um revisor faz o gate, um testador verifica. A arquitetura de "fábrica" do SWE-AF, os papéis do MetaGPT, o grafo de atores tipado do AutoGen — os três enquadramentos descrevem o mesmo formato.

A superfície de falha é o handoff. O arquiteto planeja algo que os programadores não conseguem implementar. Os programadores produzem diffs conflitantes. O revisor aprova uma correção alucinada. O testador corre contra um programador que ainda está escrevendo. Você vai construir um desses times, rodá-lo em 50 issues do SWE-bench Pro, rastrear cada handoff e publicar o post-mortem.

## O conceito

Os papéis são agentes tipados. O **Arquiteto** (Claude Opus 4.7) lê a issue, escreve um plano e o divide em subtarefas com interfaces explícitas. Os **Programadores** (Claude Sonnet 4.7, N instâncias paralelas, cada uma em um `git worktree` + sandbox Daytona) implementam as subtarefas de forma independente. O **Revisor** (GPT-5.4) lê o diff mesclado e aprova ou solicita mudanças específicas. O **Testador** (Gemini 2.5 Pro) executa a suíte de testes isoladamente e reporta aprovado/reprovado com artefatos.

A comunicação é feita por um quadro de tarefas compartilhado (baseado em arquivo ou Redis). Cada papel consome as tarefas que tem permissão de tratar. Os handoffs são mensagens tipadas pelo protocolo A2A. Preocupações de coordenação: resolução de conflitos de merge (papel de coordenador ou merge de três vias automático), sincronização de estado compartilhado (o plano é congelado quando os programadores começam; replanejamentos são eventos separados) e controle do revisor (o revisor não pode aprovar as próprias mudanças nem mudanças que ele propôs).

A amplificação de tokens é o custo oculto. Cada fronteira entre papéis adiciona prompts de resumo e contexto de handoff. Uma execução de 40 turnos com um agente vira 160 turnos no total entre quatro papéis. A rubrica pesa especificamente a eficiência de tokens contra o baseline de agente único, porque a pergunta não é "o multiagente funciona", e sim "ele ganha por dólar".

## Arquitetura

```
GitHub issue URL
      |
      v
Architect (Opus 4.7)
   reads issue, produces plan with subtasks + interfaces
      |
      v
Task board (file / Redis)
      |
   +-- subtask 1 ---+-- subtask 2 ---+-- subtask 3 ---+-- subtask 4 ---+
   v                v                v                v                v
Coder A          Coder B          Coder C          Coder D          (4 parallel)
 (Sonnet)         (Sonnet)         (Sonnet)         (Sonnet)
 worktree A       worktree B       worktree C       worktree D
 Daytona          Daytona          Daytona          Daytona
      |                |                |                |
      +--------+-------+-------+--------+
               v
           merge coordinator  (three-way merge + conflict resolution)
               |
               v
           Reviewer (GPT-5.4)
               |
               v
           Tester  (Gemini 2.5 Pro)  -> passes? -> open PR
                                     -> fails?  -> route back to coder
```

## Stack

- Orquestração: LangGraph com estado compartilhado + subgrafos por agente
- Mensagens: protocolo A2A (Google, 2025) para mensagens tipadas entre agentes
- Modelos: Opus 4.7 (arquiteto), Sonnet 4.7 (programadores), GPT-5.4 (revisor), Gemini 2.5 Pro (testador)
- Isolamento por worktree: `git worktree add` por programador + sandbox Daytona
- Coordenador de merge: merge de três vias customizado + resolução de conflitos mediada por LLM
- Avaliação: SWE-bench Pro (50 issues), cenários do SWE-AF, HumanEval++ para testes unitários
- Observabilidade: Langfuse com spans etiquetados por papel, contabilização de tokens por agente
- Deploy: K8s com cada papel como um Deployment separado + HPA no backlog

```figure
ce-team-handoff
```

## Construa na prática

1. **Quadro de tarefas.** JSONL baseado em arquivo com mensagens tipadas: `plan_request`, `subtask`, `diff_ready`, `review_needed`, `test_needed`, `approved`, `rejected`, `replan_needed`. Os agentes assinam tags.

2. **Arquiteto.** Lê a issue do GitHub, roda o Opus 4.7 com um template de plano que exige interfaces explícitas por subtarefa (arquivos tocados, funções públicas, impacto nos testes). Emite um `plan_request` com um DAG de subtarefas.

3. **Programadores.** N workers paralelos, cada um reivindica uma subtarefa do quadro. Cada um cria um branch novo com `git worktree add` mais um sandbox Daytona. Implementa a subtarefa. Emite `diff_ready` com o patch + deltas de testes.

4. **Coordenador de merge.** Quando todos os programadores terminam, faz merge de três vias dos N branches em um branch de staging. A resolução de conflitos mediada por LLM só ocorre quando há sobreposição em nível de arquivo.

5. **Revisor.** O GPT-5.4 lê o diff mesclado. Não pode aprovar diffs que ele mesmo escreveu. Emite `approved` (no-op) ou `review_feedback` com pedidos de mudança específicos roteados de volta ao programador relevante.

6. **Testador.** O Gemini 2.5 Pro roda a suíte de testes em um sandbox limpo. Captura artefatos. Emite `test_passed` ou `test_failed` com stacktraces. Testes que falham voltam para o programador dono da subtarefa que falhou.

7. **Contabilidade de handoffs.** Toda mensagem que cruza uma fronteira de papel ganha um span no Langfuse com tamanho do payload e modelo usado. Calcule a amplificação de tokens por subtarefa (coder_tokens + reviewer_tokens + tester_tokens + architect_share / coder_tokens).

8. **Avaliação.** Rode em 50 issues do SWE-bench Pro. Compare pass@1 e $ por issue resolvida com um baseline de agente único (um Sonnet 4.7 em um único worktree).

9. **Post-mortem.** Para cada issue que falhou, identifique o handoff que quebrou (plano vago demais, conflito de merge, falsa aprovação do revisor, flake do testador). Produza um histograma de falhas de handoff.

## Use na prática

```
$ team run --issue https://github.com/acme/widget/issues/842
[architect] plan: 4 subtasks (parser, cache, api, migration)
[board]     dispatched to 4 coders in parallel worktrees
[coder-A]   subtask parser  -> 42 lines, tests pass locally
[coder-B]   subtask cache   -> 88 lines, tests pass locally
[coder-C]   subtask api     -> 31 lines, tests pass locally
[coder-D]   subtask migration -> 19 lines, tests pass locally
[merge]     3-way merge: 0 conflicts
[reviewer]  comments on cache (thread pool sizing); routed to coder-B
[coder-B]   revision: 92 lines; submits
[reviewer]  approved
[tester]    all 412 tests pass
[pr]        opened #3382   4 coders, 1 revision, $4.90, 18m
```

## Entregue

`outputs/skill-multi-agent-team.md` é o entregável. Dada a URL de uma issue e um nível de paralelismo, o time produz um PR pronto para merge com contabilidade de tokens por papel.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | pass@1 no SWE-bench Pro | pass@1 em um subconjunto equivalente de 50 issues |
| 20 | Speedup paralelo | Tempo de relógio vs. baseline de agente único |
| 20 | Qualidade da revisão | Taxa de falsa aprovação em sonda com bugs injetados |
| 20 | Eficiência de tokens | Total de tokens por issue resolvida vs. agente único |
| 15 | Engenharia de coordenação | Resolução de conflitos de merge, histograma de falhas de handoff |
| **100** | | |

## Exercícios

1. Injete um bug óbvio em um diff durante a execução (um `return None` extra antes do corpo principal). Meça a taxa de falsa aprovação do revisor. Ajuste o prompt do revisor até que a falsa aprovação fique abaixo de 5%.

2. Reduza para dois programadores (arquiteto + dois programadores + revisor + testador, cada programador executa duas subtarefas em sequência). Compare tempo de relógio e taxa de aprovação.

3. Substitua o coordenador de merge por uma restrição de escritor único (as subtarefas tocam conjuntos de arquivos disjuntos). Meça o ônus de planejamento sobre o arquiteto.

4. Troque o revisor do GPT-5.4 para o Claude Opus 4.7. Meça a taxa de falsa aprovação e o delta de custo em tokens.

5. Adicione um quinto papel: documentador (Haiku 4.5). Depois da revisão, ele produz uma entrada de changelog. Meça se a qualidade da documentação justifica o gasto extra de tokens.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Worktree paralelo | "Branch isolado" | `git worktree add` produzindo uma árvore de trabalho nova por programador |
| Quadro de tarefas | "Barramento de mensagens compartilhado" | Armazenamento em arquivo ou Redis de mensagens tipadas que os agentes assinam |
| Handoff | "Fronteira de papel" | Qualquer mensagem que passa do contexto de um papel para o de outro |
| Amplificação de tokens | "Overhead multiagente" | Total de tokens entre os papéis / tokens de agente único para a mesma tarefa |
| Protocolo A2A | "Agente para agente" | Especificação do Google de 2025 para mensagens tipadas entre agentes |
| Coordenador de merge | "Integrador" | Componente que executa o merge de três vias e media conflitos |
| Falsa aprovação | "Alucinação do revisor" | O revisor aprova um diff com bugs conhecidos |

## Leitura complementar

- [SWE-AF factory architecture](https://github.com/Agent-Field/SWE-AF) — a fábrica multiagente de referência de 2026
- [MetaGPT](https://github.com/FoundationAgents/MetaGPT) — framework multiagente baseado em papéis
- [AutoGen v0.4](https://github.com/microsoft/autogen) — framework de atores tipados da Microsoft
- [Cognition AI (Devin)](https://cognition.ai) — produto de referência
- [Factory Droids](https://www.factory.ai) — produto de referência alternativo
- [Google A2A protocol](https://a2a-protocol.org/latest/) — especificação de mensagens entre agentes
- [git worktree documentation](https://git-scm.com/docs/git-worktree) — o substrato de isolamento
- [SWE-bench Pro](https://www.swebench.com) — o alvo da avaliação
