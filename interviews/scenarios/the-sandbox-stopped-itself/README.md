---
id: the-sandbox-stopped-itself
title: O sandbox parou sozinho
card: scenarios
kind: incident
level: 1
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, debugging]
tags: [sandbox, lifecycle, auto-stop, daemon-log]
minutes: 15
lessons: []
manuals: [docker-sandboxes-101#s-sbx-run-create-stop-and-rm, docker-sandboxes-101#s-kit-tck-diagnose-and-the-claims-this-manual-checked]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: sbx v0.47.0
  model: none; shell commands inside the sandbox
  hardware: um Mac com o runtime de microVM
source:
  - manuals/docker-sandboxes-101/capture/out/04-auto-stop.txt
  - manuals/docker-sandboxes-101/capture/out/04-prune.txt
  - manuals/docker-sandboxes-101/sections/2-1-sbx-run-create-stop-and-rm.md
  - manuals/docker-sandboxes-101/sections/7-4-kit-tck-diagnose-and-the-claims-this-manual-checked.md
---

## Situation

Uma pessoa desenvolvedora abre um sandbox de shell em um repositório, inicia uma instalação longa de dependências e fecha o terminal para ir a uma reunião. Uma hora depois `sbx ls` mostra o sandbox com o status `stopped`. A instalação não terminou, e nenhum erro foi impresso em lugar nenhum que a pessoa olhou. Ela conclui que o daemon caiu ou que alguém removeu o sandbox, e quer recriá-lo do zero.

Você tem as duas listagens, as linhas do log do daemon para esse sandbox e a saída de uma parada explícita e de um prune de outro dia.

## Evidence

- [sbx ls antes e depois de a última sessão fechar](evidence/running-then-stopped.txt)
- [as duas linhas de parada automática do log do daemon para m101-demo](evidence/the-daemon-log.txt)
- [uma parada explícita, um prune e a lista depois dele](evidence/stop-prune-and-the-empty-list.txt)

## Questions

1. O sandbox caiu, foi removido ou parou? Qual listagem resolve isso?
2. O que as duas linhas do log do daemon dizem que aconteceu, e em qual nível?
3. O que sobrevive a uma parada, e o que não sobrevive?
4. Como você volta para esse sandbox, e o que o prune teria feito?
5. Como você mantém um job rodando depois de desconectar?

## Walkthrough

1. **Leia o status.** A primeira listagem mostra `running` e a segunda `stopped`. Um sandbox removido não aparece listado. Um daemon que caiu não conseguiria responder `sbx ls`. O sandbox parou.
2. **Leia o log do daemon.** Ambas as linhas são `INFO`, não erros. A primeira diz que o período de carência de auto-stop expirou e o runtime está parando. A segunda diz que o runtime foi parado automaticamente após a última sessão desconectar. O gatilho foi o terminal fechado: era a última sessão. Cada linha carrega a versão do daemon, então você sabe qual release fez isso.
3. **Saiba o que sobrevive ao desligamento.** A parada explícita imprime `state preserved` e o comando de reinício. O manual lista o que persiste entre uma parada e um reinício: pacotes instalados, imagens Docker, alterações de configuração, histórico de comandos e arquivos do workspace que não estejam em uma montagem. Um processo em execução não está nessa lista, então a instalação morreu com a microVM.
4. **Volte do jeito certo.** `sbx run --name m101-demo` reconecta e inicia o sandbox parado. `sbx prune` o teria apagado: na captura ele removeu ambos os sandboxes parados e deixou uma lista vazia, e `rm` e `prune` também apagam os segredos vinculados ao sandbox.
5. **Mantenha rodando de propósito.** `sbx run -d` contra um sandbox existente o mantém rodando após as sessões desconectarem, até você parar ou remover. Um kit pode declarar a capacidade `long-running@1` para o mesmo efeito. A tabela do manual marca o auto-stop como observado e não documentado, então não espere nenhuma página avisar você.

## Resolution

O daemon parou o sandbox de propósito após a última sessão fechar e um período de carência passar, e seu log diz isso no nível INFO. Nada caiu e nada foi removido. A pessoa reconecta com `sbx run --name`, encontra os pacotes que tinham terminado de instalar ainda lá e inicia a instalação novamente. Para o próximo job longo, ela inicia o sandbox em modo detached, para que nenhuma sessão seja a última. O prune fica fora do runbook até que se queira eliminar um sandbox.

## Wrong turns

- "Rode sbx prune para limpar, depois crie o sandbox de novo." Prune remove todo sandbox parado, com seu estado e seus segredos. O sandbox que você quer de volta é exatamente um parado.
- "O daemon caiu." Ele escreveu duas linhas INFO e respondeu à listagem. Uma queda não teria deixado uma segunda listagem.
- "Crie um novo sandbox com o mesmo nome." O nome pertence ao parado, e um novo sandbox perderia o estado instalado. Reconecte em vez disso.

## Generalize

Quando algo que você iniciou some, pergunte se parou, falhou ou foi apagado, e leia o log do componente que controla o ciclo de vida dele antes de reconstruir qualquer coisa. Uma plataforma que para trabalho ocioso por conta própria fará isso de novo. Encontre a flag ou a capacidade que marca o trabalho como de longa duração e use-a de propósito.

## Taught in

A [página de ciclo de vida](../../../manuals/docker-sandboxes-101/sections/2-1-sbx-run-create-stop-and-rm.md) registra o auto-stop e o que uma parada preserva, e [a tabela de afirmações](../../../manuals/docker-sandboxes-101/sections/7-4-kit-tck-diagnose-and-the-claims-this-manual-checked.md) traz o comportamento observado pelo veredito, sem página do fornecedor por trás dele.
