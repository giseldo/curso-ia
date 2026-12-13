---
id: async-rl-sample-age
title: Projete rollout assíncrono de RL e controle a idade
card: post-training
kind: design
level: 4
roles: [inference-engineer]
rounds: [system-design]
tags: [async-rl, staleness, grpo, weight-update, miles]
minutes: 15
lessons: []
manuals: [miles-101#s-run-rollout-and-training-at-once, miles-101#s-read-the-run, miles-101#s-split-rollout-and-training, miles-101#s-the-correction-methods, miles-101#s-handle-long-responses, miles-101#s-run-a-separate-eval-fleet]
practice: []
cheatsheet: [miles-rl, async-disaggregated-inference]
related: [post-training/gap-remove-before-reweight]
updated: 2026-11-03
---

Você move um job de RL de uma GPU para um cluster onde os motores de rollout e os treinadores rodam em máquinas distintas. A equipe quer que geração e treino rodem ao mesmo tempo, para que nenhum lado espere pelo outro. Projete a configuração assíncrona: quais botões importam, qual nova falha aparece e o que você observa nos logs.

## Short answer

O treino assíncrono permite que os motores gerem o próximo batch enquanto o treinador atualiza, ao preço de amostras que vêm de pesos mais antigos. Existem dois modos: um passo à frente, onde toda amostra tem no máximo uma versão de peso de idade com o intervalo de atualização padrão, e totalmente assíncrono, onde um worker continua gerando e o treinador drena um buffer, então a idade depende de quão rápido o treinador o drena. Defina um limite para a idade das amostras, decida o que acontece com requisições em andamento a cada atualização de pesos e reduza a taxa de aprendizado conforme permite amostras mais antigas. Observe a versão de peso de cada amostra, a parcela de amostras descartadas, a fração de clip e a lacuna entre os dois lados.

## Full answer

### Por que assíncrono só compensa em um layout separado

Com ambos os lados em uma GPU eles se revezam, e a geração para durante toda a janela de treino; o modo totalmente assíncrono colocalizado existe apenas para aprender as configurações. Em dispositivos separados o treinador fica ocioso durante o rollout e os motores ficam ociosos durante o treino a menos que os dois se sobreponham. O modo assíncrono remove parte dessa espera.

### Os botões

| Setting | What it decides |
|---|---|
| `--update-weights-interval` | how many steps run between weight updates to the engines |
| `--max-weight-staleness` | the oldest weight version a sample may come from; unset means no limit |
| `--async-unused-samples-handler` | drop or retry a sample that is too old |
| `--async-max-concurrent-samples` | how many samples the engines generate at one time |
| `--pause-generation-mode` | what happens to running requests at a weight update: abort, retract, or in place; retract is the default |

O tamanho do batch de over-sampling não tem efeito no modo totalmente assíncrono.

### A nova falha: amostras defasadas

Uma amostra gerada sob pesos duas versões mais antigos é off-policy para o treinador. A razão entre a probabilidade do treinador e a probabilidade do motor agora carrega uma lacuna que os kernels não causaram. Dois sinais mostram isso. A fração de clip, `train/pg_clipfrac`, é 0 em uma execução com uma atualização de otimizador por rollout, porque a política que treina é a mesma que amostrou; uma fração de clip acima de 0 em uma execução assim significa que as amostras não vieram dos pesos atuais. A lacuna de log-probabilidade cresce com a idade pelo mesmo motivo.

### A taxa de aprendizado acompanha a idade

Um estudo de GRPO assíncrono em modelos pequenos mudou os passos entre atualizações de pesos e a taxa de aprendizado juntos, e a maior taxa de aprendizado estável caiu na proporção dos passos entre atualizações: o dobro de passos, cerca da metade da taxa. O manual não testou isso e o oferece como regra inicial. Quando você aumenta o intervalo de atualização ou o limite de idade, reduza a taxa de aprendizado pelo mesmo fator, depois observe a lacuna e a recompensa.

### O que observar

- As estatísticas de versão de peso nas métricas de rollout: quão antigas as amostras são.
- A parcela de amostras descartadas ou tentadas novamente. Uma parcela alta significa que os motores trabalham à toa.
- `train/pg_clipfrac` e a lacuna, lidas contra as faixas das suas execuções síncronas.
- `perf/update_weights_time` contra o tempo de passo. Em um layout separado a atualização é uma transferência pela rede, não uma cópia dentro de uma GPU, e o método de transferência é uma escolha própria.

### Correções para o que resta

Um limite de idade de amostra descarta as piores amostras. Para o restante, a correção por importance sampling truncada repondera cada token pela razão das duas probabilidades com um teto. Remova a defasagem antes de reponderá-la.

## Follow-ups

- **Level 3:** Por que a fração de clip é exatamente 0 em uma execução síncrona com uma atualização por rollout? Expected: a política no treinador ainda é a política que produziu as amostras, então toda razão é 1 e nada atinge a faixa de clip.
- **Level 4:** Qual modo de pausa você escolhe, e o que o modo errado custa? Expected: retract mantém o trabalho das requisições em andamento e as continua sob novos pesos, o que mistura versões de peso dentro de uma resposta; abort joga o trabalho fora; in place altera os pesos sob uma requisição em andamento; o modo totalmente assíncrono recusa alguns desses, então leia a ajuda das flags da sua versão.
- **Level 4:** Uma resposta parcial começou sob a versão 5 e terminou sob a versão 7. Onde isso aparece? Expected: na lacuna, porque parte dos seus tokens vem de pesos mais antigos do que os que o treinador mantém; observe a lacuna depois de ligar o rollout parcial ou aumentar o limite de defasagem.
- **Level 4:** Como uma frota dedicada de avaliação se encaixa nesse design? Expected: ela carrega snapshots de checkpoints e nunca participa das atualizações de pesos do treino, então seu atraso é reportado em passos; na versão que o manual leu ela não combina com tolerância a falhas de rollout.

## Wrong answers

- "Rode totalmente assíncrono na GPU única também; é o mesmo código." Com uma GPU os dois lados ainda se revezam e a geração para durante o treino, então você paga o custo da defasagem e não ganha sobreposição.
- "Deixe o limite de defasagem sem definição, para que nenhuma amostra seja desperdiçada." Sem definição significa sem limite; amostras muito antigas puxam a atualização na direção errada, e a lacuna cresce sem causa nos kernels.
- "Mantenha a taxa de aprendizado da execução síncrona." A taxa estável cai com a idade das amostras; aumente o intervalo de atualização e você reduz a taxa pelo mesmo fator aproximado.

## Taught in

A [seção 4.1 de Miles 101](../../../manuals/miles-101/sections/4-1-run-rollout-and-training-at-once.md) lista os modos e configurações assíncronos, a [seção 5.1](../../../manuals/miles-101/sections/5-1-read-the-run.md) lê a fração de clip como sinal de defasagem, e a [seção 6.1](../../../manuals/miles-101/sections/6-1-split-rollout-and-training.md) cobre o layout separado e a transferência de pesos.
