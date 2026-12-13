---
id: who-picks-the-next-speaker
title: Round-robin, seletor por modelo ou agente decide
card: multi-agent
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [design-review, ml-breadth]
tags: [speaker-selection, group-chat, handoff, orchestrator, termination]
minutes: 10
lessons: [phases/16-multi-agent-and-swarms/10-group-chat-speaker-selection, phases/16-multi-agent-and-swarms/11-handoffs-and-routines]
manuals: []
practice: []
cheatsheet: [multi-agent, agent-frameworks-compared]
related: [multi-agent/two-agents-hand-off-forever, multi-agent/four-primitives-for-any-framework]
updated: 2026-11-03
---

Quatro agentes, um programador, um revisor, um testador e um pesquisador, compartilham uma conversa. Você precisa decidir como o próximo locutor é escolhido a cada turno. As opções na mesa são uma rotação fixa, um modelo que lê as mensagens recentes e escolhe, e deixar o agente atual nomear seu sucessor. Compare-as e diga o que você colocaria em produção com cada uma.

## Short answer

Uma rotação fixa é determinística e barata, e dá o turno ao programador quando o assunto é uma questão jurídica. Um seletor por modelo é sensível ao contexto, e custa uma chamada extra de modelo por turno, escolhe diferente para entradas idênticas e tende a favorecer um agente. Um handoff pelo agente atual mantém o roteamento nos prompts sem gerente externo, e é o padrão que entra em loop quando dois prompts discordam. A maioria dos chats em produção usa um seletor com regras de fallback, um limite de rodadas, um sinal de término e um log de cada seleção.

## Full answer

### Os três seletores

| Seletor | Ponto forte | Ponto fraco |
|---|---|---|
| Round-robin | Determinístico, sem chamadas extras, escala linearmente em agentes | Ignora o contexto, então o agente errado recebe o turno |
| Selecionado por modelo | Lê o pool e escolhe o melhor próximo locutor | Uma chamada extra por turno, inconsistente entre execuções, e pode favorecer um locutor frequente |
| Agente atual faz handoff | Sem gerente, o roteamento mora em cada prompt | Dois prompts podem formar um ciclo, e uma mensagem injetada pode forçar um handoff |

### Quem decide e onde

A diferença entre o segundo e o terceiro é onde a decisão mora. Em um chat em grupo o seletor fica fora dos agentes e lê o pool compartilhado. No padrão de handoff o agente ativo decide chamando uma ferramenta que retorna o próximo agente. Um gerente externo consegue ver uma alternância entre dois agentes e quebrá-la. Um agente dentro do loop não consegue.

### O que dá errado em um chat em grupo

- **Não determinismo.** O mesmo pool gera próximos locutores diferentes em execuções diferentes, o que prejudica auditoria e replay.
- **Cascatas de deferência.** Agentes seguem quem falou com mais confiança, então os prompts precisam dizer quando discordar.
- **Crescimento de contexto.** Todo agente lê toda mensagem e, após cerca de 10 turnos, o pool fica grande, então dê a cada agente uma visão com escopo limitado.
- **Um agente domina.** O seletor continua escolhendo o agente cuja especialidade bate com as mensagens recentes, então acompanhe turnos por agente e alerte sobre desequilíbrio.

### O que colocar em produção

1. Um limite de rodadas, 10 a 20 para uma tarefa típica.
2. Um sinal de término: um token sentinela de um agente, ou um verificador que checa o objetivo a cada turno.
3. Uma métrica de equilíbrio de locutores, com alerta quando um agente toma turnos demais.
4. Um seletor customizado que combina a escolha do modelo com regras como "o testador fala depois do programador".
5. Um log da entrada do seletor e da sua escolha, porque sem ele uma seleção errada não pode ser depurada.

### Quando cada um se encaixa

Uma rotação fixa se encaixa em um pipeline em estágios onde a ordem é conhecida. Um seletor por modelo se encaixa em uma conversa exploratória onde o fluxo não é um grafo. Handoffs se encaixam em triagem, onde um agente de frente roteia um usuário para um especialista e a conversa é curta.

## Follow-ups

- **Level 2:** Por que o seletor por modelo precisa de um log da sua entrada além da saída? Expected: a escolha depende do que o seletor viu e, sem a entrada, um revisor não consegue dizer se a escolha foi errada ou se o pool estava errado.
- **Level 2:** O que um término baseado em verificador adiciona sobre um token sentinela? Expected: o chat para quando uma checagem passa, não quando um agente afirma que terminou, o que remove o término precoce por um agente confiante.
- **Level 3:** Qual dos três piora a injeção de prompt, e por quê? Expected: o padrão de handoff, porque a invocação de ferramenta que decide é feita pelo agente que acabou de ler o texto injetado, enquanto um seletor externo pode aplicar regras que os agentes não controlam.
- **Level 3:** Como um seletor customizado resolve o problema do locutor dominante sem perder sensibilidade ao contexto? Expected: deixe o modelo propor e então aplique uma regra que limita turnos consecutivos por agente e força a entrada do verificador ou de um agente quieto.

## Wrong answers

- "Use o seletor por modelo, porque ele entende a conversa." Ele também adiciona uma chamada por turno, escolhe de forma inconsistente e favorece um agente a menos que regras e uma métrica de equilíbrio o restrinjam.
- "Round-robin é justo, então é seguro." Turnos justos não são turnos úteis, e um programador falando sobre uma questão jurídica desperdiça uma rodada e adiciona ruído ao pool.
- "Deixe os agentes decidirem entre si." Esse é o padrão de handoff, e é o que forma ciclos e o que uma mensagem injetada pode direcionar.

## Taught in

A [lição de chat em grupo](../../../phases/16-multi-agent-and-swarms/10-group-chat-speaker-selection/) constrói os três seletores e as regras de término, e a [lição de handoffs e rotinas](../../../phases/16-multi-agent-and-swarms/11-handoffs-and-routines/) contrasta a decisão do gerente com a do agente.
