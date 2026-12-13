---
id: finish-tool-or-silence
title: Ferramenta finish explícita ou parada sem chamada
card: agents
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [ml-breadth, design-review]
tags: [stop-condition, finish-tool, early-termination, agent-loop]
minutes: 8
lessons: [phases/14-agent-engineering/01-the-agent-loop, phases/19-capstone-projects/20-agent-harness-loop-contract]
manuals: []
practice: []
cheatsheet: [agent-harness]
related: [agents/budget-exhausted-looks-like-an-answer]
updated: 2026-11-03
---

Dois engenheiros discordam sobre como o loop deve terminar. Um quer uma ferramenta explícita `finish` que o modelo precise chamar. O outro quer que o loop termine assim que um turno do assistente não tiver nenhuma tool call. Qual você escolhe, e o que cada escolha erra?

## Short answer

Ambas são condições de parada, e um loop de produção precisa das duas mais um orçamento. A parada por ausência de chamada de ferramenta é simples e combina com o comportamento dos modelos, mas encerra a execução em qualquer turno em que o modelo responda em texto, inclusive quando só queria pensar em voz alta. Um finish explícito dá um sinal claro com um payload, mas um modelo que nunca o chama roda até estourar o orçamento. Escolha a parada sem chamada de ferramenta como padrão, mantenha finish como uma ferramenta que carrega a resposta final e deixe o orçamento como última trava.

## Full answer

### O que cada uma acerta

| Parada | Ponto forte | Ponto fraco |
|---|---|---|
| Ferramenta `finish` explícita | O fim é uma chamada estruturada com a resposta no payload, então o chamador nunca adivinha qual texto é a resposta | Um modelo que esquece de chamá-la, ou é instruído a não chamar, nunca para sozinho |
| Sem chamada de ferramenta no turno | Não precisa de ferramenta extra e combina com um modelo que responde quando termina | Um turno de texto no meio de uma tarefa encerra a execução cedo com uma resposta incompleta |

### Encerramento precoce é o risco real

A lição pergunta qual escolha é mais segura contra bugs de encerramento precoce. A parada sem chamada de ferramenta encerra a execução no primeiro turno em texto. Um modelo que escreve um plano antes de agir, ou que comenta uma observação sem uma próxima chamada, para o loop cedo demais. Um finish explícito não consegue encerrar cedo por acidente, porque terminar exige uma chamada deliberada.

### Por que você precisa do orçamento de qualquer jeito

Nenhuma das duas paradas ajuda quando o modelo entra em loop. Uma ferramenta finish nunca é chamada por um modelo que fica tentando de novo. Uma parada sem chamada nunca dispara quando todo turno tem uma chamada. O orçamento de turnos é a parada que não depende do que o modelo emite. No contrato do harness, o orçamento cede o controle ao chamador, e o chamador decide se retoma.

### Um formato prático

1. Registre `finish` como uma ferramenta cujo argumento é a resposta final.
2. Trate um turno sem chamada de ferramenta como parada com motivo `no_tool_call` e retorne o texto como resposta rascunho, não final.
3. Limite turnos por classe de tarefa e pause ao atingir o limite.
4. Registre qual parada disparou no resultado, para que o chamador e a avaliação consigam diferenciá-las.

## Follow-ups

- **Level 2:** Um modelo devolve texto e uma tool call no mesmo turno. Qual parada se aplica? Expected: nenhuma, porque o turno tem uma chamada de ferramenta, então o loop a despacha e continua.
- **Level 3:** Por que o resultado precisa do nome da parada que disparou? Expected: uma avaliação que conta uma parada sem chamada de ferramenta como sucesso premia o encerramento precoce, então o motivo precisa ficar visível para o avaliador.
- **Level 3:** O raciocínio agora trafega em um canal separado. Isso muda o critério de parada sem tool call? Expected: sim, um turno com conteúdo de raciocínio e nenhum texto visível ou chamada de ferramenta não deve contar como resposta, então a checagem precisa ler a saída visível.
- **Level 4:** Como você mediria o encerramento precoce em um conjunto de tarefas? Expected: compare o motivo de parada com um gate que verifica comandos de aceitação e conte as execuções que pararam sem chamada de ferramenta enquanto os comandos de aceitação nunca rodaram.

## Wrong answers

- "Use apenas a ferramenta finish, porque ela é explícita." Um modelo que nunca a chama roda até o orçamento em toda tarefa que ele não consegue concluir.
- "Use apenas a parada sem chamada de ferramenta, porque o modelo sabe quando terminou." Um modelo que para para pensar em texto encerra a execução com metade do trabalho feito.
- "O orçamento basta por si só." O orçamento é a proteção para um loop que nunca converge, e uma execução que espera por ele desperdiça cada turno após o fim real.

## Taught in

A [lição do loop de agente](../../../phases/14-agent-engineering/01-the-agent-loop/) lista ambas as paradas e pergunta qual é mais segura, e o [contrato de loop do harness de agente](../../../phases/19-capstone-projects/20-agent-harness-loop-contract/) transforma o orçamento em uma pausa controlada.
