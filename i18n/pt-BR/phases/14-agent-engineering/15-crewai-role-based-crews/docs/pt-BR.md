# Equipes de Agentes Baseadas em Papéis — Papéis, Tarefas, Processos

> Quatro primitivas: Agent, Task, Crew, Process. Dois formatos de alto nível: Crews (colaboração autônoma baseada em papéis) e Flows (orientados a eventos, determinísticos). O CrewAI é a implementação de referência de 2026, e sua documentação é direta: "para qualquer aplicação pronta para produção, comece com um Flow."

**Tipo:** Aprender + Construir
**Linguagens:** Python (com numpy)
**Pré-requisitos:** Fase 14 · 12 (Padrões de Workflow), Fase 14 · 14 (Modelo de Atores)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Nomear as quatro primitivas do CrewAI (Agent, Task, Crew, Process) e o que cada uma detém.
- Distinguir os processos Sequential, Hierarchical e o planejado Consensus; escolher um por carga de trabalho.
- Distinguir Crews (autônomos baseados em papéis) de Flows (orientados a eventos e determinísticos), e explicar a recomendação da documentação para produção.
- Conectar ferramentas com o decorador `@tool` e a subclasse `BaseTool`; raciocinar sobre saídas estruturadas vs texto livre.
- Nomear os quatro tipos de memória do CrewAI e quando cada um compensa.
- Implementar uma crew de três agentes (pesquisador, redator, editor) em Python puro que produz um resumo.
- Identificar os quatro modos de falha do CrewAI: inchaço de prompt, imposto do LLM gerente, handoffs frágeis, Crew-como-produção.

## O problema

Equipes que adotam frameworks multiagente batem na mesma parede. "Colaboração autônoma" soa ótimo em uma demo. Aí um cliente abre um bug e você precisa de replay determinístico. Ou o financeiro pergunta quanto uma crew roteada por LLM custa por execução. Ou o plantão precisa saber qual agente travou às 3 da manhã.

Crews roteadas livremente por LLM não respondem a nenhuma dessas perguntas de forma limpa. DAGs puros respondem a todas, mas perdem o formato exploratório de que um agente de brainstorming precisa.

A divisão do CrewAI é honesta sobre a troca. Crews para trabalho colaborativo, baseado em papéis e exploratório. Flows para produção orientada a eventos, pertencente ao código e auditável. Mesmo framework, dois formatos, escolha por superfície.

## O conceito

### Quatro primitivas

A superfície do CrewAI é pequena. Memorize isso e o resto é configuração.

- **Agent.** `role + goal + backstory + tools + (optional) llm`. O backstory é estrutural. Ele molda tom, julgamento e quando o agente para. Ferramentas são funções que o agente pode chamar (mais abaixo).
- **Task.** `description + expected_output + agent + (optional) context + (optional) output_pydantic`. Uma unidade reutilizável de trabalho. `expected_output` é o contrato. `context` lista tarefas anteriores cujas saídas são passadas adiante. `output_pydantic` força um formato estruturado.
- **Crew.** Contêiner. Detém a lista de `agents`, a lista de `tasks`, o `process` e configurações opcionais de `memory` + `verbose` + `manager_llm`.
- **Process.** Estratégia de execução. Sequential, Hierarchical, Consensus (planejado). Escolhe o formato da execução.

Agentes não se enxergam diretamente. Tarefas referenciam agentes. A Crew sequencia tarefas. O Process decide quem escolhe a próxima tarefa. Esse é todo o modelo mental.

