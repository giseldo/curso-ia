---
id: a-handoff-is-not-a-status-report
title: O que um pacote de handoff traz além do status
card: agents
kind: concept
level: 1
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth]
tags: [handoff, next-action, multi-session, clean-state, state-file]
minutes: 6
lessons: [phases/14-agent-engineering/40-multi-session-handoff]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops]
related: [agents/seven-surfaces-one-symptom-each]
updated: 2026-11-03
---

Ao final de cada sessão, seu agente escreve um parágrafo dizendo o que fez. Mesmo assim, a sessão seguinte ainda gasta a primeira meia hora descobrindo em que pé as coisas estão. O que está faltando no artefato de fim de sessão e como produzi-lo para que nunca seja pulado?

## Short answer

O parágrafo é um relatório de status, enquanto um handoff precisa de sete campos: um resumo, os arquivos alterados, os comandos executados, as tentativas que falharam, os riscos em aberto, a próxima ação e um ponteiro para os relatórios de verificação e revisão. A próxima ação é o campo mais importante, porque torna determinístico o primeiro passo da sessão seguinte. Monte o pacote usando os artefatos do workbench em vez de pedir para o agente escrevê-lo, e rode uma checagem de limpeza antes para que o pacote descreva uma árvore de arquivos confiável para a próxima sessão.

## Full answer

### Os sete campos

| Campo | Pergunta que ele responde |
|---|---|
| `summary` | O que foi feito, em um parágrafo |
| `changed_files` | O diff em uma visão rápida |
| `commands_run` | O que foi executado, a partir dos registros de feedback |
| `failed_attempts` | O que foi tentado e por que não funcionou |
| `open_risks` | O que pode prejudicar a próxima sessão, com severidade |
| `next_action` | O primeiro passo concreto que a próxima sessão executa |
| `verdict_pointer` | O caminho para os relatórios de verificação e revisão |

Um pacote com todos os campos exceto `next_action` é um relatório de status. Ele ajuda, mas a próxima sessão ainda precisa decidir o que fazer primeiro.

### Gerado, não escrito à mão

Um handoff escrito manualmente é a primeira coisa que é pulada em um dia difícil. O gerador lê o arquivo de estado, o relatório de verificação, o relatório de revisão e o log de feedback, e emite o pacote em dois formatos. `handoff.md` é para o humano. `handoff.json` é para o próximo agente. Se eles divergirem, o JSON vence. O trabalho do agente é deixar o workbench em um estado que o gerador consiga resumir.

### Enxugue o log

O log de feedback pode conter centenas de registros. O pacote carrega apenas os últimos K mais todos os registros com código de saída diferente de zero. A próxima sessão carrega o log completo se precisar.

### Deixe um estado limpo

Um pacote perfeito é inútil se a próxima sessão abrir em um diff aplicado pela metade, um arquivo temporário perdido, uma branch errada e testes que dão erro antes mesmo de rodar. A limpeza é uma fase própria e funciona como uma checagem, não como um hábito. A árvore de trabalho está commitada ou em stash com uma nota. Nenhum artefato temporário permanece. Os testes estão verdes, ou vermelhos com a falha nomeada nos riscos em aberto. O quadro de funcionalidades reflete a realidade. A branch é a esperada. A fase de limpeza emite uma lista de problemas bloqueantes, e uma lista vazia é a pré-condição que o gerador valida antes de gravar.

## Follow-ups

- **Level 1:** Por que o JSON vence quando os dois formatos divergem? Expected: o próximo agente carrega o JSON, então o formato legível por máquina é o que conduz a sessão seguinte.
- **Level 2:** Quais tentativas que falharam pertencem ao pacote? Expected: todo registro com código de saída diferente de zero, com a cadeia de tentativas visível, para que a próxima sessão não repita um beco sem saída já conhecido.
- **Level 2:** Qual é a diferença entre um handoff e o arquivo de estado? Expected: o arquivo de estado é lido a cada turno e guarda onde o agente está, enquanto o handoff é gerado uma vez no fim da sessão e diz à próxima sessão por onde começar.
- **Level 3:** Duas sessões em duas branches diferentes escreveram cada uma um handoff. Como a próxima sessão escolhe qual usar? Expected: cada pacote carrega uma branch, um último commit bom conhecido e um status de ativo, substituído ou arquivado, e apenas o pacote ativo para esta branch conduz a sessão.

## Wrong answers

- "Peça para o agente escrever um resumo detalhado no final." Um resumo escrito é pulado quando a sessão termina mal, e são justamente as sessões ruins que mais precisam de handoff.
- "O histórico do chat é o handoff." O histórico é truncado ou se perde, e a próxima sessão não consegue reproduzir uma hora de chat no seu primeiro minuto.
- "Um relatório de verificação verde basta para retomar." O relatório prova o estado da tarefa, não o estado da árvore, e uma árvore suja custa à próxima sessão os seus primeiros dez minutos.

## Taught in

A [lição de handoff multi-sessão](../../../phases/14-agent-engineering/40-multi-session-handoff/) constrói o pacote a partir dos arquivos do workbench e adiciona a checagem de limpeza.
