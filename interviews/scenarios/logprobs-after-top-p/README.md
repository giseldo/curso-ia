---
id: logprobs-after-top-p
title: O gap de logprob que saltou quando o motor mudou
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [rl, logprobs, top-p, importance-ratio, sampling-replay, miles]
minutes: 25
lessons: []
manuals: [miles-101#s-lower-the-logprob-gap, miles-101#s-check-the-first-step, vllm-101#s-use-vllm-as-an-rl-rollout-engine, sglang-101#s-deterministic-inference-and-logprobs]
practice: []
cheatsheet: []
related: [scenarios/rl-experiment-hygiene, scenarios/temperature-zero-two-answers]
updated: 2026-11-03
system:
  version: SGLang 0.5.22 e vLLM 0.31.0 como motores de rollout, com Miles main 08752a12
  model: Qwen/Qwen3-0.6B em BF16
  hardware: a segunda L4 compartilhada de um nó de duas GPUs, sem trava de clock
source:
  - manuals/miles-101/capture/gpu/out-l4/logprobs-top-p.txt
  - manuals/miles-101/capture/gpu/out-gb10/engine-settings.txt
  - manuals/miles-101/sections/4-4-lower-the-logprob-gap.md
---

## Situation

Uma equipe de RL amostra seus rollouts com temperatura 1 junto de top-p 0.9. O trainer pontua cada token amostrado contra todo o vocabulário e compara essa pontuação com a log-probabilidade que o motor retornou. A diferença entre os dois, `train/train_rollout_logprob_abs_diff`, ficou entre 0.0148 e 0.0157 no passo 0 em todas as execuções saudáveis.

A equipe move os rollouts para um segundo motor. Esse motor tem uma flag para escolher qual log-probabilidade ele retorna, e o engenheiro escolhe o valor processado, "porque essa é a distribuição da qual amostramos". O gap no passo 0 da nova execução cai cerca de 0.053 acima da faixa antiga. Um colega diz que os kernels do novo motor são piores e quer voltar atrás. Outro quer colocar o motor em modo determinístico. Um terceiro diz que o gap é uma constante e o trainer pode subtraí-la. Você tem uma sondagem que um colega rodou na L4 do laboratório.

## Evidence

- [a sondagem: dois motores, um modelo, uma referência float32](evidence/probe-setup.txt)
- [logprob retornado menos a referência, por motor e modo](evidence/four-rows.txt)
- [o que é o valor deslocado](evidence/formula-check.txt)
- [quanta massa o top-p descartou nesses tokens](evidence/how-often-the-cut-bites.txt)
- [as configurações de motor de cinco execuções do Miles](evidence/engine-settings.txt)
- [o gap com e sem replay de amostragem, 12 passos, uma seed](evidence/replay-result.txt)

## Questions

1. Três das quatro linhas concordam com a referência e uma não. Qual número é o gap de kernel, e qual é outra coisa?
2. Derive o valor deslocado. Em qual direção ele se move em relação ao valor sem corte, e de quanto para um token cuja massa mantida é 0.9?
3. O colega chama o gap de constante para subtrair. Ele é constante entre tokens, e para qual direção empurra a razão de importância?
4. Qual valor o motor deve retornar para um trainer que pontua o vocabulário inteiro? E qual configuração combina com um trainer que pontua o conjunto mantido?
5. Por que a execução do Miles com top-p 0.95 e top-k 64 terminou com um gap menor do que a execução sem eles?
6. O que o modo determinístico muda nesse gap, e o que a temperatura muda no valor que o primeiro motor retorna?

## Walkthrough

1. **Leia a sondagem.** Ambos os motores rodaram o mesmo modelo em BF16 na mesma GPU. O cliente enviou 16 prompts e amostrou 48 tokens para cada um, com temperatura 1 e top-p 0.9. A referência é um forward pass em float32 sobre os mesmos tokens com um `log_softmax` de vocabulário completo. A GPU era compartilhada e não tinha trava de clock, o que muda a velocidade e não esses valores.
2. **Leia as quatro linhas.** O segundo motor no modo raw retornou o valor de referência, com diferença mediana de 0.0000 e diferença absoluta mediana de 0.005. O primeiro motor também retornou o valor de referência, com diferença absoluta mediana de 0.0066, com sua variável de ambiente em 0 e em 1. O segundo motor no modo processado retornou um valor maior que a referência em uma mediana de 0.0527. O 0.005 e o 0.0066 são o gap de kernel. O 0.0527 é uma definição.
3. **Verifique a fórmula.** O top-p mantém o menor conjunto de tokens cujas probabilidades somam pelo menos 0.9, depois reescala as probabilidades mantidas para que voltem a somar 1. A log-probabilidade de um token mantido após esse reescalonamento é a pontuação sobre o vocabulário completo menos o log da massa mantida. A sondagem subtraiu essa fórmula do valor processado e obteve um resíduo mediano de 8e-9. Portanto o valor processado é a log-probabilidade dentro do núcleo renormalizado, e o valor raw é o do vocabulário completo.
4. **Leia com que frequência o corte atua.** A massa mantida ficou abaixo de 0.99 para 74 a 79 por cento dos tokens amostrados, e a mediana de menos o log da massa mantida foi de 0.055 a 0.067. Esse é o tamanho do deslocamento, e ele varia de token para token. Como a massa mantida nunca passa de 1, o deslocamento nunca é negativo. Ele empurra a razão trainer-para-motor na mesma direção em todo token, logo é um viés e não ruído.
5. **Leia as execuções do Miles.** A tabela de configurações do motor mostra uma execução que passou `--rollout-top-p 0.95` e `--rollout-top-k 64`, e uma execução base que não passou nenhum dos dois. O Miles ativa o replay de amostragem quando top-p está abaixo de 1 ou top-k está acima de 0: o motor retorna o conjunto de tokens de que cada passo pôde amostrar, e o trainer então pontua todo token apenas sobre esse conjunto. A execução com replay teve gap mediano de 0.0135 contra 0.0153 da execução base ao longo de 12 passos, sem sobreposição entre suas faixas por passo. Ambos os lados significavam a mesma log-probabilidade, então a parte do sampler no gap desapareceu e a parte do kernel ficou.
6. **Posicione as outras duas propostas.** A inferência determinística faz o motor se repetir e não muda nada sobre qual valor o sampler reporta. O primeiro motor calcula seu valor retornado como `log_softmax(logits / temperature)` a menos que sua variável de original-logprob esteja definida, então em uma temperatura diferente de 1 esse motor retorna um valor escalado, enquanto em temperatura 1 a variável não faz diferença, como mostram as duas linhas.

## Resolution

O gap saltou porque o motor e o trainer deixaram de significar a mesma log-probabilidade. O trainer pontuou cada token sobre todo o vocabulário, e o motor retornou o valor após o top-p renormalizar o conjunto mantido, que é maior em menos o log da massa mantida, 0.0527 na mediana nesses tokens. Nada mudou nos kernels: o modo raw do segundo motor bateu com a referência com diferença absoluta mediana de 0.005.

Escolha um de dois pares consistentes. Ou defina o motor para o modo raw, para que ambos os lados usem o vocabulário completo, ou ative o replay no Miles com ambos `--rollout-top-p` e `--rollout-top-k`, para que ambos os lados usem o conjunto mantido. A prova é o gap do passo 0: de volta dentro de 0.0148 a 0.0157 com o modo raw, ou perto de 0.0136 com replay, que é o valor de passo 0 que o manual registrou para a execução com top-p. Depois continue lendo o gap a cada passo, porque um gap que cresce mais tarde significa que os pesos não chegaram ao motor, o que é outra falha.

## Wrong turns

- "Os kernels do novo motor são piores, volte atrás." No modo raw o novo motor bateu com a referência float32 com diferença absoluta mediana de 0.005, quase o mesmo que os 0.0066 do motor antigo. O salto veio do valor que a flag selecionou.
- "Ligue a inferência determinística." Ela faz o motor repetir sua própria saída e custa tempo de rollout. Ela não muda a definição do valor retornado, então o deslocamento permanece.
- "O gap é constante, subtraia no trainer." O deslocamento é menos o log da massa mantida de cada token, que se espalhou pelos tokens e ficou abaixo de 0.99 para 74 a 79 por cento deles. Uma correção constante deixa um viés em todo token, na mesma direção.
- "Reduza o top-p para a amostragem ficar mais concentrada e o gap estabilizar." Uma massa mantida menor torna menos o seu log maior. O deslocamento cresce.
- "Defina a variável original-logprob no primeiro motor e o problema está resolvido em todo lugar." Em temperatura 1 essa variável não mudou nada na sondagem. Ela importa quando você amostra em outra temperatura e o trainer pontua em 1, o que é outra incompatibilidade.

## Generalize

Dois sistemas que comparam um número precisam concordar sobre sua definição antes de comparar seu valor. Um sampler que trunca e renormaliza muda a definição de uma log-probabilidade, e a mudança é um viés unilateral por token, não ruído. Antes de ler um gap entre dois lados, sonde cada lado contra uma referência calculada por você mesmo e mantenha ambos os lados do mesmo lado do sampler, ambos antes do corte ou ambos depois dele.

## Taught in

O manual do Miles deriva o deslocamento e mede o replay na [página do gap de logprob](../../../manuals/miles-101/sections/4-4-lower-the-logprob-gap.md) e traz as faixas do passo 0 na [página do primeiro passo](../../../manuals/miles-101/sections/5-2-check-the-first-step.md), o manual do vLLM explica os dois modos em sua [página de rollout de RL](../../../manuals/vllm-101/sections/3-9-use-vllm-as-an-rl-rollout-engine.md), e o manual do SGLang explica o valor escalado pela temperatura em sua [página de logprobs](../../../manuals/sglang-101/sections/4-6-deterministic-inference-and-logprobs.md).
