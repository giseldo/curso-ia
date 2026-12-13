---
id: team-sandbox-policy-take-home
title: Seis engenheiros, um repo e um sandbox revisável
card: sandboxes
kind: take-home
level: 4
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [take-home, system-design]
tags: [sandbox, network-policy, kit, environment-file, secrets, take-home]
minutes: 60
lessons: []
manuals: [docker-sandboxes-101#s-sbx-policy-init-allow-deny-and-check-network, docker-sandboxes-101#s-sbx-policy-log-and-the-proxy, docker-sandboxes-101#s-com-docker-sandbox-capabilities, docker-sandboxes-101#s-sbxenv-yaml-and-sbx-env-plan, docker-sandboxes-101#s-clone-and-run-sandbox-source, docker-sandboxes-101#s-sbx-secret-set-import-and-set-custom]
practice: []
cheatsheet: [docker-sandboxes, sandbox-policy]
related: [sandboxes/deny-wins-and-the-two-scopes, sandboxes/kit-grants-union-and-widen, sandboxes/clone-mode-and-the-hidden-hook]
updated: 2026-11-03
---

Take-home. Seis engenheiros rodam agentes de código contra um único repositório. Requisitos: agentes alcançam o registry de pacotes e uma API interna, e nessa API apenas `GET` e `POST`, nunca `DELETE`; um agente nunca pode alterar hooks ou scripts no repositório do host; existe uma chave de provedor compartilhada que nunca entra em uma VM; um novo colaborador obtém a mesma configuração a partir de um arquivo versionado e vê um plano antes que qualquer coisa rode; e todo host que um agente alcançou deve ser explicável depois. Entregue a escolha de política, o kit, o arquivo de ambiente, o tratamento de segredos, os testes que você entrega e a evidência que um revisor deve esperar.

## Short answer

Inicialize um preset global e registre `sbx policy ls --wide --json` antes de confiar nele. Coloque os hosts compartilhados em `network-policy@2` de um kit como entradas limitadas com `hosts` e `methods` mais um deny de `DELETE`, para que a concessão viaje com a referência do kit e chegue como `created_via: provisioned`, não como allows locais de seis notebooks. Use modo clone pelo objeto workspace do arquivo de ambiente para que o repositório do host entre somente leitura, armazene a chave com `sbx secret set` e deixe `credential@1` vinculá-la para que a VM veja `proxy-managed`, e versione `sbxenv.yaml` com `sbx env plan` como portão. Teste com `check network --json` para um host permitido, um negado e um sem correspondência, com uma requisição real de dentro para a regra de método, e entregue o plano, a listagem de política, os resultados de check e as linhas de `policy log`.

## Full answer

### Preset de política

`policy init` define a primeira política global uma vez. `deny-all` torna todo host sem correspondência um pedido de aprovação; `balanced` traz uma allowlist padrão longa que muda entre versões sem changelog. De qualquer forma, a listagem registrada com a versão e a data faz parte da entrega. Regras da equipe vão no kit, não em regras globais, porque uma regra de kit viaja com a referência e não é editável pelo dono do sandbox. Sob governança da organização, regras allow locais e de kit ficam ambas inativas, então os hosts de registry e API então também precisam de regras allow da organização.

### Kit

Uma capability `network-policy@2` com uma string de host para o registry e um objeto limitado para a API: `hosts`, `methods: [GET, POST]` e uma entrada deny para `DELETE`. Uma entrada limitada concede apenas aquelas requisições e nada mais naquele host, um deny vence na união e o runtime responde a uma requisição recusada com `403`. Adicione `credential@1` para o provedor com `apiKey.proxyManaged`, e lembre que todo domínio inject precisa aparecer na lista allow da mesma fase. Construa com um builder `docker-container` e fixe o digest.

### Arquivo de ambiente

`sbxenv.yaml` declara `name`, `agent`, o kit como `source` ou referência, o workspace em sua forma de objeto para modo clone, `secrets` e `bindings`, e `ports` opcionais. O arquivo é montado somente leitura dentro do sandbox, porque um agente que pode editá-lo decide sobre o que o próximo plano pergunta. Evite comandos de host `lifecycle` a menos que aceite o custo: eles rodam no host com os privilégios do usuário, e um ambiente que declara qualquer um deles pergunta a cada invocação.

### Segredos

A chave entra com `sbx secret set`, com escopo global ou por sandbox, e o agente vê um sentinela. Nunca `-e`, nunca `env:` no arquivo. Um plano mostra um valor literal de segredo como seu digest SHA-256, que é a pista de que ele entrou no lugar errado.

### Testes a entregar

1. `sbx policy check network --sandbox NAME <registry>:443 --json` retorna `allowed: true`; o host da API o mesmo; um host sem relação retorna `deny_kind: implicit`, e um host que você negou retorna `explicit` com seu id de regra.
2. Um `DELETE` real de dentro do sandbox recebe `403` com o corpo do proxy, porque nem `check network` nem `policy log` avaliam método ou caminho.
3. `sbx env plan` em um clone limpo imprime apenas linhas `+` e o aviso de comando de host apenas se você manteve um bloco `lifecycle`; um segundo plano após uma mudança de argumento imprime uma linha `~`.
4. `git push` para `origin` de dentro falha e `git fetch sandbox-<name>` no host traz o commit.
5. `env | grep -c proxy-managed` lá dentro é diferente de zero e o receptor que você controla registra o valor real apenas no host vinculado.

### Evidência

A saída do plano, a listagem de política com versão e data, o descritor do kit e seu digest, os três resultados JSON de `check network`, a transcrição do `403` e as linhas de `policy log --json` com `proxy_type` e `rule` para cada host alcançado.

## Follow-ups

- **Level 3:** Por que não deixar cada engenheiro adicionar os dois hosts com `sbx policy allow network`? Expected: seis cópias divergem e são editáveis; uma regra de kit viaja com a referência e é provisionada. Sob governança ambas param de conceder, e apenas regras allow da organização valem.
- **Level 4:** Como você prova que a regra de método vale quando o comando check não enxerga métodos? Expected: envie uma requisição real de dentro e espere o `403` do proxy; o log registra apenas hosts e contagens.
- **Level 4:** O plano de um colaborador mostra uma linha `!`. O que ela significa? Expected: um recurso que o ambiente aplicou antes e não declara mais; revise antes de aplicar.
- **Level 4:** O arquivo mantém um bloco `lifecycle`. O que você diz à equipe? Expected: ele roda no host com os privilégios deles, pede confirmação a cada invocação, aprová-lo confia no script e `--skip-host-commands` existe para uma passagem seca.

## Wrong answers

- "Permita `**` e confie na montagem clone." `**` concede qualquer host; a allowlist deixa de significar qualquer coisa.
- "Coloque a chave em `env:` para todos receberem." Ela vira uma variável comum dentro da VM e em todo template salvo dela; use `secrets` e o proxy.
- "Monte o repositório como `:ro` para proteger os hooks." O agente também não consegue fazer commit; o modo clone dá a ele um clone gravável e mantém o host somente leitura.

## Taught in

A [seção de política](../../../manuals/docker-sandboxes-101/sections/3-3-sbx-policy-init-allow-deny-and-check-network.md) e a [seção de proxy](../../../manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md) trazem as regras e o log, a [seção de capabilities](../../../manuals/docker-sandboxes-101/sections/4-2-com-docker-sandbox-capabilities.md) traz as entradas limitadas, a [seção de arquivo de ambiente](../../../manuals/docker-sandboxes-101/sections/4-4-sbxenv-yaml-and-sbx-env-plan.md) traz o plano, e as seções de [clone](../../../manuals/docker-sandboxes-101/sections/3-2-clone-and-run-sandbox-source.md) e [segredos](../../../manuals/docker-sandboxes-101/sections/3-5-sbx-secret-set-import-and-set-custom.md) trazem os outros dois requisitos.
