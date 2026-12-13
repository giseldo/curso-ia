---
id: dpo-reference-bug
title: Um treinador DPO cuja loss nunca se move
card: post-training
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, debugging]
tags: [dpo, reference-model, code-reading, gradient-sign]
minutes: 12
lessons: [phases/19-capstone-projects/40-dpo-from-scratch, phases/10-llms-from-scratch/08-dpo]
manuals: []
practice: [dpo-loss]
cheatsheet: [rlhf-dpo]
related: [post-training/dpo-implicit-reward]
updated: 2026-11-03
---

Um colega escreveu o núcleo de um treinador DPO. A loss permanece em seu valor inicial durante toda a execução, e a margem registrada nunca se move. Leia o código e encontre o que está errado.

```python
policy = TinyGPT(config)
reference = policy


def sequence_log_prob(model, prompt_ids, completion_ids):
    ids = torch.cat([prompt_ids, completion_ids])
    logits = model(ids[:-1].unsqueeze(0))[0]
    log_probs = logits.log_softmax(-1)
    targets = ids[1:]
    return log_probs[torch.arange(len(targets)), targets].sum()


def dpo_loss(prompt, chosen, rejected, beta=0.1):
    pi_w = sequence_log_prob(policy, prompt, chosen)
    pi_l = sequence_log_prob(policy, prompt, rejected)
    ref_w = sequence_log_prob(reference, prompt, chosen)
    ref_l = sequence_log_prob(reference, prompt, rejected)
    z = beta * ((pi_l - ref_l) - (pi_w - ref_w))
    return -torch.nn.functional.logsigmoid(z)
```

## Short answer

Três coisas. A referência é o mesmo objeto que a política, então ambas as razões logarítmicas são zero por construção e a loss é uma constante sem gradiente; construa a referência como uma cópia separada, congele-a e rode-a sem gradiente. A margem tem o sinal errado, então assim que o aliasing for corrigido o treinador promove a resposta rejeitada. A log-probabilidade também soma sobre as posições do prompt, que o capstone mascara.

## Full answer

### Bug 1: a referência é a política

`reference = policy` associa um segundo nome ao mesmo módulo. Toda passada forward por `reference` usa os pesos atuais da política, então `pi_w - ref_w` e `pi_l - ref_l` são exatamente zero, e a loss é uma constante. O otimizador vê um gradiente zero. Uma cópia profunda sozinha também não basta: a referência precisa de `requires_grad=False` em todo parâmetro, suas passadas forward pertencem a `torch.no_grad()`, e a política precisa começar com os mesmos pesos, por exemplo com `policy.load_state_dict(reference.state_dict())`.

### Bug 2: a margem tem o sinal errado

A loss é menos o log da sigmoide de beta vezes a razão logarítmica escolhida menos a razão logarítmica rejeitada. O código subtrai na ordem inversa. O gradiente em relação à log-probabilidade escolhida precisa ser negativo, para que aumentá-la reduza a loss. Com o sinal invertido, o treinador reduz a resposta escolhida e aumenta a rejeitada. Um teste unitário que verifica o sinal do gradiente em um par pega isso.

### Observação 3: o prompt está na soma

`sequence_log_prob` soma sobre todas as posições, incluindo o prompt. Com um prompt compartilhado, os termos do prompt se cancelam na margem, então o valor está certo. Mas o treinador calcula e faz backpropagation por posições que não carregam sinal de preferência, e o cancelamento quebra quando uma sequência longa é cortada em um comprimento máximo. Comece a soma na primeira posição da resposta, como faz o capstone.

### Como testar a correção

- A loss em um par cai quando você aumenta manualmente a log-probabilidade escolhida.
- As log-probabilidades da referência são idênticas entre épocas.
- A margem média escolhida menos rejeitada sob a política cresce ao longo do treino.

## Follow-ups

- **Level 2:** Após a correção, como você confirma que a referência nunca se move? Expected: garanta que nenhum parâmetro da referência exija gradiente e compare suas log-probabilidades em um par fixo antes e depois de uma época.
- **Level 3:** Por que todo par começa na mesma loss antes do treino? Expected: a política é igual à referência, então ambas as razões logarítmicas são zero e a sigmoide fica em meio; a margem cresce a partir daí.
- **Level 3:** A margem cresce, mas as respostas geradas pioram. O que você registra em seguida? Expected: a log-probabilidade absoluta escolhida; o DPO pode empurrá-la para baixo desde que a rejeitada caia mais rápido.
- **Level 4:** Você manteria as posições do prompt se as duas respostas tivessem prompts diferentes? Expected: não, e a loss estaria errada de qualquer forma; a derivação precisa de um único prompt por par, porque o termo de partição só se cancela nesse caso.

## Wrong answers

- "Reduza a taxa de aprendizado; a loss está parada porque os passos são pequenos demais." O gradiente é exatamente zero enquanto a referência aponta para a política; nenhum tamanho de passo corrige isso.
- "O sinal não importa, o otimizador encontra a direção." O sinal decide qual resposta o treinador promove; invertido, ele treina o modelo para preferir as respostas rejeitadas.
- "Troque a soma por uma média para estabilizar a loss." Isso transforma o objetivo em uma variante normalizada por comprimento; é uma escolha de design, não a correção para uma loss constante.

## Taught in

O [capstone de DPO](../../../phases/19-capstone-projects/40-dpo-from-scratch/) fixa a invariância da referência e o sinal do gradiente com testes, e a [lição de DPO](../../../phases/10-llms-from-scratch/08-dpo/) calcula as quatro log-probabilidades para cada par.
