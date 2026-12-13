---
id: rl-report-a-change
title: Revise um ganho de velocidade em RL antes de virar padrão
card: post-training
kind: design
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, ml-depth]
tags: [experiment-hygiene, seeds, benchmarking, thermal, miles]
minutes: 12
lessons: []
manuals: [miles-101#s-repeat-a-run, miles-101#s-keep-runs-comparable, miles-101#s-ref-lab-notes, miles-101#s-choose-what-to-offload]
practice: []
cheatsheet: [miles-rl]
related: [scenarios/prefix-cache-inflated-benchmark]
updated: 2026-11-03
---

Um engenheiro mostra a você duas execuções de treino de RL. A nova, com um parâmetro de offload alterado, concluiu seus rollouts doze por cento mais rápido e terminou com uma recompensa alguns centésimos maior que a antiga. Ele quer colocar a mudança como novo padrão. Projete a revisão: o que você pede antes de confiar em qualquer um dos números?

## Short answer

Peça a dispersão da linha de base antes de ler a mudança. Nas três seeds de linha de base do manual a recompensa final variou de 0.736 a 0.766, então um ganho de alguns centésimos em uma seed está dentro do ruído. Depois pergunte o que mais mudou: a primeira dupla de testes de offload do manual também mudou a fração de memória do motor e comparou números de passo diferentes, e seus doze por cento encolheram para um a três por cento em um par do mesmo dia que mudou uma única configuração. Exija duas seeds, uma mudança por execução, os mesmos números de passo e tempos de passos que nenhuma pausa térmica tocou.

## Full answer

### Conheça o ruído primeiro

Três execuções de uma receita, sem nada alterado além da seed:

| Seed | Reward, first 8 steps | Reward, last 8 steps |
|---|---|---|
| default | 0.636 | 0.758 |
| 2 | 0.653 | 0.736 |
| 3 | 0.614 | 0.766 |

Todas as três aprenderam, e a recompensa final ainda variou em 0.03. A regra do manual: uma mudança de 0.01 em uma seed não diz nada, e uma mudança de 0.05 em duas seeds vale uma terceira execução.

### Uma mudança por execução

A primeira comparação de offload do manual mostrou um rollout 12 por cento mais rápido. As duas execuções também usaram frações de memória diferentes no motor, e seus passos limpos foram passos diferentes. No único passo que foi limpo em ambas as execuções, a execução mais rápida escreveu respostas de 599 tokens contra 695, e o tempo de rollout acompanha o comprimento da resposta. Um par do mesmo dia que mudou apenas a configuração de offload mediu de 1 a 3 por cento.

### Compare os mesmos passos

As respostas ficam mais curtas conforme o modelo aprende, então o tempo de rollout cai ao longo de uma execução. A mesma configuração deu um rollout mediano de 47.5 segundos ao longo de 48 passos em uma execução e 59.1 segundos nos 6 passos limpos de outra; nos mesmos 6 números de passo a primeira execução levou 60.9. Medianas sobre passos diferentes diferem apenas por esse motivo.

### Cronometre apenas passos limpos

A GPU do manual atingiu 84 C sob carga, e uma proteção pausou o contêiner até esfriar para 74 C. Uma pausa adiciona tempo de relógio à fase em que cai. Reporte tempos de passos cuja janela não se sobrepôs a nenhuma pausa, e mantenha o log de pausas junto ao log da execução.

### O que registrar para cada execução

O digest da imagem e o commit do framework, o comando completo, a seed, um arquivo de log por execução, a temperatura da GPU e as pausas, e o código de saída. Uma execução que você não consegue comparar não ensina nada.

### A lista de verificação da revisão

1. Duas seeds da mudança, comparadas contra a dispersão das seeds de linha de base, não contra uma única execução de linha de base.
2. Uma configuração alterada, com todo o resto idêntico, incluindo a fração de memória.
3. Tempos de rollout nos mesmos números de passo, apenas de passos limpos.
4. Uma recompensa lida como média de vários passos, não do último passo.
5. Uma afirmação apenas quando a mudança fica fora da dispersão.

## Follow-ups

- **Level 3:** Por que comparar contra a dispersão de várias seeds de linha de base e não contra a melhor linha de base? Expected: a melhor linha de base é um sorteio feliz; a dispersão é o piso de ruído, e uma mudança precisa superá-lo.
- **Level 3:** A nova execução não tem passos limpos, porque todo rollout se sobrepôs a uma pausa. O que você ainda pode reportar? Expected: subtraia o tempo de pausa de cada passo e diga isso explicitamente, como o manual fez para uma execução, e marque o resultado como não confirmado.
- **Level 4:** Como você testa uma mudança de loss ou recompensa sem pagar por novos rollouts? Expected: salve as amostras de rollout de uma execução e reproduza-as apenas com o treinador; toda reprodução vê as mesmas amostras, então qualquer diferença vem da mudança.
- **Level 4:** Duas seeds mostram um ganho fora da dispersão, mas a lacuna do passo 0 também mudou. O que vem a seguir? Expected: a mudança tocou na configuração base, não apenas no parâmetro; verifique se ambas as execuções carregam o mesmo modelo e sampler antes de creditar o ganho.

## Wrong answers

- "Doze por cento está muito acima do ruído, publique." Os doze por cento do manual vieram de duas configurações alteradas ao mesmo tempo e de números de passo diferentes; uma configuração sozinha deu um a três por cento.
- "Tire a média do tempo de rollout sobre toda a execução." A mediana acompanha o comprimento da resposta, que cai conforme o modelo aprende; compare os mesmos números de passo.
- "Uma seed basta quando o ganho é claro." As três seeds de linha de base terminaram separadas por 0.03 sem nada alterado; alguns centésimos em uma seed ficam dentro disso.

## Taught in

A [seção 5.3 de Miles 101](../../../manuals/miles-101/sections/5-3-repeat-a-run.md) traz a dispersão de seeds e a regra de passo limpo, a [seção 7.2](../../../manuals/miles-101/sections/7-2-keep-runs-comparable.md) lista o que registrar, e [as notas de laboratório](../../../manuals/miles-101/sections/r-3-lab-notes.md) explicam por que o primeiro par de offload não se sustenta.
