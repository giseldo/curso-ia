---
id: merge-two-scope-contracts
title: "Dois contratos de escopo no mesmo diff: defina a fusão"
card: agents
kind: design
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [scope-contract, least-privilege, merge-semantics, egress, time-budget]
minutes: 15
lessons: [phases/14-agent-engineering/36-scope-contracts]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops]
related: [agents/a-login-fix-touched-five-files, agents/safe-actions-harmful-trajectory]
updated: 2026-11-03
---

Um repositório tem um contrato de escopo amplo do projeto, e cada tarefa adiciona o seu próprio. Atualmente o verificador lê o primeiro arquivo que encontra. Escreva a regra de fusão para cada campo de modo que o resultado seja mecânico, revisável e nunca mais frouxo do que qualquer uma das entradas.

## Short answer

Aplique o princípio do menor privilégio ao combinar os contratos. Faça a interseção dos globs permitidos, para que um caminho precise ser permitido por ambos os contratos, e a união dos globs proibidos, para que qualquer contrato possa proibir um caminho. Pegue o menor orçamento de tempo, acumule as aprovações exigidas e trate a allowlist de saída de rede com três estados: não definido cede ao outro lado, duas listas sofrem interseção e uma lista vazia continua bloqueando tudo. Escreva a regra no schema do contrato para que o verificador e o revisor apliquem a mesma fusão.

## Full answer

### As regras por campo

| Campo | Fusão | Motivo |
|---|---|---|
| `allowed_files` | Interseção | Ambos os contratos precisam permitir a escrita |
| `forbidden_files` | União | Qualquer contrato pode proibir |
| `time_budget_minutes` | Mínimo | O relógio mais restritivo vence |
| `approvals_required` | União | Uma aprovação exigida por qualquer lado é exigida na fusão |
| `network_egress` | Veja abaixo | Três estados, com negação total absorvente |
| `acceptance_criteria` | União | Toda prova exigida por qualquer lado precisa rodar |
| `rollback_plan` | Ambos mantidos | O operador precisa de cada runbook |

### A regra completa de saída de rede

`network_egress` tem três estados. `None` significa nenhuma imposição deste contrato. `[]` significa negar tudo. Uma lista significa uma allowlist. Na fusão, `None` cede ao outro lado, duas listas sofrem interseção e `[]` em qualquer lado resulta em `[]`. Esse último ponto importa: um contrato de tarefa não pode abrir a rede quando o contrato do projeto a fechou.

### Por que a fusão fica no schema

Uma regra de fusão que mora no código do verificador é invisível para o revisor que aprova os contratos. Uma regra que mora no schema é lida pelo verificador, pelo revisor e pelo agente. O enquadramento da lição é que o contrato transforma "fique no escopo" de um desejo em uma checagem, e uma fusão que não está escrita volta a ser um desejo.

### A severidade ainda vem do contrato

Escritas fora do escopo na documentação costumam ser um aviso, e escritas em scripts, migrações ou configuração de produção são sempre um bloqueio. Na fusão, adote a severidade mais estrita para um caminho que ambos os contratos classificam. Mantenha o orçamento de violações por tarefa, para que deslizes pequenos apareçam como avisos e apenas um estouro do orçamento bloqueie.

### Onde entra a lista de funcionalidades

A lista de funcionalidades delimita o projeto, e o contrato delimita a tarefa. O `allowed_files` fundido precisa estar contido no que a funcionalidade ativa toca. Se o contrato da tarefa pedir um caminho que a funcionalidade não cobre, a checagem de inicialização falha antes de qualquer escrita.

## Follow-ups

- **Level 3:** O contrato do projeto não tem campo de saída de rede e o contrato da tarefa lista um host. Qual é a saída fundida? Expected: a allowlist de um host, porque um valor não definido cede ao outro lado.
- **Level 4:** Por que intersectar os globs liberados em vez de uni-los? Expected: uma união deixa um contrato de tarefa liberar um caminho que o projeto proibiu por omissão, e menor privilégio significa que ambas as partes precisam concordar com cada escrita.
- **Level 4:** Uma tarefa legitimamente precisa de um arquivo fora do contrato do projeto. Qual é o caminho para aprovação? Expected: uma entrada em `approvals_required` com aprovação humana registrada, e o contrato do projeto atualizado em revisão, nunca uma regra de fusão mais frouxa.
- **Level 4:** Como você testa a fusão? Expected: uma tabela de pares de entrada e saídas esperadas para cada campo, com a absorção de negação total e a cessão de valor não definido como casos nomeados, executada no CI contra o verificador.

## Wrong answers

- "Deixe o contrato da tarefa sobrescrever o contrato do projeto, porque é mais específico." Específico não é sinônimo de seguro, e uma sobrescrita deixa qualquer tarefa abrir qualquer caminho ou host.
- "Faça a união dos arquivos permitidos para que nada legítimo seja bloqueado." Uma união é o resultado mais frouxo, e a fusão nunca deve ser mais frouxa que qualquer entrada.
- "Faça a fusão no verificador e mantenha os contratos simples." Uma fusão que o revisor não consegue ler é uma regra que o time não consegue auditar.

## Taught in

A [lição de contratos de escopo](../../../phases/14-agent-engineering/36-scope-contracts/) traz a fusão pelo menor privilégio e a regra de saída de rede em três estados.
