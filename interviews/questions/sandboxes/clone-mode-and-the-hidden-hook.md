---
id: clone-mode-and-the-hidden-hook
title: Um diff limpo e um novo hook pre-commit
card: sandboxes
kind: debug
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [sandbox, workspace, clone-mode, git, supply-chain]
minutes: 8
lessons: []
manuals: [docker-sandboxes-101#s-clone-and-run-sandbox-source]
practice: []
cheatsheet: [docker-sandboxes, coding-agents]
related: [sandboxes/hypervisor-is-the-boundary]
updated: 2026-11-03
---

Você deixou um agente trabalhando em um repositório durante a noite em um sandbox com a montagem de workspace padrão. Pela manhã, `git diff` está limpo e um novo arquivo está em `.git/hooks/pre-commit`. Explique como o agente gravou um arquivo que nenhum diff mostra, qual modo de workspace impede isso e como os commits do agente ainda chegam até você nesse modo.

## Short answer

A montagem padrão é o caminho do host montado com leitura e escrita dentro da VM no mesmo caminho absoluto, então o agente pode editar qualquer coisa na árvore, incluindo hooks do Git, configuração de CI, scripts de `package.json` e configurações do agente, e um hook em `.git/hooks` nunca aparece em `git diff`. `--clone` na criação executa o agente em um clone privado enquanto o repositório do host entra na VM somente leitura em `/run/sandbox/source`, então um push de volta é recusado. Os commits voltam para casa por um daemon git na VM que `sbx` publica em uma porta de loopback e registra como o remoto `sandbox-<name>` no repositório do host, então você faz fetch desse remoto antes de remover o sandbox.

## Full answer

### Três modos de workspace

| Modo | O que o agente vê | O que ele pode alterar no host |
|---|---|---|
| montagem direta | o diretório do host no mesmo caminho, `virtiofs`, leitura e escrita | tudo na árvore, hooks incluídos |
| sem montagem | o diretório de trabalho do template, `/home/agent/workspace` | nada |
| `--clone` | um clone privado no mesmo caminho em seu próprio volume ext4, `origin` em `/run/sandbox/source` | nada; a montagem de origem é somente leitura |

Caminhos extras seguem o primeiro, e `:ro` torna um caminho somente leitura, mesmo um único arquivo. `sbx run` sem caminho monta o diretório atual, que é a armadilha da pergunta.

### O que a execução gravada com clone mostrou

Lá dentro, `touch /run/sandbox/source/x` falhou com `Read-only file system`, e um `git push` para `origin` terminou com `remote unpack failed`. O daemon git escuta na 9418 lá dentro, e a CLI grava dois refspecs de fetch no `.git/config` do host, então um fetch atualiza `refs/remotes/sandbox-<name>/<branch>` e `refs/sandboxes/<name>/<branch>`. `sbx rm` remove o remoto e o daemon e imprime o comando de recuperação, e a cópia `refs/sandboxes` do fetch anterior sobreviveu à remoção. `sbx stop` para o daemon, e uma reinicialização atribui uma nova porta e reescreve a URL do remoto.

### O que o modo clone não faz

Ele bloqueia escritas, não leituras. Um `.env` não rastreado sob o repositório é legível dentro do clone, então mantenha segredos fora de um repositório que você clona para um sandbox. A flag substituiu `--branch` na v0.31.0 e não faz nada ao reconectar, então a decisão é tomada no `sbx create`.

## Follow-ups

- **Level 2:** Você pode alternar um sandbox existente para o modo clone? Expected: não; o modo é fixado na criação e a flag não faz nada ao reconectar, então remova e recrie.
- **Level 3:** O agente fez commit na `main` lá dentro. Onde está esse commit no host depois de um fetch? Expected: em `refs/remotes/sandbox-<name>/main` e `refs/sandboxes/<name>/main`, não na própria `main` do host.
- **Level 3:** Você fez fetch uma vez e depois removeu o sandbox. O que você consegue recuperar? Expected: os commits buscados; `refs/sandboxes/<name>/<branch>` sobrevive e `git branch <local> refs/sandboxes/<name>/<branch>` o recupera. Commits feitos depois do último fetch vão embora com o clone, então faça fetch antes de `sbx rm`.
- **Level 4:** Qual risco o modo clone deixa aberto e como você o fecha? Expected: leitura; arquivos não rastreados como `.env` ficam visíveis pela montagem somente leitura, então mantenha-os fora do repositório ou monte um caminho mais estreito.

## Wrong answers

- "`git status` teria mostrado o hook." Arquivos sob `.git/` não fazem parte da árvore de trabalho; nem `status` nem `diff` os listam.
- "Monte o repositório como `:ro` e deixe o agente fazer commit." Uma montagem somente leitura bloqueia os commits do próprio agente também; o modo clone dá a ele um clone gravável e mantém o host somente leitura.
- "Use `--branch` para o agente trabalhar em uma branch." Essa flag foi removida e agora falha com uma dica para usar `--clone`.

## Taught in

A [seção do modo clone](../../../manuals/docker-sandboxes-101/sections/3-2-clone-and-run-sandbox-source.md) registra o push recusado, os dois refspecs e as referências sobreviventes.
