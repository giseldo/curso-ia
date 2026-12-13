# ReWOO e Plan-and-Execute: Planejamento Desacoplado

> O ReAct intercala pensamento e ação em um único fluxo. O ReWOO os separa: um grande plano antecipado e depois execução. 5x menos tokens, +4% de acurácia no HotpotQA, e você pode destilar o planejador em um modelo de 7B. O Plan-and-Execute generalizou isso; o Plan-and-Act escalou para navegação web.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar por que a divisão Planner / Worker / Solver do ReWOO economiza tokens e melhora a robustez em relação ao loop intercalado do ReAct.
- Implementar um DAG de plano, um executor ordenado por dependências e um solver que compõe saídas dos workers — tudo em stdlib.
- Decidir quando uma tarefa deve rodar como planejar-e-executar vs ReAct intercalado, usando o enquadramento dos "cinco padrões de workflow" de 2026 (Anthropic).
- Reconhecer quando os dados sintéticos de plano do Plan-and-Act são necessários para tarefas web ou mobile de longo horizonte.

## O problema

O loop intercalado pensamento-ação-observação do ReAct é simples e flexível, mas cada chamada de ferramenta precisa carregar todo o contexto anterior — incluindo cada pensamento prévio. O uso de tokens cresce quadraticamente com a profundidade. Pior: quando uma ferramenta falha no meio do loop, o modelo precisa rederivar todo o plano a partir da observação de erro.

O ReWOO (Xu et al., arXiv:2305.18323, maio de 2023) percebeu isso e fez uma aposta: planejar tudo antecipadamente, buscar evidências em paralelo, compor a resposta no final. Uma chamada de LLM para planejar, N chamadas de ferramenta para evidências (que podem ser paralelas), uma chamada de LLM para resolver. A troca é menos flexibilidade (o plano é estático) por uma eficiência de tokens muito maior e modos de falha mais claros.

## O conceito

### Os três papéis

```
Planner:  user_question -> [plan_dag]
Workers:  [plan_dag]     -> [evidence]        (tool calls, possibly parallel)
Solver:   user_question, plan_dag, evidence -> final_answer
```

O Planner produz um DAG. Cada nó nomeia uma ferramenta, seus argumentos e de quais nós anteriores ele depende (referências como `#E1`, `#E2`). Os Workers executam os nós em ordem topológica. O Solver costura tudo junto.

### Por que 5x menos tokens

O ReAct aumenta o comprimento do prompt linearmente com a contagem de passos. No passo 10, o prompt contém pensamento 1 mais ação 1 mais observação 1 mais pensamento 2 mais ação 2 mais observação 2, e assim por diante. Cada passo intermediário também inclui de forma redundante o prompt original.

O ReWOO paga um prompt de planner (grande), N prompts pequenos de worker (cada um apenas a chamada de ferramenta, sem cadeia) e um prompt de solver. No HotpotQA, o artigo mede ~5x menos tokens enquanto pontua +4 pontos de acurácia absoluta.

### Por que é mais robusto

Se o worker 3 falhar no ReAct, o loop precisa raciocinar para sair do erro no meio do fluxo. No ReWOO, o worker 3 retorna uma string de erro; o solver vê isso em contexto com o plano original e consegue degradar graciosamente. A localização de falhas é por nó, não por passo.

### Destilação do planejador

O segundo resultado do artigo: como o planejador não vê observações, você pode fazer fine-tuning de um modelo de 7B nas saídas de planejamento de um professor de 175B. O modelo pequeno cuida do planejamento; o modelo grande não é necessário na inferência. Isso agora é padrão — muitos agentes de produção em 2026 usam um planejador pequeno e um executor grande, ou vice-versa.

### Plan-and-Execute (2023)

O post da equipe do LangChain em agosto de 2023 generalizou o ReWOO em um nome de padrão: Plan-and-Execute. Um planejador antecipado emite uma lista de passos, um executor roda cada passo, e um replanejador opcional pode revisar após observar os resultados. Isso é mais próximo do ReAct do que do ReWOO (o replanejador traz observações de volta ao planejamento), mas preserva a economia de tokens.

### Plan-and-Act (Erdogan et al., arXiv:2503.09572, ICML 2025)

O Plan-and-Act escala o padrão para agentes web e mobile de longo horizonte. A contribuição principal são os dados sintéticos de plano: um gerador de trajetórias rotuladas produz dados de treinamento onde o plano é explícito. Usado para fazer fine-tuning de modelos planejadores que continuam funcionando além de 30–50 passos em tarefas no estilo WebArena, onde uma única trajetória ReAct perde coerência.

### Quando escolher qual

