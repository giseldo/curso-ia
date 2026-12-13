---
id: keep-every-error-trace
title: Retenção de traces quando custam mais que o modelo
card: production-mlops
kind: design
level: 2
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [tracing, sampling, retention, observability-cost]
minutes: 10
lessons: [phases/17-infrastructure-and-production/13-llm-observability, phases/19-capstone-projects/11-llm-observability-dashboard]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/renamed-token-attribute, production-mlops/drift-score-on-prompts]
updated: 2026-11-03
---

Seu serviço faz mais de um milhão de chamadas ao modelo por dia. Guardar todos os traces agora custa mais do que as próprias chamadas ao modelo. Projete uma política de retenção que preserve os traces de que você vai precisar em um incidente e descarte o restante.

## Short answer

Faça amostragem por regra, não por taxa fixa. Guarde todo trace com erro e todo trace de alto custo, guarde uma pequena fatia dos sucessos e guarde os agregados sempre. Tome a decisão no coletor com tail sampling depois que o trace terminar, para que a regra veja o status e o custo. O capstone guarda todos os traces com erro e 10 por cento dos sucessos.

## Full answer

### Por que uma taxa fixa falha

Uma taxa fixa de 5 por cento guarda apenas 5 por cento dos erros também. O trace de que você precisa em um incidente é justamente o que foi descartado, e a contagem agregada de erros só diz que ele existiu.

### As regras

| Classe | Reter |
|---|---|
| traces com erro | todos |
| traces de alto custo, saídas longas ou modelos caros | todos |
| sucessos | 5 a 10 por cento |
| agregados | sempre, de todas as requisições |

A referência de telemetria estabelece a regra como 100 por cento dos erros, 100 por cento dos de alto custo e 5 por cento dos sucessos. Agregados não precisam de traces: contadores e histogramas contabilizam toda requisição mesmo quando o trace é descartado.

### Decida na cauda

Head sampling decide quando o trace começa, antes que qualquer componente saiba se ele vai falhar. Tail sampling no coletor decide depois que o trace termina, então consegue ler o status, o custo e o score de eval. O preço é memória de buffer no coletor, porque traces inteiros aguardam até a decisão.

### Estratifique e conheça o viés

O exercício do capstone guarda todo trace com score de toxicidade acima de 0.5 mais uma amostra estratificada de 10 por cento do restante, e pede para medir o viés que a amostragem introduz. Qualquer análise sobre traces amostrados dá peso excessivo às classes retidas por completo. Pondere pelo inverso da taxa de amostragem ou rode as evals por trace apenas na fatia estratificada.

### Camadas de armazenamento

Spans vão para um banco colunar para consultas, e eventos brutos vão para object storage para a cauda longa. O arquivo morto é barato, e análises de longo prazo rodam lá.

## Follow-ups

- **Level 2:** Por que o head sampling perde os erros? Expected: ele decide antes de o span terminar, então não consegue enxergar o status.
- **Level 2:** O que sobrevive de um trace descartado? Expected: as métricas. Contadores e histogramas contabilizam toda requisição, tendo seu trace sido retido ou não.
- **Level 3:** Seus jobs de eval rodam sobre os traces amostrados. Qual viés eles herdam? Expected: uma amostra que guarda todos os erros dá peso excessivo às falhas, então pondere pelo inverso da taxa de amostragem ou avalie apenas a fatia estratificada.
- **Level 3:** O coletor fica sem memória durante um pico. Por quê, e o que você muda? Expected: o tail sampling mantém traces inteiros em buffer até concluírem. Limite o buffer, encurte a espera pela decisão e descarte com uma regra de head sampling sob pressão.

## Wrong answers

- "Amostrar 5 por cento de tudo." A maior parte dos erros de que você precisa em um incidente some, e o agregado só informa que aconteceram.
- "Guardar tudo por uma semana e depois apagar." Uma semana de traces completos nesse volume é justamente o custo que você quer eliminar.
- "Traces já bastam, descarte as métricas." Um percentil em uma hora precisa de todas as requisições, algo que só um histograma entrega.

## Taught in

A [lição de stack de observabilidade](../../../phases/17-infrastructure-and-production/13-llm-observability/) define as regras de amostragem, e o [capstone de painel](../../../phases/19-capstone-projects/11-llm-observability-dashboard/) configura o tail sampler e mede seu viés.
