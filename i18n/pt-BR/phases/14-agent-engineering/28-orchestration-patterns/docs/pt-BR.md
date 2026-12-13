# Padrões de Orquestração: Supervisor, Swarm, Hierárquico

> Quatro padrões de orquestração se repetem nos frameworks de 2026: supervisor-worker, swarm / peer-to-peer, hierárquico e debate. A orientação da Anthropic: "Trata-se de construir o sistema certo para as suas necessidades." Comece simples; adicione topologia apenas quando um único agente mais cinco padrões de workflow não forem suficientes.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 12 (Padrões de Workflow), Fase 14 · 25 (Debate Multi-Agente)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os quatro padrões de orquestração recorrentes e quando cada um se encaixa.
- Descrever a recomendação do LangChain de 2026: supervisão baseada em chamadas de ferramenta vs bibliotecas de supervisor.
- Explicar a regra da Anthropic de "construir o sistema certo" e como ela controla a escolha da topologia.
- Implementar todos os quatro em stdlib contra um LLM scriptado comum.

## O problema

Equipes recorrem a "multi-agente" antes de precisar disso. Quatro padrões se repetem entre frameworks; uma vez que você sabe nomeá-los, consegue escolher o certo — ou dispensar a topologia por completo.

## O conceito

### Supervisor-worker

- Um LLM roteador central despacha para agentes especialistas.
- Decide: retornar para si mesmo, transferir (handoff) para um especialista, encerrar.
- Especialistas não conversam entre si; todo roteamento passa pelo supervisor.

Frameworks: LangGraph `create_supervisor`, Anthropic orchestrator-workers, CrewAI Hierarchical Process.

**Recomendação do LangChain em 2026:** faça a supervisão por meio de chamadas diretas de ferramentas em vez de `create_supervisor`. Isso dá um controle mais fino de engenharia de contexto — você decide exatamente o que cada especialista vê.

### Swarm / peer-to-peer

- Agentes transferem o controle (handoff) diretamente via uma superfície compartilhada de ferramentas.
- Sem roteador central.
- Menor latência que o supervisor (menos saltos).
- Mais difícil de raciocinar sobre o sistema (sem ponto único de controle).

Frameworks: topologia swarm do LangGraph, handoffs do OpenAI Agents SDK (quando todos os agentes podem transferir para todos os outros).

### Hierárquico

- Supervisores gerenciando sub-supervisores que gerenciam workers.
- Implementado como subgrafos aninhados no LangGraph; crews aninhadas no CrewAI.
- Escala para grandes populações de agentes ao custo de complexidade operacional.

Quando você precisa dele: quando o orçamento de contexto de um único supervisor não comporta as descrições de todos os especialistas.

### Debate

- Proponentes em paralelo + crítica cruzada iterativa (Lição 25).
- Não é exatamente orquestração — é mais verificação —, mas aparece como escolha de topologia nos frameworks.

### Crews autônomas vs flows determinísticos

O CrewAI formaliza dois modos de implantação:

- **Flow** para automação determinística orientada a eventos (ponto de partida recomendado para produção).
- **Crew** para colaboração autônoma baseada em papéis.

Isso é ortogonal aos quatro padrões acima, mas mapeia para a topologia: Flow tipicamente é supervisor ou hierárquico; Crew tipicamente é supervisor com um roteador LLM.

### A orientação da Anthropic

"O sucesso no espaço de LLMs não é sobre construir o sistema mais sofisticado. É sobre construir o sistema certo para as suas necessidades."

Ordem de decisão:

1. Agente único + padrões de workflow (Lição 12) — comece aqui.
2. Supervisor-worker — quando você tem 2–4 especialistas.
3. Swarm — quando a latência importa mais do que a clareza de raciocínio.
4. Hierárquico — apenas quando o orçamento de contexto do supervisor estoura.
5. Debate — quando a acurácia importa mais do que o custo.

### Onde esse padrão dá errado

- **Pensamento focado primeiro em topologia.** "Precisamos de multi-agente" antes de identificar qual problema multi-agente resolve.
- **Handoffs quicando em swarm.** A -> B -> A -> B. Use contadores de saltos (hop counters).
- **Hierarquia falsa.** Três camadas porque "é enterprise"; duas equipes reais. Simplifique.

```figure
orchestration-pattern
```

## Construa na prática

`code/main.py` implementa todos os quatro padrões em stdlib contra um LLM scriptado:

- `Supervisor` — roteador central.
- `Swarm` — peer-to-peer com handoffs diretos.
- `Hierarchical` — supervisores de supervisores.
- `Debate` — proponentes paralelos + crítica.

Cada padrão lida com a mesma tarefa de três intenções (reembolso / bug / vendas). O formato dos traces difere.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: trace por padrão + contagem de operações. Supervisor é o mais limpo; swarm é o mais curto; hierárquico é o mais profundo; debate é o mais caro.

## Use na prática

- **LangGraph** para supervisor e hierárquico (subgrafos aninhados).
- **OpenAI Agents SDK** para handoffs como ferramentas (formato supervisor).
- **CrewAI Flow** para produção determinística.
- **Customizado** para debate ou quando você quer controle exato.

## Entregue

`outputs/skill-orchestration-picker.md` escolhe uma topologia e a implementa.

## Exercícios

1. Converta um supervisor-worker em um swarm removendo o roteador. O que quebra? O que melhora?
2. Adicione um contador de saltos ao swarm: recuse após 3 handoffs. Ele captura o vai-e-vem A->B->A?
3. Construa um sistema hierárquico de dois níveis para um domínio com 12 especialistas. Onde o orçamento de contexto falha sem aninhamento?
4. Faça o perfil dos quatro padrões em uma carga de trabalho com formato de produção. Qual vence em qual métrica (latência, custo, acurácia, depurabilidade)?
5. Leia o post "Building Effective Agents" da Anthropic. Mapeie cada um dos seus fluxos de produção para um dos quatro padrões. Algum não mapeia de forma limpa?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Supervisor-worker | "Roteador + especialistas" | LLM central despacha para especialistas; eles não conversam entre si |
| Swarm | "Peer-to-peer" | Handoffs diretos via ferramentas compartilhadas; sem roteador central |
| Hierárquico | "Supervisores de supervisores" | Subgrafos aninhados para grandes populações |
| Debate | "Proponente + crítica" | Proponentes paralelos, crítica cruzada (Lição 25) |
| Supervisão baseada em chamadas de ferramenta | "Supervisor sem biblioteca" | Implementar supervisor como chamadas diretas de ferramentas para controle de contexto |
| Crew | "Equipe autônoma" | Modo de colaboração baseado em papéis do CrewAI |
| Flow | "Workflow determinístico" | Modo de produção orientado a eventos do CrewAI |

## Leitura complementar

- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — cinco padrões + agente vs workflow
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — supervisor, swarm, hierárquico
- [CrewAI docs](https://docs.crewai.com/en/introduction) — Crew vs Flow
- [Du et al., Society of Minds (arXiv:2305.14325)](https://arxiv.org/abs/2305.14325) — padrão de debate
