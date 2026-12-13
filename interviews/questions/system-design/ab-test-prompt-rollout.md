---
id: ab-test-prompt-rollout
title: Lance um novo prompt sem apostar o produto nisso
card: system-design
kind: design
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [ab-testing, shadow-mode, canary, prompt-versioning]
minutes: 12
lessons: [phases/11-llm-engineering/13-production-app, phases/02-ml-fundamentals/19-ml-system-design]
manuals: []
practice: []
cheatsheet: [progressive-delivery, production-llm-app]
related: [system-design/streaming-and-fallback, system-design/design-doc-blocking-review]
updated: 2026-11-03
---

Uma nova versão de um prompt de chat parece melhor em um notebook. Projete como ela chega aos usuários: os estágios, como os usuários são atribuídos, o que você mede em cada estágio e quando ela sofre rollback automático.

## Short answer

Execute primeiro em shadow mode, em todo o tráfego, registrando as respostas sem exibi-las, e compare as métricas de qualidade com o prompt atual. Em seguida, roteie uma pequena parcela dos usuários para ela, 10% na lição, e amplie em etapas para 25%, 50% e 100% enquanto as métricas se mantiverem. Faça a atribuição por um hash determinístico do id do usuário para que cada usuário veja uma única versão, e faça rollback automático quando a taxa de erro da nova versão atingir o dobro da antiga ao longo de uma janela de requisições.

## Full answer

### Shadow mode

O novo prompt roda em 100% do tráfego, mas apenas seus logs são guardados. Ninguém vê a saída dele. Isso oferece uma comparação completa de latência, custo por requisição, taxa de bloqueio de guardrails e pontuações de qualidade em relação à versão atual, e os usuários nunca veem uma resposta em shadow. Chamadas em shadow podem compartilhar a cota do provedor com chamadas em produção, então dê a elas uma cota ou chave separada; caso contrário, um limite de cota pode desacelerar ou derrubar requisições reais. É o mesmo primeiro estágio que a lição de design de ML chama de implantação em shadow para um modelo.

### Rollout percentual

Roteie 10% do tráfego para a nova versão. Se a qualidade se mantiver, suba para 25%, depois 50% e depois 100%. Se a qualidade cair, volte atrás imediatamente. Ambas as versões permanecem implantadas e a troca é por configuração, então um rollback leva minutos, que é a regra da lição para todo estágio.

### Atribuição determinística

Calcule o hash do id do usuário combinado com o nome do experimento e tire o módulo 100. Buckets abaixo da fatia de tráfego recebem a variante; o restante recebe o controle. Um usuário passa a ver a mesma versão entre requisições dentro de um experimento, e a atribuição pode ser recalculada depois a partir do log. Atribuição aleatória por requisição mistura versões dentro de uma mesma conversa e torna a comparação ruidosa.

### O que medir

Por versão de prompt: percentis de latência, avaliações de usuários quando existirem, taxa de erro, taxa de bloqueio de guardrails e custo por requisição. O logger de avaliação registra o nome e a versão do template em cada requisição, então as métricas se separam por versão sem encanamento extra.

### Rollback automático

O exercício da lição define a regra: quando uma nova versão apresenta 2x a taxa de erro da versão anterior ao longo de 100 requisições, reverta automaticamente. A janela importa; poucas requisições são ruído, e esperar milhares deixa um prompt ruim rodando por tempo demais.

### Uma nota sobre a métrica de negócio

Shadow e canary protegem o usuário. Saber se o novo prompt melhora o resultado que importa, como conclusão de tarefa, exige uma divisão aleatória com tráfego e tempo suficientes, que é o estágio A/B da lição de design de ML.

## Follow-ups

- **Level 2:** Por que fazer hash do id do usuário e não escolher aleatoriamente por requisição? Expected: o usuário passa a receber uma versão consistente ao longo da sessão e a atribuição é reproduzível a partir do log.
- **Level 2:** O que o shadow mode não revela? Expected: como os usuários reagem às novas respostas; ele compara apenas saídas registradas e métricas de sistema.
- **Level 3:** O novo prompt custa mais por requisição, mas pontua melhor. Quem decide? Expected: um guardrail de custo por requisição decide se ele pode sequer ir ao ar; o ganho de qualidade frente ao custo é então uma decisão de produto com ambos os números na mesa.
- **Level 3:** Como evitar que controle e variante compartilhem uma entrada de cache? Expected: inclua a versão do prompt na chave do cache; caso contrário, um hit devolve a resposta da outra versão e corrompe a comparação.

## Wrong answers

- "Publique para todo mundo e acompanhe o dashboard." Uma regressão atinge todos os usuários antes que o dashboard se mova.
- "Atribua por requisição de forma aleatória para ter uma estatística mais limpa." Usuários veem ambas as versões em uma mesma conversa e as métricas registradas misturam os dois grupos.
- "Shadow mode já basta; pule o canary." O shadow mode nunca mostra a saída ao usuário, então não consegue medir a reação dos usuários.

## Taught in

A [lição de aplicação LLM em produção](../../../phases/11-llm-engineering/13-production-app/) descreve shadow mode, rollout percentual e atribuição por hash para prompts, e a [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) traz os mesmos três estágios com a regra de rollback para modelos.
