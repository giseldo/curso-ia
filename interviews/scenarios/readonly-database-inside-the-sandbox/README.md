---
id: readonly-database-inside-the-sandbox
title: Um banco somente leitura em uma montagem gravável
card: scenarios
kind: incident
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [sandbox, microvm, virtiofs, sqlite, docker-agent, mounts]
minutes: 25
lessons: []
manuals: [docker-sandboxes-101#s-docker-agent-run-sandbox-end-to-end, docker-sandboxes-101#s-docker-agent-run-new-and-doctor, docker-sandboxes-101#s-from-docker-sandbox-and-cagent-to-sbx-and-docker-agent, docker-sandboxes-101#s-ref-sources-and-the-conflicts-register]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: sbx v0.47.0 and docker-agent v1.149.0 on the host, with the main build of docker-agent inside the template
  model: none; the run stopped before its first model call
  hardware: um Mac com o runtime de microVM
source:
  - manuals/docker-sandboxes-101/capture/out/27-sandbox-run.txt
  - manuals/docker-sandboxes-101/capture/out/27-data-dir-outside.txt
  - manuals/docker-sandboxes-101/capture/out/27-sqlite-probe.txt
  - manuals/docker-sandboxes-101/capture/out/27-inside.txt
  - manuals/docker-sandboxes-101/capture/out/27-inside-run.txt
  - manuals/docker-sandboxes-101/capture/out/27-kit-cache.txt
  - manuals/docker-sandboxes-101/sections/1-2-docker-agent-run-sandbox-end-to-end.md
  - manuals/docker-sandboxes-101/sections/5-1-docker-agent-run-new-and-doctor.md
  - manuals/docker-sandboxes-101/sections/7-3-from-docker-sandbox-and-cagent-to-sbx-and-docker-agent.md
  - manuals/docker-sandboxes-101/sections/r-7-sources-and-the-conflicts-register.md
---

## Situation

Um time executa seu agente de código com `--sandbox`, para que suas ferramentas `shell` e `filesystem` atuem dentro de uma microVM enquanto o modelo fica no host. A primeira execução em sandbox no Mac de uma pessoa desenvolvedora imprime um resumo de inicialização, baixa a imagem de template, cria o sandbox e sai com código 1 antes de o agente responder. O erro nomeia a session store: sua migração não conseguiu criar uma tabela, porque o banco de dados era somente leitura. O sandbox ainda aparece listado como em execução.

O time se divide em três frentes no canal. Uma pessoa diz que a imagem de template está quebrada e quer fixar uma tag mais antiga. Outra diz que o workspace deve ter sido montado como somente leitura por engano. Outra diz que o SQLite está faltando no guest. Antes da segunda tentativa, você recebe a saída de inicialização, uma segunda execução com os diretórios de estado nos valores padrão e um shell dentro da VM em execução.

## Evidence

- [a execução em sandbox, suas flags de estado e o resumo de inicialização](evidence/the-command-and-its-mounts.txt)
- [as últimas cinco linhas da execução em sandbox](evidence/the-error-that-ended-the-run.txt)
- [a mesma execução com os diretórios de estado nos valores padrão](evidence/a-data-directory-outside-the-workspace.txt)
- [uma escrita simples em SQLite dentro da VM, depois as montagens do workspace](evidence/a-sqlite-write-and-the-mounts.txt)
- [o auto-kit que o docker-agent preparou sob o workspace](evidence/what-the-staged-kit-holds.txt)
- [a versão do binário do agente dentro da VM](evidence/the-agent-binary-inside.txt)
- [o mesmo arquivo de agente iniciado manualmente dentro da VM](evidence/the-run-that-worked-inside.txt)

## Questions

1. Onde o diretório de dados ficou, e qual montagem o continha?
2. Três montagens estão como somente leitura no resumo. Alguma delas explica o erro?
3. O que a sonda SQLite acrescenta que a mensagem de erro não diz?
4. Por que a segunda execução falhou antes de criar qualquer coisa?
5. A última listagem é uma execução que concluiu. O que ela prova, e o que ela não prova?
6. Como você executaria esse agente em um sandbox neste host hoje, e o que registraria em chamado?

## Walkthrough

1. **Leia as flags de estado primeiro.** A nota após o comando diz que os diretórios de config, dados e cache ficam sob `.m101/` no workspace. O erro vem da session store, que mora no diretório de dados, então o arquivo do banco está na montagem do workspace.
2. **Leia as quatro linhas do workspace.** O workspace é `(rw)`. O diretório do arquivo do agente, o kit preparado sob `.m101/cache/sandbox-kits/<hash>` e `.m101/cfg` são `(ro)`. O diretório de dados não é nenhum desses três caminhos, então os modos de montagem não explicam a falha.
3. **Descarte as flags de montagem com a sonda.** Dentro da VM, uma escrita simples em Python `sqlite3` sob `.m101/probe/` falha com a mesma mensagem `attempt to write a readonly database`. A tabela de montagens nas linhas abaixo lista o workspace como uma montagem `virtiofs` com `rw`. O kernel reporta a montagem como gravável, e mesmo assim o SQLite não consegue gravar um banco através dela. A falha está entre o SQLite e essa montagem, não nas configurações do sandbox e não em um pacote ausente: a sonda importou `sqlite3` e conectou sem erro.
4. **Leia por que os padrões não são saída.** A tentativa usando os caminhos padrão foi recusada antes de criar um sandbox: `--data-dir` precisa ficar dentro do workspace gravável. Assim, o launcher força o banco para a única montagem onde, neste host, o SQLite não consegue gravá-lo.
5. **Separe o kit da store.** O auto-kit preparado guarda um `manifest.json` com `agent_ref` e `built_at`, além de `prompt_files` e `skills`. Nada nele configura um banco de dados. O template roda `docker-agent version main`, não a release que o host roda, então a tag da imagem é um segundo achado para registrar. A sonda falha para qualquer programa, porém, então um build diferente do agente não mudaria o resultado.
6. **Prove o caminho do modelo com a execução manual.** Iniciado dentro da VM com seus três diretórios de estado sob `/tmp/m101`, o próprio filesystem do guest e não uma montagem, o mesmo arquivo de agente respondeu com saída 0: o README tem 1 linha. O provedor em `host.docker.internal:12434` foi alcançado pelo proxy. Portanto o caminho do modelo, a allowlist e o arquivo do agente estão íntegros. Apenas o local da session store falha.

## Resolution

A session store não conseguiu gravar porque o SQLite não consegue gravar um banco através da montagem `virtiofs` do workspace neste host, embora `mount` a liste como `rw`. O launcher exige o diretório de dados dentro desse workspace, então uma inicialização `--sandbox` não tem um lugar suportado para a store nesta máquina. O sandbox em si funcionou: uma execução iniciada manualmente dentro da VM, com seu estado sob `/tmp/m101`, concluiu com a resposta correta, e o mesmo arquivo de agente alcançou o modelo pelo proxy.

O que fazer:

1. Em todo host novo, antes de usar o launcher com `--sandbox`, teste uma escrita SQLite dentro do workspace a partir de um shell na VM, como diz o checklist do manual.
2. Até que a regra do diretório de dados mude, inicie o agente dentro da VM manualmente com `sbx exec`, com `--data-dir` no filesystem do guest, e mantenha o launcher do host para máquinas onde a sonda passa.
3. Remova o sandbox com `sbx rm` ao terminar, porque o launcher o deixa rodando após o erro.
4. Abra dois itens: o template executa o build `main` e não a release fixada, e a execução não imprimiu nenhum modo de segurança, então o modo que uma execução em sandbox usa permanece desconhecido, o que é o conflito C62 no manual.

## Wrong turns

- "O workspace foi montado como somente leitura." O resumo o lista como rw, e a tabela de montagens dentro da VM concorda. As três montagens somente leitura são o diretório do arquivo do agente, o kit preparado e o diretório de config, e o banco não está sob nenhuma delas.
- "Fixe uma tag de template mais antiga." A sonda falha para um script Python simples sem agente envolvido, então o build do agente não é a causa. O build main merece um chamado, não uma correção.
- "Mova o diretório de dados para o padrão do host." O launcher recusa um diretório de dados fora do workspace gravável, antes de criar qualquer coisa.
- "O SQLite está faltando no guest." A sonda importou o módulo e abriu o banco. Falhou na primeira escrita.

## Generalize

Quando um programa reporta erro de permissão em um caminho que o sistema lista como gravável, repita a operação com o menor programa que a executa, no mesmo caminho, fora do produto. Uma falha ali move o defeito das configurações do produto para a camada abaixo dele, e uma aprovação restringe ao produto. Depois verifique se o produto oferece uma forma de contornar essa camada e, se não oferecer, registre a regra exata que bloqueia você.

## Taught in

A [execução ponta a ponta](../../../manuals/docker-sandboxes-101/sections/1-2-docker-agent-run-sandbox-end-to-end.md) do manual registra essa falha e a sonda, [a página de execução](../../../manuals/docker-sandboxes-101/sections/5-1-docker-agent-run-new-and-doctor.md) explica as flags de estado, e [o registro de conflitos](../../../manuals/docker-sandboxes-101/sections/r-7-sources-and-the-conflicts-register.md) mantém o conflito C62 aberto.
