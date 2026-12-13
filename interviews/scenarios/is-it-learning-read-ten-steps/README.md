---
id: is-it-learning-read-ten-steps
title: Seis passos depois, a execução está aprendendo?
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [rl, grpo, reward, logprob-gap, first-steps, miles]
minutes: 20
lessons: []
manuals: [miles-101#s-read-your-first-ten-steps, miles-101#s-check-the-first-step, miles-101#s-read-the-run, miles-101#s-repeat-a-run]
practice: []
cheatsheet: []
related: [scenarios/rl-experiment-hygiene]
updated: 2026-11-03
system:
  version: Miles main 08752a12 com sua própria build do SGLang 0.5.22
  model: Qwen/Qwen3-0.6B
  hardware: um GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/read-steps.txt
  - manuals/miles-101/capture/gpu/out-gb10/plain-first-step.log
  - manuals/miles-101/sections/1-3-read-your-first-ten-steps.md
  - manuals/miles-101/sections/5-2-check-the-first-step.md
---

## Situation

Uma execução GRPO no GSM8K tem seis passos. Um colega publica a recompensa de cada passo como o log imprimiu: 0.62890625, 0.59375, 0.7578125, 0.69140625, 0.58984375, 0.5859375. Os três últimos caíram. Ele diz que o modelo está piorando, quer parar a execução e quer reduzir a taxa de aprendizado pela metade antes do próximo início.

Uma segunda colega abre a linha do passo 0 e descobre que a loss e as vantagens estão tão próximas de zero que o log as imprime em notação científica. Ela conclui que não há treino algum e que a execução é desperdício de GPU. Você puxa o log novamente um pouco depois, quando dez passos já terminaram, junto com as três linhas que o primeiro passo gravou.

## Evidence

- [a recompensa dos dez primeiros passos](evidence/ten-rewards.txt)
- [o gap de log-probabilidade dos dez primeiros passos](evidence/ten-gaps.txt)
- [a linha perf do primeiro rollout](evidence/first-perf-line.txt)
- [a linha rollout 0 do trainer](evidence/first-rollout-line.txt)
- [a linha step 0 do trainer](evidence/first-step-line.txt)
- [as faixas saudáveis de cinco números nos dez primeiros passos de três seeds](evidence/healthy-ranges.txt)
- [os sinais de uma execução quebrada](evidence/signs-of-a-broken-run.txt)

## Questions

1. Três passos em queda seguidos. Quão grande é um movimento normal entre dois passos nessa configuração, e ao longo de quantos passos você lê a recompensa?
2. O gap entre o motor e o trainer: qual é a faixa dele ao longo dos dez passos, e o que outro formato dessa série significaria?
3. Por que as recompensas após centralização e as vantagens do primeiro rollout ficam perto de zero, e qual número na mesma linha é o sinal real?
4. A loss do passo 0 está perto de zero, a fração de corte é 0 e o ppo_kl é 0. Quais desses três são esperados no passo 0, e qual número prova que existe um gradiente?
5. Quantos dos 32 grupos não deram sinal de aprendizado no primeiro rollout, e como você lê essa contagem?
6. Escreva a regra que decide, em qualquer passo, se essa execução deve parar.

## Walkthrough

1. **Leia todas as dez recompensas, não seis.** Os dez valores vão de 0.5859375 a 0.7578125, e os quatro passos após os seis publicados são 0.6875, 0.67578125, 0.74609375 e 0.6484375. O manual mediu os passos 0 a 9 de três seeds dessa receita: recompensas de 0.53 a 0.74, com média por seed de 0.62 a 0.65, e movimentos de até 0.14 de um passo para o seguinte. A queda após o passo 2 é um movimento desse tamanho, e os três passos que caíram são seguidos por quatro que não caíram. A regra do manual é ler a média ao longo de cinco ou mais passos, nunca em um passo só.
2. **Leia o gap.** Os dez valores de `train/train_rollout_logprob_abs_diff` vão de 0.014312651939690113 a 0.01628461480140686, dentro da faixa do manual de 0.0141 a 0.0164 para os passos 0 a 9. A série é plana. Um gap que cresce passo após passo significaria que os dois lados mantêm pesos diferentes, que é o único formato que para uma execução na hora.
3. **Leia a primeira linha perf.** As respostas tiveram comprimento médio de 739.92578125 tokens e mediana de 759.5, com a mais longa no limite de 1024 e a mais curta em 259. O campo `rollout/truncated_ratio` é 0.3203125, então cerca de um terço das respostas atingiu o teto, dentro da faixa de 0.19 a 0.43. Os campos `rollout/zero_std/count_1` e `rollout/zero_std/count_0` são 7 e 3: dez dos 32 grupos tiveram todas as respostas certas ou todas erradas. Esses grupos não ensinam nada. Os demais ensinam.
4. **Leia a linha rollout 0.** `rollout/rewards` é cerca de menos um vírgula seis vezes dez elevado a menos nove e `rollout/advantages` é cerca de quatro vírgula sete vezes dez elevado a menos dez. O GRPO subtrai a recompensa média de cada grupo de cada resposta, então a média das recompensas centralizadas é zero por construção, e as vantagens são centralizadas da mesma forma. O sinal nessa linha é `rollout/raw_reward`, 0.62890625, a fatia de respostas corretas antes da centralização.
5. **Leia a linha step 0.** `train/loss` fica perto de zero pelo mesmo motivo, porque as vantagens somam zero no lote. `train/pg_clipfrac` é 0.0 e `train/ppo_kl` é 0.0, e ambos precisam ser 0 no passo 0, porque nada pode ser cortado e as probabilidades antiga e nova são iguais antes da primeira atualização. `train/grad_norm` é 0.5216571092605591, dentro da faixa de 0.35 a 4.95 ao longo de toda a execução. Esse é o gradiente. O gap nessa linha, 0.015336457639932632, fica dentro da faixa de passo 0 de 0.0148 a 0.0157 que o manual registrou em 17 execuções desse modelo.
6. **Verifique os quatro sinais de uma execução quebrada.** Linhas de passo aparecem, logo ambos os processos iniciaram. Nenhuma sequência de linhas `503 Service Unavailable` continua por minutos. O gap não cresce. A recompensa não está plana, e a maioria dos 32 grupos pontua com dispersão. Nenhum dos quatro sinais está presente.

## Resolution

A execução está saudável em todos os números que o manual pede para ler, e continua rodando. A recompensa em dez passos fica na faixa das três seeds saudáveis, o gap é plano e está na faixa, a fatia cortada está na faixa, a norma do gradiente está na faixa e os dois valores do passo 0 que devem ser zero são zero. A loss e as vantagens próximas de zero são efeito da centralização, não sinal de uma execução morta.

A regra para parar é a tabela de sinais, não as últimas três recompensas: pare quando nenhuma linha de passo aparecer em dez minutos, quando as linhas de erro não pararem por minutos, quando o gap crescer passo após passo ou quando a recompensa ficar plana enquanto a maioria dos grupos pontua igual. Para a tendência, leia médias em cinco ou mais passos, e espere o que as três seeds da execução mais longa mostraram: a recompensa subiu, as respostas ficaram mais curtas, de cerca de 720 para cerca de 460 tokens, e o gap permaneceu plano.

## Wrong turns

- "Três passos em queda, reduza a taxa de aprendizado pela metade." Um movimento de até 0.14 entre dois passos é normal nessa configuração, e a norma do gradiente está na sua faixa. Mudar a taxa de aprendizado agora responde a ruído com uma nova variável, e a próxima execução não poderá ser comparada com esta.
- "A loss é zero, então nada treina." As vantagens são centralizadas em cada grupo e somam zero, o que coloca a loss perto de zero por construção. A norma do gradiente de 0.5216571092605591 é a prova de que houve atualização.
- "Um terço das respostas é cortado, aumente o limite de comprimento." A fatia cortada de 0.3203125 está dentro de 0.19 a 0.43, e cai sozinha conforme o modelo aprende respostas mais curtas. Um limite maior deixa todo rollout mais lento.
- "Dez grupos de 32 não dão sinal, então os dados estão errados para esse modelo." Esses grupos custam tempo de rollout e não ensinam nada, e os demais ainda ensinam. O sinal para agir é uma recompensa plana com a maioria dos grupos igual, e aqui a recompensa não está plana.

## Generalize

Um número lido em um único passo não diz quase nada, e o número que todo mundo lê primeiro, a recompensa, é o mais lento para mostrar uma falha. Monte uma lista curta de sinais com faixa saudável para cada um, a partir das suas próprias seeds, e leia-os juntos antes de mexer em uma execução. Saiba quais valores são zero por construção, para que um zero não pareça uma execução morta, e decida uma parada por um sinal de quebra, nunca por uma oscilação.

## Taught in

O manual do Miles traz os cinco números e suas faixas na [página dos dez primeiros passos](../../../manuals/miles-101/sections/1-3-read-your-first-ten-steps.md), os zeros do passo 0 da fração de corte e do KL na [página do primeiro passo](../../../manuals/miles-101/sections/5-2-check-the-first-step.md), os oito sinais de uma execução na [página de leitura da execução](../../../manuals/miles-101/sections/5-1-read-the-run.md), e o ruído entre seeds na [página de repetição](../../../manuals/miles-101/sections/5-3-repeat-a-run.md).
