---
id: port-published-on-ipv4-only
title: Uma porta publicada que só respondia em um loopback
card: scenarios
kind: incident
level: 1
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, debugging]
tags: [sandbox, ports, ipv6, loopback]
minutes: 15
lessons: []
manuals: [docker-sandboxes-101#s-sbx-exec-cp-and-ports, docker-sandboxes-101#s-ref-sources-and-the-conflicts-register]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: sbx v0.47.0
  model: none; shell commands inside the sandbox
  hardware: um Mac com o runtime de microVM
source:
  - manuals/docker-sandboxes-101/capture/out/05-ports.txt
  - manuals/docker-sandboxes-101/capture/out/05-ports-curl.txt
  - manuals/docker-sandboxes-101/capture/out/05-ports-ls.txt
  - manuals/docker-sandboxes-101/capture/out/05-ports-tcp.txt
  - manuals/docker-sandboxes-101/capture/out/05-ports-unpublish.txt
  - manuals/docker-sandboxes-101/sections/2-2-sbx-exec-cp-and-ports.md
  - manuals/docker-sandboxes-101/sections/r-7-sources-and-the-conflicts-register.md
---

## Situation

Uma pessoa desenvolvedora serve um site estático de dentro de um sandbox na porta 8080 e o publica no host com `sbx ports m101-demo --publish 18081:8080`. Um navegador no host abre a página. Um harness de testes no mesmo host reporta que não conseguiu conectar, e seu log mostra que ele tentou `::1`. A pessoa suspeita que o servidor dentro do sandbox escuta em apenas uma interface e começa a editar a configuração dele.

Você tem o comando de publicação e sua listagem, a mesma URL buscada nos dois endereços de loopback, a listagem em `sbx ls`, uma segunda publicação com protocolo nomeado e as chamadas de unpublish.

## Evidence

- [uma porta publicada sem protocolo e a listagem](evidence/publish-and-list.txt)
- [a mesma URL nos dois endereços de loopback](evidence/two-loopbacks.txt)
- [o vínculo na coluna PORTS de sbx ls](evidence/the-ports-column.txt)
- [uma publicação com o protocolo nomeado e a listagem JSON](evidence/a-dual-stack-publish.txt)
- [duas chamadas unpublish e a listagem vazia](evidence/unpublish.txt)

## Questions

1. Qual lado recusou a conexão, o servidor no sandbox ou o vínculo no host? O que na listagem diz isso?
2. O que uma publicação sem protocolo vincula, e desde qual versão?
3. Como você publica para que ambos os loopbacks respondam?
4. A flag -p em sbx run não ajudou ao reconectar. Por quê?
5. Como você remove um vínculo, e como verifica que ele sumiu?

## Walkthrough

1. **Leia a coluna de protocolo.** A publicação respondeu `Published 127.0.0.1:18081 -> 8080/tcp4`, e a listagem mostra uma linha com o endereço do host `127.0.0.1` e o protocolo `tcp4`. O vínculo no host é apenas IPv4. O servidor interno nem sequer foi consultado.
2. **Confirme com as duas buscas.** `127.0.0.1:18081` retorna 200. `[::1]:18081` falha ao conectar e o curl sai com código 7. O lado que falha é o loopback do host onde nada escuta.
3. **Nomeie a regra.** Sem protocolo, a publicação usa `tcp4`, então o lado do host é apenas `127.0.0.1`. O manual data a mudança na v0.42.0: uma porta publicada não escuta mais em `::1` a menos que você nomeie o protocolo. O plugin de 2025 vinculava ambos os loopbacks, o que o conflito C39 registra. `sbx ls` mostra o mesmo vínculo na coluna `PORTS`.
4. **Publique para ambas as famílias.** `--publish 8080/tcp` vincula `127.0.0.1` e `[::1]` em portas efêmeras do host, e `sbx ports --json` lista três registros: o primeiro vínculo `tcp4` e dois `tcp`, um por endereço. Nomeie uma porta do host na especificação quando o harness precisar de uma porta fixa.
5. **Remova o que não precisa mais.** `--unpublish 18081:8080` e `--unpublish <port>:8080/tcp` removem cada um seu mapeamento, e a listagem JSON termina vazia. `-p` em `sbx run` se aplica apenas na criação, então alterações posteriores passam por `sbx ports`.

## Resolution

O servidor estava funcionando bem. O vínculo no host era `tcp4`, então apenas `127.0.0.1` escutava, e a conexão do harness para `::1` não encontrou nenhum listener. Publicar `8080/tcp` com uma porta fixa do host dá um vínculo aos dois loopbacks, e o harness conecta. As edições dentro do sandbox são revertidas.

## Wrong turns

- "Vincule o servidor dentro do sandbox a todas as interfaces." O lado guest já respondia pelo mapeamento IPv4. O listener ausente estava no loopback do host.
- "Passe -p 18081:8080/tcp no próximo sbx run." Em um sandbox existente a flag é ignorada. Use sbx ports.
- "Desligue IPv6 no harness de testes." Funciona, mas esconde uma regra de vínculo na qual o próximo harness vai esbarrar de novo.

## Generalize

Quando um cliente alcança um serviço e outro não, compare os endereços que cada um usou antes de mexer no serviço. Um mapeamento de porta tem sua própria família de endereços, e uma listagem que a imprime economiza uma hora de edições no lugar errado.

## Taught in

A [página de portas](../../../manuals/docker-sandboxes-101/sections/2-2-sbx-exec-cp-and-ports.md) traz a regra `tcp4` e a tabela de protocolos, e [o registro de conflitos](../../../manuals/docker-sandboxes-101/sections/r-7-sources-and-the-conflicts-register.md) registra a mudança como C39.
