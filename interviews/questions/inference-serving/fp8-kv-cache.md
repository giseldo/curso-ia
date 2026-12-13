---
id: fp8-kv-cache
title: O que um KV cache FP8 compra e quanto custa
card: inference-serving
kind: tradeoff
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, design-review]
tags: [fp8, kv-cache, capacity, accuracy, attention-backend]
minutes: 10
lessons: []
manuals: [vllm-101#s-fit-more-users-with-an-fp8-kv-cache, sglang-101#s-quantization]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Seu servidor enfileira requisições porque o KV cache está cheio. Alguém sugere `--kv-cache-dtype fp8`. O que isso compra, o que pode custar e como você verifica ambos antes da produção?

## Short answer

Um KV cache FP8 armazena cada key e value em 1 byte em vez de 2, então a mesma memória comporta o dobro de tokens: para Qwen/Qwen3-8B um token cai de 144 KiB para 72 KiB, e um GiB comporta cerca de 14,600 tokens em vez de cerca de 7,300. Isso pode custar acurácia, porque FP8 precisa de uma escala por tensor e um checkpoint sem escalas roda com escala de 1.0, e pode mudar o backend de atenção, o que na nossa L4 quebrou a primeira inicialização. Verifique com uma execução de acurácia na sua própria tarefa e com o log de inicialização: em 500 questões do GSM8K nossa execução de KV FP8 pontuou 90.8 por cento contra 91.8 em BF16, com intervalos sobrepostos.

## Full answer

### O que ele compra

Apenas o cache muda; os pesos permanecem em BF16. Use a fórmula de KV com 1 byte por valor. Cabem o dobro de tokens, então cabem o dobro de usuários no mesmo comprimento, ou cada usuário pode ter um contexto duas vezes mais longo.

A mudança de velocidade é pequena. Com o pool mantido fixo em 24,096 tokens na nossa L4, um usuário obteve TPOT mediano de 101.8 ms contra 104.1 ms em BF16, 2.3 por cento mais rápido no mesmo clock de 210 MHz, e as faixas de seeds não se sobrepuseram. Em 32 usuários as faixas de seeds se sobrepuseram e a execução FP8 teve clock maior, então o manual não reivindica ganho ali. Duas coisas mudaram juntas naquela execução, o dtype do cache e o backend de atenção.

Um relato de campo mostra o efeito de capacidade em escala. Com cache BF16 um serviço produziu 1,558 tokens por segundo em 32 requisições concorrentes e ficou sem memória em 64. Com cache FP8 chegou a 2,192 tokens por segundo em 64, cerca de 41 por cento acima do melhor resultado BF16, enquanto ficou alguns por cento mais lento por token em toda concorrência em que ambos rodavam. Ele venceu porque couberam o dobro de requisições: o contexto mantido em memória foi de cerca de 686,000 para cerca de 1.37 milhão de tokens.

### O que ele custa

FP8 precisa de uma escala para cada tensor. Sem um arquivo de escalas, toda escala é 1.0. O vLLM registra `Using KV cache scaling factor 1.0` e o SGLang registra `Using FP8 KV cache but no scaling factors provided`. O time do vLLM trata uma escala de 1.0 como o pior caso para acurácia; nos testes deles a maioria dos modelos ficou perto de BF16, e uma família de modelos em um backend de latent-attention não ficou.

Nossa própria checagem, em 2026-10-23, rodou as primeiras 500 questões do GSM8K, 8-shot e greedy, na L4. Qwen3-8B não tem escalas de KV, então as execuções de KV FP8 usaram escala de 1.0:

| Motor | Config | Corretas | Acurácia | Intervalo Wilson 95 por cento |
|---|---|---|---|---|
| vLLM | BF16 | 459/500 | 91.8% | 89.1 to 93.9 |
| vLLM | FP8 KV cache | 454/500 | 90.8% | 87.9 to 93.0 |
| SGLang | BF16 | 458/500 | 91.6% | 88.8 to 93.7 |
| SGLang | FP8 KV cache | 458/500 | 91.6% | 88.8 to 93.7 |

Todo intervalo sobrepõe o intervalo BF16, então essa execução não mostrou diferença. Com 500 questões ela não pode descartar uma perda de alguns pontos. É um modelo e um benchmark. Um modelo com outro layout de atenção pode perder mais.

### A armadilha do backend em uma L4

A primeira inicialização FP8 na nossa L4 falhou. O FlashAttention no vLLM 0.31.0 lê um cache FP8 apenas em GPUs de data center Hopper e Blackwell, e a L4 é uma GPU Ada, SM 8.9. Então o vLLM mudou para o FlashInfer, que compila seus kernels na primeira inicialização, e essa compilação falhou no nosso nó. A correção foi `--attention-backend TRITON_ATTN`, que lê FP8 e não precisa de compilação, com `VLLM_USE_FLASHINFER_SAMPLER=0` pelo mesmo motivo. Leia a linha do backend de atenção após toda mudança no dtype do cache.

### Verifique se suas escalas carregam

1. Busque no índice de pesos do checkpoint por nomes de tensores que terminam em `k_scale` ou `v_scale`. Para um checkpoint com índice, nenhuma saída significa sem escalas. Um checkpoint com um único arquivo de pesos não tem índice; para ele, liste os nomes dos tensores com o pacote Python `safetensors`.
2. Leia o log de inicialização em busca do aviso de escala. Se o checkpoint tem escalas e o aviso ainda aparece, o loader as descartou. Na versão 0.31.0 uma família de modelos nunca carrega suas escalas de KV, e a issue está aberta.
3. Rode seus próprios prompts com e sem FP8 e compare as respostas antes de ir para produção.

O checkpoint FP8 de Qwen3-30B-A3B lista escalas de pesos e nenhuma escala de KV, então escalas de pesos não implicam escalas de KV.

### A ordem das checagens

1. O pool é o limite? Leia o uso de cache e a fila. Se o pool tiver espaço, mantenha o dtype do modelo.
2. Busque no checkpoint por escalas de KV.
3. Inicie o servidor e leia a linha do backend e o aviso de escala.
4. Rode uma checagem de acurácia na sua própria tarefa.
5. Meça a velocidade no mesmo clock, e espere pouca mudança por token.

## Follow-ups

- **Level 2:** O pool tem espaço e as requisições não enfileiram. Você ainda troca? Expected: não; o dtype do cache é uma decisão de capacidade, e com espaço no pool ele não compra nada e ainda carrega os riscos de acurácia e de backend.
- **Level 3:** O aviso de escala aparece embora o checkpoint tenha tensores k_scale. O que isso significa? Expected: o loader descartou as escalas; na versão 0.31.0 uma família de modelos nunca carrega suas escalas de KV e a issue está aberta, então o servidor roda com escala 1.0 até que você mude o checkpoint ou a versão.
- **Level 3:** Por que o primeiro boot em FP8 falhou na L4 e não em uma GPU de data center? Expected: o backend de atenção padrão lê um cache FP8 apenas em GPUs de data center Hopper e Blackwell, então o vLLM caiu para um backend que compila seus kernels na primeira inicialização, e essa compilação falhou; o backend Triton lê FP8 e pula a compilação.
- **Level 4:** A checagem no GSM8K deu 91.8 contra 90.8 por cento, e os dois intervalos se sobrepõem. O que você pode concluir? Expected: essa execução não mostrou diferença e não pode descartar uma perda de alguns pontos; é um modelo e um benchmark, então rode a mesma checagem no seu modelo e tarefa, e espere que um modelo com outro layout de atenção perca mais.

## Wrong answers

- "KV FP8 corta a memória pela metade, então dobra o throughput." Ele dobra os tokens que cabem; no relato de campo ficou alguns por cento mais lento por token em toda carga em que ambos os caches rodavam, e só venceu porque o cache BF16 esgotou em 64 requisições.
- "O checkpoint é FP8, então as escalas de KV estão lá." Escalas de pesos e escalas de KV são tensores diferentes; o checkpoint FP8 de Qwen3-30B-A3B lista escalas de pesos e nenhuma k_scale ou v_scale, então seu cache rodou com escala 1.0.
- "Acurácia é uma propriedade do modelo, então teste uma vez." A perda depende do modelo, do layout de atenção e da tarefa; uma família que precisa de escalas calibradas perdeu acurácia com escala 1.0 enquanto a maioria dos modelos ficou perto de BF16 nos mesmos testes.
- "O backend de atenção não importa para o dtype do cache." Na L4 a mudança de dtype moveu o vLLM para outro backend e a inicialização falhou; leia a linha do backend após toda mudança no dtype do cache.

## Taught in

[Acomode mais usuários com um KV cache FP8](../../../manuals/vllm-101/sections/2-4-fit-more-users-with-an-fp8-kv-cache.md) e [a seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) medem o pool, a velocidade e a acurácia no GSM8K em ambos os motores.
