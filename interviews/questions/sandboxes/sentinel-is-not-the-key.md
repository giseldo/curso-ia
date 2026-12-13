---
id: sentinel-is-not-the-key
title: A chave diz proxy-managed e o agente ainda funciona
card: sandboxes
kind: concept
level: 1
roles: [agentic-ai-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, debugging]
tags: [sandbox, secrets, proxy, sentinel, credentials]
minutes: 6
lessons: []
manuals: [docker-sandboxes-101#s-sbx-secret-set-import-and-set-custom, docker-sandboxes-101#s-sbx-and-docker-agent]
practice: []
cheatsheet: [docker-sandboxes]
related: [sandboxes/hypervisor-is-the-boundary]
updated: 2026-11-03
---

Um agente dentro de um sandbox imprime seu ambiente. A variável da chave de provedor mostra `proxy-managed`, e `GH_TOKEN` parece um token real que começa com `gho_sbxproxymanaged`. O desenvolvedor havia exportado a chave real em `~/.zshrc` e, quando isso falhou, passou `-e KEY=value`. Explique o que o agente possui, onde o valor real mora e como uma requisição ainda chega ao provedor com uma chave válida.

## Short answer

O agente possui um placeholder, nunca o valor. Existem três formatos de sentinela: `proxy-managed` para chaves de provedor, um formato de token `gho_sbxproxymanaged00000000000000000000` para `GH_TOKEN`, e `sbx-cs-<rand>` para segredos customizados. O valor fica no cofre do host, o Keychain do macOS, o Gerenciador de Credenciais do Windows ou o Secret Service do Linux, e o proxy do host troca o placeholder pelo valor depois que a requisição saiu da VM, apenas em uma requisição para o host ao qual o segredo está vinculado. O ambiente do host não é lido desde a v0.35.0, e `-e` passa uma variável comum, não um segredo.

## Full answer

### Três formas de entrar, e uma que não é

`sbx secret set` armazena um valor sob um de 13 nomes de serviço, a partir de `-t`, stdin, `--command` ou `--ref`, e `--refresh` define um tempo de cache com padrão de 55 minutos. `sbx secret import` lê o ambiente do host uma vez, mostra cada candidato com uma prévia dos últimos 4 caracteres e armazena o que você aceitar. `sbx secret set-custom` vincula um valor a alvos `--host` e um nome `--env` seu.

`-e KEY=VALUE` é o quarto caminho e não é um caminho de segredo. A variável cai na sessão do agente como texto puro, e um `sbx template save` posterior a copia com todos os outros arquivos do sistema de arquivos do contêiner.

### O que o receptor no host viu

A execução gravada vinculou um segredo customizado a `host.docker.internal` e `localhost`, iniciou um receptor no host em `127.0.0.1:18080` e enviou requisições de dentro com o placeholder em três lugares. O receptor registrou o valor real dentro de `Bearer`, em um cabeçalho `X-Demo` e como todo o valor de `Authorization`. Portanto, a troca acontece em HTTP simples e é uma substituição de substring em qualquer lugar da requisição para um host vinculado.

Uma quarta requisição foi para um nome listado em `NO_PROXY`, então o curl pulou o forward proxy. O caminho transparente a bloqueou e não trocou nada. O sandbox existente nunca recebeu a nova variável customizada; um segredo customizado alcança apenas novos sandboxes. A remoção é imediata para sandboxes em execução.

### O único caminho de credencial que atravessa

O encaminhamento do agente SSH está ligado por padrão. O guest vê `SSH_AUTH_SOCK=/run/ssh-agent.sock` com um gateway na porta 3129. A chave privada permanece no host, e qualquer processo lá dentro pode pedir a esse agente que assine. `ssh.agentForwardingEnabled` o desliga, seguido por reinício do daemon.

## Follow-ups

- **Level 1:** Por que o export no perfil do shell não mudou nada lá dentro? Expected: desde a v0.35.0 o ambiente do host não é lido; armazene o valor com `sbx secret set` ou `sbx secret import`.
- **Level 2:** Qual é o custo de `-e API_KEY=...` além da conveniência? Expected: o valor fica visível para o agente e para todo template salvo a partir daquele sandbox, e nenhuma troca de proxy o protege.
- **Level 2:** O placeholder também aparece em uma query string enviada ao host vinculado. O que chega? Expected: o valor real, porque a substituição é uma troca de substring em qualquer lugar da requisição.
- **Level 3:** Por que vincular segredos customizados a hosts exatos em vez de um padrão amplo? Expected: o proxy preenche o placeholder em qualquer requisição para um host vinculado, então um vínculo amplo deixa o agente entregar o valor a um destino que você não pretendia.

## Wrong answers

- "O agente precisa da chave real ou a chamada ao provedor falha." O proxy adiciona a chave depois que a requisição sai da VM; a execução gravada respondeu corretamente com `proxy-managed` lá dentro.
- "`GH_TOKEN` lá dentro é um token real vazado." É um sentinela com formato de token para que ferramentas o aceitem; o valor fica no host.
- "Exporte a chave no host e o sandbox a herda." Esse caminho fechou na v0.35.0; um tutorial que diz isso está desatualizado.

## Taught in

A [seção de segredos](../../../manuals/docker-sandboxes-101/sections/3-5-sbx-secret-set-import-and-set-custom.md) registra os sentinelas e o log do receptor, e a [primeira seção](../../../manuals/docker-sandboxes-101/sections/1-1-sbx-and-docker-agent.md) nomeia quem é dono do cofre e do proxy.
