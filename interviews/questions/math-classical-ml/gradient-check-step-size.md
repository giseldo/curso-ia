---
id: gradient-check-step-size
title: Um gradient check que falha pelo motivo errado
card: math-classical-ml
kind: debug
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [gradient-checking, finite-differences, numerical-stability, autodiff]
minutes: 12
lessons: [phases/01-math-foundations/13-numerical-stability, phases/01-math-foundations/05-chain-rule-and-autodiff]
manuals: []
practice: [mlp-backprop]
cheatsheet: [information-numerics]
related: [math-classical-ml/grad-accumulate-plus-equals, math-classical-ml/variance-of-large-numbers]
updated: 2026-11-03
---

Você adiciona uma nova camada a uma rede feita do zero e executa um gradient check. O erro relativo entre o gradiente analítico e o numérico é cerca de 1e-3 para um peso. Um colega diz que o passo backward tem um bug. Antes de concordar, como você decide se a falha está no passo backward ou na própria verificação?

## Short answer

Um erro relativo perto de 1e-3 está na faixa de alerta, então primeiro torne a verificação confiável. Use a diferença bilateral, defina o passo no intervalo de 1e-5 a 1e-7, rode a verificação em float64 e calcule o erro relativo com o máximo de ambas as magnitudes no denominador. Se o erro permanecer perto de 1e-3 ou crescer nessas condições, o passo backward está errado; se cair abaixo de 1e-5, a verificação era a culpada.

## Full answer

### O que a verificação computa

O gradiente numérico para um peso é a diferença centrada: a loss no peso mais h, menos a loss no peso menos h, dividido por 2h. Seu erro de truncamento encolhe com h ao quadrado, enquanto a diferença unilateral só encolhe com h. O erro relativo o compara com o valor analítico:

```text
rel_error = |analytical - numerical| / max(|analytical|, |numerical|, 1e-8)
```

Os limiares da lição: abaixo de 1e-7 é uma correspondência limpa, abaixo de 1e-5 é aceitável, acima de 1e-3 aponta para um bug e acima de 1 significa que o gradiente está errado.

### Maneiras pelas quais a verificação mente

1. **Passo grande demais.** A diferença mede a inclinação de uma corda, não a tangente. Diminua h.
2. **Passo pequeno demais.** As duas losses ficam quase iguais, e a subtração sofre cancelamento catastrófico: a diferença verdadeira fica abaixo do ruído de arredondamento, e o ruído vira os dígitos principais. Em float32 isso acontece cedo, então rode a verificação em float64 e mantenha h entre 1e-5 e 1e-7.
3. **Uma quina no ponto de teste.** Uma ReLU ou um max não tem derivada em zero, e um passo que cruza a quina mede duas inclinações diferentes. Verifique em pontos longe da quina, ou em entradas onde o lado ativo é conhecido.
4. **Partes estocásticas.** Dropout ou uma ordem aleatória de dados entre as duas avaliações de loss altera a loss por um motivo diferente de h. Fixe a semente e rode em modo de avaliação.
5. **Um denominador errado.** Dividir apenas pelo valor analítico explode quando ele está perto de zero. Use o máximo de ambas as magnitudes com um piso.

### Depois olhe para o passo backward

Com uma verificação confiável, um 1e-3 estável é um bug. Verifique um grupo de parâmetros por vez para encontrar a camada e compare a derivada local de cada operação com sua fórmula. O motor da lição de autodiff compara cada nova operação contra uma diferença finita como parte de adicioná-la, que é o hábito que previne essa situação.

## Follow-ups

- **Level 3:** Por que preferir a fórmula bilateral à unilateral? Expected: seu erro cai com h ao quadrado em vez de h, então um h moderado dá uma estimativa próxima sem cancelamento.
- **Level 3:** Por que não rodar a verificação em todo passo do treino em produção? Expected: ela precisa de dois passos forward para cada parâmetro, então é lenta demais; pertence a testes unitários e depuração.
- **Level 4:** O erro é minúsculo para a maioria dos pesos e grande para alguns em uma camada. O que esse padrão diz? Expected: o passo backward da camada está certo em geral e errado em um caminho, como uma entrada compartilhada cujas contribuições foram sobrescritas em vez de somadas, ou uma quina nesses pesos.
- **Level 4:** Como verificar uma camada que contém uma máscara aleatória? Expected: fixe a semente para que ambas as avaliações de loss usem a mesma máscara, ou rode a verificação em modo de avaliação onde a máscara está desligada.

## Wrong answers

- "Faça h o menor possível para obter a derivada mais precisa." Abaixo da escala de arredondamento a subtração se cancela e o resultado é ruído. Existe um piso para h, em torno de 1e-7 em float64.
- "Um erro relativo de 1e-3 está perto o suficiente, pode publicar." A lição coloca 1e-3 na fronteira de bug. Um erro estável ali significa um gradiente errado que vai desacelerar ou quebrar o treino.
- "Use a diferença absoluta em vez da relativa." Um gradiente grande e um minúsculo precisam de tolerâncias diferentes. O erro relativo com denominador com piso lida com ambos.

## Taught in

A [lição de estabilidade numérica](../../../phases/01-math-foundations/13-numerical-stability/) traz a diferença centrada, o erro relativo e seus limiares, e a [lição de regra da cadeia e autodiff](../../../phases/01-math-foundations/05-chain-rule-and-autodiff/) incorpora a verificação no motor.
