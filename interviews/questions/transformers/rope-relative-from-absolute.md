---
id: rope-relative-from-absolute
title: Ângulos absolutos, distâncias relativas
card: transformers
kind: concept
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, coding]
tags: [rope, positional-encoding, relative-position, rotation]
minutes: 8
lessons: [phases/07-transformers-deep-dive/04-positional-encoding]
manuals: []
practice: [rope]
cheatsheet: [positional-encoding]
related: [transformers/permutation-blind-attention]
updated: 2026-11-03
---

O esquema rotatório rotaciona cada query e cada key por um ângulo proporcional à posição absoluta do token. Ainda assim todo mundo diz que ele codifica posição relativa. Resolva a contradição aparente e diga qual único teste unitário você escreveria para provar a propriedade.

## Short answer

A rotação atua em pares de coordenadas com o ângulo `pos * theta_i`. Quando uma query da posição m encontra uma key da posição n, o produto escalar em cada par carrega `cos((m - n) * theta_i)`, então apenas a distância sobrevive e as duas posições absolutas se cancelam. O teste: rotacione dois vetores aleatórios nas posições (a, b) e novamente em (a + k, b + k), e então afirme que os dois produtos escalares concordam dentro do erro de ponto flutuante.

## Full answer

### A rotação

Para cada par de dimensões (2i, 2i + 1) em uma cabeça de largura `d_head`:

```python
def apply_rope(x, pos, base=10000):
    d = len(x)
    out = list(x)
    for i in range(d // 2):
        theta = pos / (base ** (2 * i / d))
        c, s = math.cos(theta), math.sin(theta)
        a, b = x[2 * i], x[2 * i + 1]
        out[2 * i]     = a * c - b * s
        out[2 * i + 1] = a * s + b * c
    return out
```

Cada par é um ponto em um plano, e a rotação o gira por `pos * theta_i`. Valores baixos de i giram rápido e valores altos giram devagar, porque `theta_i = base ** (-2i / d_head)`.

### Por que o produto escalar só enxerga a distância

Uma rotação por ângulo alfa seguida do produto escalar com um vetor rotacionado por ângulo beta equivale ao produto escalar dos originais rotacionado por `alpha - beta`. Aplique a mesma função a Q na posição m e a K na posição n, e cada par contribui com um fator que depende de `(m - n) * theta_i`. O score depende da distância mesmo que a rotação tenha sido indexada pela posição absoluta. A atenção ganha posição relativa de graça, sem tabela e sem parâmetros.

### Onde se aplica

A rotação se aplica a Q e K após a projeção e antes do matmul de scores. Ela nunca toca em V, porque os values carregam conteúdo que não deve ser rotacionado por posição, e nunca toca no embedding de entrada.

### Por que venceu

Ela se encaixa na atenção sem mudar a arquitetura. Sua `base` é um ajuste limpo: escalone-a e o modelo alcança contextos mais longos, que foi como uma família de modelos foi de um contexto de 8K para 128K com esquemas de escalonamento como interpolação NTK-aware e YaRN.

### O teste unitário

```text
a, b = random vectors of width d_head
s1 = dot(apply_rope(a, pos_a), apply_rope(b, pos_b))
s2 = dot(apply_rope(a, pos_a + k), apply_rope(b, pos_b + k))
assert abs(s1 - s2) < tolerance
```

A propriedade é o ponto central do método. Se o teste falhar, a rotação foi aplicada em apenas um lado, ou os dois lados usam pares ou ângulos diferentes. Passar não prova que o pareamento ou os ângulos batem com a referência: um pareamento errado consistente também passa, então compare também um vetor rotacionado com um valor calculado na mão.

## Follow-ups

- **Level 2:** Por que rotacionar Q e K, mas não V? Expected: a posição deve moldar o casamento entre tokens, não o conteúdo que é retornado depois que um token é escolhido.
- **Level 3:** O que acontece em uma posição que o modelo nunca viu no treinamento? Expected: os pares que giram rápido atingem ângulos que o modelo nunca aprendeu a ler; escalonar a base ou interpolar posições os traz de volta à faixa treinada.
- **Level 3:** Como a atenção com viés linear obtém posição relativa sem nenhuma rotação? Expected: ela soma uma penalidade proporcional a `|i - j|` aos scores, uma inclinação por cabeça.
- **Level 4:** Por que aumentar a base ajuda um contexto mais longo? Expected: uma base maior reduz todas as frequências exceto o primeiro par, que sempre gira a um radiano por posição, então os pares de alta frequência não são espremidos em ângulos nunca vistos quando o contexto cresce; a regra NTK-aware reescalona a base pelo fator de extensão elevado a `d / (d - 2)`.

## Wrong answers

- "RoPE soma um vetor de posição ao embedding." Ele rotaciona as queries e as keys dentro da atenção; o embedding não é tocado.
- "RoPE precisa de uma tabela de tamanho comprimento máximo vezes largura." Os ângulos vêm de uma fórmula; não há tabela nem parâmetros.
- "Rotacione apenas as keys e economize metade do trabalho." Então o score passa a depender da posição absoluta da key, e a propriedade relativa desaparece.

## Taught in

A [lição de codificação posicional](../../../phases/07-transformers-deep-dive/04-positional-encoding/) deriva a rotação e traz a checagem de distância relativa como passo de construção.
