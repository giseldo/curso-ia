---
id: peeking-at-an-ab-test
title: Parar um experimento na primeira manhã positiva
card: production-mlops
kind: tradeoff
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, system-design]
tags: [ab-testing, sequential-testing, multiple-comparisons, cuped]
minutes: 12
lessons: [phases/17-infrastructure-and-production/21-ab-testing-llm-features]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/evals-or-ab-test, production-mlops/split-ratio-mismatch]
updated: 2026-11-03
---

Um product manager olha o painel do experimento toda manhã e quer encerrar o teste no primeiro dia em que a variante parecer significativa. Outros vinte experimentos rodam neste trimestre sob o mesmo plano. O que há de errado nisso e o que você oferece no lugar?

## Short answer

Um teste de amostra fixa pressupõe uma única olhada em um tamanho de amostra escolhido antes. Olhar todo dia e parar no primeiro resultado significativo dá ao ruído muitas chances de cruzar a linha, então a taxa de falsos positivos sobe. Ofereça um teste sequencial, que continua válido sob olhadas repetidas e ainda permite parar cedo diante de um vencedor claro. Entre vários experimentos, aplique correção para múltiplos testes e reduza a variância com dados pré-experimento para que cada teste precise de menos amostras.

## Full answer

### O problema de espiar

A análise A/B clássica pressupõe que o tamanho da amostra é fixado antes do teste. Cada olhada extra é outro teste, e parar na primeira olhada significativa seleciona o ruído. O plano do gestor não é errado por olhar com frequência. Ele é errado por decidir usando um procedimento que não foi construído para decisões repetidas.

### Testes sequenciais

Procedimentos sequenciais sempre válidos, como o mixture sequential probability ratio test e sequências de confiança, controlam a taxa de falsos positivos sob olhadas repetidas. Você pode checar diariamente e parar cedo diante de um vencedor claro, e a taxa de erro permanece onde você definiu. O simulador da lição mostra as fronteiras fixa e sequencial lado a lado.

### Vinte experimentos

Com 95 por cento de confiança, 20 experimentos produzem cerca de um falso positivo ao acaso. Existem duas correções. Bonferroni divide a taxa de erro pelo número de testes, o que é rigoroso. Benjamini-Hochberg controla a taxa de falsas descobertas e é menos conservador. Escolha conforme o custo de um lançamento falso frente ao custo de perder um ganho real.

### Redução de variância

O CUPED faz regressão da variância que os dados pré-experimento explicam. A lição cita uma redução típica de 30 a 70 por cento, o que aumenta o tamanho efetivo da amostra sem custo adicional de tráfego. Esse é o jeito honesto de encurtar um teste.

### Mais duas checagens

Uma verificação de sample ratio mismatch detecta uma atribuição quebrada antes de você ler qualquer resultado. O não determinismo na saída do modelo reduz o tamanho efetivo da amostra, então a lição multiplica a amostra necessária por cerca de 1.3 a 1.5.

## Follow-ups

- **Level 3:** Bonferroni ou Benjamini-Hochberg para o trimestre? Expected: Bonferroni quando qualquer lançamento falso custa caro, Benjamini-Hochberg quando você aceita uma fatia controlada de falsas descobertas em troca de poder estatístico.
- **Level 3:** Do que o CUPED precisa e o que ele entrega? Expected: ele precisa de uma métrica pré-período para cada unidade e entrega uma estimativa mais justa a partir do mesmo tráfego.
- **Level 4:** Um modelo novo precisa de uma amostra maior do que o trimestre comporta. O que você muda? Expected: escolha uma métrica primária com menor variância, aplique CUPED ou estenda o teste. Não o encurte parando cedo sob um procedimento de amostra fixa.

## Wrong answers

- "Parar cedo é válido quando o p-value é pequeno." Sob um teste de amostra fixa, um p-value pequeno no primeiro dia é em parte ruído selecionado. Só um procedimento sequencial mantém essa parada válida.
- "Rodar todos os testes a 95 por cento e lançar os vencedores." Cerca de um vencedor é falso positivo por acaso. Aplique correção para múltiplos testes.
- "Um teste mais longo é sempre mais confiável." Mais tempo só ajuda se a atribuição estiver correta. Verifique o sample ratio primeiro.

## Taught in

A [lição de testes A/B](../../../phases/17-infrastructure-and-production/21-ab-testing-llm-features/) cobre testes sequenciais, CUPED, checagens de SRM e correções para múltiplas comparações.
