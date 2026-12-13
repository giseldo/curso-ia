---
id: half-the-relus-are-dead
title: Duas camadas onde a maioria das saídas ReLU é zero
card: deep-learning
kind: debug
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [dead-relu, activation-functions, learning-rate, debugging]
minutes: 12
lessons: [phases/03-deep-learning-core/04-activation-functions, phases/03-deep-learning-core/13-debugging-neural-networks]
manuals: []
practice: []
cheatsheet: [nn-debugging]
related: [deep-learning/sigmoid-gradient-after-ten-layers, deep-learning/zero-init-symmetry]
updated: 2026-11-03
---

Após algumas centenas de passos com um passo de aprendizado elevado, a loss de uma rede ReLU para de cair. Você registra as ativações após cada ReLU e, em duas camadas, mais da metade delas é exatamente zero em todo batch. Explique o que aconteceu com essas unidades, por que não conseguem voltar sozinhas e o que você altera.

## Short answer

Primeiro confirme que as unidades estão mortas e não apenas esparsas: sobre uma amostra grande, uma unidade morta é zero em toda entrada. Uma unidade ReLU cuja pré-ativação é negativa para toda entrada gera zero e tem derivada zero, logo não recebe gradiente e seus pesos nunca mais se movem. Uma atualização grande, impulsionada pela taxa de aprendizado alta, empurrou os pesos e vieses dessas unidades para valores suficientemente negativos para que nenhuma entrada as traga de volta. Reduza a taxa de aprendizado, reinicialize as unidades mortas ou as camadas mortas e mude para uma ativação com gradiente no lado negativo, como uma variante leaky ou GELU.

## Full answer

### O que é uma unidade morta

ReLU é max(0, x). Sua derivada é 1 para entradas positivas e 0 caso contrário. Uma unidade cuja entrada é negativa em toda amostra gera 0, passa gradiente 0 para seus pesos e nada mais na loss toca esses pesos. Ela fica morta pelo resto do treino. A lição de ativações relata que 10 a 40 por cento das unidades podem morrer em uma rede ReLU na prática. O limiar da lição de depuração é mais da metade de zeros após uma camada ReLU: nesse ponto troque a ativação ou reduza a taxa de aprendizado.

### Como a taxa de aprendizado alta causou isso

Um passo exagerado move o viés ou os pesos de uma unidade para muito negativo. Depois desse passo toda entrada cai abaixo de zero. A demo da lição de depuração constrói esse estado diretamente preenchendo pesos com -1.0 e vieses com -5.0 e mostra uma loss plana com a maioria das ativações em zero. Uma taxa de aprendizado alta chega ao mesmo estado por acidente.

### Diferenciando morta de esparsa

Alguns zeros são normais; ReLU foi feita para ser esparsa. Conte, sobre uma amostra grande, a fração de entradas em que cada unidade é positiva. Morta significa zero em todas elas. O detector da lição de ativações relata unidades mortas, quase vivas e saudáveis a partir dessa contagem.

### O que alterar

1. Reduza a taxa de aprendizado e adicione gradient clipping para que um batch ruim não produza o passo novamente.
2. Reinicialize os pesos de entrada das unidades mortas com um sorteio Kaiming e continue; o restante da rede mantém seu progresso. Esse é o exercício de ressuscitador de neurônios mortos da lição de depuração.
3. Troque a ativação. Uma leaky ReLU mantém uma pequena inclinação no lado negativo, para que uma unidade possa se recuperar. GELU é suave e evita a falha por completo; a lição de ativações prefere ela à variante leaky a menos que haja um motivo específico.
4. Verifique a inicialização. Um sorteio Kaiming mantém as pré-ativações centradas no início, logo menos unidades começam a vida negativas.

## Follow-ups

- **Level 3:** Por que a unidade permanece morta em vez de derivar de volta? Expected: saída zero dá gradiente zero para seus pesos, e nada mais na loss toca neles.
- **Level 3:** Como distinguir uma unidade morta de uma esparsamente ativa? Expected: conte a fração de entradas em que ela é positiva sobre uma amostra grande; morta é zero em todas, esparsa é positiva em uma pequena fração.
- **Level 4:** O que liga o passo de aprendizado elevado à morte? Expected: um passo grande move o viés ou os pesos para muito negativo de modo que toda entrada caia abaixo de zero; clipping e uma taxa menor limitam o passo.
- **Level 4:** É possível reviver as unidades mortas sem retreinar do zero? Expected: reinicialize seus pesos de entrada com um sorteio Kaiming e continue; o restante da rede mantém seu progresso.

## Wrong answers

- "Metade de zeros é esparsidade normal para ReLU." Alguns zeros são normais; uma unidade que é zero em toda entrada está morta e não contribui com nada, e a lição sinaliza uma camada acima da metade de zeros.
- "Aumente a taxa de aprendizado para que as unidades saltem de volta." O gradiente é zero independentemente da taxa; nenhum passo chega até elas.
- "Mude para sigmoide para evitar zeros." Sigmoide troca unidades mortas por gradientes que desaparecem com a profundidade; uma variante leaky ou GELU mantém os benefícios da ReLU.

## Taught in

A [lição de funções de ativação](../../../phases/03-deep-learning-core/04-activation-functions/) explica unidades mortas e constrói o detector, e a [lição de depuração](../../../phases/03-deep-learning-core/13-debugging-neural-networks/) reproduz a falha e define o limiar.
