---
id: ray-oom-unified-memory
title: Ray interrompe o trainer na memória unificada
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [rl, ray, unified-memory, gb10, oom, miles]
minutes: 20
lessons: []
manuals: [miles-101#s-stop-ray-killing-the-job, miles-101#s-memory-on-unified-memory, miles-101#s-pick-a-model-size, vllm-101#s-size-memory-on-a-dgx-spark]
practice: []
cheatsheet: []
related: [scenarios/dead-engine-and-watchdog]
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-4B
  hardware: uma GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/ray-oom-4b-timing.txt
  - manuals/miles-101/capture/gpu/out-gb10/ray-oom-4b.log
  - manuals/miles-101/capture/gpu/out-gb10/ray-oom-4b-lowmem.log
  - manuals/miles-101/capture/gpu/out-gb10/frac-low-kv.txt
  - manuals/miles-101/sections/2-1-pick-a-model-size.md
  - manuals/miles-101/sections/2-3-stop-ray-killing-the-job.md
---

## Situation

Um time treina com GRPO em uma GB10. Suas execuções com um modelo 0.6B funcionam, então eles mudam para `Qwen/Qwen3-4B` para obter recompensas melhores. A execução inicia, carrega o trainer, carrega a engine e conclui seu primeiro rollout. Então ela para na fase de treino desse mesmo passo, cerca de 15 minutos após o início. O log não tem erro CUDA out-of-memory.

A pessoa de plantão encontra uma mensagem do Ray que nomeia o nó, não uma GPU, e lista três processos. O plano no chamado tem dois passos: aumentar o limiar de memória do Ray e dar à engine uma fração menor de memória para que o trainer tenha mais espaço. Uma segunda execução com a fração em 0.2 morre da mesma forma.

## Evidence

- [três timestamps do log da execução que falhou](evidence/run-timeline.txt)
- [a mensagem do Ray que interrompeu o trainer](evidence/ray-kill.txt)
- [a mesma execução com a fatia de memória da engine reduzida de 0.4 para 0.2](evidence/smaller-engine-share.txt)
- [a estimativa de estado do trainer por tamanho de modelo e o que aconteceu na GB10](evidence/estimate-table.txt)
- [o que uma fatia muito pequena da engine custou ao pool e ao tempo de rollout](evidence/engine-share-cost.txt)

## Questions

1. O log não tem erro CUDA out-of-memory. Leia a linha de kill: qual componente parou o trainer, o que ele mediu e em quê?
2. Os três processos listados consomem muito menos que o total do nó. Onde está o restante, e por que uma lista de processos não consegue mostrá-lo?
3. A segunda execução baixou a fatia da engine de 0.4 para 0.2 e morreu em um total de nó maior. O que isso diz sobre para onde foi a memória?
4. Aumentar o limiar do Ray é uma correção comum em uma máquina com GPU separada. Por que é a correção errada aqui?
5. Estime o estado do trainer de um modelo 4B com precisão mista e otimizador Adam, e escolha o maior modelo que cabe nesta máquina.
6. O que uma fatia muito pequena da engine custa, e qual linha no log da engine avisa antes de a execução começar?

## Walkthrough

A linha do tempo dá o formato. O launcher iniciou às 05:58, o trainer registrou `rollout 0` cerca de seis minutos depois, e a linha de tolerância a falhas reportou `phase=fail` para a função train após 629.7 s. Então a engine gerou um passo completo de respostas, e o trainer morreu enquanto treinava sobre elas. Essa é a fase que retém mais memória.

A segunda listagem é um memory kill do Ray, não um erro CUDA. O monitor de memória do Ray mediu o nó inteiro e leu 115.86 GB de 121.69 GB em uso, o que a própria mensagem informa como 0.952127. A tabela abaixo dela dá 36.77 GB para o trainer, 2.73 GB para o scheduler da engine e 1.33 GB para o executor de rollout. O restante da memória em uso não está na lista de processos. Em uma GB10 a CPU e a GPU usam um único pool de memória, então as alocações de GPU, os pesos do modelo, o estado do otimizador e o KV cache entram na conta que o Ray observa. Uma lista de processos mostra o lado host de cada processo e não consegue mostrar essa parte.

A terceira listagem é a segunda execução. Com a fatia da engine em 0.2 o nó atingiu 119.18 GB antes do kill, maior que antes, e o processo do trainer reteve 36.75 GB, quase o mesmo que os 36.77 GB da primeira execução. Uma fatia menor para a engine não abriu espaço, porque o lado do trainer é o que não cabe.

A tabela de estimativas explica o porquê. Fine-tuning completo com Adam e precisão mista mantém cerca de 16 bytes para cada parâmetro. Isso dá cerca de 10 GB para o modelo 0.6B, cerca de 27 GB para 1.7B e cerca de 64 GB para 4B. A estimativa do 4B sozinha já é metade da máquina, e ativações, a engine e o overhead de processo vêm em cima. Nesta GB10 o modelo 1.7B coube por 4 passos com respostas cortadas em 256 tokens, e o modelo 4B foi parado pelo Ray logo no primeiro passo, duas vezes.

A última listagem mostra o custo da direção oposta. Com a fatia da engine em 0.02 o pool comportou 3,082 tokens contra 211,813 em 0.25, e o rollout de um passo levou cerca de seis vezes mais. Uma fatia minúscula da engine deixa o rollout faminto e não compra nada para um trainer que ainda não cabe.

## Resolution

O kill foi pressão real de memória, não um alarme falso. Em memória unificada o número que o Ray lê inclui as alocações de GPU, então um kill em 95.2 por cento significa que a máquina está perto de encher para todos os processos nela.

Mude a execução, não o observador. Use um modelo menor: nesta máquina a receita comporta no máximo 1.7B, e o time deve testá-lo no comprimento real de resposta por 4 passos enquanto lê a memória do nó com `free -g`. Se precisarem treinar o modelo 4B, precisam de mais GPUs ou de uma receita que mantenha menos estado de otimizador, como LoRA no trainer Megatron, que não testamos. Deixe `RAY_memory_usage_threshold` no padrão. Mantenha a fatia da engine no padrão do launcher ou perto de 0.25, porque 0.2 não evitou o kill e uma fração minúscula tornou o rollout várias vezes mais lento.

## Wrong turns

- "Aumente o limiar do Ray." O limiar apenas deixa o nó chegar mais perto de encher. Se acabar, o sistema operacional encerra qualquer processo na máquina, e essa parada não deixa mensagem do Ray para ler.
- "Baixe a fração da engine para abrir espaço para o trainer." A segunda execução fez isso e morreu em 119.18 GB com o trainer em 36.75 GB. A engine não era a parte que não cabia.
- "É um out of memory de CUDA, então diminua o lote da engine." O log não tem erro de CUDA, e o scheduler da engine retinha 2.73 GB. O kill veio da memória do nó.
- "Defina o refresh do Ray como zero para o monitor parar de matar." O log nomeia essa variável, e ela só remove o aviso. O sistema operacional então encerra o processo que escolher, sem mensagem.

## Generalize

Em uma máquina onde a CPU e a GPU compartilham uma única memória, toda ferramenta que lê memória do host também lê as alocações da GPU, e toda ferramenta que lê memória da GPU lê um número sem limite rígido. Leia um memory kill vindo de uma ferramenta assim como escassez real, estime o maior consumidor a partir dos primeiros princípios antes de começar e torne a execução menor em vez de silenciar o monitor.

## Taught in

O manual do Miles lê o kill na [página do Ray](../../../manuals/miles-101/sections/2-3-stop-ray-killing-the-job.md), explica o pool único na [página de memória unificada](../../../manuals/miles-101/sections/8-4-memory-on-unified-memory.md) e dimensiona o modelo na [página de tamanho de modelo](../../../manuals/miles-101/sections/2-1-pick-a-model-size.md), e o manual do vLLM mostra a mesma regra de memória para serving na [página do DGX Spark](../../../manuals/vllm-101/sections/2-3-size-memory-on-a-dgx-spark.md).
