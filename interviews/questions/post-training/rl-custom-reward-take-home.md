---
id: rl-custom-reward-take-home
title: Escreva e comprove uma recompensa customizada para GRPO
card: post-training
kind: take-home
level: 3
roles: [applied-ai-engineer, inference-engineer]
rounds: [take-home, coding]
tags: [grpo, reward-function, custom-reward, float32, miles]
minutes: 30
lessons: []
manuals: [miles-101#s-write-a-custom-reward, miles-101#s-how-rollout-functions-plug-in, miles-101#s-troubleshoot-by-symptom, miles-101#s-keep-runs-comparable]
practice: [grpo-advantages]
cheatsheet: [miles-rl]
related: [post-training/grpo-groups-teach-nothing]
updated: 2026-11-03
---

Take-home. O framework de RL que você usa pontua cada resposta amostrada com uma função de recompensa que você troca por caminho de importação. Escreva uma recompensa para uma tarefa com resposta final numérica, escreva um plano de testes para ela e explique como você provaria que sua recompensa não quebra as vantagens do GRPO antes de uma execução longa. Mantenha a função e o plano curtos o bastante para serem lidos em cinco minutos.

## Short answer

Escreva uma função assíncrona que recebe os argumentos da execução e uma amostra, extrai o último número da resposta e do rótulo, e retorna 1.0 para correspondência e 0.0 caso contrário, comparando como valores para que 142 nunca case com 42. Teste-a em dez respostas que você pontuou manualmente, com uma certa, uma errada, uma vazia e uma cortada no limite de comprimento, porque uma recompensa que quebra em uma resposta vazia interrompe o rollout de todo o passo. Depois verifique as vantagens: um grupo onde toda resposta recebe a mesma recompensa precisa receber vantagem 0 para todo membro, e uma recompensa fracionária pode falhar nisso por arredondamento em float32.

## Full answer

### A função

```python
import re


def last_number(text):
    found = re.findall(r"-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", text.replace(",", ""))
    return float(found[-1]) if found else None


async def custom_rm(args, sample, **kwargs):
    answer = last_number(sample.response)
    label = last_number(str(sample.label))
    return 1.0 if answer is not None and answer == label else 0.0
```

Três regras do manual. Escreva como `async def`, porque o framework faz await do resultado e uma função comum falha na primeira chamada. A função recebe os argumentos da execução e uma amostra, com a resposta em `sample.response` e o rótulo em `sample.label`. Se ela retornar um dict, nomeie o campo que guarda a recompensa com a flag de chave de recompensa; com a flag de grupo, a função recebe o grupo inteiro como lista e retorna uma recompensa por amostra.

### Conecte-a

Salve o módulo na pasta montada do laboratório, coloque essa pasta no `PYTHONPATH` e passe o caminho de importação com `--custom-rm-path my_rewards.custom_rm`. Quando a importação funciona, a primeira linha `rollout 0` mostra uma recompensa que sua função produziu. Quando não funciona, o log mostra `ModuleNotFoundError`, e a execução não para sozinha. O teste do manual ficou no ar por duas horas sem nenhum passo, e o watchdog não disparou, porque o motor escreveu apenas 44 linhas de erro. Pare o contêiner, corrija o caminho e inicie novamente.

### O plano de testes

1. Uma chamada dentro do contêiner em uma amostra escrita à mão antes de qualquer trabalho em GPU: a resposta "So the answer is 42." com o rótulo "42" deve retornar 1.0.
2. Dez respostas pontuadas manualmente: certa, errada, certa em outro formato, um número com vírgula, uma resposta vazia, uma resposta sem número, uma resposta cortada no limite de comprimento, um rótulo negativo, um rótulo decimal e uma resposta com dois números onde o último está certo.
3. Uma execução de dois passos com a recompensa no lugar; leia `rollout/raw_reward` no primeiro passo e compare algumas amostras registradas com suas pontuações manuais.

### Prove as vantagens

O GRPO subtrai a média do grupo de cada recompensa e divide pelo desvio padrão do grupo. Uma recompensa binária gera uma média exata, então um grupo de recompensas iguais recebe exatamente 0 para todo membro. Uma recompensa fracionária pode falhar: em float32 a média de 16 recompensas de 0.3 não é exatamente 0.3, e a divisão por um desvio padrão perto de 0 infla o resto para cerca de 0.029 por resposta. Se você passar para crédito parcial, use valores que um float32 representa exatamente, como múltiplos de 0.25, e verifique um grupo de recompensas iguais quanto a vantagens zero antes da execução longa.

### Use o menor gancho

Uma regra de pontuação precisa apenas do gancho de recompensa. O filtro de grupo e a função de geração permanecem como estão, então o batching, as métricas e as verificações de lacuna continuam funcionando para você.

## Follow-ups

- **Level 3:** Por que comparar os números como valores e não como strings? Expected: para que um zero à direita ou uma vírgula não reprove uma resposta certa, e para que 142 não case com 42 por substring.
- **Level 3:** A tarefa tem uma resposta em texto livre. O que muda? Expected: a extração; use um pontuador embutido de sobreposição ou múltipla escolha quando couber, porque já está testado, e mantenha o mesmo plano de testes de dez respostas.
- **Level 4:** Qual recompensa embutida dá menos um para uma resposta errada, e o que isso muda a jusante? Expected: a recompensa estilo DAPO retorna um dict com a pontuação, então precisa da flag de chave de recompensa; o sinal muda a média, não a propriedade de vantagem zero de uma recompensa de dois valores.
- **Level 4:** Como você testaria uma mudança de recompensa sem novos rollouts? Expected: salve as amostras de rollout de uma execução e reproduza-as apenas com o treinador, para que cada recompensa candidata pontue as mesmas amostras.

## Wrong answers

- "Escreva uma função comum; a ajuda da flag mostra uma." O framework faz await do resultado, então uma função comum falha na primeira chamada; escreva como função assíncrona.
- "Retorne qualquer float entre 0 e 1 para crédito parcial; o GRPO lida com isso." Frações que o float32 não representa exatamente dão a grupos de recompensas iguais uma vantagem não nula; arredonde para valores exatos e teste tal grupo.
- "Pule o caso de resposta vazia; o modelo sempre escreve alguma coisa." Uma resposta cortada ou vazia chega à recompensa em todo passo, e uma quebra ali interrompe todo o rollout.

## Taught in

A [seção 3.5 de Miles 101](../../../manuals/miles-101/sections/3-5-write-a-custom-reward.md) traz a função, as regras de importação e a verificação de vantagens em float32, e a [seção 8.5](../../../manuals/miles-101/sections/8-5-how-rollout-functions-plug-in.md) explica por que o gancho de recompensa é o menor para essa mudança.
