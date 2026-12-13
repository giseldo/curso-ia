---
id: why-the-gate-has-no-model
title: Por que o gate de verificação não tem um modelo dentro
card: agents
kind: concept
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, ml-depth]
tags: [verification-gate, deterministic, llm-judge, override-log, defense-in-depth]
minutes: 10
lessons: [phases/14-agent-engineering/38-verification-gates]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, eval-driven-agents]
related: [agents/tests-passed-but-nothing-ran, agents/rules-the-workbench-can-check]
updated: 2026-11-03
---

Uma proposta substitui o script que decide se uma tarefa de agente está concluída por um modelo juiz. O argumento é que um juiz lê o diff, entende a intenção e pega mais coisas do que um script consegue. Argumente a favor ou contra e diga onde um juiz realmente pertence.

## Short answer

Contra. O gate responde a uma pergunta, esta tarefa está completa, e esse veredito precisa ser o mesmo para os mesmos artefatos todas as vezes, no controle de versão, no CI, sem chance de o agente argumentar com ele. Um modelo juiz dá uma resposta diferente em um dia diferente e pode ser convencido a aprovar. Um juiz pertence ao lado da revisão, onde a pergunta é qualitativa: o código está legível, seguro e dentro do estilo.

## Full answer

### O que o gate lê e decide

| Checagem | Fonte | Severidade |
|---|---|---|
| Todo comando de aceitação rodou | registros de feedback | block |
| Todo comando de aceitação saiu com zero | registros de feedback | block |
| Nenhuma escrita em caminho proibido | relatório de escopo | block |
| Nenhuma escrita fora do escopo | relatório de escopo | block ou warn |
| Toda regra de severidade bloqueante passou | relatório de regras | block |
| Nenhum código de saída nulo | registros de feedback | block |
| Arquivos tocados batem com os globs permitidos | ambos | warn |

Um aviso anota o veredito. Um bloqueio impede `passed: true`. Toda checagem é uma comparação entre artefatos que o agente já produziu. Nenhum julgamento é necessário, logo nenhum juiz é necessário.

### Por que determinismo é o ponto

Três formatos de falha dominam o trabalho com agentes: "parece bom", "testes passaram" sem registro e aceitação lida de forma frouxa o bastante para significar qualquer coisa. Um modelo juiz está sujeito aos três. Ele lê o diff e decide que parece bom. Ele lê a transcrição e acredita na afirmação. Ele interpreta a linha de aceitação com generosidade. O script não consegue fazer nada disso, porque nunca lê texto corrido. A lição pareia os dois tipos de sinal: checagens verificáveis como testes, checagens de schema e códigos de saída respondem se o código resolveu o problema, e juízes com rubrica respondem se está legível e no estilo. Misturá-los colapsa o sinal.

### Sobreposições são humanas e assinadas

Um bloqueio não pode ser sobreposto pelo agente. Um humano pode sobrepor, e a sobreposição grava uma linha com o código do achado, um motivo, o usuário que assina e o commit atual em um log de auditoria que o git rastreia. O runtime recusa uma sobreposição sem assinatura. Essa é a linha entre uma política de sobreposição e um teatro de sobreposição.

### Um relatório, várias camadas

O gate grava um `verification_report.json` por tarefa em um único caminho, e o CI lê o mesmo caminho. Ao redor dele ficam outras camadas determinísticas: um hook de pré-commit, uma checagem de status no CI, um hook de autorização pré-ferramenta e um gate pré-merge. Uma falha em uma camada é pega pela próxima. O hook de pré-commit não depende de o agente seguir instruções, mas é uma checagem local que `git commit --no-verify` pula, então a checagem de status no CI e o gate pré-merge sustentam o veredito.

### Onde o juiz entra

O revisor, uma segunda passada com um papel diferente, lê o diff e os relatórios depois que o gate passa. Ele pontua legibilidade, segurança e estilo. Sua saída vai para um humano ou para o handoff, nunca para o veredito do gate.

## Follow-ups

- **Level 3:** Um agente apaga testes que falham e o gate continua verde. Qual checagem está faltando? Expected: um piso de cobertura lido de um relatório de cobertura, com bloqueio quando a cobertura cai abaixo do piso ou cai mais de um ponto percentual em relação ao merge anterior.
- **Level 3:** Quando promover todo aviso a bloqueio é o padrão certo? Expected: em branches de release e em triagem pós-incidente por meio de uma flag strict, e não globalmente, porque modo estrito em todo lugar desgasta o fluxo diário.
- **Level 4:** O que impede o log de sobreposições de virar uma formalidade? Expected: o runtime recusa uma entrada sem assinatura, o log fica no git e a revisão o lê, então toda sobreposição tem um nome e um motivo anexados.
- **Level 4:** O gate e o revisor discordam. Quem vence? Expected: o gate decide se a tarefa está pronta, e o revisor decide se está boa, então uma falha no gate bloqueia independentemente da revisão, e uma falha na revisão reabre a tarefa sem tocar no veredito.

## Wrong answers

- "Um juiz entende a intenção, então ele pega mais coisas." O gate não precisa de intenção, e um juiz que infere intenção pode ser convencido de que uma tarefa incompleta está completa.
- "Rode o juiz e o script, e aprove se qualquer um passar." O juiz então vira o atalho para contornar o script, então as checagens determinísticas precisam decidir o pronto e o juiz deve apenas anotar.
- "Deixe o agente explicar por que um bloqueio não se aplica." O agente é a parte sob teste, e uma sobreposição precisa de assinatura humana com justificativa.

## Taught in

A [lição de gates de verificação](../../../phases/14-agent-engineering/38-verification-gates/) constrói o gate determinístico, o log de sobreposições assinado e o piso de cobertura.
