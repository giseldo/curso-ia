---
id: the-agent-ignores-a-written-rule
title: A regra está no repo, e o agente continua quebrando
card: agents
kind: debug
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [agent-rules, reachability, conflicting-instructions, aspirational-rule, router]
minutes: 12
lessons: [phases/14-agent-engineering/33-instructions-as-executable-constraints, phases/14-agent-engineering/32-minimal-agent-workbench]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, coding-agents]
related: [agents/router-or-manual, agents/rules-the-workbench-can-check]
updated: 2026-11-03
---

Uma regra diz que nenhum arquivo de migração pode mudar sem aprovação. Ela mora em `docs/database.md`, que `docs/architecture.md` referencia, que o arquivo de instruções de nível superior referencia. O arquivo raiz também diz para sempre usar o ORM, enquanto o documento de banco diz para escrever SQL puro nas migrações. O agente alterou uma migração duas vezes esta semana sem perguntar. Encontre as causas e corrija em ordem.

## Short answer

Existem três causas independentes, e qualquer uma delas já basta. A regra está a três saltos do roteador, além do limite de alcançabilidade de dois saltos, então o agente nunca a carrega, e ela é texto corrido sem checagem, então nada recusa a escrita mesmo quando o agente a lê. Além disso, o arquivo raiz conflita com o documento de banco, e instruções conflitantes empurram silenciosamente um agente de perguntar para chutar. Corrija o alcance primeiro, torne a regra uma regra da categoria de aprovação com checagem de severidade bloqueante e remova o conflito.

## Full answer

### Causa um: alcançabilidade

O agente deve alcançar qualquer regra em no máximo dois saltos a partir do roteador. Esta regra precisa de três. O roteador deve referenciar cada documento de tópico pelo caminho, então `docs/database.md` pertence ao roteador, e a regra em si pertence a `docs/agent-rules.md`, que o agente lê em toda inicialização. Um ponteiro que não resolve é uma falha pior do que uma regra ausente, então verifique que todo caminho no roteador existe e torne um link quebrado uma violação de inicialização.

### Causa dois: uma regra aspiracional

"Não altere migrações sem aprovação" é um desejo até que exista uma checagem. Reescreva-a como uma regra da categoria de aprovação com um slug, uma descrição de uma linha, um `check` que compara o diff com `migrations/**` e procura um registro de aprovação, e severidade `block`. O runtime recusa no bloqueio. O verificador reporta. Uma sobreposição exige assinatura humana no log de auditoria.

### Causa três: instruções conflitantes

O arquivo raiz exige o ORM em todo lugar. O documento de banco exige SQL puro dentro de arquivos de migração. O agente não consegue satisfazer os dois, e o efeito medido de instruções conflitantes é uma mudança silenciosa de um modo interativo, em que o agente pergunta, para um modo ganancioso, em que ele chuta. Uma medição na lição colocou a taxa de resolução em 48.8 por cento sem o conflito e 28 por cento com ele. Um agente em modo ganancioso não pede aprovação. Numere as prioridades em vez de empilhá-las no mesmo nível, ou limite a regra do ORM ao código da aplicação e a regra de SQL às migrações para que não se sobreponham mais.

### A ordem

1. Mova a regra para o arquivo de regras e referencie o documento de banco a partir do roteador. Agora o agente lê.
2. Adicione a checagem e a severidade. Agora o runtime recusa.
3. Resolva o conflito. Agora o agente pergunta em vez de chutar.
4. Adicione um lint de workbench que falha quando o roteador passa do orçamento de linhas ou referencia um arquivo ausente, para que a regressão não volte.

### Prove

Rode o verificador sobre as duas execuções desta semana. O relatório de regras precisa mostrar a regra de aprovação falhando em ambas, com severidade bloqueante. Depois rode o agente em uma tarefa que toca uma migração e confirme que ele abre um pedido de aprovação antes da escrita.

## Follow-ups

- **Level 3:** Por que um arquivo raiz mais curto ajuda aqui? Expected: um roteador curto é lido por inteiro em toda sessão e em toda revisão de pull request, então um ponteiro para o documento de banco se mantém atual e alcançável.
- **Level 3:** O time quer manter a regra no documento de banco porque é lá que está o contexto. O que você faz? Expected: mantenha a explicação lá, coloque a regra e sua checagem no arquivo de regras e referencie ambos no roteador, para que a regra fique a dois saltos e ainda tenha seu contexto.
- **Level 4:** Como encontrar duas regras que se contradizem antes de um incidente? Expected: um lint que sinaliza duas regras cujos escopos se sobrepõem com verbos diferentes, e o hábito de revisão de numerar prioridades no roteador.
- **Level 4:** O verificador passa no CI, e o agente ainda edita uma migração em uma sessão ao vivo. Onde está a brecha? Expected: o verificador roda depois do fato, então a mesma checagem precisa rodar também como hook pré-ferramenta no runtime, onde pode recusar a escrita antes que aconteça.

## Wrong answers

- "Adicione a regra no system prompt em letras maiúsculas." Ênfase não adiciona uma checagem, e o conflito no roteador ainda empurra o agente para chutar.
- "O modelo está ignorando instruções, então troque de modelo." A regra estava inalcançável, sem checagem e contradita, e outro modelo encontra os mesmos três problemas.
- "Apague a regra do ORM, já que ela causou o conflito." A regra do ORM está certa para o código da aplicação, então delimite o escopo dela em vez de apagá-la.

## Taught in

A [lição de restrições executáveis](../../../phases/14-agent-engineering/33-instructions-as-executable-constraints/) define a regra dos dois saltos e as cinco categorias, e a [lição de workbench mínimo de agente](../../../phases/14-agent-engineering/32-minimal-agent-workbench/) mede o custo de instruções que se contradizem.
