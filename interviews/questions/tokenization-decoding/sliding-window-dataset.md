---
id: sliding-window-dataset
title: Conte as janelas que um fluxo de tokens gera
card: tokenization-decoding
kind: code-reading
level: 2
roles: [ai-data-engineer, applied-ai-engineer, inference-engineer]
rounds: [coding, ml-depth]
tags: [dataset, sliding-window, stride, shift-by-one, reproducibility]
minutes: 8
lessons: [phases/19-capstone-projects/31-tokenized-dataset-sliding-window]
manuals: []
practice: []
cheatsheet: [gpt-from-scratch-training]
related: [tokenization-decoding/read-the-decoder-round-trip]
updated: 2026-11-03
---

Leia este código de dataset da lição. `ids` é o corpus inteiro como um único tensor de ids de tokens.

```python
@staticmethod
def count_windows(num_ids, context_length, stride):
    usable = num_ids - (context_length + 1)
    if usable < 0:
        return 0
    return 1 + usable // stride

def __getitem__(self, index):
    start = index * self.stride
    end = start + self.context_length + 1
    window = self.ids[start:end]
    return window[:-1].clone(), window[1:].clone()
```

Por que cada janela precisa de um id a mais do que o comprimento de contexto, como a contagem muda quando você reduz o stride pela metade e o que o loader faz para que duas execuções vejam a mesma ordem?

## Short answer

O alvo é a entrada deslocada uma posição à esquerda, então um exemplo de T ids de entrada precisa de T mais 1 ids, e a contagem é 1 mais o piso de (N menos T menos 1) sobre o stride, ou zero quando o fluxo é curto demais. Reduzir o stride pela metade de T para T sobre 2 gera cerca do dobro de exemplos com metade de cada janela compartilhada com a vizinha, e um stride de 1 multiplica a contagem por cerca de T. O loader inicializa um gerador com a seed base mais o índice da época, de modo que o embaralhamento é o mesmo em toda reinicialização e cada época recebe um embaralhamento novo.

## Full answer

### O contrato de formato

Um modelo de linguagem causal consome `(B, T)` ids de entrada e `(B, T)` ids de alvo onde o alvo na posição t é a entrada em t mais 1. Uma fatia de T mais 1 ids entrega ambos os tensores a partir da mesma memória, o que torna impossível o erro de deslocamento: `window[:-1]` e `window[1:]`.

### A contagem

```text
examples = max(0, 1 + (N - (T + 1)) // S)
```

A última janela é descartada quando não consegue preencher T mais 1 ids. Preencher com padding também é válido, mas complica a máscara de loss, então a lição descarta.

### Stride contra redundância

| Stride | Overlap | Examples |
|---|---|---|
| T | none | about N over T |
| T over 2 | half of each window | about twice as many |
| 1 | almost all | about T times as many |

Mais sobreposição desloca as fronteiras das janelas, então o modelo vê mais tarefas distintas de prever o próximo token por época, ao preço de mais computação por época. A maioria das execuções de pré-treino usa um stride igual ao comprimento de contexto porque o corpus já é maior do que uma época consegue cobrir.

### Memória

O dataset armazena uma cópia do fluxo de ids e calcula o início de cada janela na hora, então o custo de memória não cresce com o número de exemplos que o stride cria.

### Determinismo

```python
generator = torch.Generator()
generator.manual_seed(base_seed + epoch)
```

A mesma seed base entrega a mesma ordem em cada época de cada execução, e o índice da época entrega a cada época um embaralhamento novo. Sem isso, duas execuções que diferem em um hiperparâmetro também diferem na ordem dos dados, e as curvas de loss divergem por motivos sem relação com a mudança.

## Follow-ups

- **Level 2:** Por que não preencher a última janela com padding em vez de descartá-la? Expected: padding precisa de uma máscara de loss para que as posições de pad não contem; descartar mantém a loss simples.
- **Level 3:** Por que definir a seed por época e não uma vez por execução? Expected: um gerador com seed única e avançado entre épocas também é reprodutível, mas a ordem da época k então depende de reproduzir todas as épocas anteriores; definir a seed com a seed base mais o índice da época constrói a ordem da época k diretamente, o que uma execução retomada precisa.
- **Level 3:** O que um stride de 1 custa e entrega? Expected: cerca de T vezes a computação por época e forte redundância, em troca de diversidade máxima de fronteiras.
- **Level 4:** Você divide o fluxo de ids em treino e validação depois de fatiar em janelas. O que dá errado? Expected: janelas sobrepostas atravessam a divisão, então texto de validação aparece no treino; divida o fluxo primeiro, depois fatie cada parte em janelas.

## Wrong answers

- "O número de exemplos é N dividido por T." Isso ignora o id extra por janela e o stride; a fórmula tem ambos.
- "Uma seed fixa faz toda época ver a mesma ordem." O índice da época é somado à seed, então cada época recebe um embaralhamento novo e cada execução é reprodutível.
- "O alvo é a mesma janela que a entrada." Ele é a janela deslocada uma posição à esquerda; os mesmos ids entregam ambos os tensores a partir de uma única fatia.

## Taught in

O [capstone de dataset com janela deslizante](../../../phases/19-capstone-projects/31-tokenized-dataset-sliding-window/) traz a fórmula de contagem, a fatia deslocada por um e o loader com seed.
