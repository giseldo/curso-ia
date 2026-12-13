---
id: tokenizer-is-the-benchmark
title: BLEU 28.3 em um artigo e 0.283 em outro
card: evaluation
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [bleu, rouge-l, tokenizer, reproducibility]
minutes: 8
lessons: [phases/19-capstone-projects/71-classical-metrics]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/exact-match-vs-token-f1]
updated: 2026-11-03
---

Dois artigos relatam BLEU no mesmo conjunto de teste. Um diz 28.3 e o outro diz 0.283. Uma terceira equipe relata uma pontuação ROUGE-L dez pontos abaixo da sua nas mesmas saídas. Seu gerente pergunta qual número está certo. Como você responde?

## Short answer

Todos podem estar certos para configurações diferentes da métrica. BLEU é uma fração, e um artigo a multiplica por cem. ROUGE-L muda dez pontos quando uma biblioteca converte para minúsculas e a outra não, ou quando as duas tokenizam de forma diferente. Leia a configuração da métrica antes de comparar e, no seu próprio harness, fixe um tokenizador e uma regra de suavização e trave-os com testes.

## Full answer

### A escala

Os dois números de BLEU são a mesma pontuação em duas escalas. Nada para depurar; escreva a escala ao lado de todo número que publicar.

### O tokenizador

O capstone usa um único tokenizador para toda métrica: converte o texto para minúsculas e mantém sequências de caracteres de palavra. Toda métrica lê os mesmos tokens. Troque o tokenizador e você roda um benchmark diferente. A diferença de dez pontos no ROUGE-L é exatamente a aparência dessa troca quando um lado mantém maiúsculas e o outro remove.

### O que mais está dentro do número

- **BLEU-4** conta a precisão modificada de n-gramas para n de 1 a 4. A contagem de cada n-grama candidato é limitada à sua contagem máxima em qualquer referência, para que um candidato não vença repetindo uma frase. A penalidade de brevidade reduz a nota de um candidato menor que a referência. Suavização de somar um nas contagens evita log de zero quando nenhum 4-grama coincide, e permanece próxima do valor sem suavização em candidatos longos.
- **ROUGE-L** encontra a maior subsequência comum. Revocação é o comprimento da subsequência sobre o comprimento da referência, precisão é o mesmo sobre o comprimento do candidato, e a nota é o F1 dos dois.

### O que fazer no seu harness

Escreva você mesmo as métricas para que um colega possa auditá-las. Fixe-as com vetores de referência de exemplos trabalhados, não de uma biblioteca de terceiros. Teste os casos extremos: predição vazia, referência vazia, nenhum token compartilhado, correspondência exata e uma frase repetida.

## Follow-ups

- **Level 2:** Por que o recorte de contagem importa no BLEU? Expected: um candidato que repete uma frase coincidente inflaria a precisão de n-gramas; o recorte limita a contagem à contagem da referência.
- **Level 2:** Qual é o papel do fator de brevidade no BLEU? Expected: ele reduz a nota de um candidato menor que a referência, para que uma saída curta não vença apenas por precisão.
- **Level 3:** Por que somar um às contagens de n-gramas? Expected: um par sem 4-grama coincidente daria log de zero e nota zero; a suavização mantém a média geométrica finita e quase não altera candidatos longos.
- **Level 3:** Como manter os números das suas métricas comparáveis ao longo de um ano de execuções? Expected: fixe o tokenizador e a suavização no código, mantenha vetores de referência nos testes e registre a versão da métrica em cada leaderboard.

## Wrong answers

- "Use a biblioteca que todo mundo usa." Duas bibliotecas diferem em dez pontos nas mesmas saídas; você ainda precisa saber qual tokenizador e tratamento de maiúsculas cada uma aplicou.
- "BLEU é antigo, descarte." Ele ainda sustenta a maioria dos números publicados; aprenda a lê-lo e depois empilhe métricas baseadas em modelo por cima.
- "Converter para minúsculas não pode mover uma nota em dez pontos." O capstone relata que isso acontece no ROUGE-L entre duas bibliotecas; maiúsculas e minúsculas mudam quais tokens coincidem.

## Taught in

O [capstone de métricas clássicas](../../../phases/19-capstone-projects/71-classical-metrics/) explica por que o tokenizador é um contrato e como BLEU e ROUGE-L são calculados.