> **Validado contra** CrewAI 0.86 (2026-05). Versões mais novas podem renomear ou mesclar tipos de processo; consulte a [documentação de Processes do CrewAI](https://docs.crewai.com/concepts/processes) antes de depender de um formato específico.

### Sequential vs Hierarchical vs Consensus

- **Sequential.** Tarefas rodam na ordem de declaração. A saída da tarefa N fica disponível como `context` para a tarefa N+1. Menor custo. Mais previsível. Use quando a ordem é fixa.
- **Hierarchical.** Um Agent gerente (chamada de LLM separada) roteia entre especialistas. O CrewAI instancia o gerente a partir da sua configuração `manager_llm` ou de um padrão. O gerente escolhe a próxima tarefa a cada rodada e pode recusar ou rerrotear. Use quando você tem quatro ou mais especialistas e a ordem realmente depende da saída anterior.
- **Consensus.** Planejado, não implementado atualmente na API pública. A documentação reserva o nome para um futuro processo baseado em votação. Não conte com ele hoje.

Hierarchical adiciona uma chamada de LLM por rodada (o gerente) em cima de cada chamada de especialista. O custo de tokens pode triplicar em uma execução de cinco passos. Pague por isso apenas quando precisar do roteamento.

### Crews vs Flows

Este é o enquadramento com que a documentação abre em 2026.

- **Crew.** Autonomia guiada por LLM. O framework escolhe o formato em runtime. Bom para: pesquisa, brainstorming, primeiros rascunhos, qualquer lugar em que o caminho faça parte da resposta. Difícil de reproduzir (replay). Difícil de testar. Barato para prototipar.
- **Flow.** Grafo orientado a eventos do qual você é dono. `@start` marca a entrada. `@listen(topic)` marca um passo que dispara quando outro passo emite aquele tópico. Cada passo é Python puro (pode chamar uma Crew internamente). Bom para: produção. Observável. Testável. Determinístico.

A recomendação da documentação para produção em 2026: comece com um Flow. Encaixe Crews como chamadas `Crew.kickoff()` de dentro de passos do Flow quando a autonomia pagar seu custo. O Flow dá a trilha de auditoria, a Crew dá a exploração. Componha, não escolha apenas um.

### Integração de ferramentas

Três formas de dar uma ferramenta a um Agent. Escolha a mais simples que servir.

1. **Decorador `@tool`.** Funções puras viram ferramentas. A assinatura é o schema; a docstring é a descrição que o LLM vê. Melhor para auxiliares pontuais.

   ```python
   from crewai.tools import tool

   @tool("Search the web")
   def search(query: str) -> str:
       """Return top results for the query."""
       return run_search(query)
   ```

2. **Subclasse `BaseTool`.** Ferramenta baseada em classe com schema explícito de argumentos, suporte assíncrono e retentativas. Use quando a ferramenta tem estado (um cliente, um cache) ou precisa de argumentos estruturados.

   ```python
   from crewai.tools import BaseTool
   from pydantic import BaseModel

   class SearchArgs(BaseModel):
       query: str
       limit: int = 10

   class SearchTool(BaseTool):
       name = "web_search"
       description = "Search the web and return top results."
       args_schema = SearchArgs

       def _run(self, query: str, limit: int = 10) -> str:
           return self.client.search(query, limit=limit)
   ```

3. **Toolkits embutidos.** O CrewAI traz adaptadores de primeira parte: `SerperDevTool`, `FileReadTool`, `DirectoryReadTool`, `CodeInterpreterTool`, `RagTool`, `WebsiteSearchTool`. Conectados com um único import.

Saídas estruturadas usam Pydantic. Passe `output_pydantic=MyModel` na Task. O CrewAI valida a resposta do LLM contra o modelo e faz coerção ou tenta novamente. Combine isso com uma string `expected_output` bem restrita. Saídas em texto livre servem para rascunhos; saídas estruturadas são o que Flows downstream conseguem consumir.

### Hooks de memória

O CrewAI traz quatro tipos de memória prontos de fábrica. Eles se compõem: uma Crew pode habilitar todos os quatro ao mesmo tempo.

> **Validado contra** CrewAI 0.86 (2026-05). Lançamentos recentes roteiam tudo por um sistema unificado `Memory` que envolve esses quatro armazenamentos. O modelo conceitual abaixo ainda se mantém, mas a superfície pública de classes pode colapsar em um único ponto de entrada `Memory` em versões mais novas; consulte a [documentação de memória do CrewAI](https://docs.crewai.com/concepts/memory) para a API atual.

- **Short-term.** Buffer de conversa dentro de uma única execução. Limpo ao final.
- **Long-term.** Persistida entre execuções. Armazenada em um banco vetorial (Chroma por padrão, substituível). Recuperada por similaridade com a tarefa atual.
- **Entity.** Fatos por entidade. "O cliente X está no plano enterprise." Chaveada por entidade, não por similaridade. Sobrevive entre execuções.
- **Contextual.** Recuperação em tempo de montagem. Puxa a memória relevante no momento em que o Agent precisa dela, não pré-carregada.

Habilite na Crew com `memory=True` ou configuração por tipo. Apoiada por um provedor de embeddings que você configura (padrão OpenAI, substituível por local). Memória é um dos lugares em que o CrewAI se justifica frente a frameworks mais finos; o LangGraph puro exige que você conecte cada um desses por conta própria.

### Quando equipes baseadas em papéis se encaixam

- Três a seis agentes com papéis nomeados e um workflow colaborativo. Redação, revisão, planejamento, brainstorming.
- Roteamento em que o julgamento do LLM sobre o próximo passo faz parte do valor (Hierarchical).
- Qualquer lugar onde a equipe prefira ler `role + goal + backstory` do que ler uma definição de grafo.

### Quando não se encaixam

- DAGs determinísticos com ordenação estrita. Use LangGraph (Lição 13). O formato de grafo é a abstração certa; o enquadramento de papéis do CrewAI vira atrito.
- Orçamentos de latência abaixo de um segundo. Hierarchical adiciona viagens de ida e volta. Mesmo Sequential serializa prompts que incluem backstories e saídas anteriores.
- Loops de agente único. Pule o framework; um loop de agente (Lição 1) mais um registro de ferramentas é mais curto.

A Lição 28 (Padrões de Orquestração) compara as topologias lado a lado. A versão curta: o CrewAI fica no canto "colaborativo baseado em papéis".

### Formato de dependências

Independente do LangChain. Python 3.10 a 3.13. Usa `uv`. Contagem de estrelas: veja [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) (snapshot de 2026-05). Integração com AWS Bedrock é documentada; benchmarks de fornecedor relatam ganho substancial de velocidade vs LangGraph em cargas de QA, mas a metodologia (dataset, hardware, métrica de avaliação) não é publicada, portanto trate números de fornecedores de frameworks apenas como direcionais.

### Onde esse padrão dá errado

- **Inchaço de prompt por backstories.** Um backstory de 2000 palavras por agente e uma crew de cinco agentes queimam o orçamento de contexto antes da primeira chamada de ferramenta. Mantenha backstories abaixo de 200 palavras. Reutilize frases entre agentes; não repita o guia de estilo cinco vezes.
- **Imposto de tokens do LLM gerente.** O processo Hierarchical adiciona uma chamada de LLM gerente antes de cada chamada de especialista. Em uma crew de cinco tarefas isso dá dez chamadas de LLM em vez de cinco, e a chamada do gerente carrega a lista completa de tarefas mais as saídas anteriores. Mude para Sequential a menos que o roteamento dependa da saída.
- **Handoffs frágeis.** O `expected_output` da tarefa N é "um esboço". A tarefa N+1 lê isso como `context` e tenta parsear três seções. O LLM produziu quatro. O Agent downstream improvisa. Corrija com `output_pydantic` na Tarefa N para que a Tarefa N+1 leia um objeto tipado, não texto livre.
- **Crew-como-produção.** Crew de formato livre enviada para produção sem um wrapper Flow. A variabilidade de saída é alta; replay é impossível; o plantão não consegue comparar uma execução ruim com uma boa. Envolva com um Flow.

```figure
ae-crew-vs-flow
```

## Construa na prática

`code/main.py` implementa versões em Python puro de ambos os formatos mais uma crew de três agentes. A única dependência fora da biblioteca padrão é numpy, para a similaridade simulada.

Formato:

- Dataclasses `Agent`, `Task` espelhando a superfície do CrewAI.
- `SequentialCrew.kickoff(inputs)` executa tarefas na ordem de declaração, encadeando saídas como `context`.
- `HierarchicalCrew.kickoff(topic)` adiciona um Agent gerente escolhendo o próximo especialista a cada rodada, para em "done".
- `Flow` com decoradores `@start` e `@listen(topic)`, um pequeno loop de eventos e um rastro.
- Decorador `tool(name)` espelhando o formato `@tool` do CrewAI.
- `Memory` com armazenamentos `short_term`, `long_term`, `entity`; similaridade simulada usa numpy.
- Respostas de LLM simuladas são strings hardcoded chaveadas por papel mais prefixo de entrada. Sem rede. Determinístico.

Demonstração concreta: crew de pesquisador, redator e editor produzindo um resumo sobre "agent engineering 2026". O pesquisador puxa fontes (simuladas). O redator escreve o rascunho. O editor enxuga. A mesma crew roda através de um Flow para mostrar o formato determinístico.

Execute:

```bash
python3 code/main.py
```

O rastro cobre: crew sequencial encadeando saídas via `context`, crew hierárquica com escolhas do gerente (pesquisador, redator, editor, depois "done"), flow rodando os mesmos três passos com tópicos explícitos (`researched`, `drafted`, `edited`), chamadas de ferramentas roteadas via `@tool` e memória de longo prazo sobrevivendo entre dois kickoffs.

O rastro da Crew é fluido; o gerente poderia em princípio reordenar. O rastro do Flow é fixo. Essa escolha é a lição.

## Use na prática

- **CrewAI Flow** para produção. Mesmo quando o Flow é um único passo que chama `Crew.kickoff()`. O Flow fornece a fronteira de auditoria.
- **CrewAI Crew (Sequential)** para trabalho colaborativo de ordenação clara, especialmente primeiros rascunhos e loops de revisão.
- **CrewAI Crew (Hierarchical)** quando o roteamento depende da saída e você tem quatro ou mais especialistas.
- **LangGraph** (Lição 13) para máquinas de estado explícitas, retomada durável e ordenação estrita.
- **AutoGen v0.4** (Lição 14) para concorrência de modelo de atores e isolamento de falhas.
- **OpenAI Agents SDK** (Lição 16) para produtos centrados em OpenAI com handoffs e guardrails.
- **Claude Agent SDK** (Lição 17) para produtos centrados em Claude com subagentes e armazenamento de sessão.

## Entregue

`outputs/skill-crew-or-flow.md` escolhe Crew vs Flow para uma tarefa e gera o esqueleto da implementação mínima. Rejeita de forma rígida Crew sem backstory, Flow sem tópicos explícitos e Hierarchical com menos de três especialistas.

## Armadilhas

- **Backstory como enfeite.** Ele molda as saídas. Teste três variantes por agente; a variância é real. Escolha uma, congele-a.
- **Pular `expected_output`.** Sem um contrato por tarefa, tarefas downstream pegam qualquer coisa que o LLM produziu. A Crew roda; a auditoria falha.
- **Memória sempre ligada.** Escritas de longo prazo em toda execução. O banco vetorial cresce. A recuperação fica ruidosa. Escope escritas para tarefas em que o fato é persistente.
- **Deriva do prompt do gerente.** O prompt do gerente no Hierarchical é implícito. Se o roteamento ficar estranho, faça dump em modo verbose e leia.
- **Efeitos colaterais de ferramentas em Crews.** Uma Crew pode chamar uma ferramenta mais vezes do que o esperado. POST, DELETE e pagamento pertencem a um passo de Flow, nunca a uma ferramenta de Crew.

## Exercícios

1. Converta a crew Sequential em um Flow. Conte os pontos de contato em que a variabilidade cai. Observe onde a legibilidade caiu.
2. Adicione memória de entidade à crew: fatos sobre um cliente persistem entre kickoffs. Verifique se a recuperação puxa a entidade certa.
3. Implemente um processo Hierarchical em que o gerente se recusa a rotear para o editor até que a saída do redator tenha pelo menos três parágrafos. Rastreie a retentativa.
4. Conecte uma subclasse `BaseTool` para uma busca web (simulada). Compare o formato do rastro vs a versão com decorador `@tool`.
5. Adicione `output_pydantic=Brief` à tarefa do editor, onde `Brief` tem `title`, `summary`, `sections`. Faça a tarefa do redator emitir JSON malformado uma vez; verifique o comportamento de retentativa do CrewAI no rastro.
6. Leia a introdução da documentação do CrewAI. Porte o exemplo de brinquedo para a API real `crewai`. Quais garantias a versão em stdlib pulou?
7. Conecte AgentOps ou Langfuse (Lição 24) a uma execução real. Quais rastros faltaram na versão em stdlib?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Agent | "Persona" | Role + goal + backstory + tools |
| Task | "Unidade de trabalho" | Descrição + saída esperada + responsável + saída estruturada opcional |
| Crew | "Equipe de agentes" | Contêiner para Agents + Tasks + Process |
| Process | "Estratégia de execução" | Sequential / Hierarchical / Consensus (planejado) |
| Flow | "Workflow determinístico" | Orientado a eventos, pertencente ao código, testável |
| Backstory | "Prompt de persona" | Moldador de tom e julgamento para o Agent |
| `@tool` | "Ferramenta de função" | Decorador que transforma uma função em ferramenta que o Agent pode chamar |
| `BaseTool` | "Ferramenta de classe" | Ferramenta baseada em classe com schema de args, retentativas e suporte async |
| Entity memory | "Fatos por entidade" | Memória escopada a um cliente / conta / chamado |
| Long-term memory | "Memória entre execuções" | Memória apoiada em vetor que sobrevive entre kickoffs |
| Contextual memory | "Recuperação just-in-time" | Memória puxada no momento em que o Agent precisa dela |
| Manager LLM | "Agente roteador" | LLM extra no processo Hierarchical que escolhe a próxima tarefa |
| `expected_output` | "Contrato da tarefa" | String que diz ao Agent (e à auditoria) qual formato retornar |

## Leitura adicional

- [CrewAI docs introduction](https://docs.crewai.com/en/introduction): conceitos e o caminho recomendado para produção
- [CrewAI Flows guide](https://docs.crewai.com/en/concepts/flows): formato orientado a eventos, `@start`, `@listen`
- [CrewAI tools reference](https://docs.crewai.com/en/concepts/tools): `@tool`, `BaseTool`, toolkits embutidos
- [CrewAI memory](https://docs.crewai.com/en/concepts/memory): short-term, long-term, entity, contextual
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents): quando multiagente ajuda e quando não ajuda
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview): a alternativa de máquina de estados
