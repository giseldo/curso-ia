---
id: loss-drops-to-zero-no-mask
title: A loss colapsa e as amostras são puro ruído
card: transformers
kind: debug
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [debugging, coding]
tags: [causal-mask, shift-by-one, training-loss, decoder, testing]
minutes: 8
lessons: [phases/19-capstone-projects/33-multihead-self-attention, phases/19-capstone-projects/34-transformer-block, phases/07-transformers-deep-dive/07-gpt-causal-language-modeling]
manuals: []
practice: [train-char-bigram]
cheatsheet: [gpt-from-scratch-training, nn-debugging]
related: [transformers/causal-mask-minus-infinity]
updated: 2026-11-03
---

Um novo modelo de linguagem decoder-only em um vocabulário de 64 tokens atinge uma loss de treinamento perto de zero após apenas algumas centenas de passos, e o texto amostrado é puro ruído. Cite as duas causas mais prováveis e a checagem que as diferencia.

## Short answer

Em texto real, uma loss muito abaixo do logaritmo do tamanho do vocabulário tão cedo, com amostras sem sentido, provavelmente significa que o modelo consegue enxergar o próprio alvo. Ou a máscara causal está faltando, então a posição i lê o token em i mais um pela atenção, ou os alvos nunca foram deslocados, então a entrada e o alvo são a mesma sequência. Verifique os pesos de atenção: se houver qualquer massa acima da diagonal, a máscara sumiu; se os pesos forem triangulares, imprima um batch e compare as colunas de entrada e alvo.

## Full answer

### Como é uma execução saudável

No primeiro passo a loss deve ficar perto do logaritmo do tamanho do vocabulário, cerca de 4.16 para 64 tokens. Na tarefa de repetição da lição ela cai bem abaixo de 1.0 ao longo de três épocas porque o próximo token é igual ao anterior. Uma loss que chega a zero em texto real não está aprendendo; está copiando.

### Causa um: a máscara

A máscara substitui toda entrada acima da diagonal da matriz de scores por menos infinito antes da softmax. Esqueça-a e cada posição atende à sequência inteira, incluindo a resposta. A frase da lição: esqueça a máscara e você treina um modelo que trapaceia. Formas comuns de perdê-la: o buffer da máscara é construído para o contexto máximo e nunca fatiado para o comprimento atual, a máscara é aplicada depois da softmax, ou a chamada de atenção recebe uma flag que tem não causal como padrão.

### Causa dois: o deslocamento

Dados os tokens `[t1, t2, t3, t4]`, a entrada é `[t1, t2, t3]` e o alvo é `[t2, t3, t4]`. Se o data loader retorna a mesma janela duas vezes, o modelo aprende a identidade. A loss colapsa mesmo com uma máscara perfeita.

### As checagens

1. **Teste de causalidade.** Perturbe um token na posição j e afirme que as saídas nas posições anteriores a j não mudam. A suíte de testes da lição fixa essa propriedade.
2. **Teste do triângulo.** Retorne os pesos de atenção de uma cabeça e confirme que o triângulo superior é exatamente zero após a softmax.
3. **Inspeção de batch.** Imprima um par de entrada e alvo e confirme que o alvo é a entrada deslocada à esquerda em um passo.
4. **Checagem fora da amostra.** Calcule a loss em texto separado com o mesmo pipeline. Um modelo que memorizou um corpus pequeno tem loss alta fora da amostra e amostras que copiam o texto de treino; um vazamento gera amostras de ruído.

### Por que a amostragem expõe o problema

Durante o treinamento a resposta vaza pela entrada, então a loss é baixa. Na hora de amostrar o modelo não tem de onde copiar, então emite ruído. Um modelo que aprendeu a tarefa real vai bem nos dois.

## Follow-ups

- **Level 2:** Qual loss você espera no passo zero e por quê? Expected: cerca do logaritmo do tamanho do vocabulário, cerca de 4.16 para 64, porque um modelo aleatório distribui probabilidade igualmente.
- **Level 2:** Como tornar o erro de deslocamento impossível no loader? Expected: fatie uma janela de comprimento T mais 1 e retorne `window[:-1]` e `window[1:]` da mesma fatia, com um teste em um exemplo.
- **Level 3:** Escreva o teste unitário de causalidade em uma frase. Expected: altere o token na posição j, rode o bloco novamente e afirme que toda saída antes de j permanece inalterada.
- **Level 3:** A máscara e o deslocamento estão certos, e a loss ainda está suspeitamente baixa. O que mais vaza? Expected: uma janela de validação que sobrepõe o fluxo de treinamento, ou tokens de padding contados como alvos fáceis; cheque o split e a máscara da loss.

## Wrong answers

- "O modelo só está aprendendo rápido." Uma loss perto de zero em texto natural não é possível sem enxergar o alvo.
- "Adicione dropout para regularizar." Dropout não impede um vazamento; apenas deixa a cópia um pouco mais ruidosa.
- "Abaixe a learning rate." A otimização está bem; o objetivo está quebrado.

## Taught in

O [capstone de atenção](../../../phases/19-capstone-projects/33-multihead-self-attention/) e o [capstone de bloco](../../../phases/19-capstone-projects/34-transformer-block/) constroem e testam a máscara, e a [lição de modelagem de linguagem causal](../../../phases/07-transformers-deep-dive/07-gpt-causal-language-modeling/) define a loss deslocada de um passo.
