---
id: drift-score-on-prompts
title: Detecte mudança nas perguntas quando a eval não muda
card: production-mlops
kind: concept
level: 2
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [ml-breadth, system-design]
tags: [drift, psi, embeddings, monitoring]
minutes: 8
lessons: [phases/19-capstone-projects/11-llm-observability-dashboard]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/five-minute-detection, production-mlops/evals-or-ab-test]
updated: 2026-11-03
---

Seus scores de eval ficaram estáveis o ano inteiro. Um product owner diz que o que os usuários perguntam mudou muito desde a primavera. Como detectar essa mudança pela telemetria e o que fazer com o resultado?

## Short answer

Gere embeddings dos prompts, agrupe-os por semana e compare a semana com um baseline móvel usando Population Stability Index ou divergência KL. Um score em alta indica que a distribuição de entrada mudou, mesmo quando os scores no conjunto fixo de eval não se mexeram. Dispare um alerta acima de um limiar, depois amostre e rotule prompts da nova distribuição, atualize o conjunto de eval e reavalie o roteamento e os prompts contra ele.

## Full answer

### Por que as evals não enxergam

Uma eval roda o modelo em um conjunto fixo e rotulado. Ela mede o modelo nas perguntas da primavera passada. Quando as perguntas mudam, o conjunto de eval não muda, então o score permanece estável enquanto o produto passa a atender outra população em silêncio.

### O detector

O capstone roda um job semanal. Ele agrupa os embeddings de prompt da semana e calcula o PSI contra o baseline móvel de 4 semanas. A tabela de termos-chave traz a leitura usual: um PSI acima de 0.2 sinaliza uma mudança significativa. A saída de exemplo mostra uma semana tranquila em 0.08, abaixo desse limiar. O mesmo job pode usar divergência KL nos mesmos embeddings. Acompanhe a tendência do score de eval ao lado, para que ambas as visões fiquem na mesma página.

### Por aplicação, não apenas global

Um score global dilui o drift na média. O exercício do capstone calcula o PSI por application id, o que mostra qual superfície mudou. Um bot de suporte e um assistente de código raramente sofrem drift juntos.

### O que fazer diante de uma mudança real

1. Amostre prompts da nova distribuição, rotule-os e atualize o conjunto de eval.
2. Rode novamente as evals no conjunto atualizado. Um score estável no conjunto antigo não diz nada sobre o novo.
3. Revise tudo o que foi treinado ou ajustado na distribuição antiga: um classificador de roteamento, os templates de prompt, os limiares de cache.

### Onde ele vive

No plano de observabilidade: os spans chegam ao armazenamento de spans, o job semanal os lê, grava uma métrica e a cadeia de alertas a captura.

## Follow-ups

- **Level 2:** Qual é a diferença entre um PSI em prompts e um score de eval em queda? Expected: o PSI mede as entradas, a eval mede o modelo em entradas fixas, e o primeiro pode se mover enquanto o segundo fica estável.
- **Level 2:** Por que rodar o detector por application id? Expected: um score global dilui o drift na média, e a visão por aplicação mostra qual superfície mudou.
- **Level 3:** O que dá errado com um baseline de uma semana? Expected: a sazonalidade semanal parece drift, e o baseline se move junto com as entradas que deveria medir.
- **Level 3:** O PSI passou do limiar após uma campanha de marketing. Isso é um problema? Expected: é uma mudança real nas entradas. A pergunta é se a qualidade se manteve nelas, então amostre, rotule e avalie.

## Wrong answers

- "Scores de eval estáveis significam ausência de drift." O conjunto de eval é fixo, então não consegue enxergar as entradas mudarem.
- "Comparar as strings brutas dos prompts." A redação varia em toda requisição. Embeddings capturam a distribuição de tópicos.
- "Alertar em qualquer score acima de zero." Valores pequenos são ruído. O limiar do capstone é 0.2.

## Taught in

O [capstone de painel de observabilidade](../../../phases/19-capstone-projects/11-llm-observability-dashboard/) executa o job semanal de PSI em embeddings de prompt e configura a cadeia de alertas.
