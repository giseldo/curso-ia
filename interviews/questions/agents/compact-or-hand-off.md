---
id: compact-or-hand-off
title: Compactar o contexto ou encerrar e fazer handoff
card: agents
kind: tradeoff
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [design-review, system-design]
tags: [compaction, handoff, context-budget, fresh-session, long-running]
minutes: 10
lessons: [phases/14-agent-engineering/40-multi-session-handoff]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, coding-agents]
related: [agents/a-handoff-is-not-a-status-report]
updated: 2026-11-03
---

Uma sessão longa de código já usou quase toda a janela de contexto. O runtime oferece resumir os turnos antigos e continuar. Um colega de time quer deixar rodar até o limite, porque a compactação é automática. Quando você compacta, quando você encerra a sessão e o que você mede para decidir?

## Short answer

A compactação estende uma sessão, enquanto um handoff encerra uma de forma limpa e começa a próxima em um contexto novo. A compactação funciona bem enquanto o histórico comprimido ainda carrega o que a tarefa precisa, mas a qualidade decai conforme as compressões se acumulam. A orientação da lição é encerrar a sessão com um handoff gerado entre 50 e 75 por cento do orçamento, não na parede, porque o pacote é barato de escrever enquanto o contexto está íntegro e caro quando o modelo já está se perdendo.

## Full answer

### Duas operações diferentes

| Operação | O que ela faz | O que ela custa |
|---|---|---|
| Compactação | Comprime o histórico no lugar e continua a mesma sessão | Cada passada perde detalhes, e as perdas se acumulam |
| Handoff para sessão nova | Grava um pacote, encerra a sessão e retoma em um contexto novo | Um corte limpo, com o custo de gerar e carregar o pacote |

Runtimes implementam compactação de jeitos diferentes: um resumo opaco no servidor, um resumo local anexado como mensagem de usuário, uma compressão progressiva em múltiplos estágios perto do topo da janela ou uma ocultação baseada em timestamp das mensagens antigas mais um resumo curto. O mecanismo varia. A necessidade é a mesma. Tudo o que sobrevive à compressão precisa ser serializado em um artefato portável, e esse artefato é o pacote de handoff.

### Por que não rodar até a parede

Um runtime que compacta em 95 por cento compacta um contexto que já está cheio de artefatos de compressão. O gerador de pacote então resume um estado degradado. O erro é continuar comprimindo até a qualidade colapsar. A correção é orçar um handoff antecipado e limpo. Uma sessão que termina entre 50 e 75 por cento ainda tem o histórico íntegro, os registros reais de comandos e uma próxima ação clara.

### Torne a escolha mensurável

- Acompanhe a fração do contexto em que a sessão termina e compare os resultados das tarefas entre as duas faixas.
- Conte quantas vezes uma sessão foi compactada antes de encerrar e correlacione com os achados de revisão.
- Leia os pacotes de handoff: um pacote com um `next_action` vago é sinal de que o gerador rodou tarde demais.

### Um handoff ativo por branch

Trabalho multiagente quebra mais por handoffs obsoletos do que por saída ruim. Cada pacote carrega a branch, o último commit bom conhecido e um status de ativo, substituído ou arquivado. Apenas o pacote ativo conduz a próxima sessão.

## Follow-ups

- **Level 3:** Por que uma sessão nova é melhor do que uma terceira compactação? Expected: as perdas de compressão se acumulam, enquanto uma sessão nova começa a partir do pacote, do arquivo de estado e do repositório, que são a fonte da verdade.
- **Level 3:** O que precisa ser verdade sobre a árvore de arquivos antes do handoff rodar? Expected: a checagem de limpeza passa, então a árvore está commitada ou em stash com uma nota, não restam arquivos temporários, os testes estão verdes ou listados como riscos e a branch é a correta.
- **Level 4:** O handoff é barato, mas a próxima sessão precisa reconstruir seu contexto de trabalho. Como manter esse custo baixo? Expected: o pacote lista os artefatos exatos que a próxima sessão deve carregar antes de agir, e o roteador aponta para eles, então a sessão carrega o estado, o quadro e o contrato ativo e nada além disso.
- **Level 4:** Dois produtos de agente de código são usados em uma tarefa, um depois do outro. O que faz a transição funcionar? Expected: o esquema do pacote, porque o formato JSON é neutro em relação ao produto e ambos os runtimes leem os mesmos campos.

## Wrong answers

- "A compactação é automática, então deixe o runtime cuidar disso." A compactação automática decide quando comprimir, não se o estado comprimido ainda é bom o suficiente para trabalhar a partir dele.
- "Encerre toda sessão o mais cedo possível por segurança." Cada handoff custa um pacote e um recarregamento, então o alvo é uma faixa, não um mínimo.
- "Uma janela de contexto maior elimina o problema." Uma janela maior apenas adia a parede, e a queda de qualidade por compressões empilhadas é a mesma.

## Taught in

A [lição de handoff multi-sessão](../../../phases/14-agent-engineering/40-multi-session-handoff/) compara estratégias de compactação e define a janela de handoff.
