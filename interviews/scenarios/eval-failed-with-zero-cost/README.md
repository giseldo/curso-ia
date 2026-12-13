---
id: eval-failed-with-zero-cost
title: Duas de duas evals falharam, e nenhuma rodou
card: scenarios
kind: incident
level: 3
roles: [ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [debugging, design-review]
tags: [agents, evals, judge-model, containers, model-runner]
minutes: 25
lessons: []
manuals: [docker-sandboxes-101#s-session-db-sessions-diff-and-eval, docker-sandboxes-101#s-dmr-compose-models-and-the-mcp-gateway-service]
practice: []
cheatsheet: []
related: [scenarios/first-divergence-at-turn-zero]
updated: 2026-11-03
system:
  version: docker-agent v1.149.0 e sbx v0.47.0
  model: ai/qwen3:4b pelo model runner local, como sujeito e como juiz
  hardware: um Mac, sem GPU
source:
  - manuals/docker-sandboxes-101/capture/out/22-eval.txt
  - manuals/docker-sandboxes-101/capture/out/22-eval-run.json
  - manuals/docker-sandboxes-101/capture/out/22-eval-gateway.txt
  - manuals/docker-sandboxes-101/capture/out/22-eval-container-env.txt
  - manuals/docker-sandboxes-101/capture/out/22-eval-run-container-env.json
  - manuals/docker-sandboxes-101/capture/fixtures/evals/list-files.json
  - manuals/docker-sandboxes-101/sections/5-6-session-db-sessions-diff-and-eval.md
  - manuals/docker-sandboxes-101/sections/6-5-dmr-compose-models-and-the-mcp-gateway-service.md
---

## Situation

Um job noturno pontua o agente de arquivos contra duas sessões de eval salvas, com um modelo local como juiz. Na noite passada, o job imprimiu `Errors: 2/2 evaluations failed` e custo total zero, e bloqueou um pull request. O autor do pull request foi informado de que o agente regrediu. O autor respondeu que a mudança foi uma única palavra na instrução e pediu as sessões, e não havia nenhuma.

O engenheiro de plantão tentou de novo com a flag de gateway de modelos no comando, apontada para o endereço que contêineres usam para o model runner. Essa tentativa saiu com 1 antes de rodar qualquer coisa, com um HTTP 403 na última linha. Uma terceira tentativa, com o mesmo endereço definido no ambiente dos contêineres de eval, rodou ambas as evals. Você revisa as três execuções e as duas pontuações que saíram da terceira.

## Evidence

- [a execução de eval que bloqueou o pull request](evidence/the-first-run.txt)
- [o bloco de resumo da primeira execução](evidence/the-first-run-summary.txt)
- [a segunda tentativa, com o gateway de modelos no comando](evidence/the-gateway-flag.txt)
- [a terceira tentativa, com o gateway passado para os contêineres](evidence/the-container-variable.txt)
- [as chamadas de ferramenta esperadas da eval list-files](evidence/the-expected-tool-calls.txt)
- [a segunda chamada de ferramenta que o agente fez na eval list-files](evidence/the-extra-call.txt)
- [a URL base do model runner para cada chamador](evidence/five-base-urls.txt)

## Questions

1. A primeira execução diz que duas avaliações falharam. O que na saída dela informa se alguma avaliação chegou a rodar?
2. Por que a segunda tentativa parou antes da primeira eval, e o que o 403 nomeia?
3. A terceira tentativa transformou uma flag em variável de ambiente. Quem lê a variável, e quem não lê?
4. Qual número na terceira execução é um achado sobre o agente, e o que o agente fez para obtê-lo?
5. Reescreva o gate para que uma eval que não rodou não possa bloquear um pull request como regressão.

## Walkthrough

1. **Leia a linha abaixo de cada veredito.** Ambas as evals trazem o mesmo motivo: o contêiner do agente falhou com status de saída 1, e seu stderr diz que não conseguiu obter modelos porque o executável `docker` não foi encontrado no path. O agente dentro da imagem de eval procura o model runner pela linha de comando do docker, e a imagem de release fixada não tem linha de comando do docker. O agente nunca respondeu a um prompt. Nada foi pontuado.
2. **Leia o bloco de resumo.** `failed_evals` é 2, e todas as outras contagens são 0: `total_cost`, `sizes_total`, `tools_count`, `relevance_total`. `sessions` é null. Um veredito de falha com totais zerados e nenhuma sessão é uma eval que nunca começou, não um agente que foi mal.
3. **Leia a tentativa com gateway.** A flag moveu o endereço do modelo para todo o comando. O juiz é validado primeiro, e o juiz roda no host, não em um contêiner. O host não consegue alcançar o nome exclusivo de contêiner, então a checagem do juiz falhou com HTTP 403, e o comando saiu com 1 antes de construir um contêiner. O 403 nomeia a requisição do juiz, não a do agente.
4. **Leia a tentativa com variável de contêiner.** `-e DOCKER_AGENT_MODELS_GATEWAY=...` define a variável apenas dentro dos contêineres de eval. O juiz manteve seu endereço de host. Ambas as evals rodaram. Tamanhos passaram 2 de 2, relevância passou 2 de 2, e chamadas de ferramenta tiveram média de F1 de 83.3 por cento. Uma eval ainda falhou, em `tool calls score 0.67`.
5. **Leia as chamadas esperadas e a chamada extra.** A eval list-files espera um turno de assistente com uma chamada `list_directory`. O agente fez essa chamada e depois uma segunda chamada para `shell` com `wc -l README.md`. Uma chamada esperada, duas chamadas reais, F1 de 0.67. Esse é o único número nas três execuções que diz algo sobre o agente: ele deu um passo a mais que a sessão salva.
6. **Leia a tabela de URLs base.** Um único model runner, e uma URL base diferente para cada chamador: um processo no host usa `localhost:12434`, um contêiner usa `model-runner.docker.internal`, e um agente em sandbox passa pelo proxy do sandbox. O juiz e o sujeito rodaram em lugares diferentes, então precisaram de dois endereços.

## Resolution

O pull request bloqueado foi uma falha de infraestrutura. Os contêineres de eval não tinham como encontrar o model runner, e a primeira execução não pontuou nada. A correção é o terceiro comando: passe o gateway para os contêineres com `-e`, e deixe o juiz no host com seu próprio endereço. A prova está nessa execução: duas evals rodaram, tamanhos 2 de 2, relevância 2 de 2, chamadas de ferramenta com F1 de 83.3 por cento, com o custo ainda em zero porque um modelo local não tem preço. Em um runner local, o custo não distingue uma execução de uma não execução, então leia os totais e as sessões.

O gate muda de duas formas. Ele falha o job como quebrado quando a contagem de erros está acima de 0, e só reporta regressão a partir de evals que rodaram. E o 0.67 restante vira uma decisão para uma pessoa: o agente adicionou uma contagem de linhas com `shell` após a listagem do diretório. Se essa chamada extra for desejada, a sessão salva ganha uma segunda chamada esperada. Se não for, a instrução muda. De qualquer forma, a eval cumpriu seu papel, que é pegar uma chamada que a sessão salva não pediu.

## Wrong turns

- "O agente regrediu, reverta o pull request." Nenhuma eval rodou. Ambas as falhas são erros de contêiner, todo total no resumo é 0 e `sessions` é null.
- "Coloque a flag de gateway no comando para os contêineres encontrarem o runner." A flag também move o juiz, que roda no host e não alcança um nome exclusivo de contêiner. A execução falha com 403 antes de qualquer eval iniciar.
- "Reconstrua a imagem de eval com a linha de comando docker dentro." A imagem de release é fixada, e o que faltava aos contêineres era um endereço, não um binário. O comando de eval tem `-e` para entregar esse endereço.
- "Adicione a chamada `shell` à lista esperada e siga em frente." Primeiro decida se a chamada extra é desejada. A eval existe para pegar uma chamada que a sessão salva não pediu.

## Generalize

Um resultado de eval tem duas camadas: se a eval rodou e o que ela pontuou. Totais zerados e nenhuma sessão dizem que a primeira camada falhou, então leia o erro abaixo do veredito antes do veredito. Separe erros de falhas no gate. E lembre-se de que juiz e sujeito podem rodar em lugares diferentes, com endereços diferentes para o mesmo serviço.

## Taught in

[A seção de eval](../../../manuals/docker-sandboxes-101/sections/5-6-session-db-sessions-diff-and-eval.md#eval) registra as três tentativas, e [a seção do model runner](../../../manuals/docker-sandboxes-101/sections/6-5-dmr-compose-models-and-the-mcp-gateway-service.md#docker-model-runner-on-port-12434) mapeia a URL base de cada chamador.
