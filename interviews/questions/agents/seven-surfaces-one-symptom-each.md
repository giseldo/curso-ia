---
id: seven-surfaces-one-symptom-each
title: Sete superfícies e o sintoma quando cada uma falta
card: agents
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [workbench, surfaces, harness, definition-of-done, system-of-record]
minutes: 6
lessons: [phases/14-agent-engineering/31-agent-workbench-why-models-fail]
manuals: []
practice: []
cheatsheet: [agent-harness, agent-workbench-ops]
related: [agents/a-login-fix-touched-five-files]
updated: 2026-11-03
---

Um time rodou um modelo de fronteira em uma tarefa pequena de repositório. O resultado trouxe código plausível, dois testes vermelhos, um arquivo editado que não tinha relação com a tarefa e nenhuma nota do que o modelo assumiu ou do que falta. O time quer comprar um modelo maior. O que você diz a eles?

## Short answer

O modelo acertou na linguagem e errou no trabalho, e um modelo maior não resolve isso. Agentes confiáveis precisam de um workbench com sete superfícies ao redor do modelo: instruções, estado, escopo, feedback, verificação, revisão e handoff. Cada sintoma na execução mapeia para uma superfície ausente. Você pode trocar o modelo e manter as superfícies, mas não pode tirar as superfícies e manter a confiabilidade.

## Full answer

### As sete superfícies

| Superfície | O que ela carrega | Falha quando falta |
|---|---|---|
| Instruções | Regras de inicialização, ações proibidas, definição de pronto | O agente chuta o que significa pronto |
| Estado | Tarefa atual, arquivos tocados, bloqueios, próxima ação | Toda sessão começa do zero |
| Escopo | Arquivos permitidos, arquivos proibidos, critérios de aceitação | Edições se espalham para código sem relação |
| Feedback | Saída real de comandos capturada para dentro do loop | O agente declara sucesso em cima de um erro |
| Verificação | Testes, lint, smoke run, checagem de escopo | "Parece bom" chega na branch principal |
| Revisão | Uma segunda passada com um papel diferente | O construtor avalia o próprio trabalho |
| Handoff | O que mudou, por quê, o que falta | A próxima sessão descobre tudo de novo |

### Mapeie a execução na tabela

- Dois testes vermelhos e uma alegação de sucesso: faltaram feedback e verificação.
- Uma edição em um arquivo sem relação: faltou escopo.
- Nenhuma nota de suposições ou do que resta: faltaram estado e handoff.
- Ninguém além do construtor leu o diff: faltou revisão.

### Por que não um modelo maior

O loop fecha no arquivo de estado, não no histórico do chat. O chat é volátil. O repositório é a fonte da verdade. A lição reúne as evidências: um agente de código foi de fora do top 30 para a quinta posição em um benchmark de terminal com o mesmo modelo e um harness alterado, e um time removeu 80 por cento das ferramentas do agente e viu a taxa de sucesso subir de 80 por cento para 100 por cento. A carga hoje é carregada pela engenharia ao redor do modelo.

### O que um workbench não é

Ele não é engenharia de prompt, que diz ao modelo o que você quer neste turno. Ele não é o framework, que entrega um runtime. O workbench é o lugar onde o agente trabalha, entre turnos e entre sessões, dentro de qualquer runtime que você escolher.

## Follow-ups

- **Level 1:** Qual das sete superfícies um template de pull request cobre? Expected: handoff, porque registra o que mudou, por quê e o que falta.
- **Level 2:** Qual superfície pega um agente que cria um arquivo extra que ninguém pediu? Expected: escopo primeiro, porque a checagem de diff compara arquivos tocados com o contrato, e depois verificação, que recusa a escrita proibida.
- **Level 2:** Por que a lição diz que o loop fecha em um arquivo e não no chat? Expected: sessões terminam e conversas são truncadas, então o arquivo é o único registro em que a próxima sessão pode confiar.
- **Level 3:** A lição mapeia cada superfície para uma primitiva de sistemas distribuídos. O que é verificação? Expected: uma função determinística sobre suas entradas, disparada quando a tarefa fecha, e que falha fechada.

## Wrong answers

- "O modelo alucinou, então escolha um modelo que alucine menos." O modelo não sabia o que significava pronto nem onde podia gravar, e nenhum modelo sabe isso sem as superfícies.
- "Escreva um system prompt mais longo com todas as regras." Um prompt cobre um turno, enquanto as superfícies carregam o trabalho entre turnos e sessões.
- "O framework já faz isso." Um framework dá ao agente um runtime, e o workbench é o que o agente lê e escreve dentro desse runtime.

## Taught in

A [lição por que modelos capazes ainda falham](../../../phases/14-agent-engineering/31-agent-workbench-why-models-fail/) nomeia as sete superfícies e roda a mesma tarefa com e sem elas.
