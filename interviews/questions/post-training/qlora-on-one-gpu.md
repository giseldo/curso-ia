---
id: qlora-on-one-gpu
title: Ajuste um fine-tuning 7B em uma GPU de 24 GB
card: post-training
kind: estimate
level: 2
roles: [applied-ai-engineer, inference-engineer]
rounds: [screen, system-design]
tags: [qlora, lora, gpu-memory, nf4, fine-tuning]
minutes: 10
lessons: [phases/11-llm-engineering/08-fine-tuning-lora]
manuals: []
practice: [lora-forward]
cheatsheet: [lora-fine-tuning, quantization]
related: [post-training/lora-parameter-count]
updated: 2026-11-03
---

Você tem uma GPU com 24 GB de memória e quer fazer fine-tuning de um modelo 7B nos seus próprios dados de instrução. Percorra a memória para treino completo de pesos, para LoRA e para QLoRA, e diga o que faz o último caber.

## Short answer

Uma atualização completa de um modelo 7B precisa de cerca de 56 GB: os pesos em meia precisão, os gradientes e dois estados do otimizador por parâmetro, tudo em meia precisão. O LoRA mantém os pesos em meia precisão mas treina apenas adaptadores pequenos, então os gradientes e os estados do otimizador encolhem e a execução ocupa cerca de 18 GB. O QLoRA armazena a base congelada em 4-bit, cerca de 3.5 GB de pesos, e treina os adaptadores em meia precisão, então a execução ocupa cerca de 6 GB e deixa espaço para ativações em uma placa de 24 GB.

## Full answer

### A tabela de memória

| Method | Weights | Training total | Fits on |
|---|---|---|---|
| Full update, FP16 | 14 GB | about 56 GB before activations, which depend on the workload | one 80 GB datacenter GPU |
| LoRA on an FP16 base | 14 GB | about 18 GB | one 40 GB GPU |
| QLoRA, 4-bit base | 3.5 GB | about 6 GB | one 24 GB consumer GPU |

Os 56 GB vêm de dois bytes por peso, dois bytes por gradiente e dois estados do otimizador por parâmetro; ativações entram por cima disso. Essa estimativa mantém os estados do otimizador em meia precisão também. O Adam padrão mantém seus estados em FP32, então uma atualização completa típica precisa de mais memória que isso, não menos. Os adaptadores removem os gradientes e os estados para cada peso congelado, que é a maior parte.

### O que o QLoRA adiciona

1. NF4. Um tipo de 4-bit cujos 16 níveis ficam nos quantis de uma distribuição normal, o que casa com a forma como os pesos se distribuem e perde menos que inteiros 4-bit uniformes.
2. Quantização dupla. Cada bloco de 64 pesos precisa de uma escala em FP32, cerca de 0.4 GB para um modelo 7B; quantizar as escalas para 8 bits reduz isso para cerca de 0.1 GB.
3. Paged optimizers. Estados do otimizador são paginados para a memória da CPU quando a GPU fica sem espaço, o que troca um pouco de throughput por nenhuma queda por falta de memória vinda dos estados do otimizador. Ativações permanecem na GPU, então uma sequência longa ainda pode ficar sem memória.

### O que custa em qualidade

A tabela da lição coloca o LoRA em rank 16 a cerca de um ponto de uma atualização completa, o QLoRA em rank 16 uma fração atrás disso, e o QLoRA em rank 64 empatado com a atualização completa nos benchmarks listados.

### O que custa em tempo e dinheiro

Na tabela de custos da lição, QLoRA em rank 16 em uma placa de consumo de 24 GB levou cerca de 6 horas e cerca de 5 dólares para 50,000 exemplos ao longo de três épocas. A atualização completa levou cerca de 8 horas em duas GPUs de datacenter de 80 GB e cerca de 32 dólares. Kernels fundidos reduziram a execução de QLoRA para cerca de 2.5 horas.

## Follow-ups

- **Level 2:** Por que o LoRA corta tanto mais a memória de treino do que a memória de pesos? Expected: os gradientes e os dois estados do otimizador existem apenas para os parâmetros do adaptador, que são uma fração de um por cento do modelo.
- **Level 2:** Os adaptadores treinam em meia precisão enquanto a base está em 4-bit. Onde o forward pass calcula? Expected: os pesos da base são desquantizados bloco por bloco para o dtype de computação em cada produto de matrizes, e o caminho do adaptador roda em meia precisão.
- **Level 3:** Quando você ainda pagaria pela atualização completa? Expected: quando a tarefa precisa de mudanças que uma atualização de baixo rank não consegue expressar, quando você tem os dados e as GPUs, ou quando a avaliação mostra uma lacuna que um rank maior não fecha.
- **Level 3:** Como você serve vários fine-tunings QLoRA a partir de uma única base? Expected: mantenha os adaptadores separados e carregue-os sobre uma única cópia da base; faça merge apenas quando publicar um único modelo especializado.

## Wrong answers

- "Quantize o modelo inteiro para 4-bit e faça fine-tuning direto nele." Gradientes e estados do otimizador ainda precisam de precisão mais alta; a base permanece congelada em 4-bit, e apenas os adaptadores treinam.
- "QLoRA reduz a qualidade pela metade." A tabela da lição mostra uma perda de uma fração de ponto em rank 16 e paridade em rank 64.
- "Carregue a base em 8-bit com LoRA; é a mesma coisa." Pesos de 8-bit ocupam o dobro da memória do NF4, e a quantização dupla e os otimizadores paginados são o que alcança o número de 6 GB.

## Taught in

A [lição de LoRA](../../../phases/11-llm-engineering/08-fine-tuning-lora/) traz as tabelas de memória e custo e explica NF4, quantização dupla e otimizadores paginados.
