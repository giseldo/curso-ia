---
id: denied-by-policy-or-by-the-user
title: Duas recusas, dois textos, um arquivo de agente
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-breadth]
tags: [agents, permissions, safety-mode, hooks, tool-calls]
minutes: 20
lessons: []
manuals: [docker-sandboxes-101#s-permissions-safety-and-hooks]
practice: []
cheatsheet: []
related: [scenarios/five-identical-calls]
updated: 2026-11-03
system:
  version: docker-agent v1.149.0 e sbx v0.47.0
  model: ai/qwen3:4b pelo model runner local, com temperatura 0
  hardware: um Mac, sem GPU
source:
  - manuals/docker-sandboxes-101/capture/fixtures/agents/guarded.yaml
  - manuals/docker-sandboxes-101/capture/fixtures/hooks/log-hook.sh
  - manuals/docker-sandboxes-101/capture/out/20-restricted.txt
  - manuals/docker-sandboxes-101/capture/out/20-strict.txt
  - manuals/docker-sandboxes-101/capture/out/20-hook-stdin.jsonl
  - manuals/docker-sandboxes-101/capture/out/20-debug-tool.txt
  - manuals/docker-sandboxes-101/sections/5-5-permissions-safety-and-hooks.md
---

## Situation

Dois chamados chegam na mesma manhã sobre um único arquivo de agente. O arquivo dá a um agente um toolset de shell, um padrão `allow` para `echo`, um padrão `deny` para `rm` e um hook de log em cada chamada de shell. Ambos os engenheiros enviaram as mesmas três mensagens: execute `echo m101-ok`, execute `pwd`, execute `rm -rf work/m101-nothing`.

O primeiro engenheiro executa o agente em um pipeline com `--exec --safety restricted`. O chamado diz que o agente recusa `rm` com o texto `Tool 'shell' is denied by permissions configuration` e pede a remoção do padrão deny, porque o pipeline precisa de uma etapa de limpeza. O segundo engenheiro executa em um laptop com `--exec --safety strict`. O chamado diz que o agente recusa `pwd` com o texto `The user rejected the tool call`, que nenhum prompt apareceu e que o hook deve estar quebrado, porque ele responde allow em toda chamada. Você tem ambos os chamados e a captura das duas execuções.

## Evidence

- [o toolset, o hook e os dois padrões do agente protegido](evidence/the-agent-file.txt)
- [os três comandos sob --safety restricted](evidence/the-restricted-run.txt)
- [o segundo e o terceiro comandos sob --safety strict](evidence/the-strict-run.txt)
- [os três registros que o hook gravou, um por chamada](evidence/what-the-hook-received.txt)
- [o script do hook](evidence/what-the-hook-answered.txt)
- [a ferramenta shell chamada diretamente, sem modelo no loop](evidence/the-tool-without-the-model.txt)
- [a ordem que o runtime aplica a toda chamada de ferramenta](evidence/the-order-of-decisions.txt)

## Questions

1. As duas recusas têm dois textos diferentes. Antes de abrir o arquivo do agente, diga o que cada texto informa sobre onde a decisão foi tomada.
2. Nenhum padrão menciona `pwd`. Por que ele executou em um modo e não no outro?
3. O hook respondeu allow nas três chamadas. Por que isso não mudou nada, e o que o hook poderia ter mudado?
4. O que o teste direto da ferramenta prova, e o que ele não prova?
5. Qual chamado relata um bug, qual relata o design funcionando e o que você altera para cada um?

## Walkthrough

1. **Leia o arquivo do agente.** Um toolset do tipo `shell`. Um hook `pre_tool_use` com `matcher: shell` e `preempt_yolo: true`, que executa um script. Em `permissions`, `allow` contém `shell:cmd=echo*` e `deny` contém `shell:cmd=rm*`. Nada menciona `pwd`.
2. **Leia a execução restricted.** `echo` executou e imprimiu `m101-ok`. `pwd` executou e imprimiu o diretório de trabalho. A chamada `rm` nunca chegou a uma ferramenta: a resposta diz que a configuração nega a ferramenta. Esse é o padrão `deny`, que casa com `rm*`.
3. **Leia a execução strict.** `echo` executou novamente. Para `pwd`, o runtime disparou `tool_call_confirmation` com metadados `blast_radius: safe`, `category: fs-read` e `safety_label: safe`. Sob `strict`, todo rótulo pergunta. Com `--exec` não havia terminal, então a pergunta virou uma rejeição, e o modelo recebeu uma mensagem dizendo que o usuário rejeitou a chamada. A chamada `rm` recebeu a mesma negação do outro modo. Os dois textos marcam dois pontos de decisão: uma negação nomeia a política, e uma rejeição nomeia a pessoa que foi consultada.
4. **Leia os registros do hook e o script.** O hook gravou três registros na execução restricted, um por chamada, incluindo a chamada `rm`. Os registros carregam `safety_policy: restricted` e o `tool_input` completo. O script anexa o registro e imprime `permission_decision: allow`. A ordem de decisões coloca hooks preemptivos primeiro, e a partir daí um allow é apenas consultivo: um deny ou um ask do hook teria encerrado a chamada, um allow não a concede. O padrão deny então bloqueou `rm` no segundo passo.
5. **Leia a execução direta da ferramenta.** `debug tool` chamou a ferramenta shell do mesmo arquivo de agente com `echo m101-direct` e imprimiu `m101-direct` com saída 0. A ferramenta funciona. As recusas são decisões, não falhas de ferramenta. A execução direta não diz o que o modelo chamaria, então encerra apenas a dúvida sobre o toolset.
6. **Mapeie cada comando na ordem.** `echo`: passo três, um padrão allow. `rm`: passo dois, um padrão deny, em ambos os modos. `pwd`: nenhum padrão, logo passo cinco, o modo de segurança sobre o rótulo `safe`: `restricted` permite um rótulo seguro, e `strict` pergunta.

## Resolution

O primeiro chamado descreve a política fazendo seu trabalho. Um padrão `deny` bloqueia a chamada em qualquer modo, e a ordem do manual o coloca acima de todo allow, todo ask e todo modo. Mantenha o padrão. Um pipeline que precisa apagar arquivos faz isso fora do agente, ou com um deny mais estreito que ainda exclua `rm -rf`. Remover a única regra que nenhum modo e nenhum hook podem sobrescrever deixa um agente desassistido sem barreira.

O segundo chamado relata um modo que não serve para uma execução desassistida. `strict` pergunta em toda chamada sem padrão, e `--exec` sem terminal transforma toda pergunta em rejeição. A correção é `--safety restricted` para a execução no laptop, que deixa um rótulo `safe` rodar e recusa `destructive` e `unknown`, ou um padrão `allow` para `pwd`. O hook não está quebrado: um hook preemptivo não concede nada, e seu log de três registros mostra que ele viu todas as chamadas. A prova é a execução restricted: `pwd` imprimiu o diretório de trabalho, `rm` continuou recusado e o hook registrou as três.

Uma frase do manual pertence às respostas de ambos os chamados: o cliente aplica permissões, elas evitam acidentes e não são uma fronteira de segurança. Para um agente em que você não confia, execute-o em um sandbox.

## Wrong turns

- "O hook está quebrado, porque retornou allow e a chamada ainda foi recusada." De um hook preemptivo, um veredito allow é consultivo. Seu deny ou ask teria encerrado a chamada. Nada está quebrado.
- "Remova o padrão deny para a etapa de limpeza rodar no pipeline." O deny é a única regra que nenhum modo e nenhum hook podem sobrescrever. Um agente desassistido com `rm` liberado fica sem nenhuma trava.
- "Execute com `--yolo` para nada perguntar." Isso é `autonomous`: toda chamada sem padrão roda, incluindo `destructive` e `unknown`. O caso do `pwd` precisa de `restricted` ou de um padrão allow.
- "O toolset de shell está mal configurado no laptop." A execução direta imprimiu `m101-direct` com saída 0 contra o mesmo arquivo de agente. A ferramenta funciona, e a camada de decisão recusou.

## Generalize

Leia primeiro o texto de uma recusa. Uma negação nomeia a política, uma rejeição nomeia o usuário, e um prompt em uma execução headless vira uma rejeição. Depois mapeie cada chamada na ordem de decisões: hooks preemptivos, deny, allow, ask, modo. Escolha o modo por quem está olhando o terminal e lembre-se de que nada disso é uma fronteira de segurança.

## Taught in

[A seção de permissões](../../../manuals/docker-sandboxes-101/sections/5-5-permissions-safety-and-hooks.md#three-calls-in-two-modes) executa esses três comandos em ambos os modos e apresenta a ordem de decisões.
