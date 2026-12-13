---
id: why-a-fresh-context-wins
title: Por que um líder com workers vence um único agente
card: multi-agent
kind: concept
level: 1
roles: [agentic-ai-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [supervisor, fresh-context, token-usage, parallelism, synthesis]
minutes: 6
lessons: [phases/16-multi-agent-and-swarms/05-supervisor-orchestrator-pattern]
manuals: []
practice: []
cheatsheet: [multi-agent, research-agent-pipeline]
related: [multi-agent/the-single-agent-ceiling]
updated: 2026-11-03
---

Um sistema de pesquisa com um agente líder e vários agentes workers superou um único agente em uma avaliação interna por uma margem ampla. Explique o mecanismo e diga qual única variável explica a maior parte do ganho.

## Short answer

O líder planeja e decompõe a pergunta, cada worker recebe uma janela limpa para uma subpergunta estreita e o líder sintetiza os resumos dos workers sem nunca ler as fontes brutas. Três mecanismos sustentam o ganho: contexto limpo por worker, um prompt estreito por papel e workers que rodam ao mesmo tempo. A variável que explica a maior parte disso é o uso total de tokens, que a fonte da lição coloca em 80 por cento da variância em um benchmark de navegação. Um worker que não carrega os tokens de planejamento do líder tem espaço para ler.

## Full answer

### O formato

O líder recebe a pergunta, divide em subperguntas e envia uma para cada worker. Cada worker começa do seu próprio prompt de sistema e da sua subpergunta, não do histórico do líder. Os workers retornam resumos. O líder nunca vê o material bruto, apenas os resumos, e escreve a resposta a partir deles.

### Os três mecanismos

1. **Contexto limpo.** Um worker em uma subpergunta não carrega as dezenas de milhares de tokens que o líder gastou planejando. Ele tem uma janela cheia para a sua pergunta. O número da lição é uma janela de 200k por worker contra os 40k que o líder já usou.
2. **Especialização por prompt.** O prompt do líder diz decompor e sintetizar. O prompt de cada worker diz encontrar o que mudou em uma coisa. Prompts estreitos produzem saídas estreitas e utilizáveis.
3. **Paralelismo.** Workers rodam de forma concorrente, então o tempo de relógio é aproximadamente o worker mais longo mais planejamento mais síntese, não a soma de todos os workers.

### O ganho e seu preço

A lição reporta um ganho de 90.2 por cento sobre o agente único na avaliação interna, e um custo de cerca de 15 vezes os tokens de um agente único. A mesma fonte diz que cerca de 80 por cento da variância em um benchmark de navegação é explicada apenas pelo uso de tokens. O padrão vence porque gasta mais tokens onde eles ajudam, não porque o líder é esperto.

### Lições operacionais que vêm junto

Escale o esforço à pergunta: uma consulta simples precisa de um agente e poucas chamadas de ferramenta, e uma complexa pode precisar de mais de dez workers, e o líder precisa estimar isso. Decomponha amplamente primeiro e depois aprofunde onde uma resposta justificar. Agentes com estado de longa duração precisam de uma implantação gradual em que versões antigas drenam, não de um hot-swap.

## Follow-ups

- **Level 1:** Por que o líder não lê as fontes brutas? Expected: para que sua janela permaneça livre para planejamento e síntese, e para que cada fonte seja lida uma vez pelo worker dono dela.
- **Level 2:** Quando o padrão perde para um pipeline? Expected: quando o passo dois precisa da saída do passo um, porque aí não há trabalho paralelo e os agentes extras apenas adicionam tokens.
- **Level 2:** O que o líder faz quando dois workers discordam? Expected: ele pergunta novamente ou anota a discordância na resposta, e nunca escolhe um lado em silêncio.
- **Level 3:** Um worker se desvia além da sua subpergunta. O que o para? Expected: um escopo explícito no prompt, um timeout em cerca do dobro do tempo mediano de execução do worker e um limite de tokens, após o qual o líder dispara novamente com uma pergunta mais estreita ou prossegue sem ele.

## Wrong answers

- "O líder é um modelo maior, então é mais inteligente." O ganho acompanha o uso de tokens, e os workers fazem a leitura; um líder maior sozinho não muda nada sobre contexto.
- "Multiagente é mais barato porque workers são pequenos." Custa cerca de 15 vezes os tokens, e vale a pena apenas quando o valor da tarefa cobre isso.
- "Dê ao líder as fontes brutas também, para ele checar os workers." Isso enche a janela do líder com o que os workers já leram e remove a vantagem do contexto limpo.

## Taught in

A [lição do padrão supervisor](../../../phases/16-multi-agent-and-swarms/05-supervisor-orchestrator-pattern/) constrói o líder e os workers paralelos e reporta o ganho medido.
