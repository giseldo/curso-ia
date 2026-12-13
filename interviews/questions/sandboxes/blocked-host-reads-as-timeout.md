---
id: blocked-host-reads-as-timeout
title: O host que deu timeout em 90 bytes
card: sandboxes
kind: debug
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, coding]
tags: [sandbox, network-policy, proxy, policy-log, tls]
minutes: 8
lessons: []
manuals: [docker-sandboxes-101#s-sbx-policy-log-and-the-proxy, docker-sandboxes-101#s-sbx-policy-init-allow-deny-and-check-network]
practice: []
cheatsheet: [docker-sandboxes, sandbox-policy]
related: [sandboxes/deny-wins-and-the-two-scopes]
updated: 2026-11-03
---

Seu agente relata que `example.com` via HTTPS deu timeout dentro do sandbox e que `npm install` falha com erro de conexão. O sandbox não mantém histórico de shell. Mostre como descobrir qual regra decidiu e prove que isso foi uma decisão de política, e não uma falha de rede.

## Short answer

Não deu timeout: o proxy aceitou o `CONNECT` e depois respondeu dentro da sessão TLS com `403 Forbidden` e um corpo de 90 bytes que diz `Approval required for example.com:443`. Execute `sbx policy log SANDBOX --json` e leia a linha de `blocked_hosts`: `proxy_type`, o texto de `rule` e `reason`. Depois execute `sbx policy check network --sandbox NAME example.com:443 --json` e leia `deny_kind`, onde `implicit` significa que nenhuma regra casou e o padrão negou, e `explicit` nomeia a regra deny. Adicione um allow no escopo certo ou remova o deny primeiro.

## Full answer

### O que o curl mostra

Com `-I`, a requisição imprime duas linhas de status. `HTTP/1.1 200 OK` é o proxy aceitando o túnel. `HTTP/1.1 403 Forbidden` com `Content-Length: 90` chega dentro do TLS, sob a própria autoridade certificadora do proxy, na qual o guest confia porque `PROXY_CA_CERT_B64` é mesclado em `/etc/ssl/certs/ca-certificates.crt`. O agente leu o corpo como uma falha e chamou de timeout.

Depois de `sbx policy allow network --sandbox NAME example.com`, a mesma requisição recebe `HTTP/1.0 200 Connection established` e então `HTTP/2 200` da origem. O log classifica isso como `forward-bypass`: um túnel sem inspeção e sem injeção de credenciais. O proxy encerra o TLS apenas quando precisa falar, em um host bloqueado ou em um host com credencial vinculada.

### Lendo o log

Cada linha de `blocked_hosts` traz `host`, `vm_name`, `proxy_type`, `rule`, `reason`, `last_seen`, `since` e `count_since`. O texto de `rule` nomeia a operação, `op(action=net:connect:tcp, resource=net:domain:example.com:443)`, e ou `no applicable policies` ou a regra que casou. Uma linha permitida pode trazer um `rule` vazio, então o log diz que um host passou e `check network` diz por quê. `PROXY` assume cinco valores: `forward`, `forward-bypass`, `transparent`, `network` e `browser-open`.

### Quando o npm não consegue resolver o host

Um deny cobre mais do que TCP. Desde a v0.33.0 um processo em sandbox não consegue resolver um domínio que a política nega, exceto nomes de loopback, e desde a v0.45.0 o DNS para quando nenhuma regra permite o host. ICMP de saída permanece bloqueado e não pode ser permitido. O card até aqui mostra negação apenas para `example.com`, e `registry.npmjs.org:443` está na allowlist padrão `balanced`, então procure o host do npm em `blocked_hosts` primeiro. Se uma linha o nomear, o erro de conexão do npm é a falha na resolução de nome, que parece falha de rede e é uma decisão de política. Se nenhuma linha o nomear, procure outra causa.

### O bypass que não é um bypass

Uma requisição para um nome listado em `NO_PROXY` pula o forward proxy e abre uma conexão TCP simples. O caminho transparente a captura, a bloqueia e o log registra `transparent`. Ambos os caminhos aplicam a mesma política.

## Follow-ups

- **Level 2:** Uma linha permitida mostra o campo `rule` vazio. Qual comando diz qual regra a admitiu? Expected: `sbx policy check network` com o mesmo contexto; o log registra que um host passou e o check nomeia a regra.
- **Level 2:** A resolução de nomes está fora da política? Expected: não; um domínio negado não resolve e, a partir da v0.45.0, a própria consulta para quando nenhuma regra o permite.
- **Level 3:** `deny_kind` é `explicit`. O que muda na correção? Expected: existe um deny para aquele host naquele escopo, e a CLI recusa um allow que conflite com ele, então remova o deny primeiro ou mude de escopo.
- **Level 3:** Por que `curl -I` imprime um 200 antes do 403? Expected: o 200 é o túnel sendo aceito, e o 403 é a própria resposta do proxy dentro da sessão TLS que ele encerrou.

## Wrong answers

- "A rede está instável, tente novamente com um timeout maior." O proxy respondeu imediatamente com um corpo que nomeia o comando de aprovação; nada ficou esperando.
- "Coloque o host em `NO_PROXY` para a requisição contornar o proxy." O caminho transparente captura a conexão direta e a bloqueia; o log a mostra como `transparent`.
- "A biblioteca TLS do agente está quebrada porque o certificado é desconhecido." O guest confia na CA do proxy propositalmente; é assim que o 403 chega dentro do TLS.

## Taught in

A [seção de proxy](../../../manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md) registra as requisições bloqueadas e permitidas e as linhas do log, e a [seção de política](../../../manuals/docker-sandboxes-101/sections/3-3-sbx-policy-init-allow-deny-and-check-network.md) mostra os dois tipos de negação do `check network`.
