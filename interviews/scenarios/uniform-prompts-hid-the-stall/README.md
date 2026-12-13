---
id: uniform-prompts-hid-the-stall
title: Comprimentos uniformes de prompt que esconderam a parada
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth, system-design]
tags: [load-testing, prompt-lengths, p99-itl, waves, chunked-prefill, engine-choice]
minutes: 25
lessons: [phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [vllm-101#s-ref-lab-notes, vllm-101#s-keep-long-prompts-from-stalling-short-ones, sglang-101#s-reading-other-peoples-benchmarks, sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: [inference-load-testing, serving-engines-compared]
related: [scenarios/load-knee-and-admission-cap, scenarios/prefix-cache-inflated-benchmark]
updated: 2026-11-03
system:
  version: vLLM 0.31.0 against SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória
source:
  - manuals/vllm-101/sections/r-7-lab-notes.md
  - manuals/vllm-101/sections/3-3-keep-long-prompts-from-stalling-short-ones.md
  - manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md
  - manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md
  - manuals/sglang-101/capture/gpu/out-l4/waves-default-input-tokens.txt
  - manuals/sglang-101/capture/gpu/out-l4/server-waves-default.log
  - manuals/sglang-101/capture/gpu/out-l4/server-waves-mixed-chunk.log
---

## Situation

Um time que serve `Qwen/Qwen3-8B` em placas L4 executa uma avaliação de engine antes de uma renovação de contrato. O teste de carga usa o formato padrão do cliente de benchmark: 64 prompts com 16 usuários simultâneos, cada prompt com 512 tokens e cada resposta com 128 tokens. A engine A registra uma lacuna inter-token P99 de 502 ms e uma espera mediana de primeiro token de 1,499 ms. A engine B registra 81 ms e 1,775 ms. A saída é a mesma, 181.7 contra 182.3 tokens por segundo. A avaliação chama o stream da engine A de "inutilizável" e agenda uma migração para a engine B.

Uma pessoa de suporte aponta que os prompts de produção vão de poucos tokens a vários milhares, e que ninguém viu uma lacuna de 500 ms em produção na engine A. O time repete o teste com a razão de comprimento do cliente em 0.5 e em 0, onde os comprimentos variam, e as duas engines trocam de lugar na métrica de stream. Você é chamado para dizer em qual resultado agir.

## Evidence

- [a carga de trabalho em ondas na L4 por razão de comprimento, ambas as engines](evidence/the-waves-table.txt)
- [como a razão de comprimento define os comprimentos de prompt e saída](evidence/what-the-ratio-means.txt)
- [tokens de entrada totais enviados em cada razão, seed 1](evidence/input-tokens-by-ratio.txt)
- [cinco linhas consecutivas do scheduler de uma execução na razão 1.0](evidence/one-wave-in-the-log.txt)
- [como o manual do SGLang lê os dois formatos de tráfego](evidence/a-different-winner-per-shape.txt)
- [SGLang com mixed chunk contra vLLM, por razão](evidence/the-mixed-chunk-test.txt)
- [as ressalvas do teste de razão e a regra para usá-lo](evidence/two-settings-two-servers.txt)

## Questions

1. Explique, pela definição de razão de comprimento, o que comprimentos idênticos com 16 usuários fazem com o padrão de chegada.
2. Leia as cinco linhas de log. O que aconteceu no segundo anterior à primeira linha, e o que o scheduler fez nas duas seguintes?
3. Por que a engine que mantém o stream suave em ondas perde essa vantagem quando os comprimentos variam?
4. As execuções com comprimentos mistos enviaram menos tokens de entrada. O que mais difere entre os dois formatos, e o que você ainda pode comparar?
5. Uma flag do SGLang cortou sua cauda de comprimentos mistos quase pela metade. O que ela custou, e quando você a ligaria?
6. Decida a renovação: qual resultado, qual flag e qual teste você coloca no contrato.

## Walkthrough

1. **Leia o que a razão faz.** Em razão 1.0 toda requisição tem 512 tokens de prompt e 128 tokens de saída. Em 0, cada comprimento é sorteado aleatoriamente de 1 token até esse tamanho. Com comprimentos idênticos em uma contagem fixa de usuários, todas as 16 requisições começam juntas, terminam juntas e suas substitutas chegam juntas. O tráfego vem em ondas. Com comprimentos mistos, requisições terminam em momentos diferentes e novos prompts chegam um a um.
2. **Veja a onda no log.** Na primeira linha nenhuma requisição está rodando, então todas as dezesseis tinham acabado de terminar de uma vez. O scheduler fez prefill de suas substitutas em quatro lotes, 512, 1022, 4096 e depois 2674 tokens novos, sem nenhum decode no meio. Então todas as 16 decodificaram juntas: o throughput de geração lê 119.78 tokens por segundo no primeiro passo após o prefill, depois 230.42 e 229.11. O prefill aconteceu apenas entre ondas, então os passos de decode tiveram intervalos limpos e o primeiro token de uma onda inteira esperou por quatro lotes de prefill.
3. **Leia a tabela na razão 1.** As engines empatam em saída, 181.7 contra 182.3. O vLLM entrega o primeiro token antes, 1,499 contra 1,775 ms, e o SGLang mantém o stream suave, com P99 de ITL de 81 contra 502 ms. Essa é a mesma escolha que as duas engines fazem com o pool cheio: uma admite os novos prompts nos passos em execução, a outra termina o prefill da onda primeiro.
4. **Leia a tabela nas razões 0.5 e 0.** Quando os tamanhos variam, o vLLM liderou. Em 0.5 deu 169.6 contra 159.6 tokens por segundo, mediana de TPOT de 81.4 contra 87.8 ms e P99 de ITL de 191 contra 363 ms. Em 0 o P99 de ITL foi 202 contra 302 ms e o primeiro token 284 contra 283 ms. A leitura do manual do SGLang: quando novos prompts chegam um a um, cada prefill divide um passo com os decodes em execução, e o vLLM dividiu esse trabalho de forma que o stream travou menos. O manual do vLLM descreve o mecanismo como o orçamento de tokens do lote: em cada passo os streams em execução recebem seu próximo token primeiro, e um prompt esperando preenche o restante.
5. **Considere as confusões.** Tamanhos variados enviaram menos tokens: 32768 tokens de entrada em 1.0 na seed 1, 24504 em 0.5 e 17870 em 0. As execuções em 0.5 e 0 também vieram depois da execução em 1.0 no mesmo servidor, então parte do ganho de primeiro token pode ser o cache. O manual do SGLang diz que menos trabalho e o cache não explicam o stream: quando os tamanhos variam, seu P99 de ITL subiu de 81 para 299 ms porque cada prefill parou os decodes em execução. Portanto, compare o formato de cada linha e o ranking dentro de uma linha, não o throughput absoluto entre linhas.
6. **Leia o teste de mixed-chunk.** Com `--enable-mixed-chunk`, o SGLang coloca os decodes em execução dentro do lote de prefill. Em comprimentos mistos ele então empatou com o vLLM: o P99 de ITL caiu de 363 para 193 ms em 0.5 e de 302 para 196 ms em 0, com toda faixa de seeds se sobrepondo, e a saída subiu cerca de 8 por cento. Em comprimentos fixos a flag custou: o P99 de ITL subiu de 81 para 203 ms, com seeds de 83 a 349 ms, enquanto o vLLM ficou em 502. O log mostra um prefill de 514 tokens com 15 requisições decodificando no mesmo lote.
7. **Decida o que cada configuração mede.** O manual do SGLang afirma: comprimentos fixos medem rajadas, primeiro token lento e tokens suaves depois dele; comprimentos mistos medem tráfego contínuo, primeiro token rápido e travamentos no stream. Mantenha a razão em 1.0 para comparar dois builds, porque repete exatamente. Rode sua distribuição real de comprimentos antes de definir uma meta de latência.

## Resolution

A decisão de migração se apoiou em um formato de tráfego que a produção nunca gera. Tamanhos iguais com contagem fixa de usuários sincronizam as requisições em ondas, e em ondas a escolha da engine A de admitir novos prompts em passos em execução custa uma cauda de 502 ms que a engine B evita fazendo prefill entre ondas. Com os comprimentos que a produção tem, a engine A teve a menor cauda, 191 contra 363 ms em 0.5 e 202 contra 302 em 0, o mesmo ou melhor primeiro token e mais saída. Pela evidência do suporte, a lacuna de 500 ms pertence ao teste.

A renovação mantém a engine A. Se o time preferir a engine B por outros motivos, `--enable-mixed-chunk` remove sua desvantagem em comprimentos mistos a um custo em rajadas, 81 para 203 ms, então a escolha depende de a produção chegar em rajadas ou de forma contínua. O teste do contrato muda: amostre a distribuição real de comprimentos dos logs de produção, rode-a como teste de aceitação e mantenha a execução de comprimento fixo apenas como verificação repetível entre builds. Registre o clock em ambas; todo clock mediano nos pares de comprimentos mistos foi 1,410 MHz ou maior, motivo pelo qual essas linhas são comparáveis.

## Wrong turns

- "Uma cauda de 502 ms é um bug de scheduler na engine A." A mesma engine leu 202 ms na razão 0 e 191 em 0.5. A cauda veio de 16 prefills caindo nos mesmos passos, algo que o teste criou e a produção não.
- "Comprimentos idênticos são o teste mais justo, porque nada varia." Eles são os mais repetíveis, não os mais realistas. Eles medem rajadas, e o manual do SGLang diz para usá-los em comparações de builds, não para metas de latência.
- "Aumente o orçamento de tokens para os prefills terminarem antes." No DGX Spark, um orçamento de 16,384 tokens elevou o P99 de ITL de 574 para 798 ms em taxa baixa, e o ganho no primeiro token não superou a dispersão das seeds. O orçamento troca as duas latências; não remove o travamento.
- "Compare throughput, as engines empatam, então tanto faz." O empate em saída escondeu uma cauda de 502 contra 81 ms em um formato e de 363 contra 191 ms no outro. Usuários sentem a cauda.
- "Ligue mixed chunk em tudo na engine B." Em rajadas de comprimento fixo ele elevou o P99 de ITL de 81 para 203 ms com seeds até 349. Ele corrige tráfego contínuo e prejudica rajadas, então meça o formato do seu tráfego primeiro.

## Generalize

Um teste de carga com um único comprimento de prompt testa um ponto da distribuição de comprimentos, e em uma contagem fixa de usuários também sincroniza as requisições, então mede uma rajada que o tráfego contínuo nunca produz. O ranking de dois schedulers pode inverter entre esses formatos. Amostre a distribuição real de comprimentos para toda meta de latência, mantenha a execução de comprimento fixo para repetibilidade e leia a cauda ao lado da mediana em ambos.

## Taught in

O manual do vLLM traz as tabelas de ondas nas [notas de laboratório](../../../manuals/vllm-101/sections/r-7-lab-notes.md) e o mecanismo de orçamento na [página de orçamento de tokens](../../../manuals/vllm-101/sections/3-3-keep-long-prompts-from-stalling-short-ones.md), o manual do SGLang lê o par [em ondas](../../../manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md#the-same-pair-on-waves) e testa a razão na [sua página de benchmark](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md#we-tested-the-waves-on-an-l4), e a [lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/docs/en.md) nomeia a armadilha da uniformidade de prompts.
