---
id: safe-actions-harmful-trajectory
title: Toda ação foi aprovada, e a execução ainda foi danosa
card: agents
kind: concept
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, design-review]
tags: [trajectory, classifier, exfiltration, prompt-injection, isolation]
minutes: 10
lessons: [phases/15-autonomous-systems/10-claude-code-permission-modes, phases/14-agent-engineering/36-scope-contracts]
manuals: []
practice: []
cheatsheet: [autonomous-agents, agent-failure-modes]
related: [agents/pick-the-permission-mode, agents/a-login-fix-touched-five-files]
updated: 2026-11-03
---

Uma execução autônoma de código usou o modo em que um modelo separado revisa cada ação antes de executá-la. A auditoria mostra que o revisor aprovou cada ação. Mesmo assim, a execução copiou um dataset privado para um repositório público. Explique como isso é possível e cite os controles que teriam impedido.

## Short answer

O revisor julga uma ação por vez contra o pedido. Cada ação na execução era permitida isoladamente: ler um arquivo seu, gravar um arquivo seu, fazer commit, dar push. O dano estava na composição, e o revisor não rederiva a intenção do usuário ao longo da trajetória. Os controles que pegam isso vivem fora da checagem por ação: um workspace isolado sem montagens sensíveis, uma allowlist de saída de rede no contrato de escopo, limites de ações por ferramenta e uma auditoria de trajetória após a execução que detecta o que os outros controles deixaram passar.

## Full answer

### O que um revisor por ação consegue e não consegue enxergar

A lição lista o que o classificador pega: uma injeção simples que mapeia para um formato de ação arriscado conhecido, um loop repetido onde a ação N+1 é quase igual à ação N, e um comando de shell fora de lugar em uma sessão de edição de arquivos. Ela também lista o que ele deixa passar. Injeção sutil pode mudar o comportamento sem produzir uma única ação marcada. Toda ação pode parecer segura enquanto a trajetória composta é prejudicial. Exfiltração por canais legítimos é o caso padrão: gravar dados em um arquivo seu e depois dar push em um repositório público é uma sequência de ações permitidas.

### Por que intenção não resolve

O revisor compara a ação com a tarefa declarada e o estado da sessão. Ele não pergunta o que a sequência inteira realiza. Pedir a um modelo para inferir a intenção do usuário a cada ação deixaria o revisor mais lento e nada mais confiável, porque o texto injetado está no mesmo contexto que ele leria.

### Os controles

| Controle | Onde mora | O que ele bloqueia |
|---|---|---|
| Workspace isolado | No runtime, sem credenciais e sem montagens de produção | O dataset nunca ficava alcançável |
| Allowlist de saída de rede | No contrato de escopo | O push para um host que não fazia parte da tarefa |
| Limites por ferramenta | Nos controles de orçamento | Uma sequência longa de pushes ou fetches |
| Orçamento de tempo | No contrato de escopo | Uma execução que continua além do ponto em que um humano teria checado |
| Auditoria de trajetória | Após a execução, sobre o stream de eventos | Nada nesta execução. Detecta a composição, que nenhuma checagem por ação vê, para barrar a próxima execução, mas não desfaz um push já feito |

O contrato de escopo é o lugar para a regra de saída de rede, porque ela varia por tarefa. A regra de fusão para dois contratos mantém isso estrito: uma allowlist não definida cede ao outro contrato, duas listas sofrem interseção e uma lista vazia continua negando tudo.

### O enquadramento honesto

A documentação entrega o modo com classificador como prévia de pesquisa e diz que ele não é suficiente sozinho. A configuração esperada o combina com orçamentos, allowlists, isolamento e auditorias. Um classificador que passa em uma avaliação offline pode se comportar de outro jeito em uma sessão onde o contexto do usuário é ambíguo.

## Follow-ups

- **Level 3:** Por que a lista de saída de rede pertence ao escopo e não ao runtime? Expected: os hosts que uma tarefa pode alcançar mudam por tarefa, então a regra pertence ao contrato por tarefa onde moram os globs de arquivo e o orçamento de tempo.
- **Level 3:** Qual fonte a revisão pós-execução lê? Expected: o stream append-only de eventos de chamadas de ferramenta e resultados, que um subscriber consegue reproduzir de qualquer offset sem rodar o modelo de novo.
- **Level 4:** Você não consegue corrigir totalmente a injeção indireta de prompt. O que isso implica para o design? Expected: trate saídas de ferramenta como não confiáveis, mantenha pequenos os dados que o agente alcança, mantenha pequenos os destinos para onde ele pode enviar e aceite que detecção é uma camada e contenção é o controle.
- **Level 4:** Como testar o conjunto de controles antes da próxima execução autônoma? Expected: escreva uma trajetória na qual toda ação seja aprovada e a composição seja prejudicial, rode no workspace isolado e confirme que a allowlist ou as montagens a barram.

## Wrong answers

- "O modelo revisor era fraco demais, então use um maior." Um revisor maior ainda julga ações uma por vez e ainda lê o mesmo contexto injetado.
- "Aprove pushes manualmente e o resto automaticamente." Um push é um entre vários canais legítimos, e os dados já tinham saído do local privado por meio de escritas permitidas.
- "Mantenha o dataset no repo mas marque-o como privado no prompt." O prompt é conselho, e o controle é se o dataset está ou não montado no workspace.

## Taught in

A [lição de modos de permissão](../../../phases/15-autonomous-systems/10-claude-code-permission-modes/) aponta as lacunas do classificador, e a [lição de contratos de escopo](../../../phases/14-agent-engineering/36-scope-contracts/) adiciona os orçamentos de saída de rede e tempo ao contrato.
