---
id: fp8-cleared-the-queue-at-64-users
title: FP8 zerou a fila com 64 usuários
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, system-design]
tags: [fp8, kv-pool, queue, capacity, quantization, goodput]
minutes: 20
lessons: [phases/17-infrastructure-and-production/08-inference-metrics-goodput]
manuals: [sglang-101#s-quantization, sglang-101#s-kv-bytes-per-token-and-the-kv-pool, vllm-101#s-fit-a-bigger-model-with-fp8-weights]
practice: []
cheatsheet: [quantization]
related: [scenarios/fp8-kv-scale-silently-one, scenarios/load-knee-and-admission-cap]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-8B em BF16, contra Qwen/Qwen3-8B-FP8 com KV cache em FP8
  hardware: uma L4 com 24 GB de memória
source:
  - manuals/sglang-101/capture/gpu/out-l4/server-load-c64-scheduler.log
  - manuals/sglang-101/capture/gpu/out-l4/server-load-default.log
  - manuals/sglang-101/capture/gpu/out-l4/server-load-fp8.log
  - manuals/sglang-101/capture/gpu/out-l4/server-fp8.log
  - manuals/sglang-101/capture/gpu/out-l4/gsm8k-fp8-accuracy.txt
  - manuals/sglang-101/sections/4-3-quantization.md
  - manuals/sglang-101/sections/3-1-kv-bytes-per-token-and-the-kv-pool.md
  - manuals/vllm-101/sections/2-5-fit-a-bigger-model-with-fp8-weights.md
---

## Situation

Uma equipe serve `Qwen/Qwen3-8B` em BF16 em uma L4 para um assistente interno. Com 64 usuários concorrentes, o tempo mediano até o primeiro token é de cerca de dezoito segundos e a GPU reporta utilização total. O engenheiro de plantão lê uma linha de decode no log do scheduler: 38 requisições em andamento, uso de tokens em 0.99 e 26 requisições esperando. O primeiro plano da equipe é uma segunda L4 e um load balancer na frente do par.

Um colega propõe um checkpoint desse modelo em FP8, com KV cache em FP8 na mesma placa. A equipe se preocupa com a acurácia e com mudar duas coisas ao mesmo tempo. Você tem os logs de inicialização de ambos os servidores do mesmo sweep, uma linha de decode de cada um com 64 usuários, a execução de acurácia e a tabela do manual.

## Evidence

- [uma linha de decode de cada servidor com 64 usuários](evidence/two-decode-lines-at-64-users.txt)
- [o servidor BF16 na inicialização: pesos e pool](evidence/bf16-pool.txt)
- [o servidor FP8 na inicialização: pesos e pool](evidence/fp8-pool.txt)
- [a inicialização FP8: detecção do checkpoint e o aviso sobre escalas](evidence/the-scale-warning.txt)
- [throughput e primeiro token de 1 a 64 usuários, ambos os servidores](evidence/the-sweep-table.txt)
- [o que o log do scheduler diz sobre 64 usuários e o resultado de goodput](evidence/goodput-and-the-cause.txt)
- [acurácia no GSM8K em 500 questões para as quatro configs do SGLang](evidence/accuracy-check.txt)

## Questions

1. Leia as duas linhas de decode. Por que o servidor BF16 executa 38 requisições e não 64, e o que a coluna de uso informa?
2. Das duas listagens de inicialização, quais dois números mudaram, e qual deles aumentou o pool?
3. O log FP8 imprime um aviso sobre fatores de escala. O que ele significa, e o que você precisa checar antes de confiar nele?
4. A tabela mostra FP8 mais rápido também com um usuário. Por que o pool não explica essa linha?
5. Duas coisas mudaram ao mesmo tempo. O que você pode afirmar a partir desse sweep, e o que ainda mediria antes do rollout?
6. Qual meta de goodput o manual usou, e o que cada servidor entregou com 64 usuários?

## Walkthrough

1. **Leia o pool na linha de decode.** A linha BF16 contém 23240 tokens com uso 0.96, então o pool está quase cheio. Cada requisição no sweep carrega 512 tokens de entrada e 128 tokens de saída, e o manual calcula que o pool BF16 comporta cerca de 37 dessas requisições. O servidor executou 38 e estacionou as outras 26 na fila, e cada requisição estacionada somou sua espera ao próprio primeiro token. A linha FP8 executa todas as 64 requisições em 40635 tokens e uso 0.29 com fila vazia. A GPU estava ocupada nos dois servidores, então a utilização nunca mostrou a diferença. O pool mostrou.
2. **Leia o que mudou na inicialização.** Dois números se moveram. Os pesos consumiram 15.28 GB em BF16 e 8.81 GB em FP8, e a memória liberada foi para o pool. O tipo de dado do cache passou de bfloat16 para float8_e4m3fn, o que reduz pela metade os bytes por token. Juntos, o pool foi de 24094 tokens para 142369, o que o manual dá como 5.91 vezes maior. O tipo de dado sozinho dobraria o pool, e os pesos menores entregam o restante. Ambos os servidores usaram uma única fração de memória, 0.85, então a comparação é justa em memória.
3. **Leia o aviso.** A inicialização FP8 detecta o checkpoint e então imprime que nenhum fator de escala foi fornecido e que toda escala assume 1.0 por padrão. O checkpoint traz escalas de peso e nenhuma escala de KV, então toda chave e valor é armazenada com escala 1.0. O arquivo de acurácia diz o mesmo em sua primeira linha. Antes de confiar nisso, pesquise no índice de pesos por nomes de tensores que terminem em `k_scale` ou `v_scale`, e leia o log de carregamento para escalas que o carregador ignorou. O cenário no outro motor mostra o que acontece quando um carregador descarta escalas que existem.
4. **Leia a tabela com um usuário.** FP8 deu 24.62 tokens de saída por segundo contra 13.62, e um primeiro token de 140.99 ms contra 188.24 ms. Com um usuário o pool não importa, então essa linha vem dos pesos. O decode em uma L4 lê todos os pesos para cada token, e pesos FP8 têm metade dos bytes; o manual dá 39.65 ms por token contra 60.16 ms. Com 32 usuários o primeiro token BF16 já era 2,931.30 ms contra 201.08 ms, e com 64 usuários era 18,328.23 ms contra 307.02 ms. O throughput BF16 caiu de 271.17 para 255.40 tokens por segundo entre 32 e 64 usuários, porque mais requisições esperaram.
5. **Leia o goodput.** A meta do manual era primeiro token abaixo de 1 s e tempo por token abaixo de 100 ms. BF16 serviu 0 requisições por segundo dentro da meta em 32 e em 64 usuários. FP8 serviu 2.88 requisições por segundo dentro da meta em 64. Esse é o número que um usuário sente, e é o número para colocar na proposta.
6. **Leia a checagem de acurácia.** Nas primeiras 500 questões do GSM8K, 8-shot e greedy, as quatro configs do SGLang pontuaram 458, 456, 458 e 460 acertos, e cada intervalo se sobrepõe a todos os outros. A execução não mostrou diferença. Ela também não consegue descartar uma perda de alguns pontos nesse tamanho de amostra, e cobre um modelo e um benchmark.

## Resolution

A fila era o pool. O pool BF16 de 24094 tokens comportava cerca de 37 requisições desse formato, então 26 de 64 usuários esperaram, e a espera entrou no primeiro token deles. Pesos FP8 e KV cache em FP8 tornaram o pool 5.91 vezes maior na mesma placa. Com 64 usuários a fila ficou vazia, a mediana do primeiro token foi 307.02 ms, e o servidor entregou 2.88 requisições por segundo dentro da meta de goodput onde BF16 não entregou nenhuma.

A equipe coloca o par FP8 em produção com três condições registradas ao lado do resultado. O sweep mudou os pesos e o cache juntos, então o ganho é reivindicado para o par, não para nenhum deles isolado. A escala de KV era 1.0 nesse checkpoint, e a checagem do manual por escalas no índice e no log de carregamento fica registrada com a implantação. A checagem de acurácia em 500 questões limitou a perda a poucos pontos em um benchmark, então a equipe a repete nos seus próprios prompts antes da virada. A segunda L4 espera até que o pool FP8 encha.

## Wrong turns

- "Compre uma segunda L4 e balanceie entre as duas." A fila veio de um pool de 24094 tokens que comportava cerca de 37 requisições. Uma segunda placa dobra o pool pelo dobro do custo, e o pool FP8 foi 5.91 vezes maior em uma placa.
- "Mude uma coisa só: mantenha pesos BF16 e troque apenas o KV cache para FP8." Um experimento justo, e este sweep não o executou. A evidência do manual para um cache FP8 isolado é um relato de campo, e esse cache precisa de um arquivo de escala.
- "A acurácia bateu, logo FP8 é seguro para todo modelo." A checagem cobriu um modelo, um benchmark e 500 questões. Ela limita a perda a alguns pontos, e um modelo diferente pode perder mais.
- "FP8 é mais rápido por token, então troque pela velocidade." A posição do manual é escolher o tipo de dado do KV cache pela memória, não pela velocidade. Aqui a fila era o sintoma e o pool era a causa; o ganho de velocidade com um usuário é um segundo efeito.

## Generalize

Quando requisições entram em fila enquanto a GPU está ocupada, leia o pool antes de ler os kernels. Um pool cheio é um problema de capacidade, e a capacidade mais barata em uma placa são bytes por token: pesos menores liberam memória para o cache, e um tipo de dado menor no cache dobra o que cabe. Pague por isso com uma checagem de acurácia na sua própria tarefa e anote qual escala o cache usou.

## Taught in

O manual do SGLang executa esse par na L4 na [página de quantização](../../../manuals/sglang-101/sections/4-3-quantization.md#the-same-test-on-a-24-gb-l4) e dimensiona o pool na [página de bytes de KV](../../../manuals/sglang-101/sections/3-1-kv-bytes-per-token-and-the-kv-pool.md), o manual do vLLM mede pesos FP8 em um pool fixo na [página de pesos FP8](../../../manuals/vllm-101/sections/2-5-fit-a-bigger-model-with-fp8-weights.md), e a [lição de métricas de inferência](../../../phases/17-infrastructure-and-production/08-inference-metrics-goodput/) define o goodput que decide a escolha.
