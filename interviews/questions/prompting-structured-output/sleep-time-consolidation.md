---
id: sleep-time-consolidation
title: Tire a consolidação de memória do caminho crítico
card: prompting-structured-output
kind: tradeoff
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [agent-memory, memory-blocks, sleep-time, latency]
minutes: 10
lessons: [phases/14-agent-engineering/08-memory-blocks-sleep-time-compute, phases/14-agent-engineering/07-memory-virtual-context-memgpt]
manuals: []
practice: []
cheatsheet: [context-engineering]
related: [prompting-structured-output/take-home-two-tier-memory, prompting-structured-output/fusion-weights-per-product]
updated: 2026-11-03
---

A latência de cauda de um assistente sobe porque cada turno também poda, resume e reconcilia sua memória antes de responder. Uma proposta move esse trabalho para um segundo agente que executa nos momentos de ociosidade do usuário. O que a divisão ganha, o que ela custa e qual nova falha ela cria?

## Short answer

A divisão retira as tarefas de memória da rota crítica, então uma resposta nunca espera pela consolidação, e o trabalhador assíncrono pode usar um modelo mais lento e mais forte porque ninguém está esperando por ele. Ela custa um segundo agente, um repositório compartilhado de blocos e a coordenação ao redor deles. A nova falha é o drift silencioso: o processo assíncrono reescreve um bloco e o agente principal nunca percebe, então versione os blocos, exponha diffs no trace e trate esse escritor assíncrono como não confiável quando ele toca no bloco de persona ou no de segurança.

## Full answer

### O que o agente principal mantém

Três camadas. A memória principal (core memory) está sempre no prompt e é feita de blocos tipados, cada um com um id, um rótulo, um valor, um limite de caracteres e uma descrição que diz ao modelo quando editá-lo: um bloco humano, um bloco de persona e blocos definidos pelo usuário como um bloco de tarefa ou um bloco de segurança. Recall é o histórico da conversa. Archival é o repositório externo. O agente principal atende aos turnos e faz escritas brutas por meio de `block_append`, `block_replace`, `block_read` e `block_summarize`.

### O papel do trabalhador assíncrono

Ele lê transcrições e contexto enquanto o usuário está ocioso, escreve contexto aprendido em blocos compartilhados, remove duplicatas e resume, e invalida fatos contraditos. Três propriedades decorrem disso: nenhum custo de latência na resposta, um modelo mais forte se torna acessível, e a consolidação ganha uma janela natural quando ninguém está esperando.

### As três falhas e suas travas

| Falha | Trava |
|---|---|
| Inchaço de bloco: acréscimos batem no limite de caracteres | rode o sumarizador antes da escrita que passaria do limite |
| Drift silencioso: um bloco muda e o agente principal nunca percebe | versione blocos, registre o valor antigo e o diff em toda escrita, exponha um histórico por bloco |
| Consolidação envenenada: conteúdo que um atacante alcança cai na memória principal | trate o trabalhador assíncrono como escritor não confiável; uma mudança no bloco de persona ou de segurança precisa de revisão de um segundo agente antes de ser confirmada |

### Mantenha o trabalho pesado na passagem ociosa

Deduplicação de registros cujo texto se sobrepõe em mais de 90 por cento pertence à passagem em segundo plano e nunca ao caminho crítico; o exercício da lição é explícito sobre isso.

## Follow-ups

- **Level 3:** Por que o processo em background comporta um modelo mais caro? Expected: ele não é restrito por latência, então um modelo mais lento e mais forte é acessível.
- **Level 3:** Um bloco continua crescendo em direção ao limite. O que roda, e quando? Expected: o sumarizador de bloco, antes da escrita que empurraria o bloco além do limite; o limiar de disparo troca chamadas de sumarização por prevenção de estouro.
- **Level 4:** Como você torna uma reescrita em segundo plano visível? Expected: versione cada bloco, registre o valor antigo e um diff em cada escrita, e exponha um histórico por bloco para que um operador veja por que o agente esqueceu algo.
- **Level 4:** O processo em background lê conteúdo alcançável por um atacante. Qual é o controle? Expected: trate-o como um escritor não confiável; uma mudança no bloco de persona ou de segurança precisa de revisão de um segundo agente antes de ser confirmada.

## Wrong answers

- "Rode a consolidação ao final de cada turno, é rápido." Ela fica no caminho crítico e a latência de cauda é a reclamação; o ponto da divisão é que a resposta nunca espere.
- "Use o modelo mais barato para o agente em segundo plano para economizar dinheiro." É o único lugar em que um modelo mais forte é acessível, e as reescritas dele moldam todos os turnos seguintes.
- "Faça deduplicação no caminho crítico também, é o mesmo código." A lição roda deduplicação apenas na passagem ociosa, nunca enquanto o usuário espera.

## Taught in

A lição [blocos de memória](../../../phases/14-agent-engineering/08-memory-blocks-sleep-time-compute/) traz as três camadas, o padrão de blocos, o agente em segundo plano e seus modos de falha, e a lição [contexto virtual](../../../phases/14-agent-engineering/07-memory-virtual-context-memgpt/) define o padrão de duas camadas que ela estende.
