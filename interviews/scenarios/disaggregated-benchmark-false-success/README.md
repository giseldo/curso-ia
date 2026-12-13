---
id: disaggregated-benchmark-false-success
title: Um benchmark dividido que contou falhas como vitórias
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [disaggregation, benchmark, kv-transfer, retokenized, false-success, router]
minutes: 20
lessons: [phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [sglang-101#s-prefill-decode-disaggregation, sglang-101#s-sglang-benchmark-serving, sglang-101#s-sgl-model-gateway, vllm-101#s-split-prefill-and-decode]
practice: []
cheatsheet: [async-disaggregated-inference, inference-load-testing]
related: [scenarios/prefix-cache-inflated-benchmark]
updated: 2026-12-05
system:
  version: SGLang 0.5.22 com o backend de transferência mooncake_tcp
  model: Qwen/Qwen3-8B
  hardware: duas L4 em um nó, a segunda compartilhada com outra equipe
source:
  - manuals/sglang-101/capture/gpu/incidents/l4-pd-mooncake-tcp-queue.txt
  - manuals/sglang-101/capture/gpu/incidents/l4-pd-summary-lines.txt
  - manuals/sglang-101/capture/gpu/out-l4/bench-pd-swap.txt
  - manuals/sglang-101/sections/6-3-prefill-decode-disaggregation.md
---

## Situation

Uma equipe quer impedir que prompts longos pausem os streams de outros usuários, então divide `Qwen/Qwen3-8B` em um servidor de prefill na primeira L4 e um servidor de decode na segunda L4, atrás do roteador. As duas placas não têm RDMA, então o KV cache trafega via TCP. A segunda placa também executa pods de outra equipe.

Eles rodam o sweep de taxa fixa pelo roteador. A uma taxa fixa de 8 por segundo, o resumo imprime 240 requisições bem-sucedidas de 240 e throughput de saída de 751.85 tokens por segundo, maior que os 728.61 do melhor servidor único na mesma taxa. O slide está pronto. Um revisor lê o resumo mais uma vez e para em uma linha: o tempo médio até o primeiro token é 0.00 ms.

## Evidence

- [o backend de transferência e os dois pools de KV na inicialização](evidence/two-pools.txt)
- [o servidor de decode espera, a fila de transferência enche, a sessão morre](evidence/queue-fills.txt)
- [a contagem de transferências com falha e o resumo do benchmark a 8 requisições por segundo](evidence/the-summary-that-lied.txt)
- [as linhas de resumo do sweep com prefill na placa cheia e decode na placa compartilhada](evidence/sweep-summary-lines.txt)
- [o mesmo sweep com os papéis invertidos](evidence/the-swap.txt)

## Questions

1. Leia as duas linhas de pool. Qual assimetria elas descrevem, e o que ela faz com uma requisição que faz prefill em uma placa e decode na outra?
2. A linha de decode mostra 2 requisições em andamento e 19 pré-alocadas. Pelo que o servidor de decode está esperando, e o que se acumula no lado do prefill enquanto ele espera?
3. Depois que a sessão falhou, toda requisição posterior ainda contou como sucesso. Como um roteador pode retornar 200 sem texto, e quais dois números do resumo expõem isso?
4. A divisão invertida funcionou até 8 usuários e perdeu texto a partir de 16. O que isso diz sobre onde o pool pequeno machuca?
5. Escreva a regra que seu kit de benchmark aplica antes de imprimir um número de throughput.
6. Quando uma divisão prefill-decode vale seus novos modos de falha, e qual medição precisa existir antes de mantê-la?

## Walkthrough

Comece pelos pools. O servidor de prefill alocou um KV cache de 24,094 tokens, e o servidor de decode, na placa compartilhada, alocou 2,925 tokens. Uma requisição faz prefill no pool grande e depois precisa encontrar espaço no pequeno. O pool de decode comporta cerca de quatro requisições do nosso tamanho por vez, então quase toda requisição que o lado do prefill conclui precisa esperar por memória de decode.

A segunda listagem mostra a espera. O servidor de decode executou 2 requisições, com mais 19 pré-alocadas e esperando por memória. O prefill continuou produzindo KV caches para elas, e a via de transferência TCP para o decode encheu: o log conta 4,096 rejeições por fila cheia. Cerca de três minutos após o início do sweep, a sessão de transferência falhou. Toda transferência depois disso também falhou, de ambos os lados: o prefill não conseguiu enviar seu chunk de KV, e o decode não conseguiu obter o cache de uma instância de prefill que ele achava estar morta. A sessão nunca voltou.

A terceira listagem é a parte perigosa. O log de prefill registra 2,902 falhas de transferência, e o benchmark ainda conta cada uma das suas 240 requisições como sucesso nessa taxa, com 30,720 tokens gerados. Dois números entregam o problema. A contagem de tokens retokenizados é 0, então nenhum texto voltou para o cliente contar. O TTFT médio é 0.00 ms, porque nenhum primeiro token chegou. O roteador retornou 200 para uma requisição cujo decode nunca rodou, e o cliente contou o comprimento de saída pedido como gerado. Foi assim que um throughput de 751.85 veio de um servidor que não escreveu nada.

As linhas de resumo do sweep mostram que a divisão falhou cedo em toda carga. Com 2 usuários, apenas 512 de 2,048 tokens gerados voltaram como texto, e com 4 usuários nenhum voltou, enquanto o throughput impresso saltou para 2,516.97. O sweep de taxa fixa perdeu a maior parte do texto a partir de 0.5 requisições por segundo. A divisão invertida, com decode na placa cheia e prefill na compartilhada, funcionou de 1 a 8 usuários com todo token retokenizado. Com 16 usuários, 2,048 de 8,192 tokens voltaram como texto, e com 32 usuários nenhum voltou, enquanto o throughput impresso ainda lia 333.41. Logo o pool pequeno quebra a divisão de qualquer lado em que esteja, apenas mais tarde quando fica no lado do prefill.

## Resolution

Não há resultado medido para a divisão sob carga nesse par de placas, e a equipe não deve reivindicar um. A sessão de transferência entre os dois servidores falhou sob os pools assimétricos e não se recuperou, e o roteador então contabilizou respostas sem conteúdo como sucessos. A evidência foi capturada no SGLang 0.5.22 com seu `sgl-model-gateway`. O SGLang 1.0 substituiu esse gateway pelo `sgl-router`, e ninguém rodou essa divisão pelo novo roteador ainda. Não assuma que ele reporta o mesmo falso sucesso, nem assuma que ele o corrige.

Três correções seguem daqui. Primeiro, o kit de benchmark recusa qualquer execução em que toda requisição tenha tempo até o primeiro token igual a 0, e reporta `Total generated tokens (retokenized)` ao lado da contagem gerada em todo resumo. Segundo, uma divisão precisa de dois pools com tamanho compatível com o tráfego, o que a placa compartilhada não conseguia oferecer, e as métricas `sglang:num_transfer_failed_reqs_total` e `sglang:num_bootstrap_failed_reqs_total` precisam permanecer zeradas durante a execução. Terceiro, a equipe volta para um servidor único, mede a latência entre tokens quando prompts longos chegam, e só divide se essa medição mostrar interferência de prefill que cópias data-parallel atrás do roteador não consigam remover.

## Wrong turns

- "A divisão deu 751.85 tokens por segundo, mais que o servidor único." A contagem de tokens retokenizados foi 0. O throughput contou tokens que o cliente pediu, não tokens que chegaram.
- "240 requisições bem-sucedidas de 240 significa que o roteador e ambos os servidores estão saudáveis." O roteador retornou 200 para requisições cuja transferência havia falhado. Apenas a contagem retokenizada e o tempo do primeiro token mostram que o texto veio vazio.
- "Aumente o tamanho da fila de transferência para a via não rejeitar." A via encheu porque o decode só comportava duas requisições em um pool de 2,925 tokens. Uma fila maior apenas adia a mesma falha.
- "Dê a placa cheia ao decode, assim a divisão funciona." A divisão invertida perdeu texto a partir de 16 usuários e tudo em 32. O pool pequeno quebra a divisão em qualquer um dos lados, apenas em cargas diferentes.
- "Adicione uma quinta checagem depois, o slide é para hoje." Um número de throughput de uma execução sem texto não está atrasado, está errado. A regra de aceitação pertence ao kit antes do primeiro slide.

## Generalize

Um pipeline de dois serviços pode reportar sucesso na fronteira enquanto o trabalho nunca aconteceu, porque o componente que responde ao cliente não é o componente que falhou. Todo resumo de benchmark precisa verificar se a saída existe, não apenas se a requisição retornou, e toda arquitetura dividida precisa de uma linha de base de servidor único e de um contador de falhas de transferência antes que seu número signifique alguma coisa.

## Taught in

O manual do SGLang registra ambas as divisões na [página de desagregação](../../../manuals/sglang-101/sections/6-3-prefill-decode-disaggregation.md), apresenta o cliente de benchmark na [página de benchmark](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md) e o roteador na [página do roteador](../../../manuals/sglang-101/sections/6-4-sgl-model-gateway.md), o manual do vLLM cobre a mesma divisão na [página de prefill e decode](../../../manuals/vllm-101/sections/6-3-split-prefill-and-decode.md), e a [lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/docs/en.md) explica por que um cliente pode mentir.
