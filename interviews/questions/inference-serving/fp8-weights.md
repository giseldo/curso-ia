---
id: fp8-weights
title: Quando um checkpoint FP8 compensa
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [design-review, ml-depth]
tags: [fp8, quantization, throughput, gsm8k, kv-pool]
minutes: 10
lessons: []
manuals: [vllm-101#s-fit-a-bigger-model-with-fp8-weights, sglang-101#s-quantization]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Seu servidor Qwen/Qwen3-8B em BF16 cabe em uma L4, mas apenas com um pool de KV pequeno. O publicador do modelo também oferece um checkpoint FP8. Quando o checkpoint FP8 compensa, o que ele faz com a velocidade e o que nossa checagem no GSM8K diz sobre o custo?

## Short answer

Pesos FP8 armazenam a maioria dos parâmetros em 1 byte em vez de 2, então liberam memória que o motor entrega ao pool de KV, e em uma GPU com aritmética FP8 também aceleram o trabalho de matriz. Na nossa L4 com clock travado e o pool mantido fixo, o checkpoint FP8 deu 284.7 contra 208.8 tokens de saída por segundo em 32 usuários, 36 por cento a mais, e cortou o tempo por token em 30 por cento. Em 500 questões do GSM8K ele pontuou 90.6 por cento contra 91.8 em BF16, 1.2 pontos abaixo com intervalos sobrepostos, então a execução não mostrou perda e não pode descartar alguns pontos.

## Full answer

### Sirva-o

Sirva o checkpoint publicado como qualquer modelo, `Qwen/Qwen3-8B-FP8`, e não passe nenhuma flag. O vLLM lê o método de quantização da configuração do checkpoint. O SGLang faz o mesmo, e uma flag `--quantization` que não bate com o checkpoint levanta erro na inicialização, exceto para alguns pares compatíveis conhecidos. Se não existir checkpoint FP8, o vLLM pode quantizar um modelo BF16 ao carregar; o manual não testou esse caminho.

### Saiba o que sua GPU executa

A L4 é uma GPU Ada, SM 8.9, e tem aritmética FP8, então a matemática de matrizes roda em FP8 e a velocidade pode subir junto com a memória livre. GPUs anteriores a Ada, como a A100, não têm aritmética FP8. Nelas o vLLM mantém os pesos em FP8 e roda um kernel weight-only: você mantém a economia de memória e espera menos ganho de velocidade. O manual não testou uma GPU dessas.

### O resultado na L4

A sessão travada em 900 MHz, duas seeds cada, o pool mantido em 24,096 tokens em ambas as execuções:

| Usuários | TPOT mediano, BF16 / FP8 | Output tok/s, BF16 / FP8 | Clock SM mediano, BF16 / FP8 |
|---|---|---|---|
| 32 | 119.9 / 83.8 ms | 208.8 / 284.7 | 881 / 900 MHz |
| 1 | not compared / 35.3 ms | not compared / 25.4 | 210 / 900 MHz |

Em 32 usuários as faixas de seeds não se sobrepuseram para nenhum dos números, e o clock de BF16 foi cerca de 2 por cento menor, muito menos que a diferença. Com um usuário a execução BF16 caiu para 210 MHz porque a GPU sofreu throttling, então as duas não são comparadas.

### O que ele libera

O teste de velocidade manteve o pool fixo, então não mediu o pool maior. O ganho de espaço vem dos bytes. As execuções do SGLang na mesma L4 deixaram o pool crescer e mudaram os pesos e o cache juntos: o pool foi de 24,094 tokens em BF16 para 142,369 com pesos FP8 e cache FP8, 5.91 vezes mais, e a saída em 64 usuários foi de 255.40 para 736.22 tokens por segundo, porque o pool BF16 estava cheio e o pool FP8 não. Com um usuário o FP8 ainda foi mais rápido, 39.65 contra 60.16 ms por token, porque o decode lê todo peso para todo token e pesos FP8 têm metade dos bytes.

No GB10 com Qwen3-30B-A3B o par FP8 fez o mesmo: os pesos foram de 57.75 para 29.75 GB, o tempo de carregamento de 323.61 para 152.29 s e o pool de 227,243 para 1,083,008 tokens, 4.77 vezes mais, porque os pesos menores liberaram memória e cada token ocupou metade dos bytes. O throughput foi de 1.73 a 1.88 vezes maior em toda concorrência, porque o decode naquela máquina lê pesos de uma memória com largura de banda modesta.

### A checagem de acurácia

As primeiras 500 questões do GSM8K, 8-shot e greedy, na L4 em 2026-10-23:

| Motor | Config | Corretas | Acurácia | Intervalo Wilson 95 por cento |
|---|---|---|---|---|
| vLLM | BF16 | 459/500 | 91.8% | 89.1 to 93.9 |
| vLLM | FP8 weights | 453/500 | 90.6% | 87.7 to 92.9 |
| vLLM | FP8 weights + FP8 KV | 453/500 | 90.6% | 87.7 to 92.9 |
| SGLang | BF16 | 458/500 | 91.6% | 88.8 to 93.7 |
| SGLang | FP8 weights | 456/500 | 91.2% | 88.4 to 93.4 |
| SGLang | FP8 weights + FP8 KV | 460/500 | 92.0% | 89.3 to 94.1 |

Todos os intervalos se sobrepõem. A execução não mostrou diferença, e com 500 questões não pode descartar uma perda de alguns pontos. É um modelo e um benchmark. Rode seus próprios prompts em ambos os checkpoints antes da produção.

### Quando não compensa

- O pool tem espaço e a GPU não tem aritmética FP8: pouco ganho para o risco.
- Uma tarefa que depende de cadeias longas de raciocínio: rode sua própria checagem primeiro.
- O modelo ainda não cabe em FP8: um checkpoint de 4 bits armazena a maioria dos pesos em cerca de meio byte, e em uma placa de 24 GB essa é a forma comum de servir um modelo 14B. Um modelo de 4 bits pode perder mais acurácia que FP8, e a perda depende do modelo e do método.

## Follow-ups

- **Level 3:** O pool foi mantido fixo no teste de velocidade. O que isso escondeu e o que mostrou? Expected: escondeu o pool maior que o FP8 libera, então o teste mostra apenas a mudança de velocidade; o ganho de espaço vem dos bytes, e a execução do SGLang que deixou o pool crescer foi de 24,094 para 142,369 tokens com cache FP8 também.
- **Level 3:** Por que a linha de um usuário não foi comparada? Expected: a execução BF16 caiu para 210 MHz, abaixo da trava de 900 MHz, porque a GPU sofreu throttling; uma trava limita o teto do clock e não pode impedir um throttle, então as duas execuções ficaram em clocks diferentes.
- **Level 4:** No GB10 o par FP8 quase dobrou a velocidade em toda carga, enquanto um relato de campo de apenas cache FP8 foi um pouco mais lento por token. Concilie os dois. Expected: o GB10 decodifica de uma memória com largura de banda modesta, então metade dos bytes de peso deu quase o dobro da velocidade; um cache FP8 sozinho não muda bytes de peso e adiciona o trabalho de escala, então vence em capacidade e não em velocidade por token.

## Wrong answers

- "FP8 sempre acelera o decode." Apenas em uma GPU com aritmética FP8, como Ada, Hopper e Blackwell; em uma A100 o vLLM mantém os pesos em FP8 e roda um kernel weight-only, então você mantém a economia de memória e espera menos ganho de velocidade.
- "Passe --quantization fp8 por segurança." O vLLM lê o método da configuração do checkpoint, e no SGLang uma flag que não bate com o checkpoint levanta erro na inicialização, então não passe flag para um checkpoint publicado.
- "Uma queda de 1.2 pontos no GSM8K significa que FP8 perde acurácia." Os dois intervalos se sobrepõem, então essa execução não mostrou diferença; ela também não pode descartar uma perda de alguns pontos, razão pela qual você roda seus próprios prompts em ambos os checkpoints.
- "Se FP8 é bom, 4 bits é duas vezes melhor." Um modelo de 4 bits pode perder mais acurácia que um modelo FP8, e a perda depende do modelo e do método; use quando o modelo não couber em FP8, como um modelo 14B em uma placa de 24 GB, e teste-o.

## Taught in

[Acomode um modelo maior com pesos FP8](../../../manuals/vllm-101/sections/2-5-fit-a-bigger-model-with-fp8-weights.md) e [a seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) trazem as execuções em L4 e GB10 e a tabela do GSM8K.
