---
id: published-port-answers-ipv4-only
title: A porta que responde em um loopback e recusa o outro
card: sandboxes
kind: debug
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer]
rounds: [debugging, coding]
tags: [sandbox, ports, exec, cp, networking]
minutes: 6
lessons: []
manuals: [docker-sandboxes-101#s-sbx-exec-cp-and-ports]
practice: []
cheatsheet: [docker-sandboxes]
related: [sandboxes/hypervisor-is-the-boundary]
updated: 2026-11-03
---

Você publica `18081:8080` com `sbx ports`. Um cliente no host que conecta em `[::1]:18081` recebe conexão recusada, enquanto `127.0.0.1:18081` responde 200. Explique o padrão, escreva a especificação que corrige isso e nomeie os outros dois verbos de `sbx` cujas regras diferem de seus equivalentes no `docker`.

## Short answer

Sem um protocolo na especificação, o comando de publicação usa `tcp4`, então o binding no host é apenas `127.0.0.1`; isso mudou na v0.42.0, e o `curl` gravado para `::1` falhou com saída 7. Publique `8080/tcp` para vincular ambos os loopbacks, cada um em uma porta efêmera do host, e despublicar sem protocolo remove qualquer uma das formas. Os outros dois verbos são `sbx exec`, que roda como o usuário `agent`, inicia um sandbox parado e não tem modo detached, e `sbx cp`, que exige um lado escrito como `SANDBOX:PATH` e recusa cópia entre dois sandboxes.

## Full answer

### A tabela de famílias de endereço

| `PROTOCOL` | Binding no host quando `HOST_IP` é omitido |
|---|---|
| nenhum | `127.0.0.1` como `tcp4`, ou `tcp6` em `::1` quando `HOST_IP` é um endereço IPv6 |
| `tcp`, `udp` | `127.0.0.1` e `::1`, ou apenas `127.0.0.1` quando o sandbox é somente IPv4 |
| `tcp4`, `udp4` | `127.0.0.1` |
| `tcp6`, `udp6` | `::1` |

`sbx ports SANDBOX --json` lista cada binding como `host_ip`, `host_port`, `sandbox_port` e `protocol`, e `sbx ls` os imprime na coluna `PORTS`. `-p` em `sbx run` vale apenas na criação e é ignorado ao reconectar, então alterações posteriores passam por `sbx ports`. Publicar inicia um sandbox parado primeiro. Na nuvem uma porta publicada recebe uma URL pública e UDP é recusado.

### exec e cp

`sbx exec` roda o comando como uid 1000 nos grupos `sudo` e `docker`, no diretório do workspace, e `-u root` é como a ajuda instala pacotes. `-d` aparece na ajuda apenas para dizer que exec em segundo plano não é suportado, e com `--cloud` as flags `-d`, `--user` e `--privileged` são recusadas em vez de ignoradas. Lá dentro, `SANDBOX_NAME` e `SANDBOX_ID` nomeiam o sandbox e `WORKSPACE_DIR` nomeia a montagem.

`sbx cp SRC DST` recebe um lado do sandbox como `SANDBOX:PATH` e um lado do host. A cópia gravada de um sandbox para outro saiu com 1 e `copying between sandboxes is not supported`, então essa cópia passa pelo host em dois passos. Um caminho de sandbox é um caminho de contêiner, então um arquivo em `/tmp` fica fora da montagem do workspace e desaparece com o sandbox. A cópia para fora teve histórico de segurança: a versão v0.38.0 corrigiu CVE-2026-17106, uma falha que permitia que uma cópia para fora escapasse do destino.

## Follow-ups

- **Level 2:** Você reconecta com `-p 18081:8080` em um sandbox criado sem isso, e nada é publicado. Por quê? Expected: `-p` vale apenas na criação; use `sbx ports --publish` no sandbox existente.
- **Level 3:** `sbx cp a:/tmp/x b:/tmp/x` falha. Como você move o arquivo? Expected: duas cópias passando por um caminho do host, porque cópia de sandbox para sandbox não é suportada.
- **Level 3:** Por que `--cloud` recusa `--privileged` em vez de ignorar? Expected: uma flag ignorada silenciosamente deixaria um script acreditar que rodou privilegiado; a recusa mantém o comportamento local e na nuvem honestos.
- **Level 4:** Você vinculou `8080/tcp` e depois despublica `8080` sem protocolo. O que resta? Expected: nada; despublicar sem protocolo remove tanto a forma padrão quanto a dual-stack.

## Wrong answers

- "IPv6 está desligado dentro da VM." A família do binding é uma escolha no lado do host feita pelo protocolo na especificação.
- "Despublicar precisa repetir o protocolo com que você publicou." Ele remove o mapeamento em ambos os casos sem especificar um.
- "`sbx exec -d` roda o comando em segundo plano." Exec em segundo plano não é suportado; a flag existe na ajuda apenas para dizer isso.

## Taught in

A [seção de exec, cp e portas](../../../manuals/docker-sandboxes-101/sections/2-2-sbx-exec-cp-and-ports.md) registra o binding `tcp4`, os dois resultados de `curl` e a cópia recusada.
