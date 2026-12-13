---
id: temperature-zero-two-answers
title: Temperatura zero deu duas respostas diferentes
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [ml-depth, debugging]
tags: [determinism, batch-invariance, prefix-cache, greedy, seed]
minutes: 8
lessons: []
manuals: [vllm-101#s-get-reproducible-outputs, sglang-101#s-deterministic-inference-and-logprobs]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você executa o mesmo conjunto de avaliação duas vezes em temperatura 0 em um motor de serving e as pontuações diferem. Você envia um prompt que falhou sozinho e obtém uma resposta, depois o envia dentro de um batch ocupado e obtém outra. Nada na requisição mudou. Explique o que mudou e o que uma seed consegue e não consegue corrigir.

## Short answer

O batch mudou a aritmética. A soma em ponto flutuante não é associativa, e os kernels dividem suas somas pelo batch size, então a mesma requisição soma seus números em ordem diferente em um batch de 3 do que em um batch de 30; uma mudança no último bit pode virar o logit principal, e todo token posterior segue um texto diferente. O prefix cache faz o mesmo, porque uma requisição que reutiliza blocos em cache percorre um caminho de prefill diferente, e o mesmo vale para o dtype. Uma seed fixa apenas os sorteios aleatórios da amostragem, então não basta: offline, rode o motor em um único processo com a mesma ordem; online, use o modo invariante a batch e pague seu custo de velocidade.

## Full answer

### Quatro coisas que mudam uma requisição

- **O batch.** Multiplicações de matrizes, softmax e normalizações dividem suas somas em blocos (tiles), e muitos kernels escolhem a divisão pelo batch size.
- **O agendamento.** Em um servidor multiprocesso, a temporização das requisições decide em qual batch cada uma entra.
- **O prefix cache.** Uma requisição que reutiliza blocos em cache calcula seu prompt de forma diferente de uma requisição sem acerto.
- **O dtype.** BF16 e FP16 arredondam cada número de forma diferente, então o mesmo modelo escreve textos diferentes nos dois.

A seed do vLLM tem padrão 0 e não pode ser desativada, porque o modo de speculative decoding precisa que todo worker amostre os mesmos tokens. Portanto uma seed está sempre lá, e não basta por si só.

### O que o manual contou

Saídas greedy de Qwen3-0.6B, 32 questões do ShareGPT após um system prompt compartilhado de cerca de 170 tokens, 128 tokens de saída, comparadas token por token entre duas execuções. O número entre parênteses é a posição mediana do primeiro token que difere:

| Comparação | SGLang | vLLM |
|---|---|---|
| repetição após flush contra fresca | 0 of 32 | 0 of 32 |
| cache desligado contra cache desligado | 0 of 32 | 0 of 32 |
| fresca contra cache aquecido | 21 of 32 (45) | 11 of 32 (57) |
| cache ligado contra cache desligado | 25 of 32 (26) | 21 of 32 (48) |

Com um usuário e o mesmo estado de cache, o texto se repetiu exatamente. Um cache aquecido mudou 21 de 32 saídas no SGLang e 11 de 32 no vLLM. Com 64 usuários enviados de uma vez, duas execuções com cache desligado ainda diferiram, em 27 de 64 saídas no SGLang e 50 de 64 no vLLM: o batch sozinho mudou a maioria das saídas. BF16 contra FP16 com um usuário mudou 48 de 64 saídas no vLLM e 51 de 64 no SGLang para o modelo 0.6B, e 56 e 57 de 64 para Qwen3-1.7B.

A sondagem do SGLang no GB10 prova o ponto em um prompt. Enviado cinco vezes sozinho e cinco vezes dentro de um batch de 16 com temperatura 0, o servidor padrão escreveu dois textos, que divergiram após 238 caracteres. A primeira requisição sozinha havia calculado seu prompt do zero; as quatro seguintes o encontraram no radix cache. Com o modo determinístico ligado, todas as dez requisições escreveram o mesmo texto.

### O que corrige

| Caso | Correção | Custo |
|---|---|---|
| Avaliações offline com a classe `LLM` | `VLLM_ENABLE_V1_MULTIPROCESSING=0`, a mesma seed, os mesmos prompts na mesma ordem | o motor roda no seu processo, então o agendamento se repete |
| Um servidor ao vivo | `VLLM_BATCH_INVARIANT=1`, ou `--enable-deterministic-inference` no SGLang | kernels mais lentos para toda requisição |
| Avaliações greedy que precisam bater exatamente | amostragem greedy mais um dos dois acima | como acima |

Toda correção também precisa do mesmo hardware, mesma versão do motor e mesmas configurações. No SGLang a flag substitui os operadores de matriz, softmax, normalização e multiplicação em batch por kernels invariantes a batch, força o amostrador simples, fixa a ordem de all-reduce sob paralelismo de tensor, aceita apenas alguns backends de atenção, desliga o radix cache a menos que o backend o suporte e dá a toda requisição sem `sampling_seed` a seed 42.

### Como testar

Rode a mesma avaliação duas vezes e compare as saídas token por token, não apenas a pontuação. Limpe o prefix cache ou reinicie o servidor antes de cada sondagem. Se as saídas diferirem, pegue um prompt que difere e rode-o sozinho duas vezes. Se as duas respostas baterem quando sozinho, e a sondagem em batch partiu do mesmo estado de cache, o batch causa a diferença. O SGLang traz um teste que envia um prompt em batch sizes aleatórios e conta saídas distintas, com modos para um único prompt, prefixos compartilhados e prefill em cache contra sem cache.

## Follow-ups

- **Level 2:** Quais comparações na tabela do manual deram o mesmo texto todas as vezes? Expected: uma repetição após limpeza de cache contra uma execução fresca, e uma repetição com cache desligado contra cache desligado, ambas com 0 de 32 alteradas nos dois motores.
- **Level 3:** Por que um prefix cache aquecido pode mudar uma resposta greedy quando o modelo e o prompt são os mesmos? Expected: uma requisição que reutiliza blocos em cache calcula seu prompt por um caminho diferente de um prefill completo, então os logits diferem nos últimos bits, e um token alterado muda o resto; isso mudou 21 de 32 saídas no SGLang e 11 de 32 no vLLM.
- **Level 4:** Sob carga, duas rodadas sem cache ainda divergiram. O que isso diz sobre a correção? Expected: o batch sozinho mudou a maioria das saídas, 50 de 64 no vLLM, então um reset de cache basta apenas com um usuário; um servidor ao vivo precisa de kernels invariantes a batch, e o manual não testou esse modo nessa carga.

## Wrong answers

- "Temperatura 0 torna a saída determinística." Greedy escolhe o logit principal, e o batch muda os logits nos últimos bits; o servidor GB10 deu dois textos para um prompt com temperatura 0 sem nada alterado na requisição.
- "Defina uma seed e as saídas batem." A seed fixa apenas os sorteios aleatórios; a seed do vLLM tem padrão 0 e não pode ser desativada, e as saídas ainda mudaram com o batch e o cache.
- "Limpe o cache antes de cada execução e pronto." Com um usuário isso bastou, 0 de 32 mudaram; com 64 usuários duas execuções com cache desligado ainda diferiram em 50 de 64 saídas, porque o batch mudou as somas.
- "Troque para FP16 para resultados exatos." BF16 e FP16 arredondam diferente, então o mesmo modelo escreve texto diferente nos dois dtypes, 48 de 64 saídas para o modelo 0.6B; mantenha um único dtype entre execuções que você compara.

## Taught in

[Obtenha saídas reproduzíveis](../../../manuals/vllm-101/sections/3-8-get-reproducible-outputs.md) e [a seção de inferência determinística do SGLang](../../../manuals/sglang-101/sections/4-6-deterministic-inference-and-logprobs.md) contam as saídas alteradas e listam as correções.
