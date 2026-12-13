# Especialização de papéis — Planejador, Crítico, Executor, Verificador

> A decomposição multiagente mais comum em 2026: um agente planeja, um executa, um critica ou verifica. O MetaGPT (arXiv:2308.00352) formaliza isso como SOPs codificados em prompts de papéis — Product Manager, Architect, Project Manager, Engineer, QA Engineer — seguindo `Code = SOP(Team)`. O ChatDev (arXiv:2307.07924) encadeia designer, programador, revisor e testador por meio de uma "chat chain" com "desalucinação comunicativa" (os agentes pedem explicitamente os detalhes que faltam). O verificador sustenta a estrutura: Cemri et al. (MAST, arXiv:2503.13657) mostram que toda falha multiagente pode ser rastreada até uma verificação ausente ou quebrada. A PwC relatou um ganho de 7× em acurácia (10% → 70%) com loops de validação estruturados no CrewAI.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo), Fase 16 · 05 (Supervisor)
**Tempo:** ~60 minutos

## O problema

Sistemas multiagente genéricos produzem saída genérica. Três programadores em um chat em grupo escrevem três sabores do mesmo código medíocre. Você pode adicionar mais agentes, mais rodadas, e ainda assim não cruzar o limiar de qualidade.

A solução não é mais agentes — são agentes *diferentes*. Atribua papéis distintos. Dê ao crítico ferramentas que o planejador não tem. Dê ao verificador uma suíte de testes objetiva. Agora o sistema tem discordância interna com correção fundamentada, não apenas palpites paralelos.

## O conceito

### Os quatro papéis canônicos

**Planejador (Planner).** Lê o objetivo, produz uma lista de passos ou uma especificação. Ferramentas: recuperação de conhecimento, documentação. Saída: plano estruturado.

**Executor.** Lê um passo do plano por vez, produz o artefato. Ferramentas: as ferramentas de trabalho reais (compilador, shell, cliente de API). Saída: o artefato.

**Crítico (Critic).** Lê a saída do executor em relação à intenção do planejador. Ferramentas: acesso somente leitura ao artefato, análise estática. Saída: aceitar/rejeitar com motivos.

**Verificador (Verifier).** Lê o artefato e roda uma checagem determinística. Ferramentas: test runner, verificador de tipos, validador de schema. Saída: passa/falha com evidência.

O crítico é subjetivo, opinativo, geralmente baseado em LLM. O verificador é objetivo, determinístico, geralmente baseado em código. Não são o mesmo papel.

### O padrão SOP do MetaGPT

O MetaGPT (arXiv:2308.00352) codifica SOPs de engenharia de software como prompts de papéis:

- **Product Manager** escreve o PRD.
- **Architect** produz o design do sistema.
- **Project Manager** divide as tarefas.
- **Engineer** implementa.
- **QA Engineer** roda os testes.

Cada papel tem um schema estrito de entrada/saída. O prompt do papel diz o que o papel *é* e o que ele *deve produzir*. A formulação `Code = SOP(Team)` — SOPs determinísticos transformam uma equipe de LLMs em um pipeline previsível.

### Desalucinação comunicativa do ChatDev

O ChatDev adiciona um movimento-chave: quando um executor precisa de um detalhe específico que não estava no plano, ele pergunta explicitamente ao designer antes de continuar. Isso evita a falha clássica dos LLMs de inventar o detalhe de forma plausível.

Implementação: o prompt do papel inclui "quando precisar de uma informação específica que não lhe foi dada, pergunte ao papel relevante pelo nome antes de produzir a saída."

### Por que o verificador importa mais

Cemri et al. (MAST) rastrearam 1642 falhas de execução multiagente. 21,3% foram lacunas de verificação — o sistema entregou uma resposta que ninguém tinha checado. Os 79% restantes frequentemente remontam a "havia uma checagem que falhou em silêncio ou nunca foi executada". A verificação é o papel que sustenta a estrutura.

A PwC relatou (implantações do CrewAI, 2025) que adicionar um loop de validação estruturado levou a acurácia de 10% a 70%. Ganho de 7× vindo de um único papel.

### Crítico vs verificador

- Um crítico é um LLM revisando a qualidade de um artefato. Subjetivo. Pode ser enganado por prosa plausível.
- Um verificador é um programa determinístico rodando sobre o artefato. Objetivo. Dá passa/falha com evidência.

Use os dois. O crítico pega questões de gosto que o verificador não consegue articular. O verificador pega bugs que o crítico não vê porque só aparecem em tempo de execução.

### O antipadrão

Todo papel no seu sistema é um LLM e a saída de todo papel é "me parece bom". Modo de falha clássico do MAST. Adicione pelo menos um verificador cujo passa/falha seja decidido por código, não por um LLM.

### Mapeamento em frameworks

