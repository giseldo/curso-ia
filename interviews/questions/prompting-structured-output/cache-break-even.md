---
id: cache-break-even
title: Escolha a vida útil do cache para um lote de reviews
card: prompting-structured-output
kind: estimate
level: 3
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [system-design, screen]
tags: [prompt-caching, cost, ttl, break-even]
minutes: 10
lessons: [phases/11-llm-engineering/15-prompt-caching]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [prompting-structured-output/timestamp-kills-the-cache]
updated: 2026-11-03
---

Seu job em lote envia a mesma rubrica de 15,000 tokens com cada um de vinte code reviews, espalhados ao longo de 40 minutos em agrupamentos irregulares, e alguns dos intervalos silenciosos entre agrupamentos duram mais que o cache curto. O provedor cobra uma escrita a 1.25 vezes o preço normal de entrada para um cache de 5 minutos e pelo dobro da tarifa de entrada para um cache de uma hora, e cobra leituras a um décimo do valor base de entrada. Qual cache você escolhe, e mostre o ponto de equilíbrio.

## Short answer

O cache de cinco minutos se paga na primeira leitura: uma escrita custa 1.25 vezes e uma leitura 0.1 vezes a tarifa normal de entrada, então uma escrita mais uma leitura dão em média 0.675 vezes, uma economia de 32 por cento, e uma escrita mais dez leituras dão em média 0.205 vezes, uma economia de 80 por cento. Cada leitura renova a vida útil de cinco minutos, então o cache de cinco minutos só expira em uma lacuna maior que cinco minutos. Esse lote tem tais lacunas, então o cache de uma hora serve; sua escrita custa 2 vezes a tarifa de entrada e precisa de apenas duas leituras para sair na frente, e vinte reviews entregam muito mais. A regra prática é fazer cache de qualquer coisa reutilizada pelo menos três vezes dentro da vida útil.

## Full answer

### A aritmética

| Caso | Custo por requisição contra sem cache |
|---|---|
| Uma escrita, cache de cinco minutos | 1.25 |
| Uma leitura | 0.1 |
| Uma escrita mais uma leitura, na média | 0.675, uma economia de 32 por cento |
| Uma escrita mais dez leituras, na média | 0.205, uma economia de 80 por cento |
| Uma escrita, cache de uma hora | 2, então duas leituras para empatar |

### A vida útil decide

Cada leitura renova a vida útil de cinco minutos. Se os reviews chegam de forma contínua ao longo de 40 minutos, cada lacuna fica dentro de cinco minutos, a entrada nunca expira e o cache de cinco minutos vence com sua escrita mais barata. Se algumas lacunas passam de cinco minutos, como neste lote, cada uma dessas lacunas custa uma nova escrita com ágio, e o cache de uma hora segura o lote inteiro por uma escrita. Se em vez disso os reviews chegam como uma rajada de alguns dentro de um minuto seguida por uma hora ociosa, cada rajada cabe no cache de cinco minutos e a escrita mais barata vence. Escolha a partir das lacunas entre requisições, não da contagem total.

### Comprove na resposta

Leia os campos de uso: a primeira requisição da lição reporta 15,023 tokens escritos a 1.25 vezes, e a segunda reporta a mesma contagem lida a 0.1 vezes com zero escrito. Em produção, condicione o deploy a uma fração de leitura acima de 80 por cento após o aquecimento, e divida o dashboard de custo em tokens em cache e fora do cache.

### Outros formatos de provedor

O provedor automático dá 50 por cento de desconto em leituras sem ágio, por até uma hora em regime de melhor esforço, então o único trabalho é um prefixo estável. O objeto explícito de cache no terceiro provedor é cobrado por armazenamento e lê a cerca de 25 por cento da tarifa de entrada; ele serve para reuso de um prompt gigante ao longo de dias.

## Follow-ups

- **Level 3:** Por que o cache curto empata já na primeira leitura? Expected: a escrita custa 1.25 vezes e a leitura 0.1 vezes, então duas requisições dão em média 0.675 vezes o custo sem cache.
- **Level 3:** Do que o cache de uma hora precisa para sair na frente? Expected: duas leituras, porque sua escrita custa 2 vezes a tarifa de entrada.
- **Level 4:** Os reviews chegam em rajadas de vários dentro de um minuto, depois nada por uma hora. A resposta muda? Expected: sim; cada rajada vive dentro de um cache de cinco minutos, então a escrita mais barata vence, e o cache de uma hora pagaria a escrita de 2 vezes por um reuso que nunca vem.
- **Level 4:** Como você verifica a economia em produção em vez de apenas no papel? Expected: leia os campos de criação de cache e leitura de cache em cada resposta, condicione o deploy a uma fração de leitura acima de 80 por cento após o aquecimento e divida o dashboard em tokens em cache e fora do cache.

## Wrong answers

- "Sempre escolha o cache mais longo por segurança." A escrita dele custa 2 vezes a tarifa de entrada contra 1.25; com reuso dentro de cinco minutos o cache mais curto é mais barato.
- "O ágio da escrita torna o cache um prejuízo para jobs curtos." Uma escrita mais uma leitura já economiza 32 por cento no cache de cinco minutos.
- "Faça cache da mensagem do usuário também." Ela muda em toda requisição, então nunca dá hit; o layout a deixa abaixo do breakpoint.

## Taught in

A lição [prompt caching](../../../phases/11-llm-engineering/15-prompt-caching/) traz a tabela de provedores, a aritmética de equilíbrio e os campos de uso.