| Padrão | Quando |
|--------|--------|
| ReAct | Tarefas curtas, ambiente desconhecido, necessidade de tratamento reativo de exceções |
| ReWOO | Tarefas estruturadas com ferramentas conhecidas, sensível a tokens, evidências paralelizáveis |
| Plan-and-Execute | Como o ReWOO, mas com replanejamento após execução parcial |
| Plan-and-Act | Longo horizonte (>30 passos), web/mobile/computer-use |
| Tree of Thoughts | Quando vale a pena pagar pela busca (Lição 04) |

A orientação da Anthropic de dez/2024: comece pelo mais simples. Se a tarefa é uma chamada de ferramenta mais um resumo, não construa ReWOO. Se a tarefa é uma pesquisa de 40 passos, não use apenas ReAct.

```figure
rewoo-plan
```

## Construa na prática

`code/main.py` implementa um ReWOO de brinquedo:

- `Planner` — uma política roteirizada que emite um DAG de plano a partir de um prompt.
- `Worker` — despacha a chamada de ferramenta de cada nó através do registro.
- `Solver` — composição roteirizada que lê as evidências e produz uma resposta final.
- Resolução de dependências — referências como `#E1` são substituídas pelas saídas de workers anteriores.

A demonstração responde "Qual é a população da capital da França, arredondada para milhões?" usando um plano de dois passos: (1) buscar a capital, (2) buscar a população, depois resolver.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra o plano completo primeiro, depois os resultados dos workers e, em seguida, a composição do solver. Compare a contagem de tokens (imprimimos uma contagem aproximada de caracteres) com uma execução intercalada no estilo ReAct — o ReWOO vence nesse tipo de tarefa estruturada.

## Use na prática

O LangGraph entrega o Plan-and-Execute como uma receita (`create_react_agent` para ReAct, grafos customizados para plan-execute). Os Flows do CrewAI codificam o padrão diretamente: você define as tarefas antecipadamente e o DAG do Flow as executa. A abordagem de dados sintéticos do Plan-and-Act ainda é majoritariamente de pesquisa; o padrão de runtime (DAG de plano explícito) vai para produção via LangGraph e CrewAI Flows.

## Entregue

`outputs/skill-rewoo-planner.md` gera um DAG de plano ReWOO a partir de uma requisição do usuário, dado um catálogo de ferramentas. Ele valida o plano (acíclico, toda referência resolvida, toda ferramenta existente) antes de repassar a um executor.

## Exercícios

1. Paralelize a execução dos workers para nós de plano independentes. O que isso traz em um DAG de 6 nós com 2 grupos paralelos?
2. Adicione um nó replanejador que dispara se algum worker retornar erro. Qual é a menor mudança no ReWOO que o transforma em Plan-and-Execute?
3. Substitua o `Planner` por um modelo pequeno (classe 7B) e mantenha o `Solver` em um modelo de fronteira. Compare a qualidade de ponta a ponta — onde a divisão falha?
4. Leia a Seção 4 do artigo do ReWOO sobre destilação do planejador. Reproduza conceitualmente o resultado 175B -> 7B: quais dados de treinamento são necessários e como você pontua a qualidade do plano?
5. Porte o exemplo de brinquedo para o formato de trajetória do Plan-and-Act: o plano é uma sequência, não um DAG. Quais trade-offs mudam?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| ReWOO | "Raciocínio sem observações" | Planejar, depois buscar evidências em paralelo, depois resolver — sem observações no prompt de planejamento |
| Plan-and-Execute | "Padrão plan-execute do LangChain" | ReWOO com um nó replanejador opcional após a execução |
| Plan-and-Act | "Plan-execute escalado" | Divisão explícita planejador/executor com dados sintéticos de plano para tarefas de longo horizonte |
| Referência de evidência | "#E1, #E2, ..." | Marcador de nó do plano substituído pela saída do worker anterior no momento do despacho |
| Destilação do planejador | "Planejador pequeno, executor grande" | Fazer fine-tuning de um modelo pequeno em rastros de planejamento de um professor grande |
| Eficiência de tokens | "Menos viagens de ida e volta" | 5x menos tokens no HotpotQA vs ReAct no artigo |
| Executor de DAG | "Despachante topológico" | Executa nós do plano em ordem de dependência; paralelo em cada nível |

## Leitura adicional

- [Xu et al., ReWOO: Decoupling Reasoning from Observations (arXiv:2305.18323)](https://arxiv.org/abs/2305.18323) — o artigo canônico
- [Erdogan et al., Plan-and-Act (arXiv:2503.09572)](https://arxiv.org/abs/2503.09572) — planejador-executor escalado com planos sintéticos
- [LangGraph Plan-and-Execute tutorial](https://docs.langchain.com/oss/python/langgraph/overview) — a receita do framework
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — escolha o padrão mais simples que funciona
