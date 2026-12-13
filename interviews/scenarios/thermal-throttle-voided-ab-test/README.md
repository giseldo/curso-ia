---
id: thermal-throttle-voided-ab-test
title: Throttling térmico anulou um teste A/B
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [thermal-throttle, sm-clock, cuda-graphs, benchmark, methodology]
minutes: 20
lessons: [phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [sglang-101#s-forwardmode-and-cuda-graphs, sglang-101#s-sglang-benchmark-serving, vllm-101#s-speed-up-decode-with-eagle3, vllm-101#s-ref-lab-notes]
practice: []
cheatsheet: [inference-load-testing]
related: [scenarios/prefix-cache-inflated-benchmark]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória, em um nó cuja segunda L4 rodava outros inquilinos
source:
  - manuals/sglang-101/capture/gpu/incidents/l4-thermal-throttle.txt
  - manuals/sglang-101/capture/gpu/out-l4/graphs-sameday-starts.log
  - manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md
  - manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md
---

## Situation

Um time quer saber se CUDA graphs ajudam seu servidor `Qwen/Qwen3-8B` em uma L4. Eles executam a varredura de concorrência com grafos ligados, depois a mesma varredura com grafos desligados, uma após a outra na mesma tarde, três seeds cada. As duas tabelas concordam dentro de poucos por cento, e em vários pontos a execução com grafos desligados marca um pouco mais rápido. Eles concluem que grafos não fazem nada nessa placa e planejam desligá-los em produção para iniciar mais rápido e economizar memória.

Um colega menciona que as ventoinhas do nó estiveram altas a tarde toda, e que a outra L4 no nó estava rodando pods de teste de outro time e uma varredura FP8 ao mesmo tempo.

## Evidence

- [a primeira comparação de CUDA graphs ligados e desligados, como o time leu](evidence/first-ab-table.txt)
- [o estado de ambas as GPUs no nó durante aquela varredura](evidence/gpu-state-during-sweep.txt)
- [o início de cada execução na varredura repetida, com a espera antes dela](evidence/cooled-restarts.txt)
- [a mesma comparação em uma placa resfriada, ambos os servidores em um dia](evidence/same-day-pair.txt)
- [o mesmo erro em um teste de speculative decoding na outra engine](evidence/the-other-engine.txt)

## Questions

1. As duas varreduras concordam dentro de poucos por cento. Por que essa concordância não é evidência de que grafos não fazem nada?
2. Leia a linha de estado da GPU. Qual flag de desaceleração está ativa, a qual clock a placa roda e qual parcela do máximo é essa?
3. O que um clock lento faz a um passo limitado por lançamento e a um passo limitado por memória, e por que isso esconde um efeito de grafo em particular?
4. Projete o protocolo que torna um par A/B comparável nessa placa. Dê a condição de início, a regra de repetição e o que você registra.
5. Com esse protocolo, o que os grafos mudaram nessa placa, e onde o resultado nos surpreendeu?
6. O mesmo erro apareceu em um teste de speculative decoding em outra engine. Qual foi a diferença de clock lá, e o que o time fez com aquelas execuções?

## Walkthrough

Comece pela primeira tabela. O servidor padrão e o servidor sem grafos ficam com pouca diferença percentual em toda concorrência, e as faixas de seeds se sobrepõem. Em um usuário as faixas são 10.0 a 14.9 e 10.2 a 12.3 tokens por segundo, o que é largo para um ponto que deveria ser estável. A varredura não tinha telemetria de GPU, então nada na tabela diz o que a placa estava fazendo.

O registro de telemetria da GPU diz. A primeira GPU, a que rodou a varredura, estava a 87 C, seu clock SM era 360 MHz contra um máximo de 2,040, e a flag de desaceleração térmica por software estava ativa enquanto a placa reportava 100 por cento de utilização. A segunda GPU, a 81 C, mantinha 2,025 MHz enquanto rodava os pods dos outros inquilinos. A placa sob teste estava rodando a cerca de um sexto do seu clock por um motivo que não tem nada a ver com as flags do servidor.

Um CUDA graph remove o tempo de lançamento dos kernels em um passo de decode. Nessa placa e modelo essa economia é de cerca de meio milissegundo em um passo de 60 a 70 ms, e uma GPU com throttling é lenta em todo passo, então a economia desaparece no ruído. Ao mesmo tempo, o throttle varia com a temperatura e com a carga do vizinho, então duas varreduras que rodaram uma após a outra não rodaram na mesma velocidade. Concordância com pouca diferença em uma placa cujo clock vagou não é evidência alguma. O time removeu esses números.

A terceira listagem mostra o método reparado. Toda execução da varredura repetida começou a 72 C ou abaixo, e o kit esperou por essa temperatura antes de cada início, de 116 a 287 s. Uma execução cujo clock SM mediano caísse abaixo de 1,000 MHz era separada e repetida, até três vezes. Ambos os servidores rodaram em um dia, um após o outro, com o mesmo pool de 24,094 tokens, e um amostrador registrou o clock e a temperatura a cada segundo.

O par do mesmo dia é o resultado. Até 16 usuários os grafos economizaram de 0.5 a 0.8 ms de um passo, cerca de 1 por cento, 60.19 contra 60.71 ms em um usuário. O throughput ficou dentro de 1.2 por cento em toda concorrência. Em 8, 16 e 32 usuários o servidor sem grafos teve o menor P99 de ITL, 68 contra 72 ms, 73 contra 81 ms e 87 contra 105 ms, sem sobreposição de seeds, e o manual reporta essa lacuna sem um mecanismo para ela. Em 64 usuários lotes acima de 48 rodaram em eager em ambos os servidores, então aquela linha não mede grafos.

A última listagem é a outra engine. Suas primeiras execuções usando speculative decoding não tinham trava de clock. Em um usuário a execução sem especulação rodou a 210 MHz e a execução com especulação a cerca de 1,400 MHz. Uma diferença tão grande esconde qualquer efeito do recurso, então o time separou essas execuções e travou o clock em 900 MHz antes de comparar novamente.

## Resolution

O primeiro A/B foi inválido. A placa rodou a 360 MHz com a desaceleração térmica ativa, o clock não foi registrado e as duas varreduras não compartilharam um clock. Qualquer conclusão sobre grafos a partir daquelas tabelas é uma conclusão sobre calor.

A comparação reparada manteve os grafos ligados. Eles economizaram cerca de 1 por cento de cada passo de decode nesse modelo denso, o empate de throughput se manteve dentro de 1.2 por cento, e a cauda menor inexplicada sem grafos em 16 e 32 usuários é motivo para medir a cauda no seu modelo, não motivo para desligar grafos por memória. Dimensione os grafos para o seu tráfego em vez disso. O método é a correção real: registre `clocks.sm` e a temperatura a cada segundo durante todo benchmark, inicie cada execução em uma temperatura que a placa consiga sustentar, repita qualquer execução cujo clock mediano caia abaixo do seu piso e compare duas execuções apenas em clocks semelhantes. O registro de laboratório do manual do vLLM nomeia quatro sessões L4 pelo mesmo motivo, e compara números apenas dentro de uma sessão.

## Wrong turns

- "Ambas as configurações rodaram na mesma placa quente, então o calor se cancela." O throttle variou com a temperatura e com a carga do vizinho. Duas execuções com uma hora de diferença não compartilharam um clock, e uma placa a um sexto do seu clock esconde um efeito de meio milissegundo de qualquer forma.
- "Trave o clock no máximo e o problema some." Uma trava define o maior clock, e uma GPU em temperatura alta ainda desacelera abaixo dele. Travamos em 900 MHz, um valor que a placa conseguia sustentar, e ainda assim separamos execuções que caíram abaixo dele.
- "Rode as duas configurações na outra ordem." A segunda execução ainda herda o calor da primeira. Alterne as configurações, resfrie a placa até a mesma temperatura antes de cada execução e registre o clock.
- "Espere um minuto entre execuções." A varredura repetida precisou de 116 a 287 s para atingir 72 C antes de um início. Espere por uma temperatura, não por um tempo.

## Generalize

Todo A/B em hardware precisa de controle para o hardware. Um clock que muda com calor ou com um vizinho é uma variável oculta que move todo número pelo mesmo fator, e esse fator engole efeitos pequenos e inventa grandes. Registre o clock em toda medição, mantenha a condição de início fixa e trate dois números de clocks diferentes como dois números de máquinas diferentes.

## Taught in

O manual do SGLang registra a primeira varredura e o par reparado na [página de CUDA graphs](../../../manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md) e define a regra de clock na [sua página de benchmark](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md), o manual do vLLM conta a versão de speculative decoding na [página do EAGLE3](../../../manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md) e nomeia as sessões nas [notas de laboratório](../../../manuals/vllm-101/sections/r-7-lab-notes.md), e a [lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/docs/en.md) cobre o que um cliente não consegue ver.
