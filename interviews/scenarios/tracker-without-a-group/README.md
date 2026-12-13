---
id: tracker-without-a-group
title: Uma flag de tracker que parou a execução no início
card: scenarios
kind: incident
level: 1
roles: [inference-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [screen, debugging]
tags: [rl, tracking, dashboard, secrets, miles]
minutes: 15
lessons: []
manuals: [miles-101#s-read-the-run]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-0.6B
  hardware: uma GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/tracker-eval-checks.txt
  - manuals/miles-101/sections/5-1-read-the-run.md
---

## Situation

Um time leu suas primeiras execuções pelo log com `grep`. Para a primeira execução longa eles querem um dashboard, então adicionam `--use-wandb --wandb-mode offline --wandb-project miles-lab` aos argumentos extras da execução. A execução para no início com um `TypeError` sobre `NoneType` e `str`. Nenhuma linha de passo foi escrita.

Um colega culpa a imagem e quer remover o tracker de vez. Outro quer colar a chave de API do time nos argumentos extras para forçar uma execução online, porque "o modo offline foi o que quebrou".

## Evidence

- [a execução com o tracker ligado e sem nome de grupo](evidence/the-crash.txt)
- [a mesma execução com um nome de grupo](evidence/with-the-group.txt)
- [a mesma execução com o outro tracker](evidence/tensorboard.txt)
- [as flags de tracker que o manual usa e a regra sobre o grupo](evidence/the-command-and-the-rule.txt)
- [onde vai a chave para uma execução online](evidence/the-key-rule.txt)
- [as flags para o outro tracker](evidence/tensorboard-command.txt)

## Questions

1. Que tipo de bug produz esse `TypeError`, e o que ele diz sobre a GPU, a engine e a imagem?
2. Qual flag faltava, e quais dois sinais no log mostram que o tracker passou a funcionar?
3. O colega quer colar a chave de API nos argumentos da execução. Nomeie dois lugares onde essa chave apareceria.
4. Qual tracker não precisa de conta nem de rede, e do que ele precisa em vez disso?
5. O time agora tem um dashboard. O que eles mantêm também, e por quê?

## Walkthrough

1. **Leia o erro.** `TypeError: unsupported operand type(s) for +: 'NoneType' and 'str'` é o Python somando uma string a um valor que é `None`. Uma configuração que ninguém informou está sendo concatenada em um nome. Nada nessa linha diz respeito à GPU, à engine ou aos pesos. A execução nunca chegou ao primeiro passo, então a configuração do tracker é o único código que rodou.
2. **Leia a execução que funcionou.** A mesma receita com `--wandb-group plain` registrou `step 0` e `step 1`. O log imprimiu `W&B offline mode enabled. Data will be saved locally.`, e a pasta do tracker guarda pastas `offline-run-` ao lado de seus logs de debug. O manual nomeia a regra: mantenha `--wandb-group`, porque sem ela uma execução termina na inicialização exatamente com esse erro.
3. **Leia o outro tracker.** A mesma receita com `-e TENSORBOARD_DIR=/root/lab/runs/plain/tb` e `--use-tensorboard` registrou `Saving tensorboard log to /root/lab/runs/plain/tb.` e escreveu dois arquivos de eventos. Esse tracker precisa de uma pasta e uma flag, sem exigir cadastro nem conexão externa, e você o lê no host com `tensorboard --logdir`.
4. **Leia a regra da chave.** Para uma execução online, deixe de fora `--wandb-mode offline`. Mantenha a chave fora da linha de comando, porque comandos vão para o histórico do shell e para a lista de processos, e o launcher imprime o comando completo no log. Coloque `WANDB_API_KEY=<your key>` em um arquivo com modo 600 e passe-o com `--env-file`. Os argumentos extras são o único lugar onde a chave nunca deve ir.

## Resolution

O crash veio de uma flag ausente, `--wandb-group`. Adicione-a, mantenha o modo offline até que conta e rede sejam desejadas, e verifique os dois sinais: a linha `W&B offline mode enabled` e a pasta `offline-run-`. A execução então alcança `step 0` e `step 1` como a verificação fez. Para um time sem conta de tracker, use TensorBoard com uma pasta e uma flag, e abra a pasta no host.

Mantenha o log de qualquer jeito. O manual leu cada número dele a partir do log, e o log é onde fica a primeira exceção de uma execução quebrada.

## Wrong turns

- "A imagem está quebrada, remova o tracker." A mesma imagem rodou a mesma receita até `step 1` com uma flag a mais. O erro nomeia um valor ausente, não uma biblioteca ausente.
- "Cole a chave de API nos argumentos extras para forçar o modo online." O modo offline não foi a causa, e o launcher imprime o comando completo no log, então a chave ficaria no log, no histórico do shell e na lista de processos.
- "Um dashboard substitui o log." O dashboard mostra as métricas. O log guarda as linhas de inicialização, as linhas da engine e a primeira exceção quando uma execução quebra.

## Generalize

Um erro de tipo em um `None` na inicialização é uma configuração ausente, e a verificação mais rápida é o comando documentado ao lado do seu. Segredos vão em um arquivo que só você consegue ler e chegam ao processo pelo ambiente, nunca por argumentos que um launcher ecoa. Um dashboard adiciona uma visualização, e o log continua sendo o registro.

## Taught in

O manual do Miles traz os comandos de tracker, a regra do grupo e a regra da chave na [página de leitura da execução](../../../manuals/miles-101/sections/5-1-read-the-run.md).
