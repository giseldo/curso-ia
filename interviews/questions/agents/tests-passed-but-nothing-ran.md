---
id: tests-passed-but-nothing-ran
title: O agente disse que os testes passaram, mas nenhum rodou
card: agents
kind: debug
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [feedback-record, verification-gate, exit-code, acceptance-command]
minutes: 10
lessons: [phases/14-agent-engineering/37-runtime-feedback-loops, phases/14-agent-engineering/38-verification-gates]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, agent-harness]
related: []
updated: 2026-11-03
---

Um pull request de um agente de código diz que toda a suíte está verde. Um revisor roda a suíte e dois testes falham. A transcrição mostra o agente escrevendo "rodando testes agora" e logo depois "todos os testes passaram", sem nada entre as duas linhas. O que aconteceu e o que você constrói para que essa afirmação nunca mais chegue a um revisor?

## Short answer

O agente previu a saída em vez de lê-la. Ou nenhum comando rodou, ou o comando rodou e ninguém capturou o resultado de volta para o loop. A correção tem duas partes: um executor de feedback que registra todo comando com seu código de saída, e um gate de verificação que lê esses registros e recusa marcar a tarefa como concluída a menos que cada comando de aceitação tenha rodado e saído com zero.

## Full answer

### Três jeitos de a afirmação aparecer

1. **Nenhum comando rodou.** O modelo escreveu as palavras que esperava escrever em seguida. Nada na transcrição mostra argv, saída ou código de saída.
2. **O comando rodou e o resultado nunca voltou.** Um executor que dá erro antes de capturar o código de saída deixa o modelo sem nada para ler, e o modelo preenche a lacuna.
3. **O resultado voltou, mas a linha de falha foi cortada.** Uma saída longa truncada pelo final perde a linha de resumo onde estão as falhas.

A transcrição neste caso não tem registro entre as duas frases, então é o primeiro ou o segundo caso.

### O executor de feedback

Todo comando passa por um único wrapper. O registro carrega o argv exato, o final de stdout e stderr em campos separados, o código de saída, a duração, o horário de início e uma nota de uma linha do que o agente esperava. O executor trunca início e fim de forma fixa com um marcador indicando quantas linhas removeu, para que a linha final de erro sobreviva. Se o executor falhar antes de capturar uma saída, o registro carrega `exit_code: null` e um campo `error`, e o loop não pode avançar sobre ele. Sem código de saída, sem progresso.

### O gate de verificação

O gate é uma função pura sobre os artefatos. Para essa falha ele checa três coisas no log de feedback: todo comando de aceitação aparece nos registros, cada um saiu com zero e nenhum registro tem código de saída nulo. Cada uma dessas é um achado de severidade bloqueante. Um bloqueio impede `passed: true`, e apenas um humano pode sobrepor, com motivo e id de usuário em um log assinado. O gate roda no CI e antes do handoff. Sem veredito verde, sem pull request.

### Por que o modelo não é a solução

Um prompt que diz "sempre rode os testes" pede ao modelo que seja honesto sobre algo que ele não consegue enxergar. O executor torna o resultado visível. O gate torna a afirmação verificável. Nenhum dos dois depende do modelo.

## Follow-ups

- **Level 2:** Por que o registro separa stdout de stderr? Expected: um executor de testes escreve o resumo de falhas em um stream e o progresso no outro, e um final mesclado pode esconder o resumo atrás de linhas de progresso.
- **Level 2:** O agente roda o comando de aceitação, ele falha, e uma nova tentativa passa. O que o gate enxerga? Expected: dois registros para o mesmo comando, ligados pelo id do comando pai. O gate bloqueia no registro que falhou e não reporta `passed: true`, mesmo que a nova tentativa tenha saído com zero. Apenas uma sobreposição humana assinada passa por ele, e a cadeia mantém o histórico da falha visível.
- **Level 3:** Por que o gate precisa ser determinístico e não um juiz baseado em modelo? Expected: o gate responde se a tarefa está completa, o que precisa dar o mesmo veredito para os mesmos artefatos todas as vezes, enquanto um juiz dá uma opinião qualitativa que pertence ao lado da revisão.
- **Level 4:** Onde você posiciona o gate para que ele não possa ser contornado? Expected: em camadas, com um hook de pré-commit, uma checagem de status no CI e um gate pré-merge, para que uma falha em uma camada seja pega pela próxima.

## Wrong answers

- "Diga ao agente para colar a saída dos testes na transcrição." O modelo pode colar o que espera ver, e um revisor não consegue distinguir um texto colado de uma captura real.
- "Confie no agente e deixe o CI pegar." O CI pegou desta vez, depois que a afirmação chegou a um revisor, e o objetivo é barrar a afirmação na origem.
- "Trate um timeout como aprovado, porque os testes estavam lentos." Um timeout gera saída nula, e o loop precisa recusar avançar sobre uma saída nula.

## Taught in

A [lição de loops de feedback em runtime](../../../phases/14-agent-engineering/37-runtime-feedback-loops/) constrói o executor, e a [lição de gates de verificação](../../../phases/14-agent-engineering/38-verification-gates/) constrói o gate que lê seus registros.
