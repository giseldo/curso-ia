---
id: char-level-gpt-take-home
title: Take-home, um decoder em nível de caractere em um laptop
card: transformers
kind: take-home
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [take-home, coding]
tags: [take-home, decoder-only, training-loop, validation-loss, sampling]
minutes: 15
lessons: [phases/07-transformers-deep-dive/14-build-a-transformer-capstone, phases/19-capstone-projects/34-transformer-block]
manuals: []
practice: [train-char-bigram]
cheatsheet: [gpt-from-scratch-training]
related: [transformers/loss-drops-to-zero-no-mask, transformers/modernize-a-2017-block]
updated: 2026-11-03
---

Este é o take-home que enviamos: treine um pequeno transformer decoder-only em um corpus de texto em nível de caractere de cerca de um megabyte, em um laptop, e devolva o código, as curvas de loss e algumas amostras. Diga como você abordaria o desafio, quais critérios a revisão avalia na sua entrega e quais resultados provam que o modelo funciona.

## Short answer

Construa o formato de referência pequeno: um tokenizador de caracteres sobre os 65 símbolos do corpus, um embedding de token mais um embedding posicional aprendido, uma pilha de blocos pre-norm com RMSNorm, atenção causal multi-head e uma rede SwiGLU, uma normalização final e um head compartilhado (tied) com o embedding, treinado com cross-entropy deslocada de um passo em janelas aleatórias de 256 caracteres. Use AdamW, decaimento cosseno precedido de warmup e gradient clipping em 1.0, e separe os últimos 10 por cento do texto para validação. A barra da lição: um modelo de 4 camadas e 4 cabeças com largura 128, cerca de 800K parâmetros, vai de cerca de 4.2 para cerca de 1.5 de loss de treinamento em 2,000 passos, cerca de 6 minutos em um laptop, com loss de validação abaixo de 2.0 acompanhando a loss de treinamento e amostras parecidas com o corpus.

## Full answer

### O que construir

```text
tokens (B, N) -> embedding + position -> [norm, causal attention, residual, norm, SwiGLU, residual] x L
            -> final norm -> head tied to the embedding -> logits (B, N, V) -> shift-by-one loss
```

Um tokenizador de caracteres em nível de byte não precisa de treinamento. A divisão dos dados é 90 para 10 por posição no texto, para que o texto de validação nunca seja visto no treinamento.

### O loop de treinamento

```python
for step in range(max_steps):
    x, y = get_batch("train")
    logits = model(x)
    loss = F.cross_entropy(logits.view(-1, vocab_size), y.view(-1))
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
    opt.step()
    opt.zero_grad()
```

Registre a loss de treinamento e a de validação no mesmo eixo. Faça a amostragem após o treinamento com top-p e pare após 500 caracteres.

### O que um revisor verifica

1. **Correção do objetivo.** A máscara causal é aplicada antes da softmax e os alvos são as entradas deslocadas de um passo. Um teste unitário que perturba um token posterior e verifica as saídas anteriores é um sinal forte.
2. **A primeira loss.** Cerca de 4.2 no passo zero, a linha de base uniforme, o logaritmo de 65. Um início bem abaixo disso é motivo para checar vazamento de dados.
3. **Disciplina de validação.** Um split separado, registrado em intervalos, que acompanha a loss de treinamento; a lição não registra overfitting nesse tamanho e orçamento. Uma loss de validação muito abaixo da de treinamento é motivo para checar o split e o código da loss, pois os 10 por cento finais do texto também podem ser mais fáceis.
4. **Higiene de treinamento.** Gradient clipping, um schedule, uma seed fixa e uma execução reproduzível.
5. **Leitura das amostras.** Quebras de linha, palavras arcaicas e nomes de personagens em maiúsculas aparecem; o texto tem o formato do corpus, não é cópia do corpus.

### O que prova que funciona

A curva de loss de cerca de 4.2 para cerca de 1.5, uma loss de validação abaixo de 2.0 que a acompanha e amostras que um leitor reconhece como o estilo do corpus. Um texto explicando a falha que a pessoa candidata encontrou e corrigiu conta mais do que uma loss menor.

### Metas extras que diferenciam candidatos

Substitua as posições aprendidas por rotação das queries e keys e mostre que a loss de validação é pelo menos tão baixa quanto antes. Adicione um cache de keys e values ao loop de amostragem e mostre que a amostra de 500 caracteres roda de 5 a 20 vezes mais rápido. Treine até 5,000 passos e relate se a validação continua melhorando.

## Follow-ups

- **Level 2:** Qual é a loss de treinamento no passo zero e como você sabe que está certa? Expected: cerca do logaritmo do tamanho do vocabulário, cerca de 4.2 para 65 símbolos, porque um modelo aleatório é uniforme.
- **Level 3:** Como um revisor sabe que sua máscara causal funciona sem ler o código? Expected: um teste que altera um caractere posterior e afirma que os logits anteriores não mudaram, e uma loss que começa na linha de base aleatória.
- **Level 3:** Por que compartilhar (tie) o head com o embedding nesse tamanho? Expected: economiza parâmetros e a lição registra melhoria de qualidade; o peso do head é a transposta do embedding.
- **Level 4:** Um candidato troca o tokenizador em nível de caractere por um vocabulário de subpalavras de cerca de 50,000. O que mais precisa mudar? Expected: o embedding e o head crescem de 65 linhas para cerca de 50,000, o modelo precisa de mais capacidade para usá-las e as janelas agora cobrem mais texto por token.

## Wrong answers

- "Use um modelo maior para atingir uma loss menor dentro do orçamento de tempo." Um modelo maior treina mais devagar em um laptop e a barra da lição é atingida com 800K parâmetros em cerca de 6 minutos.
- "Pule o split de validação; o corpus é minúsculo." O split é a única checagem contra vazamento e o revisor procura por ele primeiro.
- "Reporte a qualidade das amostras em vez da loss." Amostras são evidência, não uma métrica; as curvas e a loss fora da amostra são o que um revisor compara entre candidatos.

## Taught in

O [capstone de transformer](../../../phases/07-transformers-deep-dive/14-build-a-transformer-capstone/) define a arquitetura e os números alvo, e o [capstone de bloco](../../../phases/19-capstone-projects/34-transformer-block/) constrói o bloco que ele empilha.
