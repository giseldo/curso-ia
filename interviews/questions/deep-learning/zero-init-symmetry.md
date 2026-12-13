---
id: zero-init-symmetry
title: Uma camada larga que se comporta como um único neurônio
card: deep-learning
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [screen, debugging]
tags: [weight-initialization, symmetry, zero-init, debugging]
minutes: 6
lessons: [phases/03-deep-learning-core/08-weight-initialization]
manuals: []
practice: []
cheatsheet: [deep-learning-training]
related: [deep-learning/kaiming-factor-of-two, deep-learning/half-the-relus-are-dead]
updated: 2026-11-03
---

Uma rede com uma camada oculta de 512 unidades é inicializada com todo peso e todo viés em zero. O treino roda por milhares de épocas e a loss mal se move. Taxa de aprendizado e dados estão certos. O que está errado, e por que uma pequena perturbação aleatória de cada peso corrige isso?

## Short answer

Todo neurônio na camada começa idêntico, portanto cada um computa a mesma saída, recebe o mesmo gradiente e aplica a mesma atualização. Eles permanecem idênticos por toda a execução: a camada guarda os parâmetros de 512 neurônios e a função de um. A inicialização aleatória dá a cada neurônio seu próprio ponto de partida, logo os gradientes diferem e os neurônios aprendem features diferentes. A escala dessa aleatoriedade decide então se o sinal sobrevive à profundidade.

## Full answer

### A simetria

Todos os neurônios em uma camada têm a mesma estrutura: uma soma ponderada das mesmas entradas, um viés, uma ativação. O que os torna diferentes deve vir dos pesos. Se os pesos são iguais, as saídas são iguais. O backpropagation então entrega a cada neurônio o mesmo gradiente, porque cada um contribuiu com a mesma quantia para a loss. A atualização é a mesma, e os pesos voltam a ser iguais. Nada no gradient descent consegue separá-los. A demo da lição constrói quatro neurônios inicializados em zero, alimenta uma entrada, imprime quatro saídas idênticas e conta um parâmetro efetivo em vez dos oito que foram alocados.

### Por que zero é apenas o caso extremo

Qualquer inicialização constante tem a mesma falha. Definir todo peso como 0.5 produz 512 cópias de um neurônio exatamente como zero faz. Valores aleatórios são a forma de força bruta de quebrar o empate, e são também o motivo pelo qual duas execuções com sementes diferentes aprendem features diferentes.

### Vieses podem ficar em zero

As camadas da lição sorteiam pesos aleatórios e definem os vieses como 0.0. Isso está certo: os pesos já diferem entre neurônios, portanto os vieses não precisam diferir.

### Depois que a simetria se vai

Aleatório não basta por si só. A variância do sorteio deve combinar com a ativação: Xavier para sigmoide e tanh, Kaiming para ReLU e GELU. Escala pequena demais e o sinal desaparece através das camadas; grande demais e explode. Uma verificação rápida é empurrar entradas aleatórias pela rede não treinada e registrar a magnitude de ativação em cada camada.

## Follow-ups

- **Level 2:** Tudo bem definir os vieses como zero? Expected: sim, quando os pesos são aleatórios; as camadas da lição fazem isso.
- **Level 2:** Uma constante diferente de zero para todo peso resolveria? Expected: não; os neurônios ainda são idênticos e se movem em uníssono.
- **Level 3:** Após a correção, a loss se move mas uma versão mais profunda treina mal. O que você verifica em seguida? Expected: a escala do sorteio aleatório contra a ativação; Xavier para sigmoide e tanh, Kaiming para ReLU, verificados pelas magnitudes de ativação por camada.
- **Level 3:** Como a lição mostra a simetria em poucas linhas? Expected: quatro neurônios inicializados em zero em uma entrada dão quatro saídas idênticas, e ela conta um parâmetro efetivo em vez de oito.

## Wrong answers

- "A taxa de aprendizado é baixa demais." Cada neurônio se move, mas todos se movem juntos; nenhuma taxa de aprendizado separa gradientes idênticos.
- "Adicione mais neurônios." Eles são todos o mesmo neurônio; largura não acrescenta nada sem quebra de simetria.
- "Inicialização em zero é aceitável na primeira camada porque as entradas diferem." Os neurônios em uma camada compartilham as mesmas entradas; o que difere entre neurônios têm de ser os pesos.

## Taught in

A [lição de inicialização de pesos](../../../phases/03-deep-learning-core/08-weight-initialization/) abre com o problema da simetria e o demonstra com uma camada minúscula.
