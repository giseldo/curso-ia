---
id: the-single-agent-ceiling
title: Onde um único agente para de funcionar e por quê
card: multi-agent
kind: concept
level: 1
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [single-agent-ceiling, context-saturation, role-confusion, parallelism]
minutes: 6
lessons: [phases/16-multi-agent-and-swarms/01-why-multi-agent]
manuals: []
practice: []
cheatsheet: [multi-agent]
related: []
updated: 2026-11-03
---

Seu agente único vai bem em tarefas pequenas. Apontado para uma base de código de 200 arquivos em três linguagens, com testes que exigem infraestrutura e uma API externa para pesquisar primeiro, ele para de avançar. A equipe propõe um modelo com uma janela maior. Qual é o teto que ele atingiu, e uma janela maior o removeria?

## Short answer

A tarefa excede o que um único loop, uma única janela e um único prompt de sistema conseguem carregar, e uma janela maior move apenas um de três limites. O contexto satura conforme resultados de ferramentas se acumulam, então detalhes de um turno inicial somem até o turno 30, e um prompt que pede ao modelo para pesquisar, programar, revisar e testar produz um agente que faz cada coisa mal. Um loop lê o arquivo A, depois B, depois C, sem paralelismo. A correção para os três é dividir o trabalho para que cada agente tenha um trabalho, uma janela e um prompt.

## Full answer

### Três coisas quebram

1. **Saturação de contexto.** Resultados de ferramentas se acumulam. Até o turno 30 o agente consumiu cerca de 150k tokens de conteúdo de arquivos, saída de comandos e seu próprio raciocínio, e o detalhe do turno 5 se perdeu. Ler 50 arquivos grandes pode passar de uma janela de 200k.
2. **Confusão de papéis.** Um prompt de sistema que diz que você é pesquisador, programador, revisor e testador produz um agente que pesquisa pela metade, programa pela metade e nunca termina a revisão.
3. **Gargalo sequencial.** O agente lê três arquivos em três chamadas seriais de modelo e três execuções seriais de ferramenta. Nada roda ao mesmo tempo.

### O que uma janela maior muda

Ela adia o primeiro limite e não faz nada pelos outros dois. O agente ainda esquece o que leu 40 chamadas de ferramenta atrás, porque o problema é atenção sobre um histórico longo, não o limite rígido. O prompt ainda pede a um modelo que seja quatro papéis. O loop ainda é serial.

### A divisão

Dê a cada agente um trabalho, uma janela e um prompt ajustado para esse trabalho. O pesquisador lê documentos e entrega apenas os fatos necessários para implementação. O programador recebe esses fatos e escreve código. O revisor recebe o código e encontra bugs. A leitura do pesquisador nunca entra na janela do revisor, porque cada agente recebe apenas as mensagens endereçadas a ele.

### Quando manter apenas um agente

A regra prática da lição: uma tarefa que leva menos de 20 chamadas de ferramenta e cabe em 100k tokens fica com um único agente. Dividir custa mais tokens no total, adiciona lógica de coordenação que tem seus próprios bugs e transforma a depuração de ler uma conversa em rastrear mensagens entre várias.

## Follow-ups

- **Level 1:** Qual dos três limites o paralelismo resolve? Expected: apenas o gargalo sequencial, porque ler três arquivos ao mesmo tempo não encolhe nenhuma janela nem afia nenhum prompt.
- **Level 2:** Por que um prompt especializado melhora cada estágio? Expected: um prompt que cobre um papel pode ser específico sobre entradas, saídas e o que ignorar, enquanto um prompt para quatro papéis precisa ser genérico.
- **Level 2:** Qual é o custo que a divisão sempre adiciona? Expected: mais tokens totais, porque cada agente é uma chamada de modelo separada, além de latência e lógica de coordenação.
- **Level 3:** Onde a informação se perde em uma divisão multiagente? Expected: em cada fronteira entre agentes, onde o contexto completo de um agente é comprimido em uma mensagem para o próximo.

## Wrong answers

- "Uma janela de contexto maior resolve." A janela move um limite e deixa confusão de papéis e o loop serial intactos.
- "Um prompt de sistema mais longo e detalhado cobre os papéis." Um único prompt que cobre quatro papéis é a causa da confusão de papéis, não a cura.
- "Sempre divida, porque especialistas são melhores." Abaixo de cerca de 20 chamadas de ferramenta e 100k tokens, a divisão adiciona custo e bugs sem ganho.

## Taught in

A [lição por que multiagente](../../../phases/16-multi-agent-and-swarms/01-why-multi-agent/) nomeia os três limites e a regra prática para permanecer com um agente.
