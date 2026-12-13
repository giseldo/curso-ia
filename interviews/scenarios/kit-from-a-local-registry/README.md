---
id: kit-from-a-local-registry
title: Um kit de um registro local, três recusas
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [sandbox, kits, oci, buildx, allowlist]
minutes: 20
lessons: []
manuals: [docker-sandboxes-101#s-syntax-docker-sandbox-kit-3-and-kit-yaml, docker-sandboxes-101#s-sbx-kit-pack-push-sign-and-verify, docker-sandboxes-101#s-ref-sources-and-the-conflicts-register]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: sbx v0.47.0
  model: nenhum; comandos de shell dentro do sandbox
  hardware: um Mac com o runtime microVM
source:
  - manuals/docker-sandboxes-101/capture/out/28-kit-inspect.txt
  - manuals/docker-sandboxes-101/capture/out/28-kit-inspect-source.txt
  - manuals/docker-sandboxes-101/capture/out/28-buildx.txt
  - manuals/docker-sandboxes-101/capture/out/28-buildx-docker-driver.txt
  - manuals/docker-sandboxes-101/capture/out/13-kit-v3-validate.txt
  - manuals/docker-sandboxes-101/capture/out/12-validate.txt
  - manuals/docker-sandboxes-101/sections/4-1-syntax-docker-sandbox-kit-3-and-kit-yaml.md
  - manuals/docker-sandboxes-101/sections/4-3-sbx-kit-pack-push-sign-and-verify.md
  - manuals/docker-sandboxes-101/sections/r-7-sources-and-the-conflicts-register.md
---

## Situation

Uma equipe de plataforma escreve seu primeiro kit v3, uma carga de shell com um host permitido, e faz push para o registro próprio da equipe. Na captura, um registro local em `localhost:15000` faz esse papel. Três comandos então falham em sequência. `sbx kit inspect` na referência enviada diz que o kit não pode ser instalado porque sua origem não está na allowlist. `sbx kit inspect` no diretório fonte tenta compilá-lo e para com um erro de exportador. `sbx kit validate` no mesmo diretório diz que o kit é um kit fonte v3 e o caminho de carregamento não tem construtor de kit. Um engenheiro conclui que kits v3 não funcionam nesta versão e propõe reescrever o kit como um mixin v2.

Você tem as três falhas, os logs de build de dois pushes feitos com dois construtores diferentes e a saída de validate para um mixin v2 da mesma árvore.

## Evidence

- [as duas configurações que o inspect recusado sugere e seu código de saída](evidence/the-refused-inspect.txt)
- [sbx kit inspect no diretório fonte v3](evidence/inspect-of-the-source-directory.txt)
- [o início do build com um construtor docker-container](evidence/the-driver-that-worked.txt)
- [os passos de exportação e push do build docker-container](evidence/what-the-container-driver-exported.txt)
- [o mesmo build com o driver padrão do daemon do host](evidence/what-the-default-driver-exported.txt)
- [sbx kit validate no kit fonte v3](evidence/validate-on-the-v3-directory.txt)
- [sbx kit validate no mixin v2](evidence/validate-on-the-v2-mixin.txt)

## Questions

1. Três falhas, uma conclusão. Agrupe as falhas pelo componente que produziu cada mensagem antes de ler os logs de build.
2. Quais comandos sbx kit aceitam um kit v3, e quais não aceitam?
3. Os dois builds usaram drivers diferentes. O que cada um exportou, e qual resultado é um kit?
4. O que a recusa da allowlist protege, e qual das duas configurações sugeridas você aplicaria?
5. Como o kit chega a um sandbox depois que as três causas são corrigidas, e o que o manual admite que não capturou?

## Walkthrough

1. **Separe as gerações.** `sbx kit validate` aprova o mixin v2 com `VALID` e recusa o diretório v3 como um kit fonte v3 sem construtor. A decisão do manual sobre o conflito C13 é que `validate`, `pack`, `push` e `pull` são ferramentas v1 e v2. Um kit v3 é uma imagem OCI, construída e enviada com ferramentas Docker. Logo a falha do validate não é um defeito: o comando nunca foi feito para esse kit.
2. **Leia os dois logs de build para o driver.** O build que funcionou rodou em um construtor `docker-container`. Seu passo de exportação gravou camadas, um manifesto, uma config, um manifesto de atestação e uma lista de manifestos, depois fez push do manifesto. O outro build rodou no driver `docker` do daemon do host; sua exportação gravou uma imagem, deu nome a ela e fez push com docker, sem lista de manifestos e sem atestação. O manual leu o registro depois: o driver padrão enviou um manifesto Docker schema 2 sem anotações, e uma imagem sem a anotação de descritor não é um kit para nenhum consumidor. O segundo push pareceu bem-sucedido e produziu algo que nenhum sandbox consegue usar.
3. **Leia a falha do inspect na origem sob essa luz.** `sbx kit inspect` no diretório tentou construir o kit com o daemon do host, e o exportador OCI não é suportado para o driver `docker`. A correção é a mesma do passo 2: um construtor `docker-container`, ou o containerd image store que o erro nomeia.
4. **Leia a regra de admissão.** A recusa da referência enviada vem de `kit.allowedSources`, cujo padrão é `docker.io/` desde a v0.34.0, como registra o conflito C40. O erro sugere dois valores. Adicione o prefixo do registro `localhost:15000/m101/` e não defina `*`: o próprio erro diz que permitir qualquer origem remota não é recomendado. A linha do descritor do build bom nomeia o frontend `3.0.0-m.8`, um marco, então a versão fixada do frontend também pertence ao chamado.
5. **Execute por referência.** Uma carga v3 é consumida por `sbx run` ou `sbx create` com a referência no lugar do nome do agente, e um sandbox não pode misturar kits v3 com kits v1 ou v2. O manual diz abertamente que nenhuma captura mostra o sbx rodando um kit v3, porque o kit de captura nunca altera `sbx settings`. Diga isso ao reportar.

## Resolution

Três causas, e nenhuma delas é uma versão quebrada. Os comandos de artefato `sbx kit` são ferramentas v1 e v2, então `validate` em um diretório v3 é o comando errado. O driver padrão de build `docker` não consegue exportar uma imagem OCI, então o push que ele fez não é um kit, e o inspect na origem falha pelo mesmo motivo; um construtor `docker-container` exportou a lista de manifestos com as anotações de descritor. O daemon admite kits apenas dos prefixos em `kit.allowedSources`, que é `docker.io/` por padrão, então o prefixo do registro da equipe precisa ser adicionado. Com o construtor alterado e o prefixo adicionado, o kit roda por referência. A reescrita para mixin v2 é retirada, e a equipe registra que sua própria execução do kit é a primeira medição, porque o manual não tem nenhuma.

## Wrong turns

- "Defina kit.allowedSources como * para todo registro funcionar." O erro nomeia essa opção e desaconselha seu uso. A allowlist é a única checagem entre uma referência digitada e um kit que configura um sandbox.
- "O push com o driver padrão deu certo, então a cópia no registro está boa." Ele enviou uma imagem sem anotação de descritor. Um consumidor enxerga uma imagem comum, não um kit.
- "Reescreva o kit como mixin v2 porque validate passa nele." A ferramenta v2 passou porque aquele kit era v2. O kit v3 precisa de Buildx, não de outro formato.
- "Crie o sandbox construtor de kit e rode validate de novo." Na captura o build na origem rodou no daemon do host, e o status do construtor ficou como não criado depois dele. O caminho validate ainda nomeia apenas artefatos v1 e v2.

## Generalize

Quando uma coisa nova falha de três maneiras, nomeie o componente por trás de cada mensagem antes de julgar a coisa. Uma checagem de formato, um exportador de build e uma lista de admissão são três sistemas, e cada um tem sua própria correção. Um push que retorna sucesso não é prova de que o artefato tem o formato de que seu consumidor precisa. Leia o manifesto de volta.

## Taught in

[A página do descritor](../../../manuals/docker-sandboxes-101/sections/4-1-syntax-docker-sandbox-kit-3-and-kit-yaml.md) registra os dois builds e a recusa da allowlist, [a página de comandos de kit](../../../manuals/docker-sandboxes-101/sections/4-3-sbx-kit-pack-push-sign-and-verify.md) traz as ferramentas v2 e as configurações de kit, e [o registro de conflitos](../../../manuals/docker-sandboxes-101/sections/r-7-sources-and-the-conflicts-register.md) decide sobre C13 e C40.
