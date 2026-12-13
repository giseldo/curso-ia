---
id: readonly-database-in-the-sandbox
title: Três falhas em uma execução de agente em sandbox
card: sandboxes
kind: debug
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, coding]
tags: [sandbox, agent-runtime, virtiofs, sqlite, allowlist]
minutes: 10
lessons: []
manuals: [docker-sandboxes-101#s-docker-agent-run-sandbox-end-to-end, docker-sandboxes-101#s-sbx-and-docker-agent]
practice: []
cheatsheet: [docker-sandboxes, agent-harness]
related: [sandboxes/blocked-host-reads-as-timeout, sandboxes/sentinel-is-not-the-key]
updated: 2026-11-03
---

`docker-agent run --sandbox agent.yaml` imprime um sumário inicial, cria a VM e morre com `Error: creating session store: migration failed even after database reset: failed to create migrations table: attempt to write a readonly database (1032)`. Uma tentativa anterior foi recusada porque `--data-dir` apontava para o diretório home, e a primeira chamada de modelo do dia retornou `403 Blocked by network policy`. Explique as três falhas e diga o que o sumário inicial deveria ter lhe mostrado antes da execução.

## Short answer

Três causas, nenhuma delas no arquivo do agente. Com `--sandbox`, um diretório de dados fora do workspace é recusado, porque apenas o workspace é gravável a partir da VM. O 403 significa que o host do modelo não estava na allowlist persistente: `docker-agent sandbox allow localhost:12434` resolve, e o host é `localhost` porque o proxy reescreve `host.docker.internal` para `localhost` antes de checar a regra. O banco somente leitura é o SQLite falhando ao gravar pela montagem `virtiofs` do workspace neste host, embora `mount` a liste como `rw`; uma escrita simples em Python `sqlite3` na mesma montagem falha igual, e a VM continua rodando após o erro, então você a remove por conta própria.

## Full answer

### Leia o sumário inicial primeiro

O resumo nomeia tudo em que a execução confiará: `Models gateway: none configured`, o host de catálogo na allowlist para o proxy, a allowlist do usuário com os hosts que você adicionou, depois o nome do sandbox, as montagens com seus modos, a imagem e os recursos. Na execução gravada o workspace estava `rw`, e o diretório do arquivo do agente, o kit preparado em `.m101/cache/sandbox-kits/<hash>` e o diretório de configuração estavam `ro`. A imagem era `docker/docker-agent-sbx-templates:latest`, com `cpu 10` e `memory 32 GiB`. Cada falha seguinte é explicada por uma dessas linhas.

### O diretório de dados

O kit de captura mantém o runtime fora de `~/.cagent` com `--data-dir`, `--cache-dir` e `--config-dir`. Com `--sandbox`, a recusa diz `--data-dir must be inside the sandbox's writable workspace`, então os três foram colocados sob `.m101/` no workspace. Isso colocou o banco de sessão na montagem, de onde vem a terceira falha.

### O host do modelo e o proxy

Dentro da VM, `127.0.0.1` é a VM, então o provedor no arquivo do agente aponta para `host.docker.internal:12434`. A requisição sai por `HTTP_PROXY` em `gateway.docker.internal:3128`, porque esse host não está em `NO_PROXY`, e o proxy do sandbox traduz o nome para `localhost`. A regra precisa portanto dizer `localhost:12434`. A allowlist dentro da VM aparece vazia, porque hosts permitidos chegam como regras de proxy no host, não como uma lista lá dentro. As chaves de provedor lá dentro aparecem como `proxy-managed`.

### O banco de dados somente leitura

O diretório de dados fica na montagem do workspace, listada como `rw`. O SQLite não conseguiu criar sua tabela de migrações lá, e uma sonda em Python `sqlite3` na mesma montagem falhou de forma idêntica, então a falha está no caminho de escrita via `virtiofs` neste host, não no agente. A captura provou o resto do caminho iniciando o mesmo arquivo de agente manualmente dentro da VM com estado em `/tmp/m101`: a chamada de modelo saiu pelo proxy e a resposta veio correta. O runtime sai no erro e não para nem remove a VM; `sbx ls` ainda a mostra como `running`, e `sbx rm --force` a encerra. Uma execução posterior no mesmo workspace reutiliza a VM a menos que o conjunto de montagens tenha mudado.

## Follow-ups

- **Level 3:** Por que `127.0.0.1:12434` no arquivo do agente falha lá dentro enquanto funciona no host? Expected: loopback dentro da VM é a própria VM; use `host.docker.internal`, e permita `localhost:12434` porque o proxy reescreve o nome.
- **Level 3:** Você permitiu um host e o agente lá dentro imprime uma allowlist vazia. A regra está faltando? Expected: não; a regra mora no proxy do host, e a lista dentro da VM não é onde a aplicação ocorre.
- **Level 4:** Como você prova que o erro do SQLite é da montagem? Expected: uma escrita em Python `sqlite3` na mesma montagem falha igual, `mount` continua mostrando `rw`, e o mesmo agente roda com estado em `/tmp` lá dentro.
- **Level 4:** O que a execução com falha deixa para trás, e o que limpa? Expected: uma VM em execução que o runtime não para nem remove; execute `sbx rm` no sandbox, ou espere que a próxima execução a reutilize.

## Wrong answers

- "O workspace está somente leitura, então mude suas permissões." A montagem é `rw`; a falha é o caminho de escrita do SQLite através da montagem, que uma sonda direta reproduz.
- "Aponte `--data-dir` para o diretório home como a ajuda sugere." Com `--sandbox` isso é recusado; apenas o workspace é gravável.
- "Permita `host.docker.internal:12434`." O proxy traduz o nome para `localhost` antes da checagem, então a regra precisa nomear `localhost`.

## Taught in

A [seção de execução ponta a ponta](../../../manuals/docker-sandboxes-101/sections/1-2-docker-agent-run-sandbox-end-to-end.md) registra todas as três falhas e o resumo de inicialização, e a [primeira seção](../../../manuals/docker-sandboxes-101/sections/1-1-sbx-and-docker-agent.md) nomeia os dois caminhos de inicialização.
