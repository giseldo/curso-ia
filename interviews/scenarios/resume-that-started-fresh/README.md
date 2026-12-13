---
id: resume-that-started-fresh
title: Uma retomada que começou do passo 0 em silêncio
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [rl, checkpoints, resume, runbook, miles]
minutes: 20
lessons: []
manuals: [miles-101#s-survive-failures]
practice: []
cheatsheet: []
related: [scenarios/dead-engine-and-watchdog]
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-0.6B
  hardware: uma GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/resume-check.txt
  - manuals/miles-101/capture/gpu/out-gb10/live-check-summary.txt
  - manuals/miles-101/sections/6-3-survive-failures.md
---

## Situation

Uma execução longa de GRPO salva um checkpoint a cada 20 passos em uma pasta do host montada no contêiner. Uma noite a execução morre. A pessoa de plantão inicia o mesmo comando de novo imediatamente. Por segurança, ela aponta `--load` para a pasta `iter_` mais recente dentro da pasta de checkpoints, e mantém o mesmo redirecionamento `> runs/plain.log`, porque o dashboard lê esse arquivo.

Pela manhã, a curva de recompensa da nova execução começa onde a primeira execução começou dias atrás. A primeira linha de passo no novo log marca `step 0`. O time se divide: um lado diz que os checkpoints estão corrompidos, o outro diz que o recurso de retomada não funciona nesse trainer. Ninguém sabe dizer por que a primeira execução morreu, porque o log antigo sumiu.

## Evidence

- [as duas execuções da verificação de reinício](evidence/check-setup.txt)
- [a primeira execução: sua linha de salvamento e seu silêncio sobre a pasta vazia](evidence/first-run-saved.txt)
- [a segunda execução: o que uma retomada real imprime](evidence/resume-lines.txt)
- [o que a pasta de checkpoints contém após ambas as execuções](evidence/folder.txt)
- [a regra do manual para a flag de carga e o arquivo de log](evidence/load-rule.txt)
- [as linhas que uma execução retomada precisa mostrar e o teste antes de uma execução longa](evidence/resume-checklist.txt)
- [os arquivos que o conversor de checkpoint escreveu](evidence/converter.txt)

## Questions

1. O novo log começa em `step 0`. Quais linhas precisam aparecer acima dele quando uma retomada funciona, e o que a ausência delas prova?
2. Quão alto o Miles reclama quando a pasta de onde ele carrega não tem checkpoint? O que isso significa para o runbook?
3. A flag nomeou a pasta `iter_` mais recente. Por que esse é o caminho errado, e qual arquivo o Miles lê para encontrar o último passo?
4. O reinício também destruiu algo de que o time agora sente falta. O quê, e como reiniciar para que sobreviva?
5. Escreva o teste que toda execução longa passa antes de começar, com os números de passo que você espera ver.
6. O time quer servir o modelo a partir de um passo salvo. Qual ferramenta faz isso, e do que ela precisa além do checkpoint?

## Walkthrough

1. **Leia o formato da verificação.** O manual rodou duas execuções curtas com as mesmas flags: `--save /ckpt/run-a --save-interval 20 --load /ckpt/run-a`. A primeira rodou 2 passos em uma pasta vazia. A segunda rodou 4 passos na pasta que a primeira deixou. Esse é o menor teste de retomada, e é o que o time deveria ter rodado antes da execução longa.
2. **Leia a primeira execução.** Ela escreveu `[FSDP] Saved checkpoint to /ckpt/run-a/iter_0000002`, porque o Miles sempre salva após o último passo. A contagem de linhas que mencionam um tracker ausente ou pasta ausente é 0. A pasta de carga estava vazia e o Miles não disse nada sobre isso. Esse silêncio é todo o incidente: uma execução que não encontra nada para carregar se parece exatamente com uma execução à qual nunca foi pedido para carregar.
3. **Leia a segunda execução.** Ela imprimiu três linhas `Loaded`, para o modelo, o otimizador e o scheduler de LR, cada uma com a pasta do passo. O primeiro registro de passo é `step 2`, não `step 0`, e ela salvou `iter_0000004` ao final. Essas três linhas e esse primeiro número de passo são a prova de uma retomada. O log do time não tem nenhuma delas, então a nova execução começou do zero.
4. **Leia a pasta.** Ela guarda `iter_0000002`, `iter_0000004`, uma pasta `rollout` e um arquivo, `latest_checkpointed_iteration.txt`. Esse arquivo é o tracker. Ele fica na pasta pai, não dentro de uma pasta `iter_`.
5. **Aplique a regra para a flag.** `--load` nomeia a pasta pai, nunca uma pasta `iter_` dentro dela, porque o Miles lê o arquivo tracker ali para descobrir qual passo foi salvo por último. A pessoa apontou a flag para uma pasta sem tracker, então o Miles não teve passo para retomar, o que é o mesmo caso de uma pasta vazia, e o teste do manual mostra que esse caso não imprime nada.
6. **Aplique a regra para o log.** O manual pede um novo arquivo de log em um reinício, como `> runs/plain-resume.log`, porque o redirecionamento esvazia o log antigo e o log antigo é onde está a causa da falha. O time perdeu a causa da queda da noite com a mesma digitação que perdeu a retomada.
7. **Leia a saída do conversor.** O trainer FSDP escreve checkpoints distribuídos que outras ferramentas não conseguem carregar. O conversor transformou o checkpoint do passo 2 em uma pasta de modelo com os pesos, a configuração e os arquivos do tokenizer, recebendo a pasta do modelo base para a configuração e o tokenizer.

## Resolution

Os checkpoints estavam intactos. A retomada não aconteceu porque `--load` apontava para uma pasta `iter_`, que não tem arquivo tracker, e o Miles começa do zero sem mensagem quando não encontra passo para carregar. Aponte `--load` para a pasta pai, `/ckpt/run-a`, inicie novamente com um novo arquivo de log e leia as três linhas `Loaded` e o primeiro número de passo antes de sair. A execução então continua do último passo salvo, como a execução de verificação fez a partir de `step 2`.

Torne a verificação parte do runbook. Antes de uma execução longa, rode o comando com `MILES_NUM_ROLLOUT=2`, depois novamente com `MILES_NUM_ROLLOUT=4`, e exija `step 2` como primeiro registro de passo da segunda execução. Escolha `--save-interval` pelo tempo de passo, para que uma queda custe menos do que você aceita: com um passo de cinco minutos, um intervalo de 12 perde no máximo uma hora. Para servir um passo salvo, execute o conversor dentro do contêiner com a pasta do passo, uma pasta de saída e a pasta do modelo base.

## Wrong turns

- "Os checkpoints estão corrompidos." A pasta guarda as pastas de passo e o arquivo tracker, e a segunda execução do manual carregou o modelo, o otimizador e o scheduler de LR a partir do mesmo tipo de pasta. Nada no novo log diz que uma carga falhou, porque nenhuma carga foi tentada.
- "O recurso de retomada não funciona no trainer FSDP." A execução de verificação retomou em `step 2` no trainer FSDP e salvou `iter_0000004`. O recurso precisa da pasta pai, e recebeu uma pasta de passo.
- "Aponte a flag para a pasta de passo para ter certeza de que carrega o passo certo." O arquivo tracker na pasta pai nomeia o último passo. Uma pasta de passo não tem tracker, então a flag não carrega nada.
- "Mantenha o mesmo arquivo de log para o dashboard não quebrar." O redirecionamento esvazia o log antigo e destrói o único registro da queda. Use um arquivo novo para cada reinício e aponte o dashboard para uma pasta.

## Generalize

Um recurso que falha em silêncio precisa ser verificado pelo seu sinal positivo, nunca pela ausência de erro. Para toda retomada, toda carga de cache e toda restauração de estado, conheça as linhas de log que provam que ela aconteceu e o primeiro valor que precisa diferir de uma partida a frio, e teste todo o caminho de reinício em uma execução curta antes de confiar nele. Nunca deixe um reinício sobrescrever a evidência da falha que o causou.

## Taught in

O manual do Miles traz as flags de checkpoint, as linhas de retomada, o teste de dois passos e o conversor na [página de falhas](../../../manuals/miles-101/sections/6-3-survive-failures.md).
