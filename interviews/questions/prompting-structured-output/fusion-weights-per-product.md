---
id: fusion-weights-per-product
title: Ajuste uma memória de três lojas para três produtos
card: prompting-structured-output
kind: design
level: 4
roles: [agentic-ai-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [agent-memory, hybrid-memory, fusion-scoring, scope]
minutes: 15
lessons: [phases/14-agent-engineering/09-hybrid-memory-mem0, phases/14-agent-engineering/07-memory-virtual-context-memgpt]
manuals: []
practice: []
cheatsheet: [context-engineering]
related: [prompting-structured-output/take-home-two-tier-memory, prompting-structured-output/sleep-time-consolidation]
updated: 2026-11-03
---

Você é responsável pela camada de memória para três produtos em uma plataforma: um assistente de chat para consumidores, um agente de revisão de compliance e um agente de recuperação para pesquisa. O sistema de memória roda um banco vetorial, um banco chave-valor e um banco em grafo em paralelo e funde os resultados. Como você configura a fusão para cada produto, e qual único erro de escopo faria você ser acionado no plantão?

## Short answer

O score fundido é uma soma ponderada de relevância, importância e recência, e os pesos são ajustados por produto: recência para cima no assistente de chat, importância para cima no agente de compliance, relevância para cima no agente de recuperação. Cada loja vence uma classe de query que as outras perdem, então os pesos direcionam qual classe domina sem descartar nenhuma loja. O erro de plantão é um vazamento de escopo: toda escrita escolhe o escopo de usuário, sessão ou agente, e uma recuperação que mistura escopos sem pesos por escopo conta a um usuário sobre o projeto de outro usuário.

## Full answer

### Por que três lojas

| Classe de query | Exemplo | Vencedor |
|---|---|---|
| Similaridade semântica | o que discutimos sobre drift na semana passada | vetorial |
| Busca de fato | o número de telefone do usuário | chave-valor, indexado por usuário, tipo de fato e entidade |
| Raciocínio de relacionamento | quais clientes compartilham uma entidade de faturamento | grafo, como arestas tipadas |

Uma única loja é errada para duas das três classes. Uma escrita extrai fatos do texto e grava cada um em todas as três lojas; uma busca roda todas as três e funde.

### A fusão

O score é `w_relevance * relevance + w_importance * importance + w_recency * recency`. Relevância é o cosseno, a correspondência exata de chave ou o peso do caminho no grafo. Importância é marcada na escrita ou aprendida. Recência decai com o tempo desde a última escrita ou leitura. É uma soma ponderada e não uma hierarquia, porque uma hierarquia faria duas das três classes esperarem pela loja errada.

| Produto | Peso a aumentar | Por quê |
|---|---|---|
| Assistente de chat | recência | os últimos turnos importam mais |
| Agente de compliance | importância | nomes, ids e políticas superam conversa fiada |
| Agente de recuperação | relevância | a pergunta decide, não o relógio |

### Verdade temporal para compliance

Quando um fato novo contradiz uma aresta do grafo, a aresta antiga é marcada como inválida e nunca deletada. Uma pergunta sobre o que era verdade em março percorre as arestas válidas naquele momento. O agente de compliance depende disso.

### A regra de escopo

Cada escrita escolhe um escopo: memória de usuário persiste entre sessões, memória de sessão vive em uma thread, memória de agente é por instância. A recuperação pode ler entre escopos com pesos por escopo, mas uma busca que os mistura sem critério é como um assistente conta a um usuário sobre o projeto de outro usuário.

### Manutenção que escala com o corpus

- Resultados vetoriais sofrem drift conforme o corpus cresce; refaça o embedding dos registros mais usados em um cronograma.
- O conjunto de tipos no chave-valor cresce desordenadamente conforme times adicionam tipos; audite-o trimestralmente.
- Um extrator ruidoso adiciona dezenas de arestas por mensagem; limite escritas no grafo por adição e descarte arestas de baixa confiança.

## Follow-ups

- **Level 3:** Qual classe de query cada loja vence? Expected: vetorial para similaridade semântica, chave-valor para busca de fato, grafo para raciocínio de relacionamento.
- **Level 4:** Por que usar pesos combinados em vez de vetorial primeiro com fallbacks? Expected: cada loja vence uma classe diferente; uma hierarquia faz duas de três classes esperarem pela loja errada.
- **Level 4:** O agente de compliance pergunta qual era a regra vigente em março. Qual loja responde, e como? Expected: o grafo, percorrendo as arestas válidas naquele momento; arestas contraditas são marcadas como inválidas e mantidas.
- **Level 4:** Qual falha cresce com o corpus, e qual é a manutenção? Expected: drift de embedding no banco vetorial; refaça o embedding dos registros mais usados periodicamente, audite o conjunto de tipos chave-valor trimestralmente e limite escritas no grafo por adição.

## Wrong answers

- "Um banco vetorial basta, embeddings capturam tudo." Uma busca de fato é desperdício em um banco vetorial e uma query de relacionamento é impossível nele.
- "Defina os pesos uma vez para a plataforma." Chat quer recência, compliance quer importância, recuperação quer relevância; uma única configuração é errada para dois dos três.
- "Delete o fato antigo quando um novo o contradizer." Marque-o como inválido e mantenha-o, ou a query temporal perde seu histórico.

## Taught in

A lição [memória híbrida](../../../phases/14-agent-engineering/09-hybrid-memory-mem0/) traz as três lojas, a fórmula de fusão, a taxonomia de escopo e a lista de manutenção, e a lição [contexto virtual](../../../phases/14-agent-engineering/07-memory-virtual-context-memgpt/) posiciona o padrão entre os tipos de memória.
