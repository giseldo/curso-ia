---
id: modernize-a-2017-block
title: Revise um bloco estilo 2017 contra os padrões atuais
card: transformers
kind: design
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [design-review, ml-depth]
tags: [transformer-block, rmsnorm, swiglu, rope, grouped-query-attention, design-review]
minutes: 12
lessons: [phases/07-transformers-deep-dive/05-full-transformer, phases/07-transformers-deep-dive/14-build-a-transformer-capstone, phases/07-transformers-deep-dive/04-positional-encoding]
manuals: []
practice: [layer-norm-rms-norm, rope]
cheatsheet: [transformers-attention]
related: [transformers/pre-norm-vs-post-norm, transformers/residual-stream-and-dropout]
updated: 2026-11-03
---

Você herda um bloco decoder escrito no estilo de 2017: layer normalization após a soma residual, uma rede feed-forward ReLU com quatro vezes a largura, posições absolutas senoidais somadas à entrada, termos de bias em cada camada linear e multi-head attention completa. Revise-o em relação ao que decoders de produção entregam hoje e justifique cada mudança que você pedir.

## Short answer

Mova a normalização para a frente de cada subcamada e troque-a para RMSNorm; substitua a rede ReLU por SwiGLU com cerca de 2.6 vezes a largura para que suas três matrizes igualem a contagem antiga de parâmetros; substitua a senoide por rotação das queries e keys; remova os biases; e use grouped-query attention para encolher o cache de decodificação. Cada mudança é uma substituição de função e os shapes dos tensores não mudam. A evidência: pre-norm treina profundo sem truques de warmup, SwiGLU ganha cerca de meio ponto de perplexidade nos artigos dos modelos publicados, rotação dá posição relativa e um ajuste para contexto longo, e grouped-query corta a memória do cache pela razão entre cabeças de query e cabeças de key-value.

## Full answer

### A tabela de revisão

| Componente | Como escrito | Peça por | Por quê |
|---|---|---|---|
| Normalização | LayerNorm após a soma | RMSNorm antes da subcamada | pre-norm treina pilhas profundas sem warmup; RMSNorm dispensa subtrair a média com mesma estabilidade |
| Ativação da FFN | ReLU | SwiGLU | cerca de 0.5 ponto de perplexidade nas comparações publicadas |
| Expansão da FFN | 4 com duas matrizes | cerca de 2.6 com três matrizes | mesmo orçamento de parâmetros |
| Posição | senoide no embedding | rotação de Q e K | posição relativa de graça e uma base para escalonar em contexto longo |
| Atenção | multi-head completa | grouped-query, ou latent | menos cabeças de key-value no cache, qualidade quase integral |
| Termos de bias | sim | não | leve ganho de perplexidade e modelo menor |

### O que fica

O esqueleto: embedding, uma pilha de blocos que somam atenção e uma FFN ao fluxo residual, uma normalização final e um head. A cross-entropy deslocada de um passo. A máscara causal. A arquitetura capstone na lição é exatamente esse esqueleto com as peças modernas encaixadas, e seu head é compartilhado (tied) com o embedding de tokens.

### Como pousar as mudanças com segurança

1. Faça cada substituição atrás de uma flag e confirme o shape da saída após cada troca, como faz o passo de construção da lição.
2. Treine o bloco antigo e o novo em uma pequena tarefa de cópia por um número fixo de passos e compare a loss; o exercício da lição usa 100 passos de uma tarefa simples.
3. Use a chamada de atenção fundida do framework para que um kernel em blocos seja despachado quando as entradas permitirem.
4. Mantenha uma normalização final antes do head, que pre-norm exige e post-norm não exigia.

### O que precisa de retreinamento

Todas essas mudanças alteram a função que o bloco calcula, então um checkpoint treinado com o bloco antigo não pode adotá-las apenas editando código. Grouped-query é a exceção que a literatura trata de forma especial: um checkpoint treinado com multi-head pode ser convertido e ajustado com fine-tuning.

## Follow-ups

- **Level 3:** Por que a expansão da SwiGLU é cerca de 2.6 e não 4? Expected: três matrizes em vez de duas, escolhida para que o total de parâmetros iguale a rede antiga.
- **Level 3:** Quais das seis mudanças podem ser aplicadas a um checkpoint existente sem retreinar? Expected: nenhuma de forma limpa; grouped-query pode ser convertida com fine-tune, as demais mudam a função e exigem treinamento.
- **Level 4:** O que você recusaria mudar na revisão? Expected: o esqueleto residual, a máscara causal e a loss de próximo token; o bloco moderno refinou as peças, não a moldura.
- **Level 4:** A equipe quer manter a senoide porque ela não tem parâmetros. Qual é a sua resposta? Expected: a rotação também não tem parâmetros, atua dentro da atenção, codifica distância relativa e se estende a contextos mais longos escalonando sua base.

## Wrong answers

- "RMSNorm é uma aproximação mais barata que custa acurácia." A lição a registra como pelo menos tão estável com uma operação a menos.
- "SwiGLU dobra os parâmetros da feed-forward." Com cerca de 2.6 vezes a largura suas três matrizes igualam a contagem antiga de duas matrizes.
- "Pre-norm remove a necessidade de qualquer normalização final." Ela adiciona a necessidade: o fluxo residual não está normalizado, então o head precisa de uma normalização final.

## Taught in

A [lição de transformer completo](../../../phases/07-transformers-deep-dive/05-full-transformer/) traz a tabela de 2017 contra 2026, o [capstone](../../../phases/07-transformers-deep-dive/14-build-a-transformer-capstone/) monta o bloco moderno, e a [lição de codificação posicional](../../../phases/07-transformers-deep-dive/04-positional-encoding/) cobre a rotação.
