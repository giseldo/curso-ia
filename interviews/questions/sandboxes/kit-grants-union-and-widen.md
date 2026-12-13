---
id: kit-grants-union-and-widen
title: Dois mixins, um host e a atualização que precisa parar
card: sandboxes
kind: design
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [sandbox, kit, capabilities, network-policy, supply-chain]
minutes: 10
lessons: []
manuals: [docker-sandboxes-101#s-com-docker-sandbox-capabilities, docker-sandboxes-101#s-syntax-docker-sandbox-kit-3-and-kit-yaml, docker-sandboxes-101#s-sbx-kit-pack-push-sign-and-verify]
practice: []
cheatsheet: [docker-sandboxes, sandbox-policy]
related: [sandboxes/deny-wins-and-the-two-scopes, protocols/descriptor-pin-rug-pull]
updated: 2026-11-03
---

Sua composição tem um workload e dois mixins. O mixin A permite `api.example.com` irrestritamente. O mixin B permite `api.example.com` apenas com `methods: [GET]` e nega `DELETE` nele. Na semana seguinte o mixin A lança uma versão que remove uma de suas entradas deny e adiciona um `credential@1`. Preveja o conjunto de concessões mesclado, diga quais atualizações aplicam silenciosamente e projete a etapa de revisão.

## Short answer

Entradas allow fazem união por fase, entradas deny fazem união por fase e deny vence no resultado. O allow irrestrito de host de A engole a entrada `GET` limitada de B, porque a união de uma concessão irrestrita com uma limitada é a concessão irrestrita, enquanto o deny de `DELETE` de B sobrevive e vence. Toda concessão mapeia para um conjunto normalizado que o consumidor guarda no lockfile, e uma versão candidata cujo conjunto permanece dentro do conjunto guardado aplica silenciosamente; qualquer alargamento para para aprovação, e um deny removido e uma nova credencial estão ambos nessa lista, então a nova versão de A para duas vezes.

## Full answer

### O que é uma capability

Um kit não concede nada a si mesmo. Cada entrada em `capabilities` é uma requisição tipada e versionada, `<namespace>/<name>@<version>`, à qual o host responde com concedida, recusada ou solicitada. O `config` é decodificado estritamente para os tipos que a especificação define, então uma chave desconhecida é um erro, e o motivo é política: uma chave escrita errado que o parser ignorasse seria uma política ausente sem aviso. Tipos desconhecidos são permitidos por design; um tipo desconhecido obrigatório falha a resolução e um opcional é pulado e registrado.

### network-policy@2 e credential@1

Uma entrada `network-policy@2` é uma string simples de host, que concede a conexão para qualquer protocolo, ou um objeto com `hosts`, `methods` e `paths`, que concede apenas aquelas requisições HTTP e nada mais naquele host. Entradas deny listam o que recusar, e o runtime responde a uma requisição recusada com status HTTP `403`. Uma entrada `credential@1` nomeia um `service` e uma `phase` e nunca o lugar onde o segredo é guardado, e todo domínio `inject` precisa aparecer na lista allow da mesma fase.

### Resolução

Uma composição tem exatamente um `workload`, e dois kits que fornecem o mesmo nome normalizado falham a resolução. Dentro de `sbx`, a concessão chega como uma regra de política com `created_via: provisioned` e `editable: false`, que `--source kit` lista, e `check network` responde `allowed: true` para ela.

### Atualizações e o lock

A lista de alargamento é explícita: uma nova entrada allow, uma entrada deny removida, uma nova credencial, caminho ou porta, e acesso de escrita sobre um caminho de skills somente leitura. Um deny removido conta porque o deny fazia parte do que tornava a concessão aceitável. `optional` não muda o conjunto. Seis tipos não contribuem com nada para ele: `resources@1`, `lifecycle@1`, `agent-context@1`, `agent-sessions@1`, `sbx@1` e `long-running@1`.

### A etapa de revisão

1. Construa com um builder `docker-container`, porque o driver padrão descarta a anotação de descritor e uma imagem sem ela não é um kit para nenhum consumidor.
2. Fixe cada kit por digest e armazene seu conjunto normalizado; faça diff do conjunto em cada candidato.
3. Exija assinaturas: defina `kit.trustedSigners` antes de `kit.requireSignature`, senão apenas as identidades do próprio fornecedor passam.
4. Deixe o diff decidir: um subconjunto aplica, um alargamento abre um chamado que nomeia a entrada, e um deny removido é um alargamento.

## Follow-ups

- **Level 3:** Por que o decodificador estrito trata uma chave desconhecida como erro em vez de aviso? Expected: uma chave ignorada silenciosamente é uma política ausente sem ninguém saber.
- **Level 3:** Você quer que a concessão apenas `GET` de B prevaleça. O que você muda? Expected: remova o allow irrestrito de A, ou adicione entradas deny para os outros métodos em B, já que um deny vence enquanto um allow limitado é engolido por um irrestrito.
- **Level 4:** Quais tipos de capability nunca disparam aprovação na atualização, e por que isso é seguro? Expected: os seis tipos de restrição e inicialização, porque não pedem nada do host.
- **Level 4:** Um kit publicado não mostra a anotação do descritor no seu índice. O que aconteceu e o que um consumidor faz? Expected: o builder padrão a descartou; um consumidor que não encontra anotação no índice lê o manifesto de plataforma, e uma imagem sem nenhuma em lugar algum não é um kit.

## Wrong answers

- "A concessão mais estreita vence quando kits se sobrepõem." Allows fazem união; a entrada irrestrita engole a limitada, e apenas um deny estreita.
- "`optional: true` torna seguro adicionar uma capability." Isso muda se a resolução falha, não o conjunto de concessões.
- "Toda subida de versão precisa de aprovação." Um candidato cujo conjunto fica dentro do conjunto guardado aplica silenciosamente; o lock é o que torna isso barato e seguro.

## Taught in

A [seção de capabilities](../../../manuals/docker-sandboxes-101/sections/4-2-com-docker-sandbox-capabilities.md) traz a união, o deny e a lista de alargamento, a [seção de descritor](../../../manuals/docker-sandboxes-101/sections/4-1-syntax-docker-sandbox-kit-3-and-kit-yaml.md) mostra a decodificação estrita e a anotação descartada, e a [seção de assinatura](../../../manuals/docker-sandboxes-101/sections/4-3-sbx-kit-pack-push-sign-and-verify.md) nomeia as configurações de assinantes.
