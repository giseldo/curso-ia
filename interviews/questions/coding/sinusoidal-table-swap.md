---
id: sinusoidal-table-swap
title: Troque a tabela posicional aprendida por uma fixa
card: coding
kind: take-home
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, take-home]
tags: [positional-encoding, sinusoidal, parameter-count]
minutes: 20
lessons: [phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [sinusoidal-positional-encoding]
cheatsheet: [positional-encoding, gpt-from-scratch-training]
related: [coding/top-k-then-sample]
updated: 2026-11-03
---

A configuração de referência do GPT pequeno usa um embedding posicional aprendido de shape 1024 por 768. Substitua-o por uma tabela senoidal calculada no momento da construção, some-a a um batch de embeddings de tokens e diga quanto muda o total de parâmetros e por que o modelo continua executando o forward.

## Short answer

Construa uma tabela com uma linha por posição e uma coluna por feature, onde a coluna `2i` guarda o seno e a coluna `2i + 1` guarda o cosseno da posição dividida pela base elevada a `2i` sobre a largura do modelo. Registre-a como buffer, fatie as primeiras `T` linhas em cada forward e some aos embeddings de tokens sem alterar o array do chamador. A tabela tem o mesmo shape da aprendida, então o forward não muda, e a contagem cai em 786,432 parâmetros porque a tabela deixa de ser aprendida.

## Full answer

### A tabela

```python
def sinusoidal_pe(max_len, d_model, base):
    pos = np.arange(max_len)[:, None]
    end = 2 * (d_model // 2)
    i = np.arange(0, end, 2)
    angle = pos / base ** (i / d_model)
    pe = np.zeros((max_len, d_model))
    pe[:, 0:end:2] = np.sin(angle)
    pe[:, 1:end:2] = np.cos(angle)
    return pe


class SinusoidalPositions(nn.Module):
    def __init__(self, max_len, d_model, base):
        super().__init__()
        table = torch.as_tensor(sinusoidal_pe(max_len, d_model, base)).float()
        self.register_buffer("pe", table)

    def forward(self, x):
        return x + self.pe[: x.shape[1]]
```

O expoente é `2i` sobre a largura, então as frequências caem de um até um sobre a base ao longo das colunas. As colunas alternam entre seno e cosseno; colocar todos os senos na primeira metade e todos os cossenos na segunda é outro layout e não bate com a referência. As posições começam em zero. Uma largura ímpar não tem par para sua última coluna, então essa coluna fica em zero. A tabela é construída uma vez com numpy e guardada como buffer torch, então ela se move para o dispositivo do modelo e a soma enxerga dois tensores no mesmo dispositivo.

### Por que o forward não muda

A montagem soma um vetor de posição a cada vetor de token antes do primeiro bloco. Nada à jusante sabe se esse vetor veio de uma tabela aprendida ou de uma fixa. O contrato de shape é o mesmo, então os blocos, a LayerNorm final e a cabeça compartilhada rodam sem alterações.

### A contagem de parâmetros

A tabela aprendida guarda 1024 linhas de 768 valores cada. Removê-la da lista de parâmetros reduz a contagem de parâmetros únicos em 786,432. O contador de parâmetros precisa contar tensores únicos, para que a cabeça compartilhada do modelo de linguagem não seja contada duas vezes, e não pode contar buffers.

### Dois erros a evitar

- Somar a tabela in place com `+=` altera os embeddings do chamador, que o loop de treino ainda segura.
- Dividir o expoente pela largura da parte par em vez da largura completa dá a uma largura ímpar as frequências de um modelo mais estreito.

## Follow-ups

- **Level 2:** Por que intercalar seno e cosseno em vez de colocá-los em duas metades? Expected: um checkpoint treinado com layout intercalado espera que cada par de colunas vizinhas forme uma rotação, e os dois layouts não são intercambiáveis.
- **Level 2:** O que a base controla? Expected: a frequência mais baixa, e portanto o maior intervalo de posições antes que as colunas mais lentas se repitam.
- **Level 3:** Qual esquema de posição a lição de montagem diz que transforma esse modelo na próxima família de modelos? Expected: um esquema rotatório aplicado dentro da atenção substitui a tabela aditiva e deixa o bloco e a cabeça inalterados.
- **Level 3:** Uma tabela fixa não tem parâmetros; o que o modelo perde? Expected: a capacidade de aprender características posicionais a partir dos dados, em troca de uma tabela que se estende para qualquer comprimento na construção.

## Wrong answers

- "Registre a tabela como parâmetro para que o otimizador possa refiná-la." Então ela volta a ser uma tabela aprendida e a contagem não cai.
- "Comece as posições em um para que a primeira linha não seja só zeros e uns." A referência começa em zero; a linha zero é o código da posição zero.
- "Use o mesmo expoente para colunas de seno e cosseno, mas uma base diferente." Ambas as colunas de um par compartilham um único ângulo; apenas a função difere.

## Taught in

A [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) propõe essa troca como exercício e dá o delta de parâmetros, e a [prática de codificação senoidal](../../../practice/sinusoidal-positional-encoding/) verifica o layout intercalado.
