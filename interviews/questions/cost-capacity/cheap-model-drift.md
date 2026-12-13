---
id: cheap-model-drift
title: O roteador cortou a conta pela metade, depois escalou
card: cost-capacity
kind: debug
level: 3
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer]
rounds: [debugging, ml-depth]
tags: [model-routing, cascade, drift, online-quality]
minutes: 12
lessons: [phases/17-infrastructure-and-production/16-model-routing]
manuals: []
practice: []
cheatsheet: [llm-routing-gateways]
related: [cost-capacity/semantic-threshold, cost-capacity/gateway-latency-budget]
updated: 2026-11-03
---

Há seis meses, um roteador em cascata cortou a fatura em mais da metade sem perda mensurável de qualidade. Desde então, os escalonamentos subiram de 8 por cento para 22 por cento, e um engenheiro de vendas relata que a demo de um concorrente agora responde melhor que o seu produto. Diagnostique.

## Short answer

O tráfego sofreu drift e o roteador não acompanhou. O classificador dele aprendeu o mix de perguntas de seis meses atrás, os usuários agora fazem perguntas mais longas e difíceis, e a primeira passagem do modelo barato falha na própria checagem de confiança com mais frequência, que é o que a taxa de escalonamento em alta registra. A qualidade caiu em silêncio nas requisições que não foram escaladas. Faça gate de cada rota com métricas de qualidade online, retreine o classificador no tráfego atual e trate uma taxa de escalonamento acima de cerca de 30 por cento como prova de que o modelo barato está recebendo tráfego demais.

## Full answer

### O modo de falha sobre o qual a lição alerta

Uma rota envia uma grande fatia do tráfego para um modelo mais fraco. Ao longo dos meses, a distribuição de tarefas muda: os usuários ficam mais sofisticados e fazem perguntas mais longas. O roteador não percebe, porque seu classificador foi treinado no trimestre anterior. A qualidade cai alguns pontos percentuais em tarefas de raciocínio, ninguém reclama alto o suficiente e a equipe descobre por um benchmark de concorrente. Os números da lição para o padrão: 40 por cento roteados para o barato, queda de 3 a 5 por cento na qualidade, sem ser notada por um trimestre.

### Três causas para uma taxa de escalonamento em alta

1. **Mudança de distribuição.** Mais prompts longos e mais perguntas de múltiplas etapas. O sinal de tamanho da lição diz que prompts acima de 4K tokens costumam precisar do modelo de fronteira, e prompts abaixo de 500 tokens geralmente não. Se o mix subiu, mais primeiras passagens falham.
2. **O modelo barato mudou.** Uma atualização do provedor atrás do mesmo alias, ou uma mudança rotineira de versão, desloca o sinal de confiança e o comportamento de recusa.
3. **Limiares defasados.** O corte de confiança e o conjunto de embeddings de perguntas sabidamente difíceis foram calibrados em tráfego antigo.

Cada causa tem sua correção: retreine o classificador em tráfego recente rotulado, fixe a versão do modelo e registre o modelo servido em toda chamada, e atualize o conjunto difícil e o corte em uma nova eval.

### Gates no tráfego real

A lição faz gate das rotas com sinais ao vivo, não com o conjunto offline:

- thumbs up e down por rota;
- um juiz automatizado em uma amostra reservada de 5 por cento por rota;
- a taxa de escalonamento, onde uma cascata que sobe mais de 30 por cento das requisições está roteando demais para o barato;
- a taxa de recusa por rota.

### Quanto a cascata custa agora

O padrão em cascata foi projetado para cerca de 1.2 vezes a latência mediana e cerca de 2 vezes na fatia escalada, com algo em torno de 10 por cento escalado. Em 22 por cento escalado, um quinto das requisições paga por duas chamadas ao modelo e pelo caminho lento, então a economia encolheu enquanto a qualidade caiu.

## Follow-ups

- **Level 3:** Por que a eval offline não pegou a perda? Expected: o conjunto de eval foi montado com a distribuição antiga. Ele pontua o modelo em perguntas que os usuários não fazem mais.
- **Level 3:** Qual métrica online dá o aviso mais cedo? Expected: a taxa de escalonamento por rota. Ela sobe conforme o modelo barato falha com mais frequência na própria checagem de confiança, antes que thumbs ou uma amostra de juiz mostrem a perda.
- **Level 4:** O provedor atualizou o modelo barato atrás do mesmo alias. Como você descobre? Expected: uma mudança em degrau nos escalonamentos ou nos scores do juiz em uma data sem deploy do seu lado. Fixe a versão do modelo e registre o modelo servido em toda chamada.
- **Level 4:** Onde você coloca o alarme de escalonamento? Expected: perto da meta de projeto, cerca de 10 por cento escalado para o padrão em cascata, com os 30 por cento da lição como linha rígida para excesso de roteamento.

## Wrong answers

- "O modelo barato piorou, troque ele." Possível, mas o primeiro suspeito é o classificador defasado do roteador contra tráfego com drift.
- "A qualidade está boa, o score da eval não se mexeu." O conjunto de eval vem da distribuição antiga e não consegue enxergar as perguntas novas.
- "Suba o corte de confiança para ir mais tráfego ao modelo de fronteira." Isso recompra qualidade pagando mais caro sem achar a causa. Retreine o roteador e faça gate online.

## Taught in

A [lição de roteamento de modelos](../../../phases/17-infrastructure-and-production/16-model-routing/) nomeia o drift de modelo barato e os gates de qualidade online que o capturam.
