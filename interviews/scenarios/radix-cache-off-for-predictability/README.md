---
id: radix-cache-off-for-predictability
title: Radix cache desativado por previsibilidade
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, screen, ml-breadth]
tags: [prefix-cache, radix-cache, ttft, shared-prefix, system-prompt]
minutes: 20
lessons: [phases/17-infrastructure-and-production/06-sglang-radixattention]
manuals: [sglang-101#s-radixcache, vllm-101#s-make-repeated-prompts-hit-the-prefix-cache, vllm-101#s-ref-lab-notes]
practice: []
cheatsheet: [sglang-serving]
related: [scenarios/prefix-cache-inflated-benchmark, scenarios/request-id-at-prompt-start, inference-serving/prefix-cache-order]
updated: 2026-11-03
system:
  version: SGLang 0.5.22, with vLLM 0.31.0 as the second engine
  model: Qwen/Qwen3-30B-A3B-Instruct-2507 on the GB10, and Qwen/Qwen3-8B on the L4
  hardware: uma GB10 com 128 GB de memória unificada e uma L4 com 24 GB de memória
source:
  - manuals/sglang-101/sections/3-3-radixcache.md
  - manuals/sglang-101/capture/gpu/out-gb10/bench-shared-prefix.txt
  - manuals/sglang-101/capture/gpu/out-gb10/no-radix-cache-bench-shared-prefix.txt
  - manuals/sglang-101/capture/gpu/out-l4/server-prefix-default.log
  - manuals/sglang-101/capture/gpu/out-l4/server-prefix-no-radix-cache.log
  - manuals/vllm-101/sections/3-2-make-repeated-prompts-hit-the-prefix-cache.md
  - manuals/vllm-101/sections/r-7-lab-notes.md
---

## Situation

Depois de um incidente de benchmark em que um prefix cache quente fez um servidor carregado parecer mais rápido, um time de plataforma escreve uma nova política: produção e benchmarks devem concordar, então todo servidor SGLang inicia com `--disable-radix-cache`, e as réplicas vLLM iniciam com `--no-enable-prefix-caching`. O rollout vai ao ar em uma sexta-feira.

Na segunda-feira, um cliente cujo assistente envia um system prompt de cerca de dois mil tokens em toda pergunta reporta que o primeiro token agora leva vários segundos em vez de menos de um, e que o serviço responde menos perguntas por minuto com a mesma contagem de usuários. O time de plataforma responde que nada mudou no modelo nem no hardware, e que os novos números são os "verdadeiros". Você é chamado para resolver.

## Evidence

- [o benchmark de prefixo compartilhado: quatro grupos de 16 prompts com um system prompt cada](evidence/the-shared-prefix-workload.txt)
- [a execução de prefixo compartilhado na GB10 com o radix cache ligado](evidence/gb10-with-the-cache.txt)
- [a mesma execução na GB10 com --disable-radix-cache](evidence/gb10-without-the-cache.txt)
- [duas linhas de prefill na L4 com o cache, 2,048 tokens compartilhados](evidence/l4-prefill-with-the-cache.txt)
- [duas linhas de prefill na L4 sem o cache, 4,096 tokens compartilhados](evidence/l4-prefill-without-the-cache.txt)
- [o mesmo teste na outra engine, cache ligado e desligado por tamanho compartilhado](evidence/the-other-engine.txt)
- [a tabela do SGLang na L4 por tamanho compartilhado, com a ressalva de clock](evidence/the-factor-and-its-caveat.txt)

## Questions

1. O que um prefix cache muda no trabalho que um servidor faz, e o que ele deixa igual?
2. A partir das duas execuções na GB10, quanto mudaram o primeiro token e o throughput, e qual linha prova que o mesmo trabalho foi pedido?
3. Leia as quatro linhas de prefill da L4. O que `#new-token`, `#cached-token` e `#pending-token` dizem sobre cada configuração?
4. Ambas as engines foram medidas. O efeito pertence a uma única engine, e como seu tamanho depende do comprimento compartilhado?
5. A política queria números previsíveis. Qual correção entrega isso sem esse custo?

## Walkthrough

1. **Saiba o que o cache economiza.** A árvore indexa as entradas de KV de todo prompt que o servidor já viu. Uma nova requisição reutiliza o prefixo correspondente mais longo e faz prefill apenas dos tokens depois dele. O trabalho de decode permanece igual, então um cache hit remove apenas o tempo de prefill e nada mais. Um system prompt que toda requisição repete é o melhor caso: toda a parte compartilhada vem da árvore.
2. **Leia a carga de trabalho.** O kit executa o próprio benchmark de prefixo compartilhado da engine: quatro grupos de 16 prompts, um system prompt de 2,048 tokens por grupo, uma pergunta de 128 tokens em cada prompt e um teto de oito requisições simultâneas. O segundo servidor inicia com o cache desabilitado.
3. **Compare os dois resultados da GB10.** Ambas reportam 146646 tokens de entrada em 64 requisições, então o cliente pediu o mesmo trabalho. Com o cache a execução levou 28.97 s e entregou 141.38 tokens de saída por segundo com mediana de TTFT de 690.96 ms. Sem ele a execução levou 50.26 s, a saída caiu para 81.49 e a mediana de TTFT subiu para 2542.06 ms, com P99 de 3304.86 ms contra 2051.54. Os tokens de entrada por segundo contam a mesma história: 5061.63 com a árvore e 2917.46 sem. As duas reclamações do cliente, primeiro token mais lento e menos respostas por minuto, estão ambas nesse par.
4. **Leia os registros de prefill da L4.** Com o cache e um prompt compartilhado de 2,048 tokens, um lote fez prefill de 814 tokens novos e pegou 12965 do cache, e um posterior fez prefill de 936 novos com 15107 em cache. Sem o cache e com um prompt compartilhado de 4,096 tokens, cada lote fez prefill de 4096 tokens novos com 0 em cache, e 11987 tokens ainda ficaram pendentes para os próximos chunks. Toda requisição pagou pelo seu prompt inteiro, em chunks do tamanho de prefill, enquanto as outras esperavam.
5. **Verifique a outra engine.** Na L4 com vLLM, o cache manteve a mediana de primeiro token perto de 400 ms em todo tamanho de prefixo: 408, 488, 396, 410 e 375 ms. Sem ele o primeiro token cresceu com a parte compartilhada: 392, 753, 1,213, 2,550 e 13,353 ms, e a saída caiu de 113.6 para 19.6 tokens por segundo. O manual pede para ler as duas últimas linhas com cuidado, porque a GPU sofreu throttling ali, e aponta a linha de 1,024 tokens como a comparação limpa: cerca de três vezes o primeiro token e 50 por cento mais saída com o cache. O efeito é o mesmo nas duas engines, e cresce com o tamanho do prefixo em comum.
6. **Delimite o fator.** A tabela do SGLang na L4 lê 486 ms contra 14,537 ms em 4,096 tokens compartilhados, 29.9 vezes, e 3.7 vezes o throughput. A execução sem o cache rodou a 975 MHz contra 1,410 com ele, com flag térmica em 37 por cento das amostras, então o manual trata ambos os fatores como limites superiores e observa que uma diferença de clock de 31 por cento não explica um fator de 30. Leia o par da GB10, que não teve essa diferença, para ter o tamanho confiável.

## Resolution

A política causou o incidente. O cache nunca foi o que fez o benchmark mentir; o método foi, porque o kit reutilizou uma seed em um servidor e nunca deu flush entre execuções. Remover o cache da produção removeu a economia de trabalho da qual o tráfego do cliente depende. Na GB10, a execução de prefixo compartilhado viu sua mediana de TTFT ir de 690.96 ms para 2542.06 ms, e sua saída foi de 141.38 para 81.49 tokens por segundo, para os mesmos 146646 tokens de entrada.

A correção é ligar o cache novamente, em ambas as engines, e tornar os benchmarks previsíveis por protocolo: dar flush no cache antes de cada execução comparada, usar uma seed nova por execução e registrar os tokens em cache ao lado do resultado. Prove a correção em produção com `#cached-token` nas linhas de prefill, que deve carregar a maior parte de cada prompt compartilhado, e com a mediana de TTFT do tráfego do cliente de volta perto do nível com cache. Mantenha a única exceção do manual: desligue o cache apenas para testar se uma resposta errada vem de KV reutilizado, e tente `--kv-canary log` primeiro.

## Wrong turns

- "O cache fez o benchmark mentir, então ele não tem lugar em produção." O benchmark mentiu porque reutilizou seus prompts sem flush. O cache em produção atende prompts que realmente se repetem, e o system prompt do cliente é exatamente isso.
- "Apenas o primeiro token é afetado, o throughput não muda." Na GB10 a saída caiu de 141.38 para 81.49 tokens por segundo e a execução levou 50.26 s em vez de 28.97. Prefill recalculado ocupa passos que o decode teria usado.
- "O efeito é um detalhe do SGLang." A outra engine foi de 396 para 1,213 ms em 1,024 tokens compartilhados e de 375 para 13,353 ms em 4,096, na mesma placa.
- "Encurte o system prompt do cliente em vez disso." O prompt é o produto do cliente. Um recurso do servidor que remove o trabalho repetido é a correção mais barata, e o manual não mediu custo algum do cache quando nada é compartilhado.
- "Mantenha desligado, porque uma resposta errada pode vir de KV reutilizado." Esse é o único motivo que o manual aceita, e mesmo assim pede para tentar `--kv-canary log` primeiro e desligar o cache apenas para o teste.

## Generalize

Um artefato de medição se corrige na medição, não no sistema. Quando um cache ou qualquer outro estado passa entre execuções de benchmark, resete o estado entre execuções e registre-o; não remova o mecanismo da produção, onde o mesmo estado é justamente o objetivo. Antes de alterar um padrão que economiza trabalho, meça o tráfego que se repete e conte o que o padrão economiza ali.

## Taught in

O manual do SGLang mede o par na [página do RadixCache](../../../manuals/sglang-101/sections/3-3-radixcache.md#the-same-test-on-a-24-gb-l4), o manual do vLLM mede a outra engine na [página de prefix cache](../../../manuals/vllm-101/sections/3-2-make-repeated-prompts-hit-the-prefix-cache.md) com a tabela completa nas [notas de laboratório](../../../manuals/vllm-101/sections/r-7-lab-notes.md), e a [lição de RadixAttention](../../../phases/17-infrastructure-and-production/06-sglang-radixattention/docs/en.md) ensina a árvore e onde ela ganha e perde.
