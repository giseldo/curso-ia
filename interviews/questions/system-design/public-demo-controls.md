---
id: public-demo-controls
title: Coloque uma demo de modelo em link público com segurança
card: system-design
kind: design
level: 2
roles: [applied-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [demo, rate-limit, token-bucket, validation, privacy]
minutes: 15
lessons: [phases/17-infrastructure-and-production/29-model-demo-interfaces]
manuals: []
practice: []
cheatsheet: [production-llm-app]
related: [system-design/demo-to-product-signals, system-design/streaming-and-fallback]
updated: 2026-11-03
---

Um revisor e um cliente querem testar seu modelo por um link, no celular, sem seu notebook. Cada chamada ao modelo custa dinheiro. Projete a demo: o contrato de entrada, a ordem das verificações, os controles para um link público e o que o log tem permissão para guardar.

## Short answer

Escreva o contrato primeiro: uma string de 1 a 500 caracteres sem caracteres de controle, uma chamada ao modelo com custo conhecido e uma saída que inclui um erro JSON com uma dica. Execute as verificações em ordem de custo, tamanho do corpo, token de acesso, token bucket por cliente, validação de entrada, teto diário e só então a chamada ao modelo. Devolva um código de erro estável com mensagem, dica e id da requisição, e registre em log a rota, o status, a latência e o tamanho da entrada com um hash com chave do cliente, nunca o texto nem o endereço.

## Full answer

### O contrato

| Parte | Pergunta | Resposta na lição |
|---|---|---|
| Entrada | Qual tipo, tamanho e caracteres | Uma string de 1 a 500 caracteres, sem caracteres de controle |
| Chamada ao modelo | Quanto tempo e quanto custa | Latência e custo conhecidos por chamada |
| Saída | O que o usuário vê em sucesso e falha | Um rótulo e uma resposta, ou um erro JSON com uma dica |

Um notebook não tem limite em nenhuma parte. A demo define um em cada, e o servidor aplica a todo cliente, porque qualquer cliente pode pular a página.

### Verificações em ordem de custo

1. Leia o tamanho do conteúdo e recuse um corpo acima de 4,096 bytes antes de lê-lo.
2. Verifique o token de acesso quando exigido.
3. Retire um token do bucket do cliente; recuse com 429 e cabeçalho `Retry-After` quando vazio.
4. Faça parse e valide o corpo: objeto JSON, texto presente, dentro do limite, sem caracteres de controle, com 422 para campo inválido.
5. Debite o teto diário; recuse com 503 e `Retry-After` quando o orçamento do dia acabar.
6. Chame o modelo.

Uma requisição ruim para na primeira verificação reprovada e custa quase nada. A etapa paga fica por último, então apenas requisições válidas contam contra o teto.

### Controles quando o link é público

| Risco | Controle |
|---|---|
| Um cliente inunda | Um token bucket por cliente: capacidade para rajadas, taxa de recarga para o longo prazo |
| Desconhecidos acham o link | Um token de acesso opcional no cabeçalho de autorização |
| Custo total cresce | Um teto diário de uso sobre todos os clientes, contado em janelas de 86,400 segundos |
| Entrada grande ou estranha | Limite de corpo, limite de texto, checagem de caracteres de controle |
| Logs guardam entrada privada | Registros com tamanho da entrada e hash com chave do cliente |

Um rate limit controla cada cliente e não o total; cem clientes educados ainda podem gastar o orçamento, e é para isso que o teto diário existe.

### Erros sobre os quais o usuário pode agir

Todo erro tem o mesmo formato: um `code` estável para clientes e testes, uma `message` com os números de que o usuário precisa, um `hint` com uma ação e um `request_id` que liga o relato de um usuário a um registro de log. Um stack trace não cumpre nenhum desses papéis para um desconhecido.

### Feedback e streaming

A página desabilita o botão enquanto uma requisição roda, mostra o tempo decorrido e mostra o tempo até o primeiro token quando ele chega, para que o usuário distinga um modelo lento de uma página quebrada e não clique de novo. Tokens fluem como server-sent events em um corpo POST, não em uma URL GET, para que a entrada nunca caia em um log de acesso.

### O que o log guarda

Rota, status, código de erro, latência e tamanho da entrada, além de um hash com chave do endereço do cliente para contagens por cliente. Nunca o texto de entrada, nunca o caminho bruto, nunca o endereço. A página informa aos usuários o que é guardado.

## Follow-ups

- **Level 2:** Por que o teto diário roda depois da validação e não antes? Expected: para que apenas requisições válidas contem contra o orçamento; uma requisição rejeitada não deve gastá-lo.
- **Level 2:** Atrás de um proxy reverso toda requisição tem o endereço do proxy. O que quebra? Expected: todos os usuários compartilham um único bucket; leia o endereço do cliente de um cabeçalho que apenas seu proxy define e não confie nele de nenhuma outra origem.
- **Level 3:** Por que enviar a entrada em um corpo POST em vez da URL para o stream de eventos? Expected: servidores e proxies gravam URLs em logs de acesso, então um GET armazenaria o texto do usuário.
- **Level 3:** Um framework constrói a página para você. Quais controles continuam sendo seu trabalho? Expected: o rate limit, o teto de custo e a privacidade do log; os frameworks poupam trabalho no formulário e no streaming, não nos riscos de um link público.

## Wrong answers

- "Valide no navegador com um atributo de comprimento máximo." O navegador ajuda apenas usuários honestos; o servidor repete toda verificação.
- "Um rate limit por cliente basta para controlar custo." Ele limita cada cliente, não a soma; o teto diário limita o total.
- "Registre a requisição completa para poder depurar relatos." O log passa a guardar texto de usuários e endereços; um id de requisição liga um relato a um registro sem nenhum dos dois.

## Taught in

A [lição de interfaces de demo de modelo](../../../phases/17-infrastructure-and-production/29-model-demo-interfaces/) traz o contrato, as verificações ordenadas, o token bucket, o teto de uso e o log privado.
