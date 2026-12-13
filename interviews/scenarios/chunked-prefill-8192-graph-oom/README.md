---
id: chunked-prefill-8192-graph-oom
title: Um chunk de prefill maior que não iniciou
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [chunked-prefill, cuda-graphs, startup, oom, kv-pool]
minutes: 20
lessons: []
manuals: [sglang-101#s-the-scheduler-loop-and-schedule-policy, sglang-101#s-forwardmode-and-cuda-graphs, sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: []
related: [scenarios/startup-oom-shared-gpu]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: uma L4, a primeira GPU de um nó de duas GPUs
source:
  - manuals/sglang-101/capture/gpu/incidents/l4-chunk-8192-prefill-graph-oom.txt
  - manuals/sglang-101/capture/gpu/out-l4/server-default.log
  - manuals/sglang-101/sections/2-2-the-scheduler-loop-and-schedule-policy.md
  - manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md
  - manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md
---

## Situation

Um engenheiro quer que prompts longos recebam o primeiro token mais rápido em um servidor L4 que executa `Qwen/Qwen3-8B`. A ideia é simples: um chunk de prefill duas vezes maior significa metade dos turnos do scheduler para um prompt longo. Ele inicia o servidor com `--chunked-prefill-size 8192` e deixa todas as outras flags no padrão.

O servidor nunca fica pronto. O log termina com um `RuntimeError` do PyTorch que diz `INTERNAL ASSERT FAILED` e pede ao leitor para reportar um bug ao PyTorch. O engenheiro abre um relato de bug no projeto PyTorch e propõe fixar um PyTorch mais antigo para toda a frota. O mesmo servidor sem a flag de chunk serviu todas as rodadas de benchmark nessa placa.

## Evidence

- [o motor, o modelo, a placa e a única flag alterada](evidence/the-settings.txt)
- [as últimas seis linhas da inicialização que falhou](evidence/the-failed-start.txt)
- [o mesmo servidor com o chunk padrão](evidence/the-control.txt)
- [a inicialização padrão na mesma placa: o pool, a memória livre e a captura de prefill](evidence/default-start-pool-and-capture.txt)
- [a linha de configurações da inicialização padrão](evidence/default-start-settings-line.txt)
- [o chunk padrão e o maior lote de decode, por memória da GPU](evidence/default-chunk-by-gpu-memory.txt)
- [como o manual interpreta a inicialização que falhou](evidence/the-manual-reading.txt)

## Questions

1. A última linha pede um relato de bug do PyTorch. Qual linha contém o erro real, e como distinguir causa de consequência nesse log?
2. O pool tem o mesmo tamanho na subida que falhou e no sweep. Para onde foi a memória?
3. Qual etapa da inicialização roda depois do pool e precisa de memória fora dele? Como o tamanho do chunk altera o que essa etapa precisa?
4. A inicialização padrão capturou a mesma etapa na mesma placa. Quanta memória o primeiro formato capturado usou, e quanto sobrava quando ela começou?
5. Se a equipe ainda quiser um chunk de 8192 aqui, qual flag abre espaço e qual flag não deve ser tocada?

## Walkthrough

1. **Leia de baixo para cima a partir do assert e pare no primeiro erro.** Duas linhas acima do assert do PyTorch está `torch.AcceleratorError: CUDA error: out of memory`. O assert, `markCaptureEnd called with no captures in progress`, é o que o alocador diz depois que uma captura de grafo foi interrompida por esse erro. O scheduler então recebeu um SIGQUIT do processo filho. O manual lê da mesma forma: o erro real é a linha de out-of-memory, e o assert é a consequência.
2. **Verifique o que o pool consumiu.** A subida abortada alocou um pool de 24,094 tokens, com 1.65 GB para K e 1.65 GB para V, o mesmo pool que os servidores de sweep nessa placa tinham. Depois do pool, restavam 2.90 GB livres. Logo o pool não cresceu com o chunk, e a memória que acabou era memória fora do pool.
3. **Encontre a etapa que falhou.** A linha `Capturing prefill shape (num_tokens=8192 avail_mem=2.33 GB)` a nomeia. Desde que o grafo quebrável para prefill chegou nas builds CUDA, a inicialização captura um grafo de prefill para cada forma até o tamanho do chunk. A maior forma é o próprio chunk. Uma captura de 8192 tokens guarda as ativações de um prefill de 8192 tokens, e isso precisou de mais do que os 2.33 GB que restavam.
4. **Compare com uma inicialização que funcionou.** A inicialização padrão nessa placa mostra a mesma sequência com uma forma menor. Seu pool comportava 22,939 tokens naquele dia, 2.93 GB estavam livres após o pool, e a primeira forma capturada foi `num_tokens=4096` com 2.35 GB disponíveis. Essa captura terminou após 29.33 s com 0.83 GB usados e 1.52 GB ainda livres. O dobro de tokens na captura pediu mais do que todo o restante.
5. **Veja de onde vem o padrão.** A tabela na página de grafos CUDA dá um chunk de 4096 para uma placa de 20 a 35 GB, e 8192 apenas de 60 GB para cima. O padrão é dimensionado para a memória que uma captura pode esperar naquela placa. A página do scheduler mediu mudanças de chunk no GB10 e não encontrou ganho em 1 e 2 requisições por segundo, e encontrou perda em 0.5 com um chunk menor. Na L4 o chunk maior nunca iniciou, então não há medição de ganho.

## Resolution

Encerre o relato no PyTorch. O assert é um sintoma de uma captura interrompida por um erro de out-of-memory, e a causa é o grafo de prefill para 8192 tokens em uma placa com 2.33 GB restantes após o pool. A equipe manteve o chunk padrão de 4096, e esse servidor, nessa placa, iniciou e atendeu todas as execuções, que é o controle registrado no incidente.

Se um chunk maior ainda for desejado nessa placa, abra espaço para a captura em vez de removê-la. Reduza `--mem-fraction-static` em um passo, para que o pool encolha e a captura tenha mais de 2.33 GB, depois leia a linha `Capture target prefill CUDA graph end` para ver a memória que a captura usou. A página de grafos CUDA dá a ordem: corrija a memória de captura com um tamanho de lote de grafo menor ou uma fração menor, e mantenha os grafos ligados. Depois meça o primeiro token nos comprimentos de prompt da equipe com ambos os chunks antes de enviar a mudança, porque o manual não encontrou ganho com mudança de chunk na máquina em que pôde rodar os dois.

## Wrong turns

- "Fixe um PyTorch mais antigo, o assert pede para reportar um bug." O assert relata uma captura interrompida. A linha de out-of-memory duas linhas acima dele é a causa, e um PyTorch mais antigo não muda nada na memória livre.
- "Aumente a fração de memória para a captura receber mais memória." A fração entrega memória aos pesos e ao pool. Aumentá-la encolhe o que sobra para a captura. Reduza-a.
- "Desligue os grafos CUDA e mantenha o chunk grande." Um servidor sem grafos de decode paga tempo de lançamento em cada token para cada usuário. Corrija a memória da captura e mantenha os grafos.
- "Um chunk maior sempre acelera o prefill, então vale a memória." O manual mediu tamanhos de chunk no GB10 e encontrou as três configurações dentro da variação entre seeds em 1 e 2 requisições por segundo. Meça antes de pagar o custo.

## Generalize

Quando um log de inicialização termina em um assert de biblioteca, leia de baixo para cima até o primeiro erro, porque a biblioteca muitas vezes é a segunda vítima. Depois pergunte em qual etapa o erro caiu e de que a memória dessa etapa depende. Uma flag que muda uma forma, como tamanho de chunk ou tamanho de lote de grafo, muda a memória da captura que usa essa forma, e o pool dimensionado pela fração não se move para abrir espaço. Em uma placa pequena, o chunk padrão é uma decisão de memória, não uma decisão de velocidade.

## Taught in

A página do scheduler do SGLang 101 registra a inicialização que falhou em [sua parte de chunked prefill](../../../manuals/sglang-101/sections/2-2-the-scheduler-loop-and-schedule-policy.md), a seção de captura de grafos define [o chunk padrão por memória de GPU e a regra para memória de captura](../../../manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md#what-sglang-captures-and-when-it-gives-up), e a página de memória explica [como a fração divide a memória entre o pool e todo o resto](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#how-sglang-decides-the-split).
