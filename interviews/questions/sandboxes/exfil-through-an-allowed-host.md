---
id: exfil-through-an-allowed-host
title: A allowlist que ainda deixa o repositório vazar
card: sandboxes
kind: design
level: 4
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, system-design]
tags: [sandbox, network-policy, exfiltration, http-rules, proxy]
minutes: 12
lessons: []
manuals: [docker-sandboxes-101#s-sbx-policy-log-and-the-proxy, docker-sandboxes-101#s-com-docker-sandbox-capabilities, docker-sandboxes-101#s-org-policies-profiles-and-the-audit-log]
practice: []
cheatsheet: [sandbox-policy, ai-security-incidents]
related: [sandboxes/blocked-host-reads-as-timeout, sandboxes/kit-grants-union-and-widen, sandboxes/governance-narrows-never-widens]
updated: 2026-11-03
---

O preset balanced permite `github.com:443` e `**.github.com:443`. Um revisor argumenta que um agente que lê um repositório privado pode postar seu conteúdo em uma issue ou em um gist nesse mesmo host permitido, então a allowlist é teatro. Avalie a afirmação, diga o que o produto consegue ou não ver nessa conexão e projete o estreitamento.

## Short answer

A afirmação vale para regras de host: um allow de host permite toda requisição para aquele host com qualquer método, caminho e corpo, a própria equipe do fornecedor disse em 2026 que o corpo de uma issue ou um gist em um host permitido não é bloqueado, e o manual registra a afirmação como disputada sem captura que a teste. Em uma conexão permitida o proxy roda `forward-bypass`, um túnel sem inspeção e sem injeção de credenciais; ele encerra TLS apenas para falar em um host bloqueado ou para injetar em um host com credencial vinculada. O estreitamento é uma regra HTTP, uma entrada `network-policy@2` de um kit com `methods` e `paths` ou uma regra HTTP da organização, mais menos para ler em primeiro lugar: modo clone com segredos fora do repositório, e deny-all com aprovações para que um host inesperado aguarde uma pessoa.

## Full answer

### O que o proxy vê e quando

Agentes enviam HTTP e HTTPS por um forward proxy, e outro tráfego TCP é encaminhado de forma transparente; ambos os caminhos aplicam política. O guest confia na autoridade certificadora do proxy, razão pela qual um host bloqueado recebe um `403` dentro do TLS com corpo de aprovação. Depois de um allow, a requisição registrada recebeu `HTTP/1.0 200 Connection established` e então o `HTTP/2 200` da origem, e o log classificou como `forward-bypass`. Portanto, no caminho com que o revisor se preocupa, o proxy é um tubo. `policy log` mantém uma linha por host com contagem de requisições, nunca um corpo.

### O que uma regra de host não consegue dizer

Um deny cobre TCP, UDP e a consulta de nome, e ICMP não pode ser permitido. Um allow não diz nada sobre método ou caminho. A resposta do produto é a regra HTTP: uma entrada `network-policy@2` com `hosts`, `methods` e `paths` concede aquelas requisições e nada mais, uma entrada deny pode recusar um método em um host, e o proxy responde a uma requisição recusada com `403`. Um allow de rede é um teto que regras HTTP recortam. Dois limites decorrem disso. Nem `check network` nem `policy log` avaliam método ou caminho, então o único teste é uma requisição real. E as flags locais `--method` e `--path` estão ausentes da ajuda da v0.47.0, então regras HTTP vêm de kits ou de uma política da organização.

### O que a governança adiciona

Uma regra de rede da organização pode ser HTTP, um destino com métodos e padrões de caminho, e pode exigir aprovação. Sob governança apenas allows da organização concedem acesso, então um desenvolvedor não pode realargar o host. O registro de auditoria para `http_request` traz método, host, porta e caminho, que é o primeiro lugar onde o formato da requisição fica visível depois do fato, e ainda nunca o corpo.

### O desenho

1. Reduza o conjunto legível: modo clone, sem segredos no repositório, sem montagem onde a tarefa permitir.
2. Substitua o allow de host para o host de código por entradas limitadas: caminhos de leitura com `GET`, o único caminho de escrita de que o workflow precisa com `POST`, um deny para o resto.
3. Mantenha deny-all ou balanced com aprovações, para que um novo destino seja uma decisão humana que deixa uma regra `created_via: approval`.
4. Coloque as regras limitadas em um kit ou política da organização, fixe a versão do kit e trate qualquer novo allow como um alargamento que trava o fluxo.
5. Teste com um `DELETE` real e um post real para um caminho fora da concessão, esperando `403`, e guarde as linhas de `policy log` como registro dos hosts alcançados.

O que permanece aberto é declarado com clareza: um `POST` limitado para o único caminho de escrita ainda é um canal. O desenho encolhe o canal para a requisição de que o workflow precisa e torna qualquer outro destino uma decisão.

## Follow-ups

- **Level 3:** Por que o proxy não lê o corpo de uma requisição permitida mesmo mantendo uma CA na qual o guest confia? Expected: ele encerra TLS apenas quando precisa falar ou injetar; um host permitido sem credencial vinculada é um túnel `forward-bypass`.
- **Level 4:** Onde uma regra de método é aplicada, e onde você vê que ela disparou? Expected: aplicada pelo proxy a partir de uma regra de kit ou organização, visível como `403` para a requisição e em um registro de auditoria da organização, não em `check network` nem em `policy log`.
- **Level 4:** O workflow precisa abrir pull requests. Escreva a concessão mínima. Expected: entradas `GET` limitadas para os caminhos de leitura, um `POST` limitado para o caminho de pull request, um deny para `DELETE` e modo clone para que o conjunto legível seja apenas o repositório.

## Wrong answers

- "Negue o host principal e permita apenas o host da API." Continua sendo um allow de host; qualquer corpo para aquele host passa.
- "O proxy tem uma CA, então ele inspeciona tudo." Ele intercepta apenas para bloquear ou injetar; o caminho permitido é um túnel.
- "`policy log` vai mostrar o vazamento." Ele mostra o host e uma contagem; o corpo nunca aparece em lugar nenhum.

## Taught in

A [seção de proxy](../../../manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md) registra o túnel e os limites de um allow em nível de host, a [seção de capabilities](../../../manuals/docker-sandboxes-101/sections/4-2-com-docker-sandbox-capabilities.md) define as entradas limitadas e a [seção de governança](../../../manuals/docker-sandboxes-101/sections/7-2-org-policies-profiles-and-the-audit-log.md) mostra o payload de auditoria `http_request`.
