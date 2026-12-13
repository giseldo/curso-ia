---
id: deny-wins-and-the-two-scopes
title: Por que o deny para example.com foi recusado
card: sandboxes
kind: concept
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [sandbox, network-policy, allow, deny, scope]
minutes: 8
lessons: []
manuals: [docker-sandboxes-101#s-sbx-policy-init-allow-deny-and-check-network, docker-sandboxes-101#s-org-policies-profiles-and-the-audit-log]
practice: []
cheatsheet: [sandbox-policy]
related: [sandboxes/blocked-host-reads-as-timeout]
updated: 2026-11-03
---

`sbx policy init balanced` gerou uma política global com 194 entradas allow. Um desenvolvedor adiciona `example.com` com `--sandbox m101-policy`, depois tenta um deny para o mesmo host no mesmo nível e recebe uma recusa. Explique a gramática das regras, os dois escopos e a ordem em que o autorizador decide uma conexão.

## Short answer

Uma regra allow é uma lista separada por vírgulas de hostnames, domínios, endereços IP ou prefixos CIDR, com globs como `*.example.com`, `**.example.com`, `api?.example.com`, `example.com:443` e `**` para qualquer host; um allow cobre TCP a menos que `--protocol` diga o contrário, e um deny cobre TCP e UDP. As regras vivem em dois escopos, global por padrão e local com `--sandbox`. Para o mesmo hostname ou CIDR um deny vence um allow, então a CLI recusa um deny que conflita com um allow no mesmo escopo e você remove o allow primeiro. O autorizador para em um deny correspondente, admite em um allow de qualquer escopo ativo e, caso contrário, nega como `implicit`.

## Full answer

### O que `init` define

`policy init` define a primeira política global, não um padrão para cada sandbox. Ele roda uma vez com `allow-all`, `balanced` ou `deny-all`, e `sbx policy reset` ou `sbx daemon start --policy` recomeça. O preset balanced no host registrado continha seis grupos de rede e duas regras de sistema de arquivos, todos com `created_via: default`. A lista muda entre versões sem changelog, então leia `sbx policy ls --wide --json` antes de confiar nela.

### Escopo, proveniência e quem pode editar

Uma regra adicionada com `--sandbox` imprime `scope: sandbox:<name>`, `layer: local`, `origin: scoped`, `created_via: added` e `editable: true`. Uma concessão de kit chega como `created_via: provisioned` com `editable: false`, e `--source kit` a lista. `--deny-network HOST` em `create` ou `run` adiciona um deny por sandbox na criação, e a ajuda explica por que isso é seguro sob governança: um deny local só pode estreitar a saída, nunca alargar.

### A ordem de decisão

1. Um deny correspondente encerra a avaliação imediatamente, e o deny também cobre UDP e a consulta de nome.
2. Um allow de qualquer escopo ativo admite o host.
3. Nada casou: negação `implicit`, com o motivo `No matching allow rule (default deny)`, que sob balanced ou deny-all vira um pedido de aprovação.

Um host sem porta é avaliado na porta 443, e `check network` verifica apenas acesso de rede, nunca um método ou caminho HTTP. Um hostname permitido não é verificado contra regras CIDR para o endereço no qual ele resolve.

### Sob governança da organização

Quando uma política da organização está ativa, apenas regras allow da organização concedem acesso. Regras allow locais e de kit ficam inativas, e regras deny locais e de kit continuam valendo. Um deny local vence até mesmo um requisito de aprovação da organização: a requisição é bloqueada e nenhum prompt aparece.

| Regra | Avaliada sob governança |
|---|---|
| organization allow | sim |
| organization deny | sim |
| local allow | não |
| local deny | sim |
| kit allow | não |
| kit deny | sim |

## Follow-ups

- **Level 2:** Você permite `*.example.com` e nega um CIDR que cobre o endereço dele. O que acontece com uma conexão para `api.example.com`? Expected: ela é permitida; um hostname permitido não é verificado contra regras CIDR para o endereço resolvido.
- **Level 3:** Um kit concedeu `example.com` a um sandbox e você quer bloqueá-lo lá. O que você faz, dado que a regra do kit não é editável? Expected: adicione um deny local com `--deny-network` ou `sbx policy deny network --sandbox`, porque um deny vence e um deny local apenas estreita.
- **Level 3:** Por que um deny local pode ser confiável sob governança central? Expected: ele só pode reduzir a saída; é avaliado enquanto allows locais não são, e até suprime um prompt de aprovação da organização.
- **Level 4:** Como você mantém uma lista de políticas registrada confiável entre versões? Expected: capture `sbx policy ls --wide --json` com a versão e a data, porque o preset muda sem changelog.

## Wrong answers

- "A regra mais recente vence, então adicione o deny depois do allow." Um deny vence independentemente da ordem, e a CLI recusa o par conflitante no mesmo escopo.
- "Um deny de hostname também bloqueia o endereço para o qual ele resolve." Regras de host e regras CIDR são avaliadas separadamente; um hostname permitido pula a checagem CIDR.
- "`policy init` define o padrão para cada novo sandbox." Ele define uma política global; regras por sandbox vêm de `--sandbox`, `--deny-network` ou de um kit.

## Taught in

A [seção de política](../../../manuals/docker-sandboxes-101/sections/3-3-sbx-policy-init-allow-deny-and-check-network.md) traz a gramática, os escopos e o conflito registrado, e a [seção de governança](../../../manuals/docker-sandboxes-101/sections/7-2-org-policies-profiles-and-the-audit-log.md) imprime a tabela de precedência.
