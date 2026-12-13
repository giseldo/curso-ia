---
id: sft-loss-mask
title: Por que a loss de SFT pula os tokens da instrução
card: post-training
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [screen, ml-depth]
tags: [sft, loss-mask, instruction-tuning, chat-template]
minutes: 6
lessons: [phases/10-llms-from-scratch/06-instruction-tuning-sft, phases/19-capstone-projects/39-instruction-tuning-sft]
manuals: []
practice: []
cheatsheet: [llm-pipeline-capstone]
related: [post-training/sft-data-quality-wins, post-training/sft-learning-rate-gap]
updated: 2026-11-03
---

Você faz fine-tuning de um modelo base para que ele siga instruções. O loop de treino de um colega calcula cross-entropy em todo token de cada sequência, incluindo os tokens da instrução. Isso é um problema? O que você muda e por quê?

## Short answer

Sim. Conte a loss apenas nos tokens da resposta. O usuário sempre fornece a instrução na inferência, então um gradiente sobre ela ensina o modelo a escrever perguntas, não a respondê-las. Defina o rótulo de toda posição de instrução, toda posição de padding e do token de fronteira da resposta como o índice de ignorar, para que não adicionem loss nem gradiente.

## Full answer

### O que a máscara faz

Cada exemplo de SFT é uma sequência: a instrução, um token de fronteira e a resposta. O modelo ainda vê a sequência inteira no forward pass, então a atenção consegue ler a instrução. A loss conta apenas as posições após a fronteira. Em PyTorch você copia `input_ids` para `labels` e sobrescreve a instrução, a fronteira e as posições de padding com `-100`, o `ignore_index` padrão de `cross_entropy`. Aplique o deslocamento de uma posição primeiro, depois a máscara, para que a máscara caia nos alvos certos.

### Por que não é apenas acabamento

Duas coisas dão errado sem a máscara. Primeiro, o modelo gasta capacidade em texto que o usuário sempre fornece. Segundo, as posições da instrução geralmente superam em número as posições da resposta, então a loss da resposta é uma parcela pequena da soma de gradientes. A taxa de aprendizado efetiva na parte que importa fica menor do que a que você definiu.

### Divida pela contagem certa

Faça a média da loss mascarada sobre o número de tokens da resposta, não sobre o comprimento da sequência. Uma instrução longa diluiria o sinal de uma resposta curta caso contrário.

### Vários turnos

Com vários turnos de assistente em uma conversa, a máscara é um para todo turno de assistente e zero para todo turno de usuário. Imprima a coluna de tokens ao lado da coluna de rótulos para um exemplo antes de treinar.

## Follow-ups

- **Level 1:** Quais posições recebem o índice de ignorar? Expected: a instrução, o padding e o próprio token de fronteira; o modelo prevê o que vem depois da fronteira, não a fronteira.
- **Level 2:** Por que o modelo ainda precisa da instrução no forward pass? Expected: a resposta é condicionada nela pela atenção; a máscara remove a loss dela, não o contexto dela.
- **Level 2:** Como você verifica a máscara antes de uma execução longa? Expected: imprima os tokens ao lado dos rótulos para um exemplo e confirme que apenas posições da resposta carregam rótulos reais, após o deslocamento.
- **Level 3:** Um modelo base que recebe uma pergunta continua escrevendo mais perguntas. O que o SFT muda e o que ele não muda? Expected: ele ensina o padrão de conversa, para que o modelo responda após o marcador de resposta; ele não adiciona fatos, esses vêm do pré-treino.

## Wrong answers

- "A loss na instrução é sinal extra, então mantenha." Ela treina o modelo para gerar instruções e encolhe a parcela do gradiente que vem da resposta.
- "Divida a loss mascarada pelo comprimento da sequência." Uma instrução longa então dilui o sinal da resposta; divida pelo número de tokens da resposta.
- "Mantenha a loss no marcador de resposta, para o modelo aprender a emiti-lo." O marcador faz parte do template do prompt; o prompt o fornece, e o modelo prevê o que vem depois dele.

## Taught in

A [lição de SFT](../../../phases/10-llms-from-scratch/06-instruction-tuning-sft/) constrói a máscara de loss em numpy, e a [lição de SFT do capstone](../../../phases/19-capstone-projects/39-instruction-tuning-sft/) constrói a função de collate com o índice de ignorar.
