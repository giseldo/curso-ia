---
id: cold-start-on-gb10
title: Um cold start de cinco minutos no GB10
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, forward-deployed-ai-engineer, applied-ai-engineer]
rounds: [debugging, system-design]
tags: [cold-start, weight-load, unified-memory, gb10, autoscaling, torch-compile]
minutes: 15
lessons: []
manuals: [vllm-101#s-size-memory-on-a-dgx-spark, vllm-101#s-keep-cuda-graphs-and-compile-on, vllm-101#s-ref-version-pins, sglang-101#s-operating-sglang]
practice: []
cheatsheet: []
related: [scenarios/ray-oom-unified-memory]
updated: 2026-11-03
system:
  version: vLLM 0.31.0 em seu contêiner de release
  model: Qwen/Qwen3-30B-A3B-Instruct-2507
  hardware: um GB10 com 128 GB de memória unificada
source:
  - manuals/vllm-101/capture/gpu/out-gb10/server-load-vllm.log
  - manuals/vllm-101/sections/2-3-size-memory-on-a-dgx-spark.md
  - manuals/sglang-101/sections/7-1-operating-sglang.md
---

## Situation

Uma equipe serve `Qwen/Qwen3-30B-A3B-Instruct-2507` a partir de um pool de máquinas GB10 atrás de um autoscaler. Em um pico de tráfego, o autoscaler sobe novas réplicas. Cada nova réplica leva mais de cinco minutos antes de responder à primeira requisição, então o autoscaler a considera não saudável e sobe mais réplicas. Quando as réplicas ficam prontas, o pico já passou, e a equipe paga por máquinas que não serviram nada.

O primeiro palpite é o pull da imagem ou a rede. Os logs descartam ambos: a imagem do contêiner já estava em cada máquina, e os pesos estavam no disco NVMe local. O segundo palpite é que o modelo é simplesmente grande demais para a máquina, mas cada réplica serve bem depois que sobe.

## Evidence

- [as configurações do servidor que iniciou](evidence/the-settings.txt)
- [o fim do carregamento dos pesos](evidence/weight-load.txt)
- [a compilação e o warmup](evidence/compile-time.txt)
- [a captura de grafos e o dimensionamento do KV cache](evidence/graphs-and-pool.txt)
- [a linha de contabilidade de memória ao final da inicialização](evidence/memory-split.txt)

## Questions

1. Leia as linhas de inicialização em ordem. Para onde foram os cinco minutos, e quanto disso foi a cópia dos pesos?
2. Nessa máquina, os pesos e a alocação da GPU vivem em uma única memória. Por que o carregamento ainda leva minutos?
3. Quais linhas provam que o servidor se dimensionou como planejado, e o que elas dizem sobre uma fração de 0.75 nessa máquina?
4. O que um segundo início da mesma imagem na mesma máquina pode pular, e o que ele precisa pagar de novo?
5. Um relato de campo reduziu o cold start de outro motor de 695 s para 88 s e depois para 9.6 s. Qual custo cada passo removeu, e quais desses passos se aplicam aqui?
6. Como isso muda o design do autoscaling?

## Walkthrough

Leia o log como uma linha do tempo. O carregador de pesos terminou após 325.26 segundos, e a linha de carregamento do modelo reporta 56.93 GiB de memória e 330.542793 segundos. A compilação levou 18.67 s no total e o warmup 0.40 s. A captura de grafos terminou em 39 segs e consumiu 1.17 GiB. Portanto, os pesos respondem por quase toda a inicialização, e a compilação junto com os grafos somam cerca de um minuto.

A segunda pergunta é por que uma cópia dentro de uma única memória leva tanto tempo. O carregador copia cada tensor do arquivo safetensors mapeado em memória para a alocação da GPU, um tensor por vez. No GB10, uma cópia a partir de uma página apoiada em arquivo é lenta. Uma issue aberta no rastreador do motor mediu cerca de 1.7 ms para cada tensor copiado da visualização de arquivo, contra cerca de 0.2 ms para uma cópia que começou na memória do host. A versão 0.31.0 acelerou uma parte diferente do carregamento, uma busca indexada de nomes de experts que economiza cerca de 25 s nessa máquina, mas o custo de cada cópia de tensor permanece. A correção não está em uma flag.

As linhas de dimensionamento mostram que o plano de memória se manteve. A linha de configurações pediu uma fração de 0.75 e um override de 14,685 blocos. O servidor encontrou 31.32 GiB disponíveis para o KV cache, sobrescreveu sua própria contagem de 21,381 blocos com os 14,685 que o sweep queria, e reportou um pool de 234,960 tokens, suficiente para 28.68 requisições concorrentes de 8,192 tokens. A linha de contabilidade ao final traz toda a divisão: 114.94 de 121.69 GiB livres na inicialização, uma fatia desejada de 91.27 GiB em 0.75, e um uso real de 58.16 GiB para os pesos e outras memórias, 1.78 GiB para o pico de ativação e 0.31 GiB para os grafos, com 31.32 GiB de cache em uso. Em memória unificada, a fração é uma fatia da máquina inteira, e o restante fica livre para o sistema operacional e seu page cache.

Uma segunda inicialização na mesma máquina paga os pesos novamente. A compilação é diferente: o log mostra o motor salvando sua função compilada em um diretório de cache, então a próxima inicialização a carrega em vez de compilar. A captura de grafos se repete. O relato de campo no manual do SGLang, de um blog de engenharia de abril de 2026 sobre um servidor de oito GPUs, cronometrou as mesmas fases no outro motor: 695 s a frio, com 531 s disso sendo o carregamento dos pesos. Caches de kernel mantidos entre execuções trouxeram uma inicialização quente para 88 s, e um checkpoint de processo com os pesos preparados na memória do host trouxe para 9.6 s. O primeiro passo é a montagem do cache que se aplica aqui. O último passo exige memória de host onde os pesos possam aguardar, que essa máquina compartilha com a GPU.

## Resolution

O cold start é a cópia dos pesos, 325.26 s de um carregamento de 330 s, e nenhuma flag de serving o encurta. A equipe muda o design em torno desse fato. Cada réplica inicia uma vez e permanece de pé, porque um reinício paga o carregamento completo de novo. Os pesos ficam no disco NVMe local e nunca em uma montagem de rede. O diretório de cache de compilação fica em um volume que sobrevive ao contêiner, para que a segunda inicialização pule os 18.67 s de compilação.

O autoscaler muda de duas formas. Sua checagem de readiness aguarda a linha de inicialização da aplicação e uma requisição curta, e uma réplica que ainda está carregando conta como iniciando, não como não saudável, para que o autoscaler pare de subir réplicas em cima de réplicas que estão prestes a ficar prontas. Além disso, o sinal de escalonamento passa da fila atual para uma previsão com antecedência maior que os seis minutos que uma inicialização leva, ou o pool mantém réplicas em standby quente que já estão carregadas. Nessa máquina, a fração de 0.75 deixou 31.32 GiB para o cache. O override de blocos limitou o pool a 234,960 tokens, e sem o override a mesma memória comporta cerca de 342,000 tokens a 96 KiB por token, então uma réplica em standby consegue absorver boa parte de um pico sozinha.

## Wrong turns

- "O pull da imagem é lento, faça cache da imagem." A imagem já era local. O log coloca 325.26 s no carregador de pesos depois que o contêiner já havia iniciado.
- "Adicione réplicas mais rápido quando a fila crescer." Toda réplica paga os mesmos cinco minutos, e o pico dura menos que isso. Mais réplicas que chegam atrasadas custam mais e não servem nada.
- "Reduza a fração de memória para o servidor iniciar mais rápido." A fração decide o tamanho do cache, não a velocidade de cópia. Os pesos consomem 56.93 GiB e 325.26 s em qualquer fração.
- "Desligue a compilação e os grafos para economizar um minuto." Juntos eles custam cerca de um minuto de uma inicialização de cinco minutos, a compilação fica em cache após a primeira inicialização e ambos se pagam em cada passo de decode pela vida da réplica.

## Generalize

Quando uma inicialização é lenta, leia os tempos de cada fase antes de alterar qualquer coisa, porque a maior fase geralmente é uma que nenhuma flag controla. Em seguida, adapte o design a ela: inicie raramente, mantenha o que um reinício pode reutilizar em armazenamento persistente e dê ao autoscaler um sinal com antecedência maior do que o tempo de inicialização. Uma réplica que está carregando não está doente, e um probe que não sabe a diferença vai escalar a frota até o colapso.

## Taught in

O manual do vLLM lê esse log de inicialização na [página do DGX Spark](../../../manuals/vllm-101/sections/2-3-size-memory-on-a-dgx-spark.md), pesa compilação e captura de grafos na [página de compilação](../../../manuals/vllm-101/sections/4-3-keep-cuda-graphs-and-compile-on.md) e nomeia a imagem e o driver nos [pins de versão](../../../manuals/vllm-101/sections/r-4-version-pins.md), enquanto o manual do SGLang traz os diretórios de cache e o relato de campo em sua [página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md).
