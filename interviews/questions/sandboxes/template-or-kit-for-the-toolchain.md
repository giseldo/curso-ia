---
id: template-or-kit-for-the-toolchain
title: Compartilhar instalações como template ou como kit
card: sandboxes
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [sandbox, template, kit, snapshot, secrets]
minutes: 8
lessons: []
manuals: [docker-sandboxes-101#s-sbx-template-save-and-load, docker-sandboxes-101#s-sbx-cloud-run-move-and-ttl]
practice: []
cheatsheet: [docker-sandboxes]
related: [sandboxes/sentinel-is-not-the-key]
updated: 2026-11-03
---

Um colega passou uma hora instalando um toolchain dentro de um sandbox e quer que todos comecem a partir dele amanhã. Uma opção é `sbx template save` e um tar; a outra é um kit que declara os passos de instalação. Compare os dois e nomeie o que um template carrega que um kit nunca carrega.

## Short answer

Um template é um snapshot do sistema de arquivos do contêiner armazenado como imagem, reutilizado com `sbx run --pull never -t TAG AGENT` e levado para outro host como um tar OCI via `sbx template load`; é rápido e exato, e são bytes que ninguém revisa. Um kit declara comandos de instalação, arquivos, hosts e credenciais, então é legível, assinável e resolvido novamente na criação, e um template não guarda nenhuma dessas configurações de runtime. O template guarda todo arquivo que um agente escreveu lá dentro, incluindo qualquer chave gravada em disco, razão pela qual credenciais pertencem a `sbx secret` e não a um sandbox salvo.

## Full answer

### O que um template guarda e o que deixa de fora

Sistemas de arquivos montados não entram nele: o workspace do host e o armazenamento do engine são excluídos, então um template salvo não é um backup de todo o sandbox. Todo o resto no sistema de arquivos do contêiner entra nele. Arquivos de configuração do agente, como o arquivo de configurações do agente, são reescritos toda vez que um sandbox é criado, então edições lá também não sobrevivem. O kit continua fornecendo as configurações de runtime, credenciais e regras de rede; o template fornece apenas conteúdo de imagem.

### A mecânica que derruba as pessoas

`sbx template save SANDBOX TAG` precisa de um sandbox parado; a tentativa gravada em um em execução imprimiu `cannot save a running sandbox`. A imagem vai para o próprio armazenamento do runtime de sandbox, separado do armazenamento do daemon do host, então `docker image inspect` no host não encontra nada e `sbx template ls` é o comando certo. O tar exportado tinha 24 entradas em layout OCI, e `sbx template load FILE` o importa em outro host sem envolver nenhum registry. Nomeie o agente para o qual o template foi construído ao reutilizá-lo; um template construído para um agente e executado como outro imprime um aviso de que o sandbox pode falhar.

### A mesma troca em `sbx move`

Mover um sandbox para a nuvem captura o sistema de arquivos como uma imagem de template e faz upload. Regras de rede de kit e o ambiente local viajam dentro da imagem. A montagem bind do host, os segredos no cofre, regras de política locais, bindings de porta do host e processos em execução ficam para trás. Arquivos de credenciais gravados por um login interativo são arquivos comuns, então viajam a menos que você os exclua antes. Mover de volta para local pode preparar até 32 GiB no diretório temporário do host.

### A decisão

| Necessidade | Escolha |
|---|---|
| bytes exatos, hoje, uma equipe | template, com segredos mantidos fora de arquivos |
| revisão, assinatura, nova resolução, política | kit |
| uma política ou uma credencial | kit, porque um template não consegue expressá-las |

## Follow-ups

- **Level 2:** `sbx template save` no sandbox em execução falhou. Qual é a sequência? Expected: `sbx stop`, depois salve com `--output` para o tar, depois `sbx run --pull never -t TAG AGENT` com o mesmo agente.
- **Level 2:** O `docker image ls` do host não lista o template. Onde ele está? Expected: no armazenamento de imagens do runtime de sandbox, que o daemon do host não compartilha; use `sbx template ls`.
- **Level 3:** Um agente fez login interativo em um serviço dentro do sandbox. O que acontece com essa credencial em `sbx move` ou `template save`? Expected: ela é um arquivo no sistema de arquivos do contêiner e viaja na imagem a menos que seja excluída antes.
- **Level 3:** Um colega quer os mesmos hosts permitidos que o autor do template. O template entrega isso? Expected: não; regras de rede vêm de um kit ou de uma política, e um template carrega apenas conteúdo de imagem.

## Wrong answers

- "Um template é um backup do sandbox." Workspaces montados e o armazenamento do engine são excluídos.
- "O template carrega os hosts permitidos." O kit carrega configurações de runtime; o template carrega bytes.
- "Chaves lá dentro estão seguras porque o ambiente mostra `proxy-managed`." O sentinela é seguro; um valor que um agente escreveu em um arquivo é copiado com o arquivo.

## Taught in

A [seção de templates](../../../manuals/docker-sandboxes-101/sections/2-3-sbx-template-save-and-load.md) registra o salvamento recusado, o armazenamento separado e o tar, e a [seção de nuvem](../../../manuals/docker-sandboxes-101/sections/7-1-sbx-cloud-run-move-and-ttl.md) lista o que `sbx move` carrega.
