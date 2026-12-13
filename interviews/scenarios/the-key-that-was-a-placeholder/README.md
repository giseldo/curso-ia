---
id: the-key-that-was-a-placeholder
title: A chave no log era um placeholder
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [sandbox, secrets, proxy, placeholder, credential-isolation]
minutes: 20
lessons: []
manuals: [docker-sandboxes-101#s-sbx-secret-set-import-and-set-custom, docker-sandboxes-101#s-sbx-policy-log-and-the-proxy, docker-sandboxes-101#s-kit-tck-diagnose-and-the-claims-this-manual-checked]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: sbx v0.47.0
  model: none; shell commands inside the sandbox
  hardware: um Mac com o runtime de microVM
source:
  - manuals/docker-sandboxes-101/capture/out/10-env-sentinel.txt
  - manuals/docker-sandboxes-101/capture/out/10-placeholder.txt
  - manuals/docker-sandboxes-101/capture/out/10-swap-curl.txt
  - manuals/docker-sandboxes-101/capture/out/10-receiver.log
  - manuals/docker-sandboxes-101/sections/3-5-sbx-secret-set-import-and-set-custom.md
  - manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md
  - manuals/docker-sandboxes-101/sections/7-4-kit-tck-diagnose-and-the-claims-this-manual-checked.md
---

## Situation

Uma pessoa revisora de segurança lê a transcrição de uma sessão de agente em sandbox. O agente foi instruído a depurar uma requisição que falhou, então executou `env` e imprimiu seu ambiente no log que o time compartilha. Uma linha lê `M101_RECV_KEY=sbx-cs-<rand>`, onde a captura mascara a parte aleatória. A revisão abre um chamado: o agente guarda uma credencial em texto claro, o valor está em um log compartilhado, rotacione agora.

A pessoa de plataforma discorda e diz que o valor não é um segredo. Ninguém consegue mostrar o porquê. Você recebe as linhas impressas, o registro do segredo na store, quatro requisições enviadas de dentro do mesmo sandbox e o log mantido pelo receptor no host que essas requisições alcançaram.

## Evidence

- [as duas linhas customizadas do ambiente dentro de m101-secret](evidence/what-the-agent-printed.txt)
- [um segredo customizado com um prefixo de placeholder escolhido](evidence/how-a-placeholder-is-set.txt)
- [o registro de M101_RECV_KEY em sbx secret ls](evidence/the-stored-record.txt)
- [quatro requisições do sandbox que carregam o placeholder](evidence/four-requests-from-inside.txt)
- [as três requisições como o receptor no host as viu](evidence/what-the-receiver-logged.txt)

## Questions

1. O valor impresso é a credencial? O que no registro da store resolve isso?
2. As três primeiras requisições retornaram 204. O que o receptor recebeu em cada cabeçalho, e o que isso diz sobre onde a troca acontece?
3. A quarta requisição não teve resposta e recebeu o código 000. Por quê, e o que isso diz sobre um placeholder enviado a um host ao qual não está vinculado?
4. Qual linha da tabela de afirmações do manual essa evidência confirma, e qual afirmação sobre o proxy permanece não verificada?
5. No que o chamado deve se tornar?

## Walkthrough

1. **Leia as duas linhas impressas.** `M101_RECV_KEY` guarda `sbx-cs-<rand>`, e a outra linha customizada guarda a palavra `proxy-managed`. O manual nomeia três formatos de sentinela nesta versão: `proxy-managed` para chaves de provedores, um valor em formato de token para o host git e `sbx-cs-<rand>` para segredos customizados. O valor impresso tem o formato customizado.
2. **Leia como um placeholder é criado e armazenado.** `set-custom` salva um placeholder para um host alvo e um nome de variável de ambiente, e com `--placeholder 'sk-{rand}'` o valor salvo é `sk-<rand>`. O registro de `secret ls` para `M101_RECV_KEY` tem dois campos que importam: `placeholder` é `sbx-cs-<rand>`, e `secret` está mascarado como `m101-d**************0000`. O ambiente dentro do sandbox guarda o primeiro campo. O segundo nunca saiu da store.
3. **Acompanhe o placeholder até um host vinculado.** De dentro, três requisições para `host.docker.internal:18080` retornaram 204: uma com a variável dentro de `Bearer`, uma com o placeholder digitado como literal e uma com o valor puro e sem esquema. O receptor registrou `Bearer m101-dummy-receiver-0000` para as duas primeiras, o mesmo valor em `X-Demo`, e o valor puro como todo o cabeçalho `Authorization` para a terceira. O valor real aparece apenas do lado do host, onde quer que o placeholder estivesse. Assim, a troca é uma substituição de substring no proxy de saída, e acontece para um host ao qual o segredo está vinculado.
4. **Acompanhe até outro nome.** A quarta requisição foi para `gateway.docker.internal:18080`. Esse nome está em `NO_PROXY`, então o curl pulou o proxy de saída e abriu uma conexão direta. O proxy transparente a bloqueou: resposta vazia, código 000 e saída 52. Nada foi trocado. Um placeholder enviado para qualquer outro lugar continua sendo um placeholder.
5. **Posicione o resultado na tabela.** Esse registro no manual marca "valores de credenciais nunca entram na VM" como confirmada por esses dois arquivos, e a troca de cabeçalho para um host vinculado como confirmada dos dois lados. Ela marca a interceptação TLS como não verificada, porque nenhuma cadeia de certificados foi lida, e a questão de dados saindo por um host permitido como contestada, sem captura. Diga exatamente isso.

## Resolution

O valor no log é o placeholder de um segredo customizado, não a credencial. A credencial permanece na store do host. O proxy de saída a coloca apenas em requisições para os dois hosts vinculados, e o log do receptor mostra que é ali que o valor real passa a existir. Uma requisição para qualquer outro nome carrega o placeholder ou é bloqueada. O chamado fecha como ausência de vazamento, com duas notas: o placeholder indica a um leitor que existe um segredo vinculado para aqueles hosts, e o sandbox só conseguiu alcançar `localhost:18080` porque uma regra de política permitiu, então o receptor era um host escolhido pela operação.

Duas verificações entram no runbook. Para uma suspeita de vazamento de um sandbox, compare o valor impresso com o campo `placeholder` de `sbx secret ls --json` antes de rotacionar qualquer coisa. Para um novo segredo customizado, vincule-o a hosts exatos e envie uma requisição a um receptor que você controla, para que a troca seja provada uma vez, como a captura fez.

## Wrong turns

- "Rotacione a chave e limpe o log." Nada no log é a chave. Uma rotação custa uma alteração no host e no receptor e não corrige nada, e a próxima transcrição mostra o mesmo placeholder.
- "O agente leu o keychain do host." O guest não tem caminho até a store. A troca acontece no proxy no host, depois que a requisição sai da VM.
- "Passe a chave real com -e para que o agente possa chamar a API diretamente." Uma variável comum não é um segredo, e o sentinela existe para que o valor nunca entre na VM. A store e o vínculo são o caminho suportado.
- "O proxy toca apenas no cabeçalho Authorization, então um valor em outro cabeçalho está seguro." O receptor mostra o valor em X-Demo também. Um segredo customizado é substituído onde quer que o placeholder apareça em uma requisição para um host vinculado, então vincule a hosts exatos.

## Generalize

Um segredo exibido por um processo dentro de uma fronteira só é um segredo se os mesmos bytes funcionarem fora da fronteira. Antes de declarar um vazamento, descubra onde o valor é armazenado, compare os bytes impressos com o placeholder armazenado e envie os bytes impressos para um receptor sob seu controle a partir de um destino pretendido e de um não pretendido. Depois anote o que o teste provou e o que não provou, com os nomes dos arquivos.

## Taught in

A [página de segredos](../../../manuals/docker-sandboxes-101/sections/3-5-sbx-secret-set-import-and-set-custom.md) do manual registra o placeholder, a troca e o receptor, [a página de proxy](../../../manuals/docker-sandboxes-101/sections/3-4-sbx-policy-log-and-the-proxy.md) explica os dois caminhos de proxy, e [a tabela de afirmações](../../../manuals/docker-sandboxes-101/sections/7-4-kit-tck-diagnose-and-the-claims-this-manual-checked.md) diz qual afirmação esses arquivos confirmam.
