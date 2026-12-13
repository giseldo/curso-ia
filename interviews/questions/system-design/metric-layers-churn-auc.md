---
id: metric-layers-churn-auc
title: Um modelo de churn com boa AUC que ninguém usa
card: system-design
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, screen]
tags: [metrics, offline-online, guardrails, baselines]
minutes: 8
lessons: [phases/02-ml-fundamentals/19-ml-system-design]
manuals: []
practice: []
cheatsheet: [ml-system-design, ml-evaluation-metrics]
related: [system-design/churn-model-system, system-design/when-not-ml]
updated: 2026-11-03
---

Um cientista de dados reporta um classificador de churn com AUC de 0.91. Três meses após o lançamento, ninguém no time de retenção usa as pontuações. O algoritmo estava bom. Nomeie as decisões de design que faltaram e diga qual métrica deveria ter sido reportada no lugar.

## Short answer

As falhas aconteceram antes do treino: ninguém nomeou a ação que uma pontuação dispara, as pontuações chegavam semanalmente enquanto o time ligava para clientes diariamente, uma feature vazou o rótulo pelo motivo de cancelamento e ninguém comparou o modelo com a regra que o time já usava. AUC faz média sobre todos os limiares, inclusive os nunca usados; a decisão era contatar os top 5 por cento toda noite, então o número offline certo era precisão nesses top 5 por cento, combinado com métricas online, de negócio e guardrails.

## Full answer

### Os quatro níveis de métricas

| Camada | Quando é medida | Exemplo de churn |
|---|---|---|
| Offline | Antes do lançamento, em dados passados separados | Precisão nos top 5 por cento no limiar da oferta |
| Online | Durante o lançamento, em tráfego real | Taxa de aceitação da oferta, parcela de usuários pontuados |
| Negócio | Semanas depois, com um experimento | Churn em 30 dias no grupo tratado versus um holdout |
| Guardrail | O tempo todo | Custo da oferta por usuário salvo, taxa de descadastro, latência p99 |

As camadas discordam com frequência. A pontuação offline vem de um passado que não continha o modelo. A métrica online depende de como as pessoas reagem à decisão. A métrica de negócio se move devagar e carrega ruído de tudo o mais na empresa. Os guardrails não podem piorar.

### Escolha a métrica offline a partir da decisão

O job contata uma parcela fixa de usuários, então a métrica é a precisão dessa parcela. AUC ranqueia todo par de usuários, a maioria dos quais nunca chega à decisão. O guia de regras citado na lição coloca isso em primeiro lugar: projete as métricas antes de decidir o que o sistema faz.

### Baselines

Um F1 de 0.56 é bom contra uma melhor alternativa de 0.30 e fraco contra uma regra que chega a 0.60. Três baselines são necessários: o trivial, uma heurística como a regra de dias ociosos que o time de suporte usava, e o sistema atual. O ganho é medido contra o mais forte deles, e um ganho mínimo é definido antes de ver os resultados.

### As outras três falhas

- Atualidade: pontuações semanais para um processo diário significam que o time agiu sobre números defasados.
- Vazamento: uma feature gravada após o resultado continha a resposta, então a pontuação offline foi inflada.
- Decisão: uma pontuação sem ação associada não consegue mudar uma métrica de negócio.

## Follow-ups

- **Level 1:** Por que um rótulo de churn de 30 dias demora para ser avaliado? Expected: o rótulo chega ao fim do horizonte, então a métrica de negócio atrasa em relação ao lançamento pelo menos esse tempo.
- **Level 2:** Qual guardrail pegaria um modelo que salva usuários a qualquer preço? Expected: custo da oferta por usuário salvo.
- **Level 2:** O baseline heurístico vence o modelo por uma pequena margem. O que vai ao ar? Expected: a regra, porque é mais barata de rodar e explicar, a menos que o modelo supere o ganho mínimo.

## Wrong answers

- "Uma AUC mais alta teria resolvido a adoção." A adoção falhou por atualidade, ação e confiança, não pela qualidade de ranqueamento.
- "Métricas de negócio bastam; pule a offline." A métrica de negócio chega semanas depois e é ruidosa; a métrica offline aprova o lançamento.
- "Guardrails são preocupação de produto, não de modelo." Um modelo que move um guardrail para o lado errado sofre rollback, não importa a pontuação offline.

## Taught in

A [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) abre com o modelo de churn que ninguém usou e define as quatro camadas de métricas e os baselines.
