---
id: cancel-signal-per-transport
title: Três cancelamentos que parecem um só
card: protocols
kind: concept
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [ml-depth, coding]
tags: [mcp, cancellation, stdio, streamable-http, tasks]
minutes: 8
lessons: [phases/13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control]
manuals: []
practice: []
cheatsheet: [mcp-client-transports, mcp-tasks-elicitation-apps]
related: [protocols/retry-is-not-idempotency]
updated: 2026-11-03
---

Uma biblioteca cliente expõe um único método `cancel(request)` que se comporta igual em stdio e em Streamable HTTP: ele grava ou envia via POST uma notificação `notifications/cancelled` para o id da requisição. Sobre HTTP, servidores continuam rodando o trabalho e às vezes enviam resposta depois do cancelamento. Um segundo método, `cancelTask`, retorna sucesso, a UI mostra "parado" e o worker continua rodando. O que está errado com os dois métodos?

## Short answer

O cancelamento é específico do transporte, e uma tarefa durável é uma terceira coisa. Em stdio o cliente envia `notifications/cancelled` com o id da requisição e não recebe resposta. Em Streamable HTTP o sinal é fechar o stream de resposta daquela requisição, e uma notificação de cancelamento via POST é o sinal errado. `tasks/cancel` reconhece a intenção para uma tarefa durável que pode continuar `working` até um checkpoint do worker observar a flag, então a UI precisa fazer polling até um status terminal.

## Full answer

### Três mecanismos

| Mecanismo | Alvo | Sinal | O que sucesso significa |
|---|---|---|---|
| cancelamento de requisição em stdio | um RPC em voo | `notifications/cancelled` | o cliente abandonou a requisição; o servidor deve parar se for prático |
| cancelamento de requisição em HTTP | um stream de resposta em voo | fechar o stream | o mesmo |
| `tasks/cancel` | uma Task durável | uma requisição MCP comum | o servidor acusou recebimento da intenção |

A intenção é a mesma nos dois transportes: o cliente não precisa mais do resultado. O sinal na rede difere porque stdio compartilha um canal para tudo, enquanto cada requisição HTTP possui seu próprio stream de resposta ou SSE.

### Cancelamento é uma corrida

Ambas as ordens são válidas. Se o cancelamento chega primeiro, o servidor marca a requisição como cancelada e suprime a resposta quando o worker termina. Se o worker faz commit primeiro, o servidor envia a resposta e ignora a notificação tardia, e o cliente ignora uma resposta tardia para uma requisição que abandonou. Nenhum lado consegue provar qual evento o outro viu primeiro. Cancelamentos malformados, desconhecidos ou já concluídos são ignorados, porque transformar essas corridas em erros criaria mais corridas.

### O que um servidor pode enviar

Um servidor não usa `notifications/cancelled` para cancelar chamadas arbitrárias do cliente. Em stdio, o cancelamento enviado pelo servidor é reservado para encerrar uma requisição `subscriptions/listen`. Notificações de progresso precisam ser crescentes e parar após conclusão ou cancelamento.

### Por que a tarefa sobrevive à conexão

O motivo para criar uma Task é que seu ciclo de vida sobrevive a uma requisição e a uma conexão. Não apague o estado da tarefa quando a conexão HTTP fechar, e não trate um resultado de `tasks/cancel` como prova de que o worker parou. Faça polling na Task até um status terminal.

### Dois timeouts, não um

Um cancelamento muitas vezes vem de um timeout. Use um timeout de ociosidade que o progresso pode zerar e um timeout máximo desde o início da requisição que nada zera. Um comentário de keepalive no stream não é progresso.

## Follow-ups

- **Level 2:** O servidor recebe cancelamento de uma chamada já finalizada. Ele retorna erro? Expected: não, ele ignora a notificação; uma notificação não recebe resposta em nenhum caso.
- **Level 3:** O worker faz commit de uma mutação logo antes de o cancelamento chegar ao servidor. O que cada lado faz? Expected: o servidor já enviou a resposta e ignora a notificação tardia; o cliente ignora a resposta tardia, e o contrato de idempotência decide se uma nova tentativa é segura.
- **Level 3:** Quando o próprio servidor pode enviar `notifications/cancelled`? Expected: apenas em stdio, para encerrar uma requisição `subscriptions/listen`; nunca para chamadas comuns do cliente.
- **Level 4:** Um stream `subscriptions/listen` cai no meio da tarefa. A Task por trás dele muda de estado? Expected: não; o cliente abre uma nova requisição listen com um novo id e busca a Task de novo, e o estado durável fica intacto apesar do stream caído.

## Wrong answers

- "Envie `notifications/cancelled` via POST sobre HTTP também, por simetria." Cada requisição HTTP possui seu próprio stream de resposta, e fechá-lo é o sinal que corresponde ao tempo de vida da requisição.
- "Um `tasks/cancel` bem-sucedido significa que o worker parou." Ele acusa o pedido. A tarefa pode continuar `working` até um checkpoint, e o trabalho pode terminar antes.
- "Retorne um erro ao cancelar um id de requisição desconhecido." Cancelamentos desconhecidos, malformados e já concluídos são ignorados por design.

## Taught in

A [lição de confiabilidade](../../../phases/13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/) traz os três mecanismos e ambas as ordens da corrida.
