---
id: decay-split-param-groups
title: Quais parâmetros recebem weight decay
card: coding
kind: code-reading
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [adamw, weight-decay, parameter-groups, layernorm]
minutes: 10
lessons: [phases/19-capstone-projects/36-training-loop-eval]
manuals: []
practice: [adam-step]
cheatsheet: [optimizers-schedules, gpt-from-scratch-training]
related: [coding/adamw-decoupled-decay, coding/rmsnorm-vs-layernorm]
updated: 2026-11-03
---

Uma execução de treino parece saudável nos primeiros milhares de passos, depois a perda começa a subir e as amostras degradam. O otimizador é construído com um único grupo de parâmetros:

```python
optimizer = AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
```

Escreva a função que constrói os grupos de parâmetros corretamente e explique quais tensores precisam ser excluídos do decay e por quê.

## Short answer

O decay pertence a tensores em formato de matriz, que são os pesos lineares e as tabelas de embeddings, e não a escalas de normalização ou vieses. Uma escala de LayerNorm sob decay deriva para zero ao longo de milhares de passos até a normalização parar de funcionar, o que explica a falha tardia. Divida os parâmetros por formato em um grupo com decay e um grupo sem decay e passe ambos ao otimizador.

## Full answer

### A divisão

```python
def build_param_groups(model, weight_decay):
    decay, no_decay = [], []
    for name, p in model.named_parameters():
        if not p.requires_grad:
            continue
        (decay if p.dim() >= 2 else no_decay).append(p)
    return [
        {"params": decay, "weight_decay": weight_decay},
        {"params": no_decay, "weight_decay": 0},
    ]
```

Um tensor bidimensional ou maior é uma matriz de pesos ou uma tabela de embeddings. Um tensor unidimensional é uma escala ou um deslocamento, o que inclui parâmetros de LayerNorm e todo viés. A regra por dimensão é simples e bate com a receita padrão.

### Por que decay em uma escala é prejudicial

Weight decay puxa todo parâmetro sujeito a decay na direção de zero a cada passo. Um peso linear tem pressão de gradiente em muitas direções e o puxão atua como regularização. Uma escala de LayerNorm tem um trabalho, definir a magnitude das ativações normalizadas, e um puxão constante para zero encolhe o fluxo residual de cada bloco até o sinal ficar pequeno demais para as camadas seguintes. O efeito se acumula devagar, por isso a execução parece boa no início.

### Por que decay em um viés é desperdício

Aplicar decay a um viés é matematicamente inofensivo, mas gasta ciclos de atualização em um parâmetro que a regularização não precisa controlar. A divisão o exclui junto com as escalas.

### Como testar a divisão

Um teste unitário pode percorrer os parâmetros nomeados e garantir que cada escala e viés caiu no grupo sem decay e cada peso linear e de embedding caiu no grupo com decay. A lição do loop lista exatamente esse teste como primeiro exercício.

## Follow-ups

- **Level 3:** A cabeça do modelo de linguagem é compartilhada com o embedding de tokens. Em qual grupo ela fica, e quantas vezes? Expected: uma vez, no grupo com decay, porque é o mesmo tensor da tabela de embeddings.
- **Level 3:** Um modelo usa RMSNorm em vez de LayerNorm. A regra muda? Expected: não; o peso do RMSNorm é unidimensional e fica fora do grupo com decay.
- **Level 4:** Por que o problema aparece tarde e não no início do treino? Expected: o decay encolhe a escala por uma pequena fração por passo, então o estrago se acumula ao longo de milhares de passos antes que as ativações fiquem pequenas demais.

## Wrong answers

- "Weight decay se aplica a todos os pesos por definição." A receita padrão exclui tensores de normalização e viés; aplicá-lo em tudo quebra a normalização ao longo do tempo.
- "Decida pelo nome do parâmetro, excluindo tudo que se chama bias." Nomes variam entre implementações; a regra por dimensão é robusta.
- "Reduza o weight decay até a execução ficar estável." Um valor menor desacelera a deriva, mas mantém o puxão nas escalas.

## Taught in

A [lição de loop de treino](../../../phases/19-capstone-projects/36-training-loop-eval/) define a divisão em dois grupos do AdamW e o teste para ela, e a [prática de Adam](../../../practice/adam-step/) implementa o decay desacoplado que os grupos alimentam.
