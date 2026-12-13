# Instruction-Following como Sinal de Alinhamento

> Toda crítica posterior ao RLHF argumenta contra este pipeline. Antes de estudar como a pressão de otimização distorce um proxy, você precisa ver o proxy. O InstructGPT (Ouyang et al., 2022) definiu a arquitetura de referência: ajuste fino supervisionado em pares instrução-resposta, um modelo de recompensa treinado em classificações de preferência por pares e PPO contra o modelo de recompensa com uma penalidade KL em relação à política de SFT. Um InstructGPT de 1,3B foi preferido em relação a um GPT-3 de 175B. Esse único resultado é o motivo pelo qual todo laboratório de fronteira em 2026 ainda entrega um pipeline de pós-treinamento no formato de RLHF.

**Tipo:** Aprendizado (Learn)
**Linguagens:** Python (stdlib, pipeline simplificado de três estágios), TypeScript
**Pré-requisitos:** Fase 10 · 06 (SFT), Fase 10 · 07 (RLHF), Fase 10 · 08 (DPO)
**Tempo:** ~45 minutos

## Objetivos de Aprendizagem

- Nomear os três estágios do pipeline do InstructGPT e a função de perda usada em cada um.
- Explicar por que um modelo de 1,3B ajustado para instruções superou o GPT-3 bruto de 175B na avaliação de preferência humana.
- Declarar contra o que a penalidade KL no estágio 3 protege e por que removê-la colapsa para um comportamento de busca de modo (*mode-seeking*).
- Descrever a taxa de alinhamento (*alignment tax*) e a mitigação PPO-ptx que Ouyang et al. usaram contra ela.

## O Problema

Modelos de linguagem pré-treinados completam texto. Eles não respondem a perguntas. Peça ao GPT-3 para "escrever uma função Python que inverte uma lista" e você frequentemente receberá outro prompt de volta, porque a maior parte da distribuição de treinamento é texto da web que continua com mais texto da web. O modelo está fazendo o trabalho dele — o trabalho é que está errado.

O proxy que todo laboratório sério usou para corrigir isso é a preferência humana. Duas conclusões vão para um avaliador; o avaliador escolhe a melhor; um modelo de recompensa aprende o avaliador. Então, um loop de RL desloca a política em direção às saídas que o modelo de recompensa pontua alto. Essa é a tese completa do InstructGPT em três frases. O resto do artigo é engenharia.

## O Conceito

### Estágio 1: ajuste fino supervisionado (SFT)

Colete pares prompt-resposta onde a resposta é o que um humano bem-intencionado escreveria. Ouyang et al. usaram 13 mil prompts de rotuladores e da API da OpenAI. Faça o ajuste fino do modelo base nesses dados com a perda padrão de entropia cruzada.

O que o SFT dá a você: o modelo agora responde a perguntas em vez de continuá-las. O que ele não dá a você: qualquer sinal sobre qual resposta o avaliador prefere quando várias são plausíveis.

### Estágio 2: modelo de recompensa (RM)

Para cada prompt, amostre K conclusões do modelo SFT. Um rotulador as classifica. Treine um modelo de recompensa que pontua qualquer par prompt-resposta de modo que, para pares onde `y_w` foi preferido sobre `y_l`:

```math
L_{\text{RM}} = -\log \sigma\big(r(x, y_w) - r(x, y_l)\big)
```

Esta é a perda de preferência por pares de Bradley-Terry. O RM geralmente é inicializado a partir do modelo SFT com a cabeça de LM substituída por uma cabeça escalar.

Modelos de recompensa são pequenos: 6B foi suficiente para o InstructGPT de 175B. Eles também são frágeis — a seção 5 do artigo trata principalmente de comportamentos de *reward hacking* que apareceram em pequena escala.

### Estágio 3: PPO com uma penalidade KL

Defina o objetivo:

```math
J(\pi) = \mathbb{E}_{x \sim D,\, y \sim \pi(\cdot \mid x)} \big[ r(x, y) \big] - \beta \, \mathrm{KL}\big(\pi(\cdot \mid x) \,\|\, \pi_{\text{SFT}}(\cdot \mid x)\big)
```

Maximize com PPO. O termo KL impede que `pi` se afaste muito da política SFT. Sem ele, o otimizador encontra exemplos adversariais — strings que pontuam alto sob o RM porque o RM nunca as viu, não porque os humanos realmente as preferem.

O coeficiente KL `beta` é o hiperparâmetro único mais importante do RLHF. Muito baixo: *reward hacking*. Muito alto: nenhuma melhoria sobre o SFT.

### A taxa de alinhamento (*alignment tax*)

Após o RLHF, o modelo é preferido por humanos, mas regride em benchmarks padrão (SQuAD, HellaSwag, DROP). Ouyang et al. chamam isso de taxa de alinhamento (*alignment tax*) e corrigem com PPO-ptx: misture gradientes de pré-treinamento no objetivo de RL para que o modelo não esqueça como fazer tarefas downstream pelas quais nunca foi recompensado.

```math
J_{\text{ptx}}(\pi) = J(\pi) + \gamma \, \mathbb{E}_{x \sim D_{\text{pretrain}}} \big[ \log \pi(x) \big]
```

PPO-ptx tornou-se padrão. Anthropic, DeepMind e Meta usam alguma variante.

### O resultado

Um InstructGPT de 1,3B (SFT + RM + PPO-ptx) é preferido por rotuladores em relação ao GPT-3 base de 175B cerca de 70% das vezes. A diferença aumenta em prompts de teste ocultos do tráfego de produção. Duas coisas para extrair desse número:

