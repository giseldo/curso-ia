---
id: checks-in-order-of-cost
title: Ordene as verificações antes da chamada paga
card: production-mlops
kind: design
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [rate-limiting, validation, http-status, demo]
minutes: 10
lessons: [phases/17-infrastructure-and-production/29-model-demo-interfaces]
manuals: []
practice: []
cheatsheet: [production-llm-app]
related: [production-mlops/stream-fails-after-200]
updated: 2026-11-03
---

Você está prestes a compartilhar um link público para uma demo de modelo. Toda requisição que chega ao modelo custa dinheiro. Projete a sequência de verificações que uma requisição percorre antes de o modelo rodar e informe o status HTTP de cada recusa.

## Short answer

Execute as verificações baratas primeiro e a etapa paga por último. Recuse um corpo grande demais pelo cabeçalho `Content-Length` antes de lê-lo, valide o token de acesso, retire um token do bucket de taxa do cliente, faça o parse e valide o JSON, debite a cota diária de uso e só então chame o modelo. Cada recusa retorna um erro JSON com um código estável, uma mensagem e uma dica, e os status nessa ordem são 413, 401, 429, 422 e 503.

## Full answer

### Por que a ordem importa

Uma requisição ruim para na primeira verificação em que falha, e essa verificação deve custar quase nada ao servidor. A chamada ao modelo é a única etapa que custa dinheiro, então vem por último. O navegador pode repetir algumas checagens com `maxlength` e `required`, mas isso ajuda apenas usuários honestos. Qualquer cliente pode enviar uma requisição sem passar pela página, então o servidor repete todas as verificações.

### A sequência

| Etapa | Recusa | Status |
|---|---|---|
| rota existe | endpoint desconhecido | 404 |
| `Content-Length` presente e numérico | ausente ou não numérico | 411, 400 |
| tamanho do corpo dentro do limite | acima de 4,096 bytes, recusado antes da leitura | 413 |
| corpo chega no prazo | cliente para de enviar | 408 |
| token de acesso, quando configurado | ausente ou incorreto | 401 |
| token bucket por cliente | bucket vazio, com `Retry-After` | 429 |
| content type e objeto JSON | tipo errado ou não é objeto | 415, 400 |
| campos | ausentes, vazios, longos demais, caracteres de controle | 422 |
| cota diária de uso | orçamento do dia esgotado, com `Retry-After` | 503 |
| chamada ao modelo | | 200 |

A cota é debitada após a validação, para que apenas requisições válidas contem no total do dia.

### O formato do erro

Toda recusa tem o mesmo corpo JSON: um `code` que o código cliente e os testes comparam, uma `message` que afirma o fato com seus números, um `hint` com uma ação e um `request_id` que liga o relato de um usuário a um registro de log.

### Dois limites, não um

O token bucket limita cada cliente: uma capacidade para o pico e uma taxa de reposição para o longo prazo. Ele não limita o total. Cem clientes que permanecem abaixo do limite ainda podem gastar todo o orçamento, então a cota de uso conta todas as chamadas ao modelo em um dia e recusa após um número fixo.

### Atrás de um proxy

A chave do bucket é o endereço do cliente. Atrás de um proxy reverso, toda requisição chega do proxy, então todos os clientes compartilham o mesmo bucket. Leia o endereço do cliente a partir do cabeçalho que o seu próprio proxy define e confie nesse cabeçalho apenas quando vier do proxy.

### Registre toda requisição

Um registro por requisição, no bloco `finally`, incluindo as recusadas: a rota, o status, o código de erro, a latência e o tamanho da entrada. O endereço do cliente vira um hash com chave. O texto nunca é armazenado, e a página informa isso.

## Follow-ups

- **Level 2:** Por que a cota de uso vem depois da verificação dos campos? Expected: para que apenas requisições válidas contem contra o total do dia.
- **Level 2:** Por que barrar pelo `Content-Length` antes da leitura do payload? Expected: isso interrompe um upload grande antes de o servidor gastar memória e tempo com ele.
- **Level 3:** Com um balanceador reverso na frente, um usuário intenso faz todo mundo sofrer rate limit. Por quê? Expected: toda requisição chega do endereço do proxy, então todos os clientes compartilham um único bucket. Leia o endereço do cliente no cabeçalho do proxy e confie nele apenas vindo do proxy.
- **Level 3:** O que o servidor faz com um corpo recusado antes de responder 413? Expected: ele lê e descarta até 64 KiB, porque fechar com dados não lidos pode disparar um reset TCP e o cliente perde a resposta.

## Wrong answers

- "Validar o texto primeiro e depois checar o tamanho." Ler o corpo antes da checagem de tamanho gasta justamente o custo que a checagem existe para evitar.
- "Um rate limit basta, pule a cota." Um limite por cliente restringe cada cliente. Cem clientes abaixo do limite ainda gastam todo o orçamento.
- "Retornar 500 com o stack trace para os desenvolvedores lerem." Um usuário comum não consegue agir sobre um stack trace. Um erro precisa de um código, um fato e uma próxima ação.

## Taught in

A [lição de interfaces de demo de modelos](../../../phases/17-infrastructure-and-production/29-model-demo-interfaces/) ordena as verificações por custo e define o formato de erro, o token bucket e a cota de uso.
