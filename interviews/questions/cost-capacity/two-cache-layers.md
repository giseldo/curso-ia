---
id: two-cache-layers
title: Dois caches, e por que um não mexeu na fatura
card: cost-capacity
kind: concept
level: 1
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [screen, ml-breadth]
tags: [prompt-caching, semantic-cache, cost, hit-rate]
minutes: 5
lessons: [phases/17-infrastructure-and-production/14-prompt-semantic-caching, phases/11-llm-engineering/11-caching-cost]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/cache-break-even, cost-capacity/parallel-calls-miss-the-cache]
updated: 2026-11-03
---

Um colega diz que o serviço já tem caching, porque o prompt cache do provedor está ligado. A fatura quase não se mexeu. Quais dois tipos de cache existem em um serviço de modelo, o que cada um pula e por que um deles não faz nada por uma pergunta que os usuários vivem repetindo?

## Short answer

Existem duas camadas. O prefix cache do provedor reutiliza o estado de atenção de um prefixo de prompt que uma requisição anterior computou, então os tokens iniciais repetidos ficam mais baratos, mas o modelo ainda roda. Um cache semântico no nível da aplicação gera o embedding da requisição e retorna uma resposta armazenada quando uma pergunta parecida já foi respondida antes, então a chamada ao modelo é pulada. O prefix cache não consegue atender uma pergunta repetida, porque a parte do usuário no prompt ainda difere token a token e o modelo ainda gera a resposta.

## Full answer

### O prefix cache do provedor

O provedor armazena as chaves e os valores de um prefixo cacheável. A próxima requisição com o mesmo prefixo paga um preço de leitura em vez de um prefill completo. A correspondência é apenas por prefixo: o primeiro token que difere a encerra, então as partes estáveis do prompt vão primeiro e a mensagem do usuário vai por último. O cache reduz o custo de entrada e o tempo até o primeiro token. Tokens de saída custam o mesmo que antes.

### O cache semântico

Antes da chamada, a aplicação gera o embedding da requisição e busca uma requisição armazenada acima de um limiar de similaridade, tipicamente 0.95 ou mais. Em um acerto, retorna a resposta armazenada e nenhum modelo roda. A taxa de acerto depende do tráfego. Os números da comunidade na lição colocam chat aberto perto de 10 a 15 por cento e suporte estruturado perto de 40 a 70 por cento. Um cache exato mais simples faz hash do modelo, das mensagens e da temperatura, e atende apenas chamadas determinísticas.

### Por que a fatura não se mexeu

O prefix cache dá desconto nos tokens de entrada em um prefixo repetido. Se o prefixo for curto, se algo nele mudar em toda requisição ou se os tokens de saída dominarem a fatura, há pouco para ele economizar. Perguntas repetidas são outro tipo de reuso, e só o cache semântico resolve.

### Empilhe os dois

O caching do provedor cuida do reuso idêntico em tokens. O caching semântico cuida do reuso idêntico em significado. A lição anterior de caching combina os dois e coloca a redução combinada entre 50 e 95 por cento em uma aplicação típica.

## Follow-ups

- **Level 1:** Qual cache retorna uma resposta sem rodar o modelo? Expected: o cache semântico. O prefix cache ainda roda o modelo nos tokens fora do cache e gera a saída.
- **Level 2:** Todo usuário faz uma pergunta diferente sob o mesmo system prompt. Qual cache ajuda? Expected: o prefix cache, porque o prefixo compartilhado é idêntico e as perguntas não são.
- **Level 2:** O que decide se vale a pena adicionar um cache semântico? Expected: a taxa de acerto no seu próprio tráfego, que varia de cerca de 10 por cento em chat aberto a cerca de 70 por cento em suporte estruturado, e o custo de um hit errado.
- **Level 3:** Por que o cache exato recusa atender uma chamada acima de temperatura zero? Expected: a resposta armazenada foi uma amostra. Uma chamada que pede variação receberia uma repetição no lugar, o que muda o comportamento pedido pelo chamador.

## Wrong answers

- "O prefix cache retorna a mesma resposta para a mesma pergunta." Ele reutiliza o estado de atenção do prefixo. O modelo ainda gera todos os tokens.
- "Um cache semântico é um prefix cache com correspondência aproximada." Ele fica na sua aplicação, usa embeddings como chave e pula o modelo. O prefix cache fica no provedor e usa tokens exatos como chave.
- "Um cache basta." Eles cobrem reusos diferentes, tokens idênticos contra significado idêntico, e a lição combina os dois.

## Taught in

A [lição de economia de caching](../../../phases/17-infrastructure-and-production/14-prompt-semantic-caching/) separa as duas camadas, e a [lição de caching e custo](../../../phases/11-llm-engineering/11-caching-cost/) constrói os caches exato e semântico.