1. Alinhamento é um eixo diferente de capacidade. O modelo de 175B tinha mais capacidade; o modelo de 1,3B tinha mais alinhamento; os rotuladores preferiram o alinhado.
2. O piso de capacidade é definido pelo modelo base. Você não pode usar RLHF em um modelo base para fazê-lo saber fatos que ele nunca viu.

### Por que este é o ponto de referência para a Fase 18

Toda crítica nas lições posteriores — *reward hacking* (Lição 2), DPO (Lição 3), bajulação (*sycophancy*, Lição 4), CAI (Lição 5), agentes dormentes (*sleeper agents*, Lição 7), fingimento de alinhamento (*alignment faking*, Lição 9) — argumenta contra alguma parte deste pipeline. O *reward hacking* ataca o estágio 2. O DPO colapsa os estágios 2 e 3. A CAI substitui o rotulador humano. A bajulação mostra que o rotulador é um sinal enviesado. O fingimento de alinhamento mostra que a política pode contornar o estágio 3 completamente. Você não consegue acompanhar nenhuma dessas críticas sem ter o pipeline na cabeça primeiro.

```figure
al-instruct-pipeline
```

## Use na Prática

`code/main.py` simula os três estágios em dados de preferência simplificados. A "política" base é uma moeda enviesada sobre ações {A, B, C}. O estágio 1 SFT imita ações de rotuladores em 200 prompts. O estágio 2 ajusta um modelo de recompensa Bradley-Terry a partir de 500 classificações por pares. O estágio 3 executa uma atualização PPO simplificada com uma penalidade KL em relação à política SFT. Você pode observar a recompensa subir, a divergência KL crescer e a política derivar — e pode desligar o termo KL para ver o *reward hacking* aparecer em menos de 50 passos de atualização.

O que observar:

- Trajetória da recompensa com `beta = 0.1` vs `beta = 0.0`.
- $\mathrm{KL}(\pi \Vert \pi_{\text{SFT}})$ ao longo dos passos de treinamento.
- Distribuição final de ações comparada à preferência dos rotuladores.

## Entregue

Esta lição produz `outputs/skill-instructgpt-explainer.md`. Dada uma descrição de pipeline RLHF ou um resumo de artigo, ela identifica qual dos três estágios está sendo modificado, qual função de perda está sendo usada em cada estágio e se uma penalidade KL ou regularizador equivalente está presente.

## Exercícios

1. Execute `code/main.py`. Defina `beta = 0.0` e relate a distribuição de ações após 200 passos de PPO. Explique o comportamento *mode-seeking* em um parágrafo.

2. Modifique o modelo de recompensa para ter um viés de +0.5 para a ação B (um bug simulado de recompensa). Execute o PPO com `beta = 0.1`. A penalidade KL impede a política de explorar o viés? Em qual `beta` a exploração se torna visível?

3. Leia a Figura 1 de Ouyang et al. (arXiv:2203.02155). Reproduza a curva de preferência dos rotuladores executando o PPO por 1, 5, 20, 100 passos e medindo a preferência em relação ao modelo SFT.

4. A Seção 4.3 do artigo relata que um InstructGPT de 1,3B supera o GPT-3 de 175B cerca de 70% das vezes. Por que a proporção seria maior em prompts ocultos de produção do que nos próprios prompts dos rotuladores?

5. Substitua a perda PPO por DPO (Fase 10 · 08) nos mesmos dados de preferência. Compare o desvio final da política (KL para SFT) e a recompensa final. Qual método deriva mais com recompensa equivalente?

## Termos-Chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| SFT | "ajuste de instruções" | Estágio 1: ajuste fino com entropia cruzada em pares prompt-resposta |
| Modelo de recompensa | "o RM" | Regressor escalar sobre (prompt, resposta) treinado com Bradley-Terry em rótulos por pares |
| Bradley-Terry | "perda de preferência por pares" | $-\log \sigma(r_w - r_l)$; reduz classificação por pares à classificação binária |
| Penalidade KL | "o regularizador" | `beta * KL(pi \|\| pi_SFT)` — mantém a política de RL próxima da âncora SFT |
| PPO-ptx | "PPO com mistura de pré-treinamento" | Adiciona uma fração da log-verossimilhança de pré-treinamento ao objetivo PPO para compensar a taxa de alinhamento |
| Taxa de alinhamento (*alignment tax*) | "a regressão do RLHF" | Queda pós-RLHF em benchmarks padrão que o RLHF não visou |
| Preferência do rotulador | "a verdade fundamental (*ground truth*)" | Amostra de classificações humanas; o RM é um proxy estatístico para isso, não para "valores humanos" |

## Leitura Adicional

- [Ouyang et al. — Training language models to follow instructions with human feedback (arXiv:2203.02155)](https://arxiv.org/abs/2203.02155) — o artigo do InstructGPT, base para todo pipeline RLHF que veio depois
- [Stiennon et al. — Learning to summarize from human feedback (arXiv:2009.01325)](https://arxiv.org/abs/2009.01325) — o predecessor de RLHF para sumarização
- [Christiano et al. — Deep reinforcement learning from human preferences (arXiv:1706.03741)](https://arxiv.org/abs/1706.03741) — a formulação original de RL baseado em preferências
- [Bai et al. — Training a Helpful and Harmless Assistant with RLHF (arXiv:2204.05862)](https://arxiv.org/abs/2204.05862) — a extensão HH da Anthropic para o pipeline do InstructGPT
