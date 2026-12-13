---
id: reward-module-not-found-run-hangs
title: Erro de import de recompensa e execução travada
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging]
tags: [rl, custom-reward, pythonpath, watchdog, run-queue, miles]
minutes: 20
lessons: []
manuals: [miles-101#s-write-a-custom-reward, miles-101#s-troubleshoot-by-symptom, miles-101#s-add-a-watchdog, miles-101#s-read-your-first-ten-steps]
practice: []
cheatsheet: []
related: [scenarios/dead-engine-and-watchdog]
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-0.6B
  hardware: uma GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/custom-rm-noenv-hang.txt
  - manuals/miles-101/capture/gpu/watchdog.sh
  - manuals/miles-101/sections/3-5-write-a-custom-reward.md
  - manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md
  - manuals/miles-101/sections/1-2-add-a-watchdog.md
---

## Situation

Um time adiciona sua própria função de recompensa a uma execução de GRPO. A função mora em um arquivo na pasta lab no host, e a execução a nomeia com `--custom-rm-path my_rewards.custom_rm`. Uma fila de execuções inicia o job à noite. Pela manhã a fila mostra que o job atingiu seu limite de tempo e voltou com código 124, e que concluiu zero passos. O contêiner ficou de pé por cerca de duas horas.

O host também executa o watchdog de um incidente anterior, o script que para uma execução cuja engine de rollout morreu. Ele não disparou. Um colega lê isso como prova de que a engine estava saudável, culpa uma GPU lenta e propõe dobrar o limite de tempo e iniciar o job novamente.

## Evidence

- [o que a fila de execuções registrou para esta execução](evidence/queue-record.txt)
- [a primeira e a última linha com timestamp e o tamanho do log](evidence/log-span-and-size.txt)
- [cada minuto do log que conteve uma linha 503](evidence/errors-by-minute.txt)
- [a exceção do executor de rollout](evidence/the-exception.txt)
- [o resumo que o kit de captura escreveu para esta execução](evidence/kit-summary.txt)
- [a regra de contagem do watchdog](evidence/watchdog-rule.txt)

## Questions

1. O código de saída é 124 e a contagem de passos é zero. O que esse par diz antes de você abrir o log?
2. O log contém 183,248 linhas. Isso é um travamento, um crash ou outra coisa? Onde no log você lê primeiro?
3. Conte as linhas 503 por minuto e aplique a regra do watchdog manualmente. O watchdog errou em não parar essa execução?
4. Leia a exceção. Qual processo a lançou, e por que uma variável de ambiente ausente atinge esse processo?
5. O Miles continuou rodando após o erro. Qual segunda guarda teria pego essa execução, e o que ela observa?
6. O que você executa antes da próxima tentativa, e qual linha do log prova que a correção funcionou?

## Walkthrough

1. **Leia o registro da fila.** A fila iniciou o job às 00:19:01 e registrou RC 124 às 02:17:10 com `steps=0`. Código 124 é o que a fila grava quando seu próprio limite de tempo encerra um job. Portanto a execução não terminou sozinha, e não concluiu um passo em duas horas. Mais tempo não teria mudado a contagem.
2. **Leia o intervalo e o tamanho.** A primeira linha com timestamp é às 00:19:02 e a última às 02:17:06, e o arquivo tem 183,248 linhas. Uma execução que escreve um log desse tamanho por duas horas não está parada. Ela está ocupada com algo que não é treino. O motivo está perto do início, não no fim.
3. **Faça a aritmética do watchdog você mesmo.** O log tem 44 linhas de `503 Service Unavailable`, 40 delas no minuto 00:24 e 4 no minuto 00:25. O watchdog lê os últimos 60 s a cada 30 s e adiciona um strike apenas se a contagem passar de 100. Ele precisa de 10 strikes seguidos. Essa execução nunca lhe deu um único strike. O watchdog estava certo. A engine de rollout não morreu, e um pico curto assim pode vir de uma engine saudável.
4. **Leia a exceção.** Às 00:21:09 o executor de rollout registrou que uma tarefa de rollout lançou `ModuleNotFoundError: No module named 'my_rewards'`. A pontuação das respostas roda nos workers Ray, e foi ali que o import falhou. Após essa linha nenhuma linha `rollout 0` aparece, porque nenhuma resposta pode ser pontuada. O pico de 503 três minutos depois é ruído perto dessa linha.
5. **Encontre o que faltou passar.** O resumo do kit diz: a execução passou `--custom-rm-path my_rewards.custom_rm` e não `-e PYTHONPATH=/root/lab`. O contêiner enxerga a pasta lab como `/root/lab`, mas o Python não procura nessa pasta a menos que a variável a nomeie. O launcher repassa a variável para os workers Ray, então essa única configuração corrige o import no processo que precisa dela.
6. **Veja por que nada parou a execução.** O manual registra o mesmo teste: após esse erro o job ficou no ar por duas horas sem passo de rollout, e o watchdog não o parou porque a engine escreveu apenas 44 linhas de erro. O watchdog vigia um formato de falha, uma engine morta. Uma execução que não consegue pontuar suas respostas tem outro formato, quase nenhum erro e nenhum progresso.

## Resolution

A execução falhou no primeiro rollout porque o módulo de recompensa não estava no caminho Python dos workers Ray. Pare o contêiner, adicione `-e PYTHONPATH=/root/lab` ao lado de `MILES_EXTRA_ARGS` e inicie novamente. Antes disso, teste o import no contêiner com o comando de uma linha do manual, que pontua uma resposta e deve imprimir `1.0`, e rode a função em dez respostas pontuadas manualmente, incluindo uma resposta vazia e uma cortada no limite de comprimento.

A linha que prova a correção é a primeira linha `rollout 0`, que mostra um `rollout/raw_reward` calculado pela sua função. Depois dê duas regras à fila. Trate uma saída por limite de tempo com `steps=0` como falha, não como execução lenta. Pare uma execução que não mostre nenhuma linha `rollout 0` em dez minutos após o início, que é o sinal do manual de que a engine ou o trainer não iniciou.

## Wrong turns

- "O watchdog deixou passar uma engine morta, então baixe o limite dele." A execução escreveu 44 linhas de erro em duas horas, todas dentro de dois minutos. Uma execução saudável com 16 respostas por prompt escreveu 2,209 em um minuto. Um limite baixo o bastante para pegar 44 dispara em todo pico saudável, e ainda deixa passar essa execução, que ficou silenciosa pelo resto das duas horas.
- "Dobre o limite de tempo e inicie de novo." O log cresceu para 183,248 linhas sem passo concluído. Mais tempo compra mais linhas e a mesma contagem.
- "Reconstrua a imagem com o arquivo de recompensa dentro." Isso funciona até a próxima alteração na recompensa. O launcher já repassa `PYTHONPATH` aos workers Ray, então uma variável no comando de execução é a correção.
- "Escreva a recompensa como uma função simples para simplificar o import." O import falhou no nome do módulo, antes de qualquer função rodar. Uma função simples falha depois e de outra forma, porque o Miles faz await no resultado.

## Generalize

Um job que não consegue iniciar seu trabalho e não para é a falha mais cara, porque gasta todo o seu limite de tempo e não dá sinal. Toda guarda vigia um formato de falha. A guarda de engine morta conta erros, e um erro de import quase não produz erros. Adicione uma guarda de progresso, como um primeiro passo até um prazo, leia o código de saída da fila como dado e leia um log a partir do início, onde está a primeira exceção.

## Taught in

O manual do Miles traz as duas configurações para uma recompensa customizada e registra esse travamento na [página de recompensa customizada](../../../manuals/miles-101/sections/3-5-write-a-custom-reward.md), lista o sintoma na [página de troubleshooting](../../../manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md), constrói a regra de contagem de erros na [página do watchdog](../../../manuals/miles-101/sections/1-2-add-a-watchdog.md) e nomeia a regra de dez minutos para um primeiro passo ausente na [página dos primeiros dez passos](../../../manuals/miles-101/sections/1-3-read-your-first-ten-steps.md).
