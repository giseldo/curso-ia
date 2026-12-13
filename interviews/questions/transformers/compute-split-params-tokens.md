---
id: compute-split-params-tokens
title: Divida um orçamento fixo de cômputo entre tamanho e tokens
card: transformers
kind: tradeoff
level: 4
roles: [inference-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [system-design, ml-depth]
tags: [scaling-laws, compute-optimal, over-training, pretraining, inference-cost]
minutes: 15
lessons: [phases/07-transformers-deep-dive/13-scaling-laws]
manuals: []
practice: []
cheatsheet: [scaling-laws-pretraining]
related: [transformers/block-parameter-count]
updated: 2026-11-03
---

Você lidera um pré-treinamento com orçamento fixo de cômputo. Um plano treina um modelo de 175B parâmetros em 300B tokens. Outro treina um modelo bem menor em muito mais tokens. Qual você escolhe, como defende a escolha para a liderança e quando treinaria deliberadamente além do ponto que a lei de escala chama de ótimo?

## Short answer

O cômputo é cerca de 6 vezes a contagem de parâmetros vezes os tokens de treinamento, então o orçamento fixa o produto e deixa a divisão em aberto. A divisão ótima em cômputo é cerca de 20 tokens por parâmetro; o primeiro plano tem cerca de 1.7 tokens por parâmetro, o que a lição chama de dez vezes subtreinado, e um modelo de 70B treinado em 1.4T tokens venceu aquele modelo de 175B em todos os benchmarks com 2.5 vezes menos custo de inferência. Se o modelo vai atender um grande volume, passe do ótimo de propósito: treine menor e por mais tempo, porque o treinamento é pago uma vez e a inferência é paga para sempre.

## Full answer

### A lei

```text
L(N, D) = A / N^alpha + B / D^beta + E
alpha about 0.34, beta about 0.28, E about 1.69, A about 406, B about 411
```

N é a contagem de parâmetros sem embeddings, D os tokens de treinamento, E a loss irredutível dos próprios dados. Minimize L sob `C = 6 N D` e as duas quantidades ótimas crescem com cerca da raiz quadrada do orçamento:

```text
N_opt about 0.22 * (C / 6)^0.5
D_opt about 4.5  * (C / 6)^0.5
D_opt / N_opt about 20
```

Os expoentes ajustados variam devagar, cerca de 0.45 para N e 0.55 para D com as constantes acima, então a razão se move com o orçamento; o código da lição encontra o ótimo por busca em grade.

### Como os dois planos se comparam

| Plano | N | D | Tokens por parâmetro |
|---|---|---|---|
| Grande e curto | 175B | 300B | cerca de 1.7 |
| Ótimo em cômputo | 70B | 1.4T | 20 |
| Otimizado para inferência | 8B | 15T | 1,875 |

As linhas não compartilham um único orçamento: a segunda e a terceira linhas usam cerca do dobro do cômputo da primeira, então comparam razões, não alternativas ao mesmo custo. A última linha é uma família de modelos de produção que treinou um modelo pequeno noventa e quatro vezes além da razão ótima em cômputo. Para um serviço que responde a um trilhão de tokens por mês, a inferência domina o custo total, e um modelo que cabe em hardware de consumo com uma fração da latência vence mesmo que sua loss de treinamento por FLOP de treinamento tenha sido pior. A faixa da lição para cargas dominadas por inferência é de 100 a 500 tokens por parâmetro, dependendo do volume de atendimento.

### Como defender

1. Mostre o orçamento como `6 N D` e os contornos de loss sobre N e D; o primeiro plano fica longe do vale.
2. Mostre a conta de inferência no volume esperado para cada N; a economia do modelo pequeno se repete todo mês.
3. Mostre a diferença de loss que você aceita ao supertreinar, lida a partir da lei no N e D escolhidos.

### O que muda as constantes, mas não o formato

Curadoria de dados pode deslocar as curvas em mais de 2 vezes de cômputo efetivo. Um modelo mixture-of-experts desacopla os parâmetros totais dos FLOPs ativos, então a lei se aplica por parâmetro ativo. Um otimizador melhor deslocou a constante em cerca de 2 vezes em um resultado de 2024. Nada disso muda o formato de lei de potência.

### O corolário de fine-tuning

A regra prática da lição: se os dados da sua tarefa tiverem menos de 20 tokens por parâmetro do modelo base, espere saturação em algum piso de loss. Trate isso como um aviso para medir, não como uma regra para o tamanho da base.

## Follow-ups

- **Level 3:** O que é o termo E e por que nenhum orçamento pode removê-lo? Expected: a loss irredutível, a entropia dos próprios dados; a lei se aproxima dela, mas nunca a cruza.
- **Level 4:** Como uma arquitetura esparsa de especialistas muda o plano? Expected: os FLOPs seguem os parâmetros ativos, então o D ótimo é definido em relação ao N ativo enquanto o N total define a memória.
- **Level 4:** A web fica sem tokens de alta qualidade para o seu orçamento. Quais são as alavancas? Expected: a lição estima inglês filtrado em cerca de 5 a 10 trilhões de tokens; as alavancas são dados sintéticos, dados multilíngues e multimodais e melhor curadoria.
- **Level 4:** Como você verificaria a lei na sua própria pilha antes de apostar o orçamento? Expected: ajuste-a em cinco modelos pequenos de 100K a 10M parâmetros nos mesmos dados e compare os expoentes com os publicados.

## Wrong answers

- "O modelo maior sempre vence com cômputo fixo." O modelo de 70B treinado em 1.4T tokens venceu o de 175B treinado em 300B.
- "O ótimo em cômputo também é o modelo mais barato de servir." Ele minimiza a loss de treinamento por FLOP de treinamento; o custo de atendimento escala com N, e é por isso que modelos de produção supertreinam.
- "Uma previsão de loss é inútil porque habilidades aparecem de repente." A loss contínua é suave e previsível; saltos súbitos em benchmarks são em sua maioria artefatos do avaliador.

## Taught in

A [lição de leis de escala](../../../phases/07-transformers-deep-dive/13-scaling-laws/) traz a lei, a divisão ótima e o argumento para o supertreinamento.
