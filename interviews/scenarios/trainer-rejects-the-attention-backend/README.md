---
id: trainer-rejects-the-attention-backend
title: O trainer rejeita o nome de atenção
card: scenarios
kind: incident
level: 1
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, debugging]
tags: [rl, attention-backend, trainer, true-on-policy, miles]
minutes: 15
lessons: []
manuals: [miles-101#s-troubleshoot-by-symptom, miles-101#s-know-the-true-on-policy-limits, sglang-101#s-sglang-as-an-rl-rollout-engine]
practice: []
cheatsheet: []
related: [scenarios/dead-engine-and-watchdog]
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-0.6B
  hardware: uma GB10 com 128 GB de memória unificada
source:
  - manuals/sglang-101/capture/gpu/out-miles/true-on-policy-error.log
  - manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md
  - manuals/miles-101/sections/4-6-know-the-true-on-policy-limits.md
  - manuals/sglang-101/sections/7-2-sglang-as-an-rl-rollout-engine.md
---

## Situation

Uma engenheira quer reduzir a diferença de log probabilidade entre a engine de rollout e o trainer. A engine executa seu backend de atenção Triton, então ela define a implementação de atenção do trainer como `triton` também, com um nome que copiou de um exemplo. A ideia é que dois lados com um mesmo nome de kernel concordem em mais números.

A execução termina cerca de um minuto após a primeira linha do launcher. O trainer imprime um `ValueError`, e uma linha da camada de tolerância a falhas diz que a inicialização do trainer falhou. Ela pergunta se a imagem está quebrada e se deve baixar outra tag.

## Evidence

- [a linha do launcher, o erro do trainer e a inicialização que falhou](evidence/the-error.txt)
- [a entrada de troubleshooting para esse erro](evidence/manual-entry.txt)
- [de onde veio o valor da flag e o único par que ambos os lados aceitam](evidence/why-the-value-was-wrong.txt)
- [o contrato true on-policy: os modelos, o kernel e as duas verificações](evidence/the-contract.txt)

## Questions

1. Qual processo lançou o erro, e qual lista o erro imprime?
2. Como essa falha difere de uma engine de rollout que morre na inicialização?
3. Por que um nome que a engine aceita não chega ao trainer como um nome válido?
4. Existe um par de configurações que dê aos dois lados um único kernel nesta máquina?
5. O que você altera, e qual linha no próximo log mostra que a execução está saudável?

## Walkthrough

1. **Leia o erro.** O trainer lançou `ValueError: Specified attn_implementation="triton" is not supported`, e imprimiu os nomes que aceita: `eager`, `flash_attention_2`, `flash_attention_3`, `flash_attention_4`, `sdpa`, `flex_attention` e suas formas paginadas. A linha seguinte, do controlador do trainer, lê `phase=fail` para `fn=init` após 0.7 s. O trainer nunca subiu, e o job avisou e parou. A linha do launcher e a linha de falha têm um minuto de distância. Uma engine de rollout morta, em contraste, deixa o job rodando por uma hora com erros HTTP 503.
2. **Associe à entrada do manual.** A página de troubleshooting tem esse sintoma: um nome de atenção do trainer que a biblioteca transformers instalada não aceita, como `triton`. A verificação é um `ValueError` que lista as implementações aceitas, e a correção é escolher uma dessa lista. As execuções do manual deixaram a configuração do trainer no padrão.
3. **Veja de onde veio o nome.** A engine e o trainer mantêm duas listas diferentes. No ator FSDP, uma ponte para a atenção Triton da engine só liga quando o build reporta uma GPU AMD. Em uma GPU NVIDIA o valor vai direto para a biblioteca transformers, que não tem nenhuma atenção chamada `triton`. O exemplo que a engenheira copiou era para o outro tipo de GPU.
4. **Leia o contrato.** O Miles tem um único pareamento em que ambos os lados rodam um único kernel: a engine no backend `fa3` e o trainer em `flash_attention_3`, para os modelos Qwen3 densos no contrato, e esse kernel aceita GPUs com compute capability 8.0 a 9.0. A GB10 está fora dessa faixa, então nesta máquina nenhuma configuração coloca um único kernel nos dois lados. A recomendação do manual fora do contrato é observar a diferença e baixar sua parcela de sampler.

## Resolution

Remova a flag de atenção no lado do trainer, ou defina-a com um nome da própria lista do erro. Deixe a engine no backend dela. As duas listas são diferentes, e o único pareamento que torna os dois lados bit a bit idênticos precisa de uma GPU Hopper, o que esta máquina não é. A execução saudável então mostra uma linha `rollout 0` em minutos, e uma diferença no passo 0 dentro da faixa das execuções saudáveis nesta máquina, 0.0136 a 0.0164 para este modelo sem top-p ou top-k.

## Wrong turns

- "A imagem está quebrada, baixe outra tag." O erro é uma verificação de valor na biblioteca do trainer contra sua própria lista de nomes. As execuções do manual usaram essa imagem com o nome padrão e concluíram.
- "Dê à engine o mesmo nome do trainer, para os nomes baterem." A engine aceita `triton` e o trainer não. Nomes iguais não dão kernels iguais, e o trainer ainda recusa iniciar.
- "Use o par do contrato, FlashAttention 3 nos dois lados." O backend FA3 da engine recusa a GB10 na inicialização, por causa de sua faixa de compute capability, e o job então roda por uma hora contra uma engine morta.

## Generalize

Dois componentes que leem a mesma palavra não leem a mesma coisa. Cada um verifica uma configuração contra sua própria lista, e um erro que imprime a lista é a correção mais rápida que você vai ter. Leia a lista, escolha dela e não espere que um nome compartilhado compre numérica compartilhada. Concordância bit a bit entre um servidor e um trainer é um contrato com uma lista de modelos e uma faixa de hardware, não uma flag.

## Taught in

O manual do Miles lista esse erro na [tabela de sintomas](../../../manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md) e o contrato que ambos os lados precisam cumprir na [página de limites true on-policy](../../../manuals/miles-101/sections/4-6-know-the-true-on-policy-limits.md), e o manual do SGLang mostra a mesma execução e de onde veio o valor da flag na [página da engine de rollout RL](../../../manuals/sglang-101/sections/7-2-sglang-as-an-rl-rollout-engine.md).
