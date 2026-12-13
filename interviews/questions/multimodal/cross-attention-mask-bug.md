---
id: cross-attention-mask-bug
title: Um decodificador de legendas com máscaras trocadas
card: multimodal
kind: code-reading
level: 2
roles: [applied-ai-engineer]
rounds: [coding, debugging]
tags: [cross-attention, causal-mask, kv-cache, code-reading]
minutes: 12
lessons: [phases/19-capstone-projects/61-cross-attention-fusion, phases/12-multimodal-ai/04-flamingo-gated-cross-attention]
manuals: []
practice: []
cheatsheet: [vlm-from-scratch]
related: [multimodal/perceiver-fixed-tokens]
updated: 2026-11-03
---

O decodificador visão-linguagem de um colega treina bem, mas na inferência as legendas ficam erradas já no segundo token, e um teste com uma imagem de 197 tokens quebra com erro de shape. Leia o bloco e o laço de geração e encontre os problemas.

```python
def causal_mask(n):
    return torch.tril(torch.ones(n, n, dtype=torch.bool))


class DecoderBlock(nn.Module):
    def forward(self, text, image, mask):
        text = text + self.self_attn(self.ln1(text), mask=None)
        text = text + self.cross_attn(self.ln2(text), image, mask=mask)
        text = text + self.ffn(self.ln3(text))
        return text


def generate(model, image, prompt_ids, steps):
    ids = prompt_ids
    for _ in range(steps):
        memory = model.encode_image(image)
        mask = causal_mask(ids.shape[1])
        logits = model.decode(ids, memory, mask)
        ids = torch.cat([ids, logits[:, -1].argmax(-1, keepdim=True)], dim=1)
    return ids
```

## Short answer

As máscaras estão trocadas. A autoatenção sobre o texto roda sem máscara, então toda posição enxerga o futuro durante o treino, e o modelo aprende a copiar o próximo token em vez de prevê-lo, o que quebra assim que ele precisa gerar. A atenção cruzada recebe a máscara causal do texto, que é quadrada sobre o comprimento do texto e não pode ser aplicada a pontuações que cruzam texto por imagem, daí o erro de shape com 197 tokens de imagem. O loop de decodificação também recodifica a imagem a cada passo; codifique uma vez, faça cache das keys e values da imagem e reutilize-os.

## Full answer

### A disciplina de máscaras

| Atenção | Query | Key | Máscara |
|---|---|---|---|
| Autoatenção sobre texto | texto, comprimento Nt | texto, comprimento Nt | causal, triangular inferior Nt por Nt |
| Atenção cruzada para a imagem | texto, comprimento Nt | imagem, comprimento Nv | nenhuma |

O texto não pode olhar para frente durante a autorregressão. A imagem já foi totalmente observada antes de qualquer texto existir, e seus patches não têm ordem, então toda posição de texto pode atender a todo patch.

### Bug 1: sem máscara na autoatenção

Com `mask=None`, a posição i atende às posições depois dela. Sob teacher forcing o alvo da posição i é o token em i mais um, que agora está visível, então a loss cai rápido e o modelo aprende a consultá-lo. Na inferência o futuro não existe, e a partir do segundo token as legendas desmoronam. Esse é o sintoma no relato.

### Bug 2: a máscara causal na atenção cruzada

As pontuações da atenção cruzada têm formato Nt por Nv. Uma máscara causal de formato Nt por Nt só encaixa quando Nv é igual a Nt, e ainda assim esconde silenciosamente parte da imagem dos primeiros tokens de texto. Com uma memória de imagem de 197 tokens e um texto menor, os shapes não fazem broadcast e o forward lança erro. O capstone adiciona uma função de validação de shape, para que esse erro dispare uma exceção clara em vez de corromper uma curva de loss.

### Observação 3: sem cache de keys e values

A imagem não muda durante a decodificação. Codificá-la a cada passo e projetar suas keys e values novamente multiplica o custo do codificador pesado pelo número de tokens gerados. Codifique uma vez, projete uma vez, armazene as keys e values e passe-os a cada passo. O capstone testa que os caminhos com cache e sem cache produzem logits idênticos.

### O bloco corrigido

```python
def forward(self, text, image_kv, text_mask):
    text = text + self.self_attn(self.ln1(text), mask=text_mask)
    text = text + self.cross_attn(self.ln2(text), image_kv, mask=None)
    text = text + self.ffn(self.ln3(text))
    return text
```

## Follow-ups

- **Level 2:** Por que a loss de treino parece boa com o primeiro bug? Expected: o teacher forcing coloca o token alvo na entrada uma posição depois, e uma atenção sem máscara consegue lê-lo; a loss mede uma consulta direta, não uma predição.
- **Level 2:** Quando a atenção cruzada precisa de máscara? Expected: com várias imagens e segmentos de texto intercalados, onde um segmento só pode enxergar as imagens anteriores a ele; para uma imagem e uma legenda, nenhuma.
- **Level 3:** O que o gate do design do Flamingo adiciona a esse bloco, e por quê? Expected: um escalar aprendido passando por uma tangente hiperbólica no residual da atenção cruzada, começando em zero, para que um modelo de linguagem congelado mantenha seu comportamento de texto na inicialização e misture a imagem aos poucos.
- **Level 3:** Como testar o caminho com cache? Expected: rode o mesmo prompt com e sem o cache e verifique que os logits coincidem dentro da tolerância de ponto flutuante; o capstone inclui esse teste.

## Wrong answers

- "Use a máscara causal nas duas atenções por segurança." As pontuações da atenção cruzada são texto por imagem, então uma máscara quadrada de texto ou lança erro ou esconde parte da imagem; a imagem não precisa de máscara.
- "As legendas estão erradas porque o codificador de imagem é fraco." Um modelo que acerta no primeiro token e erra a partir do segundo vazou o futuro no treino; a máscara é a causa.
- "Recalcular a imagem a cada passo está ótimo, o codificador é pequeno." O codificador é a parte mais pesada por chamada, e a imagem nunca muda; o cache é o que torna a geração de legendas rápida.

## Taught in

O [capstone de fusão por atenção cruzada](../../../phases/19-capstone-projects/61-cross-attention-fusion/) define os formatos de máscara e o cache de keys e values, e a [lição de Flamingo](../../../phases/12-multimodal-ai/04-flamingo-gated-cross-attention/) adiciona o gate e a máscara intercalada.
