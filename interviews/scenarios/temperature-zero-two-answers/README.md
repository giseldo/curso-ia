---
id: temperature-zero-two-answers
title: Temperatura 0 ainda gerou duas respostas
card: scenarios
kind: incident
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [determinism, greedy, batch-invariance, prefix-cache, dtype, evals]
minutes: 25
lessons: []
manuals: [sglang-101#s-deterministic-inference-and-logprobs, vllm-101#s-get-reproducible-outputs, sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: []
related: [scenarios/prefix-cache-inflated-benchmark]
updated: 2026-11-03
system:
  version: SGLang 0.5.22 and vLLM 0.31.0
  model: Qwen/Qwen3-30B-A3B-Instruct-2507 on the GB10, and Qwen/Qwen3-8B-FP8 and Qwen/Qwen3-0.6B on the L4
  hardware: uma GB10 com 128 GB de memória unificada, e a segunda L4 compartilhada de um nó com duas GPUs
source:
  - manuals/sglang-101/capture/gpu/out-gb10/determinism.txt
  - manuals/sglang-101/capture/gpu/out-gb10/deterministic-determinism.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-deterministic.log
  - manuals/sglang-101/capture/gpu/out-l4/livecheck-2026-10-23.txt
  - manuals/vllm-101/capture/gpu/out-l4/greedy-output-cache-batch-dtype.txt
  - manuals/vllm-101/capture/gpu/out-l4/batch-invariant-cost.txt
  - manuals/vllm-101/capture/gpu/out-l4/livecheck-2026-10-22.txt
---

## Situation

Um time de avaliação executa seu benchmark duas vezes contra o endpoint de serving do time, com temperatura 0, com uma lista de prompts idêntica em ordem idêntica. As duas pontuações diferem em cerca de um ponto. Eles pegam uma pergunta cuja resposta mudou e a enviam sozinha, duas vezes. Os dois textos são idênticos. Então a enviam sozinha cinco vezes e dentro de um lote de 16 cinco vezes, contra um servidor GB10 que roda um modelo com camadas mixture-of-experts. A primeira das cinco requisições isoladas dá um texto. As quatro seguintes dão outro texto, que se separa do primeiro após algumas centenas de caracteres. Todas as cinco requisições em lote dão o primeiro texto novamente.

O chamado diz que os pesos ou o tokenizer devem estar corrompidos, porque temperatura 0 é determinística por definição.

## Evidence

- [o resumo da sonda no servidor padrão da GB10](evidence/probe-summary-default.txt)
- [a mesma sonda na L4, servidor padrão contra a flag determinística](evidence/probe-on-the-l4.txt)
- [três linhas de inicialização do servidor da GB10 com a flag determinística](evidence/what-the-flag-switched.txt)
- [o resumo da sonda com a flag determinística na GB10](evidence/probe-summary-deterministic.txt)
- [quantas saídas greedy mudaram com o estado do cache e com o lote, ambas as engines](evidence/cache-and-batch.txt)
- [quantas saídas greedy mudaram entre BF16 e FP16](evidence/dtype.txt)
- [o custo de velocidade do modo invariante a lote no vLLM, clock travado](evidence/batch-invariant-cost.txt)

## Questions

1. Temperatura 0 pega o token com maior logit. O que pode mudar os logits de um prompt entre duas requisições em uma engine de serving, quando nada na requisição muda?
2. Na sonda da GB10 a primeira das cinco requisições isoladas diferiu das quatro seguintes, e as requisições em lote coincidiram com a primeira. Explique ambos os fatos com um mecanismo.
3. Na L4 o servidor padrão deu três textos: A, B, B, B, B, depois C, B, B, B, B. O que o lote acrescentou?
4. A flag determinística fez todas as dez requisições coincidirem. Liste o que ela trocou, e o que cada troca custa.
5. A tabela de contagens separa três causas. Qual delas um reset de cache corrige, qual precisa de kernels invariantes a lote e qual não é bug nem corrigível por flag?
6. Escreva o protocolo para uma avaliação que precisa repetir exatamente, e diga do que você abre mão por isso.

## Walkthrough

A adição em ponto flutuante não é associativa. Uma multiplicação de matrizes, uma softmax ou uma norma divide suas somas em tiles, e muitos kernels escolhem a divisão pelo tamanho do lote e pelo caminho que o prompt percorre. Uma diferença no último bit pode mudar qual token tem o maior logit, e após um token diferente todo token posterior é condicionado em um texto diferente. Portanto a requisição não mudou, a aritmética ao redor dela mudou.

O primeiro resumo tem três contagens. Cinco envios sozinhos deram dois textos distintos, cinco envios em lote deram um, e todos os cinco textos em lote bateram com o primeiro envio sozinho. Nossa leitura, do manual: a primeira requisição calculou seu prompt do zero, e as quatro seguintes encontraram o prompt no radix cache e percorreram outro caminho de prefill. Os 238 caracteres que os dois textos compartilham são os tokens antes de o primeiro bit virar. A sonda na L4 acrescenta o lote. No servidor padrão o padrão foi A, B, B, B, B, C, B, B, B, B: o primeiro envio sozinho divergiu dos outros quatro, e uma requisição em lote caiu em um terceiro texto. O lote mudou a divisão em tiles mais uma vez.

A terceira listagem mostra o que a flag fez na inicialização da GB10. O backend de amostragem passou para o sampler do PyTorch. Sem nenhum backend de atenção informado, o servidor caiu para o FlashInfer e listou os seis backends que o modo aceita. E o radix cache foi desligado, porque nessa versão o cache não é compatível com o FlashInfer em modo determinístico. Na L4 a mesma flag caiu para `fa3`, que mantém o radix cache ligado. O quarto resumo é o resultado na GB10: um texto distinto isolado, um no lote, e todos os cinco em lote coincidindo com o isolado. O preço na GB10 foi 18 por cento do throughput na concorrência 8, de 78.92 para 64.83 tokens por segundo, com a mediana de tempo por token subindo de 97.30 para 117.43 ms, e a carga pagou de novo por todo prefixo repetido.

A quinta listagem separa as causas com um usuário. Uma repetição após flush de cache mudou 0 de 32 saídas, assim como uma repetição com o cache desligado, nas duas engines. Os mesmos prompts contra um cache quente mudaram 21 de 32 saídas em uma engine e 11 de 32 na outra. Com 64 requisições enviadas de uma vez, duas execuções com o cache desligado ainda diferiram em 27 de 64 e 50 de 64 saídas, então o lote sozinho mudou a maioria das saídas e o efeito do cache não pôde ser separado nessa carga. A listagem de dtype é a terceira causa: BF16 contra FP16 mudou 51 de 64 e 48 de 64 saídas no modelo pequeno, e uma repetição no mesmo dtype não mudou nenhuma. A última listagem é o custo da correção da outra engine. Com o clock travado, o modo invariante a lote deixou o tempo por token 2.4 vezes mais longo com um usuário no modelo pequeno e 1.4 vezes com 8 usuários no modelo 8B, com 58 e 27 por cento menos saída. A sonda nessa engine deu texto idêntico isolado e em lote de 32 com o modo ligado, e texto diferente com ele desligado.

## Resolution

Os pesos e o tokenizer estavam intactos. Uma repetição após um flush de cache deu texto idêntico para todo prompt. Três causas mudaram as pontuações: o prefix cache, que percorreu um caminho de prefill diferente para um prompt quente, o lote em que cada requisição caiu e o dtype, que o time não havia mantido fixo entre os dois endpoints.

Quando uma avaliação exige repetição idêntica, dê flush no cache ou reinicie o servidor entre as duas execuções, mantenha o dtype, a versão da engine e o hardware iguais, e execute uma requisição por vez. Isso entrega repetição exata sem nenhuma flag. Sob carga, ligue o modo determinístico ou o modo invariante a lote e pague por isso: 18 por cento do throughput na GB10 na concorrência 8, e de 1.4 a 2.4 vezes o tempo por token na outra engine. Defina uma seed de amostragem em toda requisição que faz amostragem. Compare saídas token a token, não apenas pontuações, e rode o teste de determinismo da engine no seu modelo, no seu backend e no seu layout paralelo antes de confiar nele. Deixe o modo desligado para o tráfego de produção, onde o cache e os kernels mais rápidos valem mais do que bits idênticos.

## Wrong turns

- "Os pesos ou o tokenizer estão corrompidos." Uma repetição após flush de cache mudou 0 de 32 saídas em ambas as engines, então todo texto coincidiu. Pesos corrompidos não se curam com um flush.
- "Defina uma seed e o problema some." Decodificação greedy não faz amostragem alguma, e a engine já fixa uma seed. A ordem das somas mudou, e uma seed não toca nisso.
- "Ligue a flag determinística em produção." Custou 18 por cento do throughput na concorrência 8 e desligou o radix cache no backend padrão. Pague isso para avaliações e rollouts, não para usuários.
- "As pontuações diferem em menos de um ponto, então as execuções concordam." Duas execuções podem cair na mesma pontuação com saídas diferentes, e a próxima execução pode cair em outro lugar. Compare os tokens.
- "Temperatura 0 é determinística por definição." Ela escolhe o maior logit, e os logits mudaram com o estado do cache, o lote e o dtype. A GB10 deu dois textos a partir de um prompt sem nada mudado na requisição.

## Generalize

Determinismo é uma propriedade da execução inteira, não da regra de amostragem. Qualquer mudança no lote, no estado do cache, no tipo de dado, no kernel ou no hardware pode mover um logit em um bit e o texto em um parágrafo. Decida quais desses você mantém fixos, meça quanto a correção custa e escreva a configuração do cache e os tokens em cache ao lado de todo resultado de avaliação.

## Taught in

O manual do SGLang executa a sonda e lista as chaves na [página de inferência determinística](../../../manuals/sglang-101/sections/4-6-deterministic-inference-and-logprobs.md) e traz a rota de flush na [sua página de benchmark](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md), e o manual do vLLM conta as três causas e precifica sua própria correção na [página de reprodutibilidade](../../../manuals/vllm-101/sections/3-8-get-reproducible-outputs.md).
