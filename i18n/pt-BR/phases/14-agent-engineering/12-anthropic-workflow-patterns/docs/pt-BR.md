# Padrões de Workflow da Anthropic: Simples Acima do Complexo

> Schluntz e Zhang (Anthropic, dez/2024) distinguem workflows (caminhos predefinidos) de agentes (uso dinâmico de ferramentas). Cinco padrões de workflow cobrem a maioria dos casos. Comece com chamadas diretas de API. Adicione agentes apenas quando os passos não puderem ser previstos.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os cinco padrões de workflow da Anthropic: prompt chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer.
- Explicar a distinção agente-vs-workflow e o custo de engenharia de cada um.
- Identificar quando escolher um workflow em vez de um agente (e vice-versa).
- Implementar todos os cinco padrões em stdlib contra um LLM roteirizado.

## O problema

Equipes recorrem a frameworks multiagentes para problemas que pedem uma única chamada de função. O custo é real: frameworks adicionam camadas que obscurecem prompts, escondem o fluxo de controle e convidam complexidade prematura. O post de dez/2024 de Schluntz e Zhang é a reação da indústria mais citada: comece simples, adicione complexidade apenas quando ela pagar seu custo.

## O conceito

### Workflows vs agentes

- **Workflow.** LLMs e ferramentas orquestrados por caminhos de código predefinidos. Engenheiros são donos do grafo.
- **Agente.** LLMs direcionam dinamicamente suas próprias ferramentas e dão seus próprios passos. O modelo é dono do grafo.

Ambos têm seu lugar. Workflows são mais baratos, mais rápidos e mais fáceis de depurar. Agentes desbloqueiam problemas em aberto, mas tornam os modos de falha mais difíceis de raciocinar.

### O LLM aumentado

Base para todos os cinco padrões: um LLM com três capacidades conectadas — busca (recuperação), ferramentas (ações), memória (persistência). Qualquer chamada de API pode usar isso.

### Os cinco padrões

1. **Prompt chaining (encadeamento de prompts).** A saída da chamada 1 é a entrada da chamada 2. Use quando uma tarefa tem uma decomposição linear limpa. Portões programáticos opcionais entre passos.

2. **Routing (roteamento).** Um LLM classificador escolhe qual LLM ou ferramenta downstream invocar. Use quando entradas categoricamente diferentes precisam de tratamentos diferentes (suporte nível 1 vs reembolso vs bug vs vendas).

3. **Parallelization (paralelização).** Rodar N chamadas de LLM concorrentemente e agregar resultados. Dois formatos: sectioning (pedaços diferentes) e voting (mesmo prompt, N execuções, maioria/síntese).

4. **Orchestrator-workers (orquestrador-workers).** Um LLM orquestrador decide dinamicamente quais workers (também LLMs) rodar e sintetiza suas saídas. Semelhante a loops de agentes, mas o orquestrador não entra em loop indefinidamente.

5. **Evaluator-optimizer (avaliador-otimizador).** Um LLM propõe uma resposta, outro LLM a avalia. Iterar até o avaliador passar. Isso é Self-Refine (Lição 05) generalizado.

### Onde workflows vencem agentes

- **Tarefas previsíveis.** Se você consegue enumerar os passos, você deve fazê-lo.
- **Tarefas com limite de custo.** Workflows têm contagem de passos limitada; agentes podem entrar em espiral.
- **Tarefas vinculadas a compliance.** Auditores querem ler o grafo, não inferi-lo de trajetórias.

### Onde agentes vencem workflows

- **Pesquisa em aberto.** Quando o próximo passo depende do que o último passo retornou.
- **Tarefas de duração variável.** Minutos a horas de trabalho em que a contagem de passos é desconhecida.
- **Domínios novos.** Quando você ainda não sabe qual é o workflow certo — exploração primeiro, codificação depois.

### O companheiro de engenharia de contexto

"Effective context engineering for AI agents" (Anthropic 2025) formaliza a disciplina adjacente: a janela de 200k é um orçamento, não um contêiner. O que incluir, quando compactar, quando deixar o contexto crescer. Coberto em detalhes na lição da Fase 14 sobre compressão de contexto (anteriormente lição 06 da Fase 14 neste currículo antes da renumeração).

```figure
workflow-chain
```

## Construa na prática

`code/main.py` implementa todos os cinco padrões de workflow contra um `ScriptedLLM`:

- `prompt_chain(input, steps)` — sequencial.
- `route(input, classifier, handlers)` — classificação + despacho.
- `parallel_vote(prompt, n, aggregator)` — N execuções, agrega.
- `orchestrator_workers(task, workers)` — orquestrador escolhe workers.
- `evaluator_optimizer(task, proposer, evaluator, max_iter)` — loop até passar.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Cada padrão imprime seu rastro. O total de linhas de código por padrão é ~10–15; o custo de um framework é medido em milhares.

## Use na prática

- Chamadas diretas de API para a maioria das tarefas.
- Framework apenas quando o padrão realmente precisar de estado durável (LangGraph), concorrência de modelo de atores (AutoGen v0.4) ou templates de papéis (CrewAI).
- Recorra ao Claude Agent SDK quando quiser o formato de harness do Claude Code sem reconstruí-lo.

## Entregue

`outputs/skill-workflow-picker.md` escolhe o padrão certo para uma dada descrição de tarefa, incluindo a justificativa da decisão e o caminho de refatoração para um agente se workflows não forem suficientes.

## Exercícios

1. Implemente roteamento com um limiar de confiança. Abaixo do limiar -> escalar para humano. Onde o limiar fica para um caso de uso de suporte nível 1?
2. Adicione um timeout ao `parallel_vote`. O que acontece quando uma chamada trava? Como você agrega com votos faltantes?
3. Transforme `evaluator_optimizer` em um bandit: mantenha as 2 melhores saídas ao longo das iterações para que um resultado bom tardio não seja sobrescrito por um resultado ruim tardio.
4. Combine encadeamento de prompts com roteamento: um roteador escolhe uma de três cadeias. Meça o custo de tokens versus uma alternativa de um único prompt grande.
5. Escolha uma das suas funcionalidades em produção. Desenhe o grafo de workflow. Conte os passos. Um agente realmente seria melhor aqui?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Workflow | "Fluxo predefinido" | Grafo de chamadas de LLM e ferramentas pertencente ao engenheiro |
| Agente | "IA autônoma" | Grafo pertencente ao modelo; direcionamento dinâmico de ferramentas |
| LLM aumentado | "LLM com ferramentas" | LLM + busca + ferramentas + memória; a unidade atômica |
| Prompt chaining | "Chamadas sequenciais" | Saída da chamada N é entrada da chamada N+1 |
| Routing | "Despacho por classificador" | Escolhe qual cadeia/modelo trata a entrada |
| Parallelization | "Fan out" | N chamadas concorrentes; agrega por sectioning ou voting |
| Orchestrator-workers | "Agente despachante" | LLM orquestrador escolhe LLMs especialistas dinamicamente |
| Evaluator-optimizer | "Propositor + juiz" | Itera até o avaliador passar; Self-Refine generalizado |

## Leitura adicional

- [Anthropic, Building Effective Agents (Dec 2024)](https://www.anthropic.com/research/building-effective-agents) — os cinco padrões de workflow
- [Anthropic, Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) — a disciplina companheira
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — quando grafos com estado pagam seu custo
- [OpenAI Agents SDK](https://openai.github.io/openai-agents-python/) — o padrão orchestrator-workers, produtizado
