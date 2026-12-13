---
id: prove-one-repository-change
title: Traga evidências de uma mudança assistida por agente
card: agents
kind: take-home
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [take-home, design-review]
tags: [evidence, baseline, acceptance-check, rollback, intervention-log]
minutes: 60
lessons: [phases/14-agent-engineering/42-agent-workbench-capstone]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, eval-driven-agents]
related: [agents/ship-a-workbench-pack, agents/green-gate-missing-tests]
updated: 2026-11-03
---

Take-home. Escolha uma mudança pequena e real em um repositório que você possa modificar, e deixe um agente de código fazê-la. Traga evidências que um revisor consiga reproduzir, não uma transcrição. Diga o que você registraria em cada etapa, como demonstraria que seu critério de aceitação consegue falhar e o que se recusaria a afirmar.

## Short answer

Registre a revisão inicial, o objetivo observável, os não-objetivos, os caminhos permitidos e a evidência de aceitação antes de o agente rodar, junto com o modo de trabalho, o orçamento e uma condição de parada. Capture uma baseline com a checagem existente mais próxima antes de qualquer edição. Após a mudança, escreva o resultado esperado de forma independente da implementação, introduza um resultado deliberadamente errado em uma cópia descartável e mostre que a mesma checagem falha por esse motivo. Rotule toda observação de runtime como local, staging ou produção, ensaie um rollback e deixe explícitos a branch, os arquivos alterados, os riscos em aberto e a próxima ação.

## Full answer

### Enquadre a tarefa e a autonomia

Anote a revisão inicial, o objetivo como algo observável, os não-objetivos, os caminhos permitidos e a evidência que valerá como aceitação. Nomeie o usuário ou operador real que precisa do comportamento. Escolha um modo de trabalho, passos guiados, implementação com checkpoints ou execução autônoma limitada, e diga por que a incerteza, as consequências e a reversibilidade justificam a escolha. Defina um orçamento de tempo de relógio e um limite de tokens ou custo onde o agente expuser um. Defina a condição de parada para falha repetida, pedido de novas permissões, esgotamento de orçamento ou decisão de contrato em aberto, e nomeie quem resolve.

### Prepare o menor ambiente

Recupere a implementação, seu chamador, seu teste e as instruções locais, e registre por que cada um pertence ao contexto. Faça uma escolha explícita por extensão: uma skill para um procedimento repetível, uma ferramenta para acesso, um hook para uma checagem determinística, um plugin para capacidades empacotadas, cada um com o menor conjunto de permissões que o faça funcionar. Registre uma adição proposta que você rejeitou e o custo dela. Reavalie uma nota ou instrução obsoleta e aposente-a se a evidência sustentar.

### Baseline, depois implemente

Antes de qualquer edição, rode a checagem existente mais próxima e registre o comando, a revisão, o resultado e onde a evidência mora. Uma funcionalidade que ainda não existe também tem baseline: a resposta observada ou a operação não suportada. Depois deixe o agente trabalhar dentro do contrato e mantenha um log de intervenções com o motivo de cada correção, mudança de permissão ou revisão de plano.

### Desafie a evidência

Escolha uma prova que observe a superfície alterada: a página servida nas larguras relevantes para uma UI, a requisição e a resposta serializada para uma API, o comando compilado com seu código de saída para uma CLI. Escreva o resultado esperado a partir do contrato da tarefa sem ler a implementação. Em uma cópia descartável, introduza um resultado incorreto específico, como aceitar um valor inválido ou omitir um campo obrigatório, e rode a mesma checagem de aceitação. Ela precisa falhar por esse motivo. Se continuar verde, fortaleça a asserção antes de confiar nela. Restaure, rode de novo e guarde ambos os comprovantes. Um erro de sintaxe ou uma configuração de teste quebrada não conta como detecção da regressão. Peça a um colega ou a uma sessão separada de revisor para desafiar a prova mais fraca sem editar a implementação.

### Ensaie operação e recuperação

Rode o artefato em um ambiente descartável local ou de staging e rotule toda observação como local, staging ou produção com a revisão exata. Escolha um sinal de falha para a tarefa, com um limiar, uma janela de observação e um responsável, e dispare-o com segurança. Ensaie o rollback para um artefato conhecido como bom e verifique que o comportamento antigo retorna, incluindo qualquer dado persistente. Registre qualquer etapa de recuperação que você não conseguiu verificar.

### Melhore a próxima execução e faça o handoff

Compare o resultado com a baseline, incluindo tempo decorrido, dados de uso e intervenções humanas. Uma tarefa mostra o que aconteceu naquela tarefa, não que um agente é geralmente mais rápido. Promova uma correção observada para um teste, uma permissão menor ou uma automação, e rode novamente a checagem afetada. Remova mudanças temporárias e deixe explícitos a branch final, os arquivos alterados, os riscos em aberto e a próxima ação.

### A rubrica

Cada linha recebe `demonstrated`, `needs revision` ou `unverified`, com um ponteiro de evidência e um motivo. O revisor reproduz pelo menos a checagem de aceitação mais fraca. Campos preenchidos e scripts passando não substituem as observações. Deixe evidências indisponíveis como não verificadas e restrinja a afirmação, e nunca apresente o resultado como garantia de contratação ou de deploy.

## Follow-ups

- **Level 3:** A regressão plantada por você passou na checagem de aceitação. O que você faz? Expected: trate a checagem como não confiável, fortaleça a asserção ou a observação até falhar por esse motivo e só então rode novamente a versão correta.
- **Level 3:** Por que cada observação de runtime precisa carregar um rótulo de ambiente? Expected: um ensaio local sustenta apenas uma afirmação local, e uma observação sem rótulo deixa um leitor interpretar uma execução no notebook como evidência de produção.
- **Level 4:** O agente terminou mais rápido que a sua baseline. O que você pode afirmar? Expected: que esta tarefa foi mais rápida nesta execução com este número de intervenções, e nada sobre agentes em geral.
- **Level 4:** Qual linha isolada você marcaria como não verificada em vez de simular? Expected: qualquer linha cuja evidência você não pôde observar, como uma etapa de recuperação que exige uma montagem de produção que você não tem, com a afirmação restringida para combinar.

## Wrong answers

- "A transcrição mostra o agente rodando os testes, então essa é a evidência." Uma transcrição é o que o agente disse, e a evidência é a checagem, seu código de saída e o registro que um revisor consegue rodar de novo.
- "A checagem de aceitação passou, então a mudança está provada." Uma checagem que nunca falhou não prova nada, e o resultado deliberadamente errado é o que mostra que a checagem consegue detectar uma regressão.
- "Deploy em produção é obrigatório para concluir o exercício." Um ensaio rotulado local ou de staging sustenta uma afirmação local, e o exercício pede rótulos honestos, não acesso de produção.

## Taught in

O [projeto final do workbench de agente](../../../phases/14-agent-engineering/42-agent-workbench-capstone/) traz os seis passos e a rubrica manual de revisão para a evidência.
