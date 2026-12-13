---
id: smaller-prefill-chunks
title: O bloco de prefill deveria ser menor?
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer]
rounds: [design-review, ml-depth]
tags: [chunked-prefill, mixed-chunk, p99-itl, moe, scheduler]
minutes: 10
lessons: []
manuals: [sglang-101#s-the-scheduler-loop-and-schedule-policy, vllm-101#s-keep-long-prompts-from-stalling-short-ones]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Prompts longos fazem o fluxo pausar para os outros usuários do seu servidor SGLang. Uma página de ajuste diz para reduzir `--chunked-prefill-size`, para que passos de decode rodem com mais frequência entre os pedaços de um prompt longo. Você seguiria? O que o manual descobriu quando tentou e o que você tentaria em vez disso?

## Short answer

Não sem uma medição, porque o bloco pequeno não ajudou em nenhuma das duas placas nas execuções do manual. No GB10 a uma taxa baixa de chegada um bloco de 1,024 piorou o ITL P99, 1,977 contra 929 ms com o padrão de 8,192, e em taxas mais altas todos os tamanhos de bloco empataram. Eu tentaria primeiro `--enable-mixed-chunk`, que coloca os tokens de decode no batch de prefill, e mediria sua troca: no GB10 ele cortou o ITL P99 em 15 a 19 por cento e em 1 e 2 requisições por segundo elevou o primeiro token mediano em 49 a 74 por cento.

## Full answer

### A regra por trás do conselho

O escalonador roda um batch de prefill sempre que pode admitir algo e, caso contrário, um passo de decode. Chunked prefill divide um prompt longo em pedaços de no máximo o tamanho do bloco, um pedaço por batch de prefill. O padrão depende da memória da GPU: 4,096 em uma L4 de 22 GB e 8,192 no GB10. O conselho assume que mais pedaços dão aos passos de decode mais turnos.

### O que o manual mediu

Cada execução enviou 48 prompts de 1,024 a 4,096 tokens com 256 tokens de saída, a uma taxa Poisson de 0.5, 1 ou 2 por segundo, três seeds:

| GPU, modelo | Bloco | Taxa por segundo | Output tok/s | TTFT mediano | ITL P99 |
|---|---|---|---|---|---|
| GB10, Qwen3-30B-A3B | 8,192 | 0.5 | 70.1 | 892 ms | 929 ms |
| GB10, Qwen3-30B-A3B | 1,024 | 0.5 | 68.1 | 1,253 ms | 1,977 ms |
| GB10, Qwen3-30B-A3B | 8,192 | 2 | 129.3 | 269 ms | 312 ms |
| GB10, Qwen3-30B-A3B | 1,024 | 2 | 130.1 | 256 ms | 260 ms |
| L4, Qwen3-8B | 4,096 | 0.5 | 48.8 | 20.9 s | 2,227 ms |
| L4, Qwen3-8B | 1,024 | 0.5 | 56.5 | 19.9 s | 1,419 ms |

Em 1 e 2 por segundo no GB10 os tamanhos ficaram dentro da dispersão das seeds um do outro. Em 0.5 por segundo o bloco pequeno perdeu, e as faixas de seeds não se sobrepuseram. Na L4 a carga de trabalho era maior do que a placa conseguia atender em qualquer taxa: a saída ficou entre 49 e 59 tokens por segundo e o primeiro token levou de 20 a 47 segundos. O bloco de 1,024 teve o menor pior intervalo, 1.4 contra 2.2 s, mas rodou na mais fria de duas placas a um clock 31 por cento maior, então o par não separa o bloco da placa.

### Por que o bloco pequeno perdeu em um modelo mixture-of-experts

Cada bloco de um prompt carrega os pesos dos especialistas escolhidos novamente. Um estudo de 2025 sobre chunked prefill nesses modelos mediu até 39 por cento mais tráfego de memória pelas cargas extras. Com um bloco de 1,024 um prompt de 4,096 tokens roda como até quatro blocos, e cada um lê os especialistas novamente. O manual não mediu o tráfego dos especialistas, então isso é uma leitura e não um resultado.

### Por que nada ajudou na L4

O prefill vence sempre que o escalonador pode admitir algo. Com fila cheia, um bloco menor apenas adiciona mais turnos de prefill à frente dos passos de decode, e o fluxo continua esperando. O manual espera que a correção seja mais capacidade de prefill ou menos prompts longos por segundo, e não testou isso.

### O bloco misto

`--enable-mixed-chunk` coloca os tokens de decode no batch de prefill, para que um passo de decode não espere por um turno de prefill. No GB10, contra uma execução padrão do mesmo dia:

| Taxa por segundo | ITL P99, padrão / misto | TTFT mediano, padrão / misto | Output tok/s, padrão / misto |
|---|---|---|---|
| 0.5 | 922 / 781 ms | 841 / 910 ms | 70.9 / 72.1 |
| 1 | 219 / 177 ms | 244 / 362 ms | 108.8 / 112.6 |
| 2 | 261 / 221 ms | 238 / 416 ms | 133.2 / 138.1 |

Um fluxo mais suave e um primeiro token mais lento. O ITL P99 caiu de 15 a 19 por cento, fora da dispersão das seeds em 0.5 e 2 por segundo. O TTFT mediano subiu de 49 a 74 por cento em 1 e 2 por segundo, fora da dispersão. Na L4 a flag mudou o ITL P99 em 5 a 8 por cento, dentro da dispersão, porque a fila ditou o ritmo. A placa decidiu se você obtém a troca.

### A outra direção falha na inicialização

Com um bloco de 8,192 na L4 o servidor encerrou durante a captura de grafos. O pool ocupou os mesmos 24,094 tokens de antes, e o grafo de prefill para 8,192 tokens precisou de mais do que os 2.33 GB que restavam. A última linha de log é um assert interno do PyTorch que pede um relato de bug. O erro real é a linha de falta de memória duas linhas acima dela.

### A mesma troca no vLLM

O vLLM não tem tamanho de bloco separado. Seu orçamento de tokens cumpre o mesmo papel, e em carga baixa um orçamento de 16,384 elevou o ITL P99 em 39 por cento contra 2,048 no GB10. Ambos os motores trocam o primeiro token de prompts longos pelos intervalos no fluxo, e o melhor valor se move com a carga.

## Follow-ups

- **Level 3:** Por que um bloco pequeno custaria mais quando o modelo roteia cada token para poucos especialistas do que em um modelo denso? Expected: cada bloco lê os pesos dos especialistas escolhidos novamente, então quatro blocos podem ler os especialistas quatro vezes; um modelo denso lê os mesmos pesos uma vez por passo de qualquer jeito.
- **Level 3:** Na L4 nenhuma das duas flags moveu o fluxo. Por que não? Expected: a placa não conseguia acompanhar os prompts, então o prefill ganhou todo turno que pôde; um bloco menor apenas adicionou turnos de prefill à frente dos passos de decode, e a correção é mais capacidade de prefill ou menos prompts longos por segundo.
- **Level 4:** Você sobe o bloco para 8,192 na L4 e o processo cai ao subir com um assert pedindo relato de bug. O que aconteceu? Expected: o grafo de prefill para 8,192 tokens precisou de mais memória do que os 2.33 GB que o pool deixou; o assert é a última linha, e a linha de falta de memória acima dela é a causa.

## Wrong answers

- "Blocos menores sempre suavizam o fluxo." No GB10 a 0.5 requisições por segundo o bloco de 1,024 elevou o ITL P99 de 929 para 1,977 ms, e em taxas maiores os tamanhos empataram.
- "O bloco misto é de graça." Ele trocou um fluxo mais suave por um primeiro token mais lento: o TTFT mediano subiu 49 a 74 por cento em 1 e 2 requisições por segundo no GB10.
- "O assert do PyTorch na inicialização é um bug do PyTorch." O erro real é a linha de falta de memória duas linhas acima dele; o grafo de prefill para o bloco maior não coube na memória que o pool deixou.
- "Um bloco maior não precisa de mais memória porque o pool é o mesmo." O pool permaneceu em 24,094 tokens, mas o grafo de prefill capturado para 8,192 tokens precisou de mais do que os 2.33 GB que restavam.

## Taught in

[O loop do escalonador e --schedule-policy](../../../manuals/sglang-101/sections/2-2-the-scheduler-loop-and-schedule-policy.md) traz as varreduras de bloco e bloco misto, e [Evite que prompts longos travem os curtos](../../../manuals/vllm-101/sections/3-3-keep-long-prompts-from-stalling-short-ones.md) mede a mesma troca no vLLM.
