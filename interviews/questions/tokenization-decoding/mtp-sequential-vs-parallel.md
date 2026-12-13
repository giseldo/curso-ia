---
id: mtp-sequential-vs-parallel
title: Qual design multi-token entrega um draft gratuito
card: tokenization-decoding
kind: concept
level: 3
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, design-review]
tags: [multi-token-prediction, speculative-decoding, pretraining, causal-chain, shared-head]
minutes: 10
lessons: [phases/10-llms-from-scratch/18-multi-token-prediction]
manuals: []
practice: []
cheatsheet: [speculative-decoding]
related: [tokenization-decoding/hidden-state-drafts]
updated: 2026-11-03
---

Uma equipe de pré-treino quer supervisionar cada posição em mais do que o próximo token. Um design coloca várias cabeças de saída independentes no backbone. Outro encadeia módulos pequenos, um por profundidade extra. Qual design entrega um draft especulativo utilizável na inferência e o que ele custa durante o treino?

## Short answer

O design encadeado. O módulo k recebe o estado oculto da profundidade anterior e o embedding do próximo token real, executa seu próprio bloco transformer pequeno e reutiliza o embedding compartilhado e a cabeça de saída compartilhada, de modo que sua predição do token em t mais k mais 1 é condicionada no token em t mais k, que é a mesma cadeia causal que um decoder segue e permite ao módulo rascunhar tokens na inferência com aceitação na profundidade um de 80 por cento ou mais para cerca de 1.8 vezes o throughput. Cabeças independentes leem todas o mesmo estado oculto e não podem se condicionar umas nas outras. O custo de treino é um pré-treino cerca de 10 por cento mais lento e cerca de 14 h ao quadrado parâmetros por módulo, com peso de loss de 0.3 no início e 0.1 depois.

## Full answer

### A receita sequencial

Para um prefixo até a posição i, a profundidade zero é o backbone principal, e a profundidade k se constrói sobre a profundidade k menos 1:

```text
h_i^(k) = T_k( M_k · concat( RMSNorm(h_i^(k-1)), RMSNorm(E(t_{i+k})) ) )
logits_{i+k+1} = Out( h_i^(k) )
L_k = cross-entropy( logits_{i+k+1}, t_{i+k+1} )
L_MTP = (lambda / D) · sum over k of L_k
```

`E` é a tabela de embeddings e `Out` é a cabeça de saída, ambas compartilhadas com o modelo principal. `M_k` dobra o estado oculto anterior e o embedding do próximo token em um único vetor. `T_k` é um bloco transformer. A loss total é a loss principal do próximo token mais `L_MTP`, com lambda em 0.3 nos primeiros 10 por cento do treino e 0.1 depois.

### Por que a cadeia importa

Para prever dois tokens à frente, o módulo um vê qual foi o próximo token real. Na inferência você fornece a ele o token rascunhado em vez disso, e ele prevê o seguinte. É exatamente assim que um draft de estado oculto funciona, então o módulo treinado é uma rede de draft gratuita. Cabeças paralelas disparam a partir de um único estado oculto, então a cabeça dois não pode usar a resposta da cabeça um. Um verificador ainda pode checar os palpites delas, mas eles são aceitos com menos frequência.

### A contabilidade

Por módulo: a projeção é `2 h^2`, o bloco é cerca de `12 h^2` para atenção e uma MLP com gate, dando cerca de `14 h^2`. Em um tamanho oculto de 7168 e um módulo isso dá cerca de 720M no papel; o número publicado é 14B em um modelo principal de 671B, cerca de 2 por cento, porque a MLP do módulo herda a estrutura de especialistas do modelo principal. O embedding e a cabeça não adicionam nada, porque são compartilhados.

### O que você ganha

1. Um sinal de treino mais denso: cada estado oculto é supervisionado em D mais 1 alvos, e o relato mostra ganhos consistentes em avaliações de raciocínio, matemática e código.
2. Um draft na inferência com 80 por cento ou mais de aceitação na profundidade um, para cerca de 1.8 vezes o throughput de geração, e o custo em tempo de treino é pago de volta na primeira vez que o modelo serve.

### Contra um draft pós-treino

| | Post-hoc hidden-state draft | Baked-in modules |
|---|---|---|
| When trained | after pretraining | during pretraining |
| Works with existing weights | yes | no, retrain |
| Draft parameters | one or two layers | one block plus a projection |
| Acceptance | 0.88 to 0.92 | 0.80 and above at depth one |
| Benefit beyond speed | none | denser training signal |

Use o design embutido quando você controla o pré-treino e o tamanho oculto é pelo menos 4096; na escala de 1B o overhead prejudica mais do que ajuda. Use o draft pós-treino quando os pesos já existem.

## Follow-ups

- **Level 3:** Por que compartilhar o embedding e a cabeça de saída com o modelo principal? Expected: sem parâmetros extras, e o módulo prevê no mesmo espaço de vocabulário do backbone.
- **Level 3:** Por que o overhead de parâmetros publicado é maior que a estimativa de `14 h^2`? Expected: a MLP do módulo tem a mesma estrutura de especialistas do modelo principal, o que multiplica seus parâmetros.
- **Level 4:** Com dois módulos, o que o segundo recebe como entrada? Expected: o estado oculto do primeiro módulo e o embedding do token dois passos à frente, para prever o token três passos à frente.
- **Level 4:** Uma equipe quer adicionar isso a um modelo denso existente fazendo fine-tuning de uma nova cabeça. Qual é a sua resposta? Expected: o módulo não está treinado e o backbone não foi moldado pela loss extra; a posição da lição é que isso exige uma execução de pré-treino, e um draft pós-treino é a ferramenta certa para pesos existentes.

## Wrong answers

- "A loss extra substitui a predição do próximo token." Ela é somada à loss principal com um peso pequeno; o objetivo principal permanece.
- "O módulo pode ser acoplado a um modelo treinado com um fine-tuning rápido." O design é uma escolha de pré-treino; pesos existentes recebem um draft pós-treino em vez disso.

## Taught in

A [lição de predição multi-token](../../../phases/10-llms-from-scratch/18-multi-token-prediction/) traz a receita sequencial, a loss, a contabilidade de parâmetros e a comparação com drafts pós-treino.
