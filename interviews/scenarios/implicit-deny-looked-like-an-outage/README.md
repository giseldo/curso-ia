---
id: implicit-deny-looked-like-an-outage
title: Um deny implícito que parecia uma queda
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [sandbox, network-policy, proxy, deny, agent-failure-modes]
minutes: 20
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: [docker-sandboxes-101#s-sbx-policy-init-allow-deny-and-check-network, docker-sandboxes-101#s-sbx-policy-log-and-the-proxy]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: sbx v0.47.0
  model: nenhum; comandos de shell dentro do sandbox
  hardware: um Mac com o runtime microVM
source:
  - manuals/docker-sandboxes-101/capture/out/09-blocked.txt
  - manuals/docker-sandboxes-101/capture/out/09-check-verbose.json
  - manuals/docker-sandboxes-101/capture/out/09-policy-log.txt
  - manuals/docker-sandboxes-101/capture/out/09-allow.txt
  - manuals/docker-sandboxes-101/capture/out/09-allowed.txt
  - manuals/docker-sandboxes-101/capture/out/09-blocked-by-rule.txt
  - manuals/docker-sandboxes-101/capture/out/09-deny-conflict.txt
  - manuals/docker-sandboxes-101/sections/3-3-sbx-policy-init-allow-deny-and-check-network.md
  - manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md
---

## Situation

Um agente de shell em um sandbox recebe a tarefa de buscar uma página de `example.com` como primeiro passo de uma tarefa maior. Ele reporta que a rede está fora do ar dentro do sandbox e pede ao operador para reparar a conexão. O operador cola o comando do agente em `sbx exec` e obtém uma resposta em menos de um segundo, então nada expirou. O sandbox foi criado com o preset balanced e nenhuma regra própria.

O primeiro palpite da equipe é um proxy quebrado, porque a resposta traz duas linhas de status que discordam. O segundo palpite é uma falha de DNS. Você tem as duas requisições que o operador rodou, a checagem de política para esse host, o log de política e os comandos que alteraram as regras depois.

## Evidence

- [uma requisição HEAD e uma GET para example.com de dentro de m101-policy](evidence/what-the-agent-saw.txt)
- [a decisão para example.com de sbx policy check network](evidence/check-network-before-any-rule.txt)
- [o log de política de m101-policy](evidence/the-policy-log.txt)
- [uma regra allow com escopo de sandbox e a lista de políticas depois dela](evidence/one-allow-rule-later.txt)
- [a requisição HEAD após a regra allow](evidence/the-same-request-after-the-allow.txt)
- [a requisição GET após uma regra deny substituir o allow](evidence/an-explicit-deny-reads-differently.txt)
- [uma regra deny adicionada enquanto a regra allow ainda existe](evidence/a-deny-against-an-existing-allow.txt)

## Questions

1. A requisição HEAD imprimiu duas linhas de status e saiu com 0. Qual componente enviou cada linha, e por que o código de saída é 0?
2. A checagem diz implicit e não nomeia nenhuma regra. O que decidiu a requisição?
3. O log mostra dois hosts permitidos com caminhos de proxy diferentes. O que forward-bypass informa?
4. Após a regra allow, o que mudou na primeira linha de status da mesma requisição?
5. Um deny explícito retorna um corpo diferente. Como distinguir as duas negações de dentro do sandbox e do host?
6. Por que a regra deny foi recusada na primeira vez, e qual é a ordem correta das operações?

## Walkthrough

1. **Leia a requisição HEAD linha por linha.** `HTTP/1.1 200 OK` é o forward proxy aceitando o `CONNECT`. O `HTTP/1.1 403 Forbidden` abaixo dele chegou dentro da sessão TLS, com um corpo de texto puro de 90 bytes, sob um certificado em que o sandbox confia. O curl imprimiu ambos e saiu com 0 porque recebeu uma resposta completa. O GET mostra o corpo: uma aprovação é exigida para `example.com:443`. Nada estava lento e nada estava inalcançável. Um proxy respondeu com uma decisão.
2. **Pergunte ao autorizador.** `sbx policy check network` executa o mesmo autorizador que o proxy, sem enviar nada. Para esse host no contexto do sandbox, ele retorna `allowed: false`, `deny_kind: implicit`, o motivo `No matching allow rule (default deny)` e nenhuma regra. O preset balanced lista 194 hosts, e `example.com` não é um deles. A requisição não casou com nada e foi negada por padrão.
3. **Leia o log.** A linha bloqueada nomeia o host, o caminho de proxy `forward`, o texto da regra `no applicable policies for op(...)` e o mesmo motivo. Duas linhas permitidas mostram o que o preset admite: um host de pacotes via `forward`, e um host de download via `forward-bypass`, um túnel que o proxy não inspeciona. O log diz o que passou, e a checagem diz por quê.
4. **Adicione a regra estreita.** `sbx policy allow network --sandbox m101-policy example.com` adiciona uma regra no escopo local apenas para aquele sandbox, e `policy ls` então conta 195 hosts. A mesma requisição HEAD agora começa com `HTTP/1.0 200 Connection established`, e o `HTTP/2 200` da origem vem em seguida. O proxy tuneliza a conexão e não fala mais.
5. **Compare as duas negações.** Com uma regra deny no lugar do allow, o corpo do GET lê `Blocked by local rule for example.com:443`. A implícita pede uma aprovação. No host, a checagem reporta `deny_kind: explicit` com o id da regra para o segundo caso, e `implicit` para o primeiro.
6. **Respeite a ordem.** O deny para `example.com` foi recusado enquanto o allow para o mesmo host existia no mesmo escopo, e o erro nomeou a regra allow. Remova o allow primeiro, depois adicione o deny. Deny vence em tempo de avaliação, mas a CLI não armazena o par.

## Resolution

Não houve queda. `example.com` não está na lista allow do preset balanced, que tem 194 hosts. O proxy negou a conexão como padrão implícito e respondeu dentro do TLS com 403 e uma mensagem de aprovação. Uma regra allow com escopo de sandbox transformou a mesma requisição em um 200 tunelizado da origem. O relato do agente estava errado da forma que a lição sobre modos de falha prevê: ele leu um código de status e reportou uma hipótese não verificada.

Correções:

1. Altere as instruções do agente para que um 403 com corpo de aprovação seja reportado como decisão de política, com o host e a porta, para que o operador possa adicionar uma regra.
2. Execute `sbx policy check network --sandbox NAME host:port --json` antes de mexer na rede, e leia `deny_kind` e `rule`.
3. Adicione regras com `--sandbox` para um agente, e mantenha a política global para hosts de que todo agente precisa. Antes de adicionar um deny em um escopo, remova qualquer allow para aquele host naquele escopo.

## Wrong turns

- "Reinicie o daemon, o proxy retorna dois códigos diferentes." Ambas as linhas são o proxy fazendo seu trabalho: a primeira aceita o túnel, a segunda recusa o host. Um reinício não muda nenhuma regra.
- "É DNS, porque example.com não resolve." A requisição chegou ao proxy com o nome do host, e o proxy negou o host por política. O corpo, a checagem e o log nomeiam o host e a porta.
- "Permita example.com globalmente para isso parar." Uma regra global admite o host para todo sandbox. O escopo local existe para a necessidade de um único agente.
- "Adicione uma regra deny agora para o agente não tentar de novo." O deny conflita com o allow no mesmo escopo e é recusado, e a tarefa do agente precisava do host. Corrija o relato, não o host.

## Generalize

Um agente que reporta uma falha entrega uma afirmação, não um diagnóstico. Reproduza a chamada fora do agente, leia a resposta inteira e não apenas a primeira linha de status, e pergunte à camada de política qual foi sua decisão antes de procurar um defeito na rede. Um deny com corpo é uma resposta. Um timeout é um defeito.

## Taught in

[A página de políticas](../../../manuals/docker-sandboxes-101/sections/3-3-sbx-policy-init-allow-deny-and-check-network.md) explica os escopos e `check network`, [a página do proxy](../../../manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md) lê o 403 e o log, e [a lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) nomeia o modo em que um agente reporta uma causa que não verificou.
