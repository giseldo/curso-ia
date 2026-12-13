---
id: logprob-gap-at-step-zero
title: Uma lacuna no passo 0 várias vezes acima da faixa saudável
card: post-training
kind: debug
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [grpo, logprob-gap, deterministic-inference, trainer-engine, miles]
minutes: 12
lessons: []
manuals: [miles-101#s-check-the-first-step, miles-101#s-use-deterministic-inference, miles-101#s-troubleshoot-by-symptom, miles-101#s-read-the-run, miles-101#s-why-true-on-policy-is-a-contract]
practice: []
cheatsheet: [miles-rl]
related: [post-training/grpo-groups-teach-nothing]
updated: 2026-11-03
---

Você inicia uma execução de GRPO com um novo checkpoint de modelo. No passo 0, a métrica que compara as log-probabilidades do treinador com as do motor de rollout marca várias vezes acima das suas execuções anteriores com a mesma família de modelos. Um colega sugere ligar o modo determinístico do motor para fechá-la. O que você faz?

## Short answer

Pare a execução antes que ela treine em números errados. No passo 0 ambos os lados mantêm os mesmos pesos, então um valor muito acima da sua faixa saudável significa que os dois lados não calculam o mesmo modelo: um caminho de checkpoint errado em um lado, ou um formato que um lado lê diferente. Inferência determinística não ajuda; nas execuções do manual ela deixou a lacuna inalterada em cerca de 0.015 e fez o motor se repetir, o que é outra propriedade. Corrija a configuração, depois compare o valor do passo 0 com a faixa das suas execuções saudáveis.

## Full answer

### O que o passo 0 prova

Nenhum treino aconteceu ainda. O treinador pontua os tokens amostrados com os pesos que o motor usou, então toda diferença vem da configuração. Dois valores precisam ser exatamente 0 no passo 0: `train/ppo_kl`, a KL entre as probabilidades antiga e nova do treinador, e `train/pg_clipfrac`, a parcela de tokens cortados. A lacuna em si, `train/train_rollout_logprob_abs_diff`, nunca é 0 fora do modo exato em bits, porque os dois lados rodam kernels diferentes. Ela ainda precisa ficar dentro da sua faixa.

### As faixas no manual

| Setup | Gap at step 0 |
|---|---|
| Qwen3-0.6B, plain sampling, 17 runs | 0.0148 to 0.0157 |
| Qwen3-0.6B, top-p 0.95 and top-k 64 | 0.0136 |
| Qwen3-1.7B | 0.0109 |

A lacuna depende do modelo e do sampler, então construa a faixa a partir das suas próprias seeds. Um número muito superior ao intervalo esperado aponta para o modelo, não para os kernels.

### Por que a inferência determinística não resolve

A inferência determinística faz o motor dar o mesmo resultado para uma requisição, qualquer que seja o batch ao redor dela. Em quatro execuções de 12 passos com uma seed, a lacuna mediana foi 0.01526 com o motor padrão e 0.01518, 0.01520 e 0.01515 com kernels determinísticos em dois backends de atenção. Duas execuções determinísticas repetiram a lacuna do passo 0 até seis casas decimais, 0.015404. Então o modo compra repetibilidade, não concordância, e custou de 40 a 45 por cento a mais de tempo de rollout em passos limpos.

### As verificações, em ordem

1. Os caminhos de checkpoint de ambos os lados. Com o treinador que o manual usa, ambos os lados carregam de um único argumento; um layout separado ou um motor de baixa precisão carrega dois arquivos, e eles precisam conter o mesmo modelo.
2. O formato do modelo: uma etapa de conversão que um lado aplica e o outro não.
3. A verificação de igualdade de pesos em uma execução de dois passos após a primeira atualização, com a tolerância de quantização ligada quando o motor roda em baixa precisão.
4. O sampler. Uma configuração de top-p ou top-k em uma execução e não na outra desloca a lacuna, como a tabela mostra.

### O que uma lacuna saudável faz ao longo de uma execução

Ela permanece plana. Nas três seeds de linha de base do manual, todo passo ao longo de 48 passos ficou entre 0.0136 e 0.0164, e a KL entre os dois lados ficou entre 0.00063 e 0.00076. Uma lacuna que salta e permanece alta após uma atualização de pesos significa que os dois lados não mantêm mais os mesmos pesos.

## Follow-ups

- **Level 3:** Por que a lacuna nunca é zero em uma execução normal? Expected: os dois lados somam os mesmos números em uma ordem diferente, com kernels diferentes; ao longo de muitas camadas e um vocabulário grande o arredondamento se acumula.
- **Level 3:** Qual é o ganho real do modo determinístico, então? Expected: o mesmo rollout para a mesma seed, que é o que você precisa para testar uma função de recompensa em amostras idênticas.
- **Level 4:** Quais alavancas movem o piso da própria lacuna? Expected: a precisão nos dois lados, o tamanho de tensor-parallel do motor e kernels que somam em uma ordem fixa; cada uma custa velocidade ou trabalho.
- **Level 4:** A lacuna está boa no passo 0 e cresce passo após passo. O que é diferente da falha no passo 0? Expected: os pesos divergem após atualizações, então o caminho de atualização de pesos é o suspeito, não o checkpoint; leia os logs de atualização e execute a verificação de igualdade de pesos.

## Wrong answers

- "Ligue a inferência determinística para fechar a lacuna." As quatro execuções do manual mostram a mesma lacuna com e sem ela; ela faz o motor se repetir e custa tempo de rollout.
- "Uma lacuna é normal; continue treinando e observe a recompensa." Um número no passo 0 bem superior ao intervalo saudável significa que o treinador pontua um modelo diferente do que amostrou, então a execução treina em números errados desde a primeira atualização.
- "Adicione uma correção de importance sampling." Uma reponderação esconde uma lacuna que vem de um erro de configuração; remova a causa primeiro.

## Taught in

A [seção 5.2 de Miles 101](../../../manuals/miles-101/sections/5-2-check-the-first-step.md) traz as verificações e faixas do passo 0, a [seção 4.5](../../../manuals/miles-101/sections/4-5-use-deterministic-inference.md) mede o que o modo determinístico corrige e o que não corrige, e a [seção 7.1](../../../manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md) lista o sintoma.
