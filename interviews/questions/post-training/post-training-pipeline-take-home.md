---
id: post-training-pipeline-take-home
title: Planeje o pós-treino de um assistente de suporte
card: post-training
kind: take-home
level: 4
roles: [applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [take-home, system-design]
tags: [sft, dpo, qlora, pipeline, evaluation]
minutes: 45
lessons: [phases/10-llms-from-scratch/06-instruction-tuning-sft, phases/11-llm-engineering/08-fine-tuning-lora, phases/10-llms-from-scratch/08-dpo, phases/09-reinforcement-learning/09-reward-modeling-rlhf, phases/19-capstone-projects/39-instruction-tuning-sft, phases/19-capstone-projects/40-dpo-from-scratch]
manuals: []
practice: [dpo-loss, lora-forward]
cheatsheet: [llm-pipeline-capstone, rlhf-dpo, lora-fine-tuning]
related: [post-training/dpo-or-rlhf, post-training/qlora-on-one-gpu, post-training/sft-learning-rate-gap]
updated: 2026-11-03
---

Take-home. Uma empresa quer um assistente de suporte construído a partir de um modelo base aberto de 8B. Ela tem cerca de 50,000 conversas passadas de suporte com avaliações de clientes, duas GPUs de 24 GB e três semanas. Escreva o plano de pós-treino em uma página: os estágios, os dados para cada estágio, as configurações de partida, o que você mede após cada estágio e os três modos de falha contra os quais se protege.

## Short answer

Três estágios: primeiro, SFT com QLoRA nas conversas mais bem avaliadas em um único chat template com a loss mascarada para os turnos do assistente, a uma taxa de aprendizado baixa por uma a três épocas com alguns pontos percentuais de texto bruto misturados, medido pela loss de instrução reservada, drift em texto bruto e leitura de amostras. Segundo, DPO contra o checkpoint SFT como referência congelada, em pares montados a partir de respostas bem e mal avaliadas para o mesmo prompt com um beta conservador, medido por avaliação pareada cega e pela log-probabilidade absoluta escolhida, não pela margem de treino. Terceiro, uma barreira de lançamento: um conjunto fixo de prompts avaliado às cegas, um conjunto de recusa e uma comparação com o modelo base em tarefas que os dados nunca cobriram. As proteções são esquecimento catastrófico, brechas de comprimento e concordância nas avaliações, e super-otimização do proxy de preferência.

## Full answer

### Estágio 0: dados

- Converta cada conversa para um único chat template, com um prompt de sistema fixo.
- Conjunto de SFT: as respostas mais bem avaliadas, filtradas por comprimento, diversidade de vocabulário e uma razão limpa entre instrução e resposta. Dezenas de milhares de exemplos limpos bastam; o estágio SFT de referência na lição usou cerca de 27,000.
- Conjunto de preferência: para prompts com uma resposta bem avaliada e uma mal avaliada, monte triplas de prompt, escolhida e rejeitada. Onde os dados forem escassos, amostre o lado rejeitado do modelo SFT, para que os pares estejam dentro da distribuição da referência. Um avaliador ou um juiz precisa confirmar que cada resposta amostrada é pior que a escolhida antes de virar par, porque o modelo SFT treinou nas respostas mais bem avaliadas e suas amostras podem ser tão boas quanto. Mire nos 5,000 a 20,000 pares onde o DPO funciona bem.
- Um conjunto de avaliação cego de prompts nunca usados no treino, além de um conjunto de esquecimento com tarefas fora do suporte, como código curto e aritmética.

### Estágio 1: SFT com QLoRA

Duas placas de 24 GB não comportam uma atualização completa desse modelo; uma atualização completa de 7B precisa de cerca de 56 GB com gradientes e estados do otimizador. O QLoRA mantém a base em 4-bit e treina adaptadores de rank 16 nas projeções de atenção em cerca de 6 GB, então cada placa roda seu próprio experimento.

Parta de: taxa de aprendizado SFT da lição de 2e-5 para uma atualização completa, com uma taxa maior para adaptadores como mostra o treinador da lição de LoRA; uma a três épocas; 2 a 5 por cento de texto bruto de pré-treino misturado nos batches.

Meça: loss de instrução reservada, loss em texto bruto antes e depois com orçamento de 10 a 15 por cento de aumento, correspondência exata nas tarefas com template onde se aplica, e leitura de cinquenta amostras.

### Estágio 2: DPO

Referência: o checkpoint SFT unido, congelado. Política: uma cópia com adaptadores novos. Beta na faixa de 0.1 a 0.3, poucas épocas, e as quatro log-probabilidades por par apenas sobre os tokens da resposta.

Meça: uma avaliação pareada cega contra o modelo SFT nos prompts reservados, a margem de recompensa implícita, a log-probabilidade absoluta escolhida, o comprimento da resposta por checkpoint e o conjunto de esquecimento novamente. Pare na avaliação, não na margem.

### Estágio 3: barreira de lançamento

- Um conjunto fixo de prompts avaliado às cegas por pessoas, contra o checkpoint SFT e a base.
- Um conjunto de recusa e segurança com o comportamento esperado escrito.
- O conjunto de esquecimento.
- Adaptadores mantidos separados para rollback; um merge apenas para o artefato publicado.

### As três proteções

1. Esquecimento catastrófico: taxa baixa, treino curto, mistura de pré-treino e um orçamento de loss em texto bruto.
2. Brechas do sinal de avaliação: avaliadores gostavam de respostas longas e concordantes, então observe o comprimento e a concordância com a premissa, e filtre pares onde apenas o comprimento os separa.
3. Super-otimização do proxy: a razão do DPO pode ser empurrada para fora dos dados, então pare cedo na avaliação cega e mantenha beta conservador.

### Cronograma

Semana um: dados e SFT. Semana dois: DPO e a primeira avaliação cega. Semana três: a barreira, uma segunda seed da melhor configuração e o plano de rollback.

## Follow-ups

- **Level 3:** Por que DPO em vez de PPO com reward model aqui? Expected: dezenas de milhares de pares, duas GPUs pequenas e três semanas se encaixam no regime do DPO; um modelo de recompensa e PPO precisam de três loops e mais memória.
- **Level 4:** As avaliações são de uma a cinco estrelas em respostas individuais, não pares. O que muda? Expected: monte pares apenas onde um prompt tem respostas nos dois extremos da escala, ou use a loss não pareada que opera em rótulos bons e ruins e guarde os pares para a avaliação.
- **Level 4:** Como você prova que o estágio de DPO não degradou o comportamento do SFT? Expected: a avaliação pareada cega contra o checkpoint SFT, o conjunto de esquecimento e a log-probabilidade absoluta escolhida; uma margem que cresce enquanto esses caem é um sinal de parada.
- **Level 4:** O que faria você adicionar um estágio de RL com um verificador? Expected: uma parte da tarefa com resposta verificável, como um número de pedido correto ou um trecho de código que passa nos testes, onde uma recompensa binária e vantagens relativas ao grupo dão um sinal que as avaliações não dão.

## Wrong answers

- "Pule o SFT e rode DPO no modelo base." O DPO precisa de uma referência que já siga instruções; a loss de estágio único é outro método, e os pares do modelo base estão fora da distribuição.
- "Faça fine-tuning completo do modelo 8B nas duas GPUs." Uma atualização completa de um modelo desse tamanho precisa de cerca de 56 GB com os estados do otimizador; duas placas de 24 GB só comportam com adaptadores e base em 4-bit.
- "Use as avaliações em estrelas como recompensa e rode PPO." Uma regressão em pontuações absolutas é o rótulo fraco contra o qual as lições alertam, e a pilha completa não cabe na computação nem no prazo.

## Taught in

A [lição de SFT](../../../phases/10-llms-from-scratch/06-instruction-tuning-sft/) define os dados e configurações de SFT, a [lição de LoRA](../../../phases/11-llm-engineering/08-fine-tuning-lora/) dimensiona a memória de QLoRA, a [lição de DPO](../../../phases/10-llms-from-scratch/08-dpo/) traz a faixa de beta e a avaliação, e a [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) lista as proteções contra super-otimização.
