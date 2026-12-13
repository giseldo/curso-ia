---
id: hypervisor-is-the-boundary
title: O agente tem sudo e Docker Engine, onde fica o muro
card: sandboxes
kind: concept
level: 1
roles: [agentic-ai-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [sandbox, microvm, isolation, docker-engine, boundary]
minutes: 6
lessons: []
manuals: [docker-sandboxes-101#s-sbx-diagnose-and-the-microvm-boundary, docker-sandboxes-101#s-sbx-mcp-add-load-and-static-mcp]
practice: []
cheatsheet: [docker-sandboxes]
related: [protocols/roots-are-not-a-sandbox]
updated: 2026-11-03
---

Dentro de um sandbox Docker o agente roda como uid 1000 nos grupos `sudo` e `docker`, e `docker version` responde com um servidor. Um colega conclui que o sandbox não é mais seguro do que um contêiner rodando como root. Onde fica o muro e o que pertence ao agente dentro dele?

## Short answer

O muro é a linha do hypervisor abaixo do kernel guest, não o usuário lá dentro. A documentação coloca de forma direta: o agente é um usuário não-root com direitos de sudo dentro da VM, a fronteira do hypervisor isola o agente, e a separação de privilégios dentro da VM não isola. Tudo abaixo dessa linha pertence ao agente, incluindo um Docker Engine privado cujas imagens nunca aparecem em `docker ps` no host, e o host não oferece nenhuma API Docker para o sandbox.

## Full answer

### Cinco camadas, lidas de dentro

`sbx diagnose` nomeia a plataforma: `kern.hv_support is 1` é virtualização por hardware, e o guest roda no hypervisor do host. De dentro, `uname`, `id`, `docker version` e `mount` mostram um kernel guest em `aarch64` com páginas de 16 KiB (`getconf PAGESIZE` imprime 16384), usuário `agent` com uid 1000, um servidor Docker Engine com seu próprio containerd e o workspace como montagem `virtiofs` no mesmo caminho absoluto do host.

A documentação nomeia cinco camadas de isolamento: hypervisor, rede, Docker Engine, workspace e credencial. O engine lá dentro é do agente. Imagens que ele constrói vivem na VM, e o agente não alcança o daemon no seu host. Também não há API Moby a partir do host, então clientes REST que esperam uma não funcionam, e `sbx exec` é a forma de entrar.

### As portas através do muro

Conte as linhas no ambiente guest que cruzam a linha:

| Porta | A linha no guest |
|---|---|
| montagem | `host on <workspace> type virtiofs (rw,...)`, mais um bind somente leitura de `/etc/resolv.conf` |
| rede | `HTTPS_PROXY` apontando para `gateway.docker.internal:3128` |
| segredo | variável de chave de provedor definida para o sentinela `proxy-managed` |
| MCP | `MCP_GATEWAY_URL` apontando para `mcp-gateway.docker.internal/mcp` |
| agente SSH | `SSH_AUTH_SOCK=/run/ssh-agent.sock` encaminhado via `gateway.docker.internal:3129` |

Cada porta é um lugar onde a política do host se aplica. Nada do que o agente faz com sudo altera quais portas existem.

### No que o colega acerta

Dentro da VM, o agente é dono do sistema de arquivos, do engine e de todo processo. Um build que assume páginas de 4 KiB falha nesse guest. A VM tem limites próprios: memória por padrão é metade da memória do host, limitada entre 512 MiB e 32 GiB, e `--cpus 0` significa todas as CPUs do host, no máximo 16 em Linux arm64. Nada disso é um controle; é um orçamento.

### Uma coisa que não está dentro

Um servidor MCP registrado no host com `--command` roda no host com as permissões do seu usuário do host, fora da fronteira do engine e fora da política de rede. Apenas um servidor que o agente inicia dentro da VM está sujeito às regras do sandbox.

## Follow-ups

- **Level 1:** O agente roda `docker build` e o `docker ps` do host não mostra nada. Por quê? Expected: o engine e seu armazenamento de imagens vivem dentro da VM; o daemon do host é outro engine.
- **Level 2:** Uma ferramenta compilada trava lá dentro com erro de tamanho de página. O que é diferente no guest? Expected: o kernel guest usa páginas de 16 KiB, que `getconf PAGESIZE` reporta como 16384, e `sbx diagnose` compara o tamanho de bloco de `mkfs.erofs` com isso.
- **Level 2:** Cite cada caminho pelo qual algo do host entra na VM. Expected: a montagem do workspace, o proxy para rede, sentinelas de segredos, a URL do gateway MCP e o agente SSH encaminhado.
- **Level 3:** Qual servidor MCP adicionado no host não é coberto pelo muro? Expected: um adicionado com `--command`, que roda no host como seu usuário e não está sob política de rede.

## Wrong answers

- "sudo lá dentro significa root no meu notebook." O usuário lá dentro é um usuário guest; o hypervisor é o controle, e a documentação diz que separação de privilégios lá dentro não é.
- "O sandbox compartilha meu daemon Docker." Cada sandbox roda seu próprio Docker Engine, e o host não oferece API para a VM.
- "Não precisa de conta porque roda sem Docker Desktop." `sbx` roda sem Desktop e ainda recusa criar um sandbox sem login; o FAQ dá os motivos.

## Taught in

A [seção da fronteira microVM](../../../manuals/docker-sandboxes-101/sections/3-1-sbx-diagnose-and-the-microvm-boundary.md) lê o guest de dentro e nomeia as cinco portas, e a [seção de MCP](../../../manuals/docker-sandboxes-101/sections/3-6-sbx-mcp-add-load-and-static-mcp.md) mostra o único servidor que roda no host.
