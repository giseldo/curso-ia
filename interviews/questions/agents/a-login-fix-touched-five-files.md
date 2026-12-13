---
id: a-login-fix-touched-five-files
title: Uma correção de login mexeu em cinco arquivos
card: agents
kind: debug
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [scope-contract, scope-creep, diff-check, forbidden-files, globs]
minutes: 10
lessons: [phases/14-agent-engineering/36-scope-contracts]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops]
related: [agents/tests-passed-but-nothing-ran]
updated: 2026-11-03
---

A tarefa dada ao agente era corrigir um bug de login. O diff altera a rota de login, um helper de e-mail, o driver de banco de dados, o README e o script de release. A transcrição apresenta um motivo plausível para cada alteração. O revisor rejeita o pull request e pergunta a você o que deu errado e como evitar que aconteça de novo. O que você responde?

## Short answer

Isso é aumento de escopo, e é difícil de perceber porque o agente explica cada passo de boa-fé. A solução não é um prompt mais rígido. É um contrato em disco que lista os arquivos que a tarefa pode alterar e os arquivos que ela nunca deve alterar, mais uma checagem que compara o diff final com esse contrato. A checagem roda antes do gate, e uma escrita em um caminho proibido bloqueia a tarefa.

## Full answer

### Por que o prompt não segurou

Cada alteração tinha um motivo local. O modelo não sabe onde a tarefa termina, então ele estende a tarefa toda vez que encontra algo relacionado. "Fique no escopo" dentro de um prompt é um desejo. Um arquivo que diz o que significa estar no escopo é uma verificação.

### O contrato de escopo

| Campo | Finalidade |
|---|---|
| `task_id` | Aponta para a tarefa no quadro |
| `goal` | Uma frase que um revisor consiga verificar |
| `allowed_files` | Globs que o agente pode gravar |
| `forbidden_files` | Globs que o agente não deve tocar, nem por acidente |
| `acceptance_criteria` | Comandos ou linhas de asserção que provam que terminou |
| `rollback_plan` | Um parágrafo que um operador possa executar se a tarefa precisar ser interrompida |
| `approvals_required` | Ações fora do escopo que exigem aprovação humana |

Duas regras sobre os campos. Primeiro, um contrato sem `forbidden_files` é incompleto, porque o espaço negativo é metade do contrato. Segundo, use globs e não caminhos fixos, para que mover um arquivo entre sessões não invalide o contrato.

### A verificação

O verificador lê o diff, os globs permitidos e os globs proibidos, e devolve as violações, os arquivos dentro do escopo e os arquivos fora do escopo. Para este pull request ele reporta o script de release como escrita proibida e o README, o helper de e-mail e o driver como escritas fora do escopo. A severidade varia por família de caminho: uma escrita fora do escopo em `docs/**` é um aviso, enquanto uma escrita em `scripts/**`, `migrations/**` ou configuração de produção é sempre um bloqueio. Essa assimetria mora no contrato, porque muda por projeto e por tarefa.

### Faça o processo sobreviver no time

Um gate que falha em qualquer deslize pequeno acaba sendo desligado. Dê a cada tarefa um orçamento de violações para que deslizes menores apareçam como avisos, e apenas estourar o orçamento bloqueie o merge. Um engenheiro que escreveu contratos de escopo antes de cada execução relatou que a taxa de desvio de foco caiu de 52 por cento para 21 por cento em três semanas, com o mesmo agente.

### A segunda altitude

Um contrato delimita uma tarefa, não o projeto. Um agente pode respeitar o contrato do login e começar uma página de configurações no turno seguinte. Um `feature_list.json` com no máximo uma funcionalidade `in_progress` fecha essa brecha. Os arquivos permitidos do contrato da tarefa precisam estar contidos no que a funcionalidade ativa toca.

## Follow-ups

- **Level 2:** O agente precisava de uma alteração de uma linha no helper de e-mail para corrigir o bug. O que deveria ter acontecido? Expected: o verificador sinaliza a escrita fora do escopo, o agente abre uma pergunta e um humano amplia o contrato ou pede para o agente recuar.
- **Level 3:** Como manter o contrato válido quando uma refatoração move o código de login? Expected: escreva os globs por padrão como `app/**/login*.py`, não por caminho exato, e arquive o contrato quando a tarefa encerrar.
- **Level 3:** Dois contratos se aplicam a um mesmo diff, um do projeto e outro da tarefa. Qual é a regra de junção? Expected: menor privilégio, então faça a interseção dos globs permitidos, a união dos globs proibidos e adote o orçamento de tempo mais restritivo.
- **Level 4:** Globs de arquivo não são a única dimensão de escopo. O que mais pertence ao contrato? Expected: um orçamento de tempo de relógio e uma allowlist de saída de rede, porque um agente pode ficar dentro dos seus arquivos e ainda assim chamar um serviço que não fazia parte da tarefa.

## Wrong answers

- "Adicione uma frase no prompt dizendo para ficar no escopo." O agente já acreditava estar no escopo em cada passo, então a frase não muda nada sem uma checagem.
- "Revise o diff manualmente com mais cuidado." A revisão humana pegou desta vez, depois que o agente já gastou o orçamento, e o objetivo é pegar antes de o pull request existir.
- "Bloqueie toda escrita fora dos arquivos da tarefa." Um bloqueio rígido em uma edição de README treina o time a desativar o gate, então use avisos para caminhos de baixo risco e bloqueios para scripts e migrações.

## Taught in

A [lição de contratos de escopo](../../../phases/14-agent-engineering/36-scope-contracts/) constrói o contrato, o verificador de diff e a lista de funcionalidades.
