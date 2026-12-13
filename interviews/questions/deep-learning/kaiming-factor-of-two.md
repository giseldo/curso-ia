---
id: kaiming-factor-of-two
title: De onde vem o 2 na inicialização Kaiming
card: deep-learning
kind: concept
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [weight-initialization, kaiming, xavier, variance]
minutes: 8
lessons: [phases/03-deep-learning-core/08-weight-initialization]
manuals: []
practice: []
cheatsheet: [deep-learning-training]
related: [deep-learning/zero-init-symmetry, deep-learning/residual-scaling-deep-transformer]
updated: 2026-11-03
---

A inicialização Xavier define a variância dos pesos como 2 sobre a soma de fan in e fan out. A inicialização Kaiming define como 2 sobre fan in. Ambas são chamadas de preservadoras de variância. Explique o que cada uma preserva, de onde vem o 2 na Kaiming e o que acontece com uma rede ReLU de 50 camadas que começa de uma normal padrão simples.

## Short answer

A variância de pré-ativação de uma camada é fan in vezes a variância dos pesos vezes a variância da entrada, então uma variância de pesos de 1 sobre fan in mantém o tamanho do sinal constante através de uma camada linear. Xavier equilibra essa condição entre os passos forward e backward, o que dá 2 dividido pelo total das duas contagens de fan, e combina com sigmoide e tanh, que são quase lineares perto de zero. ReLU zera metade de suas entradas e divide a variância pela metade em cada camada, logo Kaiming dobra a variância de cada peso para 2 sobre fan in para compensar. Uma normal padrão com fan in de 512 multiplica a variância por 512 em toda camada, e o sinal explode em poucas camadas.

## Full answer

### Variância através de uma camada

Para z igual à soma de w_i x_i sobre fan in termos com pesos e entradas independentes:

```text
Var(z) = fan_in * Var(w) * Var(x)
```

As duas falhas da lição seguem de imediato. Com Var(w) igual a 1 e fan in de 512, cada camada multiplica a variância por 512, e após 10 camadas o fator é 512 elevado à décima, cerca de 1.2 vezes 10 elevado a 27. Com Var(w) igual a 0.001 o fator por camada é 0.512, e após 10 camadas o sinal está em 0.00013 do seu tamanho. O objetivo é Var(z) igual a Var(x).

### Xavier

Glorot e Bengio pediram variância constante em ambas as direções: forward através de fan in, backward através de fan out. O compromisso é Var(w) igual a 2 sobre (fan in mais fan out), sorteado como uma normal com essa variância ou como uma uniforme com limite igual à raiz quadrada de 6 sobre a mesma soma. Ele vale para sigmoide e tanh porque, em uma inicialização bem escalada, suas entradas ficam na região quase linear em torno de zero.

### Kaiming

ReLU define toda pré-ativação negativa como zero. Em média metade das unidades fica desligada, então a variância que chega à próxima camada é metade do que a análise linear prevê. He e colegas dobraram a variância dos pesos para cancelar isso: Var(w) igual a 2 sobre fan in. Sem o 2 o sinal encolhe por cerca de 0.5 por camada, e ao longo de 50 camadas isso é 0.5 elevado a 50, cerca de 8.8 vezes 10 elevado a menos 16. GELU e Swish usam a mesma regra. A camada linear de um framework usa por padrão um sorteio uniforme Kaiming, razão pela qual redes rasas treinam sem que se pense nisso.

### A verificação

Empurre entradas aleatórias pela rede não treinada e registre a magnitude média de ativação em cada camada. O experimento da lição a imprime nas camadas 1, 5, 10, 25 e 50: uma normal padrão explode, uma normal com desvio padrão 0.01 desaparece, e tanto Xavier com sigmoide quanto Kaiming com ReLU se mantêm perto de 1.0 até a camada 50.

## Follow-ups

- **Level 2:** Por que a inicialização em zero falha mesmo que sua variância permaneça constante? Expected: todo neurônio computa a mesma função e recebe o mesmo gradiente, então a camada tem um único neurônio efetivo; pesos aleatórios quebram a simetria.
- **Level 3:** Qual inicialização combina com GELU? Expected: Kaiming, assim como para ReLU.
- **Level 3:** Como verificar uma inicialização sem treinar? Expected: empurre dados aleatórios pela rede e registre a magnitude média de ativação por camada; ela deve ficar em uma faixa como 0.5 a 2.0 em toda profundidade.
- **Level 4:** Por que redes residuais precisam de uma escala adicional além da Kaiming? Expected: cada adição residual soma variância, então o fluxo cresce com a contagem de camadas; o esquema do GPT-2 escala pesos residuais por 1 sobre a raiz quadrada de 2N.

## Wrong answers

- "Aleatório é aleatório, a escala não importa se for pequena." Pequena demais desaparece e grande demais explode; a lição mostra ambos, e a margem é estreita em 50 camadas.
- "Xavier funciona para ReLU também, a diferença é mínima." Xavier subestima a variância de que a ReLU precisa por um fator de 2, e ao longo de 50 camadas o sinal cai para cerca de 8.8 vezes 10 elevado a menos 16.
- "O 2 de Kaiming representa os passos forward e backward." Esse 2 compensa a ReLU zerar metade das ativações; o 2 de Xavier é o que equilibra os dois passos.

## Taught in

A [lição de inicialização de pesos](../../../phases/03-deep-learning-core/08-weight-initialization/) deriva ambas as fórmulas e executa o experimento de 50 camadas.
