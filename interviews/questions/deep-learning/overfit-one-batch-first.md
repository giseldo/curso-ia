---
id: overfit-one-batch-first
title: A verificação de 30 segundos antes de um treino de dias
card: deep-learning
kind: design
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, inference-engineer]
rounds: [design-review, debugging]
tags: [debugging, overfit-one-batch, training-loop, checklist]
minutes: 10
lessons: [phases/03-deep-learning-core/13-debugging-neural-networks]
manuals: []
practice: []
cheatsheet: [nn-debugging]
related: [deep-learning/loss-stuck-at-log-classes, deep-learning/missing-zero-grad]
updated: 2026-11-03
---

Você está prestes a lançar uma execução de treino de vários dias em uma nova arquitetura com um novo pipeline de dados. Projete uma verificação que rode em cerca de 30 segundos e precise passar antes de o treino começar. Liste as classes de bugs que ela pega e as que não pega.

## Short answer

Pegue um batch pequeno de 8 a 32 amostras e treine apenas nele por algumas centenas de passos. A loss deve cair para perto de zero e a acurácia de treino deve chegar a 100 por cento. Uma aprovação mostra que a função de loss, o passo backward e a conexão do otimizador funcionam, e que o modelo consegue ajustar esse batch, mas não que cada entrada tenha seu rótulo correto, porque um modelo também consegue memorizar um pareamento errado porém consistente. Ela não diz nada sobre generalização, vazamento ou o data loader completo, portanto é o primeiro portão e não o último.

## Full answer

### O teste

A lição de depuração chama isso da técnica mais importante em deep learning. Fixe um batch, construa um modelo e otimizador novos e faça o loop: zere os gradientes, forward, loss, backward, step. Imprima a loss e a acurácia a cada 50 passos. A implementação da lição roda 200 passos e trata uma loss final acima de 0.1 como falha.

### O que uma falha significa

Qualquer um destes, e a lição os lista:

- uma função de loss que não combina com a camada de saída;
- um passo backward quebrado ou um grafo desconectado;
- um otimizador construído antes de os parâmetros do modelo existirem, logo ele não atualiza nada;
- entradas e rótulos fora de sincronia;
- uma arquitetura pequena demais para representar até mesmo esse batch.

Cada um desses também quebraria a execução completa, e lá apareceria horas depois como uma loss lenta ou plana com vinte causas possíveis. Aqui aparece em segundos com cinco.

### O que uma aprovação não prova

O teste faz overfitting de propósito, portanto não diz nada sobre generalização. Um modelo consegue memorizar quaisquer rótulos consistentes, logo um pareamento errado de entradas e rótulos dentro do batch fixo também passa. Ele usa um único batch, portanto um embaralhamento que despareia entradas e rótulos no conjunto inteiro, uma normalização computada no dataset completo, linhas duplicadas entre splits ou ruído nos rótulos podem todos sobreviver a ele. A lista de verificação da lição continua depois dele: imprima o resumo do modelo e verifique a contagem de parâmetros, execute um passo forward em dados aleatórios e verifique o shape de saída, treine por 5 épocas e confirme que a loss cai, verifique estatísticas de ativação para camadas mortas ou explodindo, verifique o fluxo de gradientes entre camadas e imprima 5 amostras aleatórias com seus rótulos.

### Torne isso um portão

Execute na inicialização em um batch fixo, afirme que a loss final está abaixo do limiar e recuse iniciar a execução longa quando falhar. Execute novamente sempre que a arquitetura ou o pipeline mudar.

## Follow-ups

- **Level 3:** A loss no único batch trava bem acima do limiar. Nomeie três suspeitos. Expected: uma loss que não combina com a camada de saída, um otimizador construído antes de os parâmetros do modelo serem criados, ou um modelo pequeno demais para ajustar o batch.
- **Level 3:** Por que de 8 a 32 amostras? Expected: pequeno o suficiente para que um modelo correto o memorize em poucas centenas de passos, então uma falha é inequívoca e o teste permanece rápido.
- **Level 4:** O teste passa e a execução completa depois mostra acurácia de treino no nível do acaso. O que a aprovação descarta e o que resta? Expected: o modelo e o loop conseguem aprender, logo o que resta é o caminho completo dos dados: um embaralhamento que despareia entradas e rótulos, ou normalização computada de forma diferente para o conjunto completo.
- **Level 4:** Como transformar isso em um portão em um script de treino? Expected: execute-o em um batch fixo na inicialização, afirme que a loss final está abaixo do limiar, recuse iniciar a execução longa em caso de falha e execute novamente sempre que a arquitetura ou o pipeline mudar.

## Wrong answers

- "Um teste aprovado significa que o modelo vai generalizar." Ele prova que o modelo consegue memorizar um batch; generalização precisa da curva de validação.
- "Pule isso, a execução completa mostra problemas rápido o suficiente." A execução mostra um sintoma horas depois e o sintoma se encaixa em muitas causas; o teste isola o loop em segundos.
- "Use o conjunto de treino inteiro por algumas épocas em vez disso." Isso é a execução completa; um batch pequeno é o que torna uma falha inequívoca e rápida.

## Taught in

A [lição de depuração](../../../phases/03-deep-learning-core/13-debugging-neural-networks/) implementa o teste, lista o que ele pega e o coloca em primeiro lugar na lista de verificação pré-treino.
