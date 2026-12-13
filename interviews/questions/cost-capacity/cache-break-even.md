---
id: cache-break-even
title: Quantas leituras um prefixo em cache precisa para se pagar
card: cost-capacity
kind: estimate
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [screen, system-design]
tags: [prompt-caching, break-even, ttl, cost]
minutes: 8
lessons: [phases/11-llm-engineering/15-prompt-caching, phases/17-infrastructure-and-production/14-prompt-semantic-caching]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/two-cache-layers, cost-capacity/parallel-calls-miss-the-cache]
updated: 2026-11-03
---

Seu provedor cobra um adicional de 25 por cento para gravar um prefixo no cache e fatura a leitura do cache a um décimo da tarifa padrão de entrada. O cache dura cinco minutos. Uma variante de uma hora custa o dobro da tarifa padrão de entrada para gravar. Quantas leituras cada variante precisa para se pagar e qual regra você dá à equipe?

## Short answer

Com o cache de cinco minutos, uma gravação e uma leitura dão média de 0.675 do custo normal por requisição, uma economia de cerca de 32 por cento, então o cache já se paga na primeira leitura. Uma gravação e dez leituras dão média de 0.205, cerca de 80 por cento economizados. O cache de uma hora cobra 2x para gravar, então esse bloco precisa de duas leituras antes de sair no lucro. A regra: coloque em cache tudo o que você espera reutilizar pelo menos três vezes dentro do tempo de vida.

## Full answer

### A aritmética

Uma gravação custa 1.25 vezes o preço normal de entrada, e uma leitura custa 0.1 vezes esse preço.

- Uma gravação e uma leitura: as duas requisições dão média de 0.675 do preço normal. Isso já é 32 por cento economizados na primeira leitura.
- Uma gravação e dez leituras: as requisições dão média de 0.205 do preço normal, cerca de 80 por cento economizados.
- O cache de uma hora grava a 2 vezes o preço normal. Com uma leitura a média fica acima do preço normal, e com duas leituras cai abaixo. A lição diz que o bloco de uma hora se paga rápido em qualquer batch que reutilize o prefixo mais de cinco vezes.

Três reutilizações dentro do tempo de vida superam o ponto de equilíbrio em qualquer variante, que é a regra dada pela lição.

### O que quebra a aritmética

- Um prefixo que difere por um token em cada requisição, por causa de um timestamp, um request id ou uma lista de ferramentas reordenada. Toda requisição grava e nenhuma lê.
- Um bloco abaixo do tamanho mínimo cacheável, que é de 1,024 tokens no provedor da lição. Um bloco menor silenciosamente não entra no cache.
- Requisições que chegam em paralelo antes de a primeira gravação terminar. Cada uma paga o adicional de gravação e nenhuma lê.

### Verifique

Leia os campos de uso em toda resposta: os tokens gravados no cache e os tokens lidos dele. No CI, valide que a segunda requisição idêntica lê mais que zero. No painel, separe tokens de entrada em com cache e sem cache, senão uma queda de tráfego parecerá ganho de cache.

## Follow-ups

- **Level 2:** Por que a opção de cinco minutos se paga já na primeira leitura? Expected: o adicional de gravação é um quarto e a leitura economiza nove décimos, então os dois juntos já dão média abaixo do preço normal.
- **Level 2:** Quando o cache de uma hora faz sentido? Expected: um job em batch que reutiliza o prefixo em execuções separadas por mais de cinco minutos, mais de cinco vezes.
- **Level 3:** Tokens de entrada caíram e a fatura ficou igual. O que há de errado com o painel? Expected: ele não separa entrada em cache de entrada sem cache, então uma queda no tráfego parece ganho de cache.
- **Level 3:** Dez requisições paralelas compartilham um prefixo que ninguém colocou em cache ainda. O que acontece com a conta? Expected: todas as dez pagam o adicional de gravação e nenhuma lê, então o cache custa mais do que sem cache. Envie uma requisição primeiro e depois o restante.

## Wrong answers

- "Cache sempre economiza dinheiro." Um prefixo gravado uma vez e nunca lido custa 25 por cento a mais do que sem cache.
- "Escolha o cache de uma hora, ele dura mais." Ele grava pelo dobro do preço normal de entrada, então um bloco lido uma vez custa mais do que sem o cache.
- "Marque todo o prompt como cacheável." A mensagem do usuário muda toda vez, então a correspondência termina no primeiro token diferente, e um bloco abaixo do tamanho mínimo nem entra no cache.

## Taught in

A [lição de prompt caching](../../../phases/11-llm-engineering/15-prompt-caching/) traz a aritmética de ponto de equilíbrio e os campos de verificação, e a [lição de economia de caching](../../../phases/17-infrastructure-and-production/14-prompt-semantic-caching/) aponta a armadilha de gravações paralelas.