- **CrewAI** — `Agent(role, goal, backstory)` é a superfície de especialização de livro-texto.
- **LangGraph** — nós podem ter prompts especializados; as arestas impõem o pipeline.
- **AutoGen** — ConversableAgents específicos de papel, com nomes de uma palavra, em um GroupChat.
- **OpenAI Agents SDK** — ferramentas de handoff entre Agents especializados por papel.

```figure
swarm-roles
```

## Construa na prática

`code/main.py` implementa um pipeline de 4 papéis construindo uma função Python simples:

- **Planner** produz uma especificação.
- **Executor** gera uma string de código.
- **Critic** (simulado por LLM) sinaliza problemas óbvios.
- **Verifier** executa o código gerado em um sandbox (`exec`) contra um caso de teste.

A demo roda duas vezes: uma em que o executor produz código correto (crítico e verificador passam), outra em que o executor produz código fora da especificação (o crítico não vê o bug porque parece plausível, o verificador o pega porque o teste falha).

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

## Use na prática

`outputs/skill-role-designer.md` recebe uma tarefa e produz o elenco de papéis (3 a 5 papéis), o schema de entrada/saída por papel e a checagem do verificador. Use antes de conectar agentes a um framework.

## Entregue

Checklist:

- **Pelo menos um verificador determinístico.** Nunca tudo-LLM.
- **Schema explícito de E/S por papel.** O planejador retorna uma especificação, não prosa; o executor lê esse schema.
- **Desalucinação comunicativa.** O executor deve perguntar ao planejador quando faltar informação; nunca inventá-la.
- **Ordem crítico/verificador.** Rode o crítico primeiro (barato, pega problemas de design), o verificador depois (lento, pega bugs).
- **Orçamento de loop.** No máximo 2 rodadas de revisão crítico-executor antes de escalar para um humano.

## Exercícios

1. Execute `code/main.py` e observe como o verificador pega o bug que o crítico deixou passar. Adicione uma checagem de análise estática (contar ocorrências de `return`) como verificador adicional. O que ela pega que o teste em tempo de execução não pega?
2. Adicione um 5º papel: "analista de requisitos", que traduz o desejo do usuário em uma especificação pronta para o planejador. Que pedidos de desalucinação comunicativa devem subir até ele?
3. Leia a Seção 3 ("Agents") do MetaGPT. Liste o schema de entrada/saída de cada um dos 5 papéis do MetaGPT.
4. Leia o diagrama da chat chain do ChatDev (arXiv:2307.07924, Figura 3). Identifique onde a desalucinação comunicativa quebra um loop que de outra forma seria infinito.
5. O ganho de 7× em acurácia da PwC veio de loops de verificação. Formule hipóteses sobre três tarefas em que adicionar um verificador não ajudaria — em que a checagem determinística de correção é impossível ou proibitivamente cara.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Especialização de papéis | "Agentes diferentes, trabalhos diferentes" | Prompts de sistema distintos, ajustados para os papéis de planejador/executor/crítico/verificador. |
| Padrão SOP | "Procedimento operacional padrão codificado" | Enquadramento do MetaGPT: schemas estritos de E/S por papel transformam uma equipe em um pipeline. |
| Desalucinação comunicativa | "Pergunte antes de inventar" | Padrão do ChatDev: o executor pergunta ao planejador quando falta um detalhe, em vez de inventá-lo. |
| Crítico | "Revisor LLM" | Revisor subjetivo e opinativo. Pega questões de gosto. Pode ser enganado por prosa plausível. |
| Verificador | "Checagem determinística" | Passa/falha baseado em código. Test runner, verificador de tipos, validador de schema. Não pode ser enganado. |
| Lacuna de verificação | "Ninguém checou" | 21,3% das falhas do MAST. Resposta entregue sem uma checagem que teria pego o bug. |
| Loop de revisão | "O crítico devolve" | A rejeição do crítico dispara nova execução do executor com feedback. Precisa de orçamento. |
| Antipadrão tudo-LLM | "Me parece bom" | Todo papel é um LLM, sem checagem determinística. Falha clássica do MAST. |

## Leitura complementar

- [Hong et al. — MetaGPT: Meta Programming for Multi-Agent Collaboration](https://arxiv.org/abs/2308.00352) — o artigo de referência de SOP como prompt de papel
- [Qian et al. — Communicative Agents for Software Development (ChatDev)](https://arxiv.org/abs/2307.07924) — chat chain + desalucinação comunicativa
- [Cemri et al. — Why Do Multi-Agent LLM Systems Fail?](https://arxiv.org/abs/2503.13657) — taxonomia MAST; lacunas de verificação são 21,3% das falhas
- [CrewAI docs — Agent roles](https://docs.crewai.com/en/introduction) — superfície de especificação de papéis em produção
