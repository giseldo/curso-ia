# Confiabilidade, Cancelamento e Controle de Fluxo no MCP

> Um ID de requisição correlaciona uma mensagem. Ele não torna um efeito colateral seguro, não para um trabalhador e não protege um fluxo de um consumidor lento.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lições 09 e 13
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar o sinal de cancelamento correto para stdio e Streamable HTTP.
- Resolver corridas entre conclusão e cancelamento sem enviar mensagens após o cancelamento.
- Separar o cancelamento de requisição da semântica durável de `tasks/cancel`.
- Construir decisões de retentativa a partir de efeitos colaterais e chaves explícitas de idempotência.
- Limitar filas de progresso preservando respostas finais.
- Recuperar fluxos por meio de reconexão, nova busca (refetch) e backoff com jitter.

## O problema

O caminho feliz esconde os bugs mais caros de sistemas distribuídos.

Um cliente chama uma ferramenta. O servidor inicia o trabalho. O progresso chega. Um proxy armazena o fluxo em buffer. O cliente atinge seu timeout e desconecta. O servidor termina um milissegundo depois. O cliente tenta novamente com um novo id JSON-RPC. A mutação roda duas vezes.

Cada componente se comportou localmente. O sistema falhou globalmente.

O MCP define o comportamento de mensagem e transporte, mas sua aplicação ainda é dona de:

- orçamentos de tempo;
- idempotência de negócio;
- filas limitadas;
- classificação de retentativas;
- estado durável de tarefa;
- política de reconexão e refetch.

Esta lição constrói essas decisões em um simulador determinístico. Não há sleeps, sockets ou falhas aleatórias. Você controla diretamente a ordem dos eventos de cancelamento. Um teste sincronizado de threads força dois clientes de livro-razão (ledger) a competir pela mesma chave de idempotência.

## Cancelamento de Requisição É Específico do Transporte

A intenção é a mesma em todo transporte: o cliente não precisa mais de um resultado em voo. O sinal na transmissão é diferente.

### stdio

stdio usa um único canal bidirecional compartilhado. Um cliente envia uma notificação:

```json
{
  "jsonrpc": "2.0",
  "method": "notifications/cancelled",
  "params": {
    "requestId": 41,
    "reason": "User closed the operation"
  }
}
```

A notificação é fire-and-forget. O servidor não emite nenhuma resposta JSON-RPC para ela.

O servidor deve parar o trabalho, liberar recursos e evitar enviar uma resposta para a requisição cancelada. Ele pode ignorar o cancelamento quando a requisição for desconhecida, já concluída ou não puder ser interrompida com segurança.

Notificações de cancelamento malformadas, desconhecidas e já concluídas são ignoradas. Transformar essas corridas em novos erros criaria mais corridas.

### Streamable HTTP

O Streamable HTTP moderno dá a cada requisição sua própria resposta HTTP ou fluxo de resposta SSE. O cliente cancela fechando o fluxo de resposta daquela requisição.

Não faça POST de `notifications/cancelled` para uma requisição HTTP comum. O fechamento do fluxo é o sinal de cancelamento.

Assim que o servidor observa a desconexão, ele deve parar o trabalho e não deve enviar mais mensagens para aquela requisição.

### Cancelamento enviado pelo servidor é estreito

Um servidor não usa `notifications/cancelled` para cancelar chamadas arbitrárias do cliente. Em stdio, o cancelamento enviado pelo servidor é reservado para encerrar uma requisição `subscriptions/listen`. Mantenha esse caminho separado do cancelamento comum de requisição do cliente.

## Cancelamento É uma Corrida

Ambas as ordens de eventos são válidas.

### Cancelamento vence

```text
request starts
client sends cancellation signal
server marks request cancelled
worker reaches completion
server suppresses the response
```

### Conclusão vence

```text
request starts
worker commits the result
server sends the response
cancellation arrives late
server ignores the late notification
```

O cliente também deve ignorar uma resposta tardia para uma requisição que já abandonou. A latência de rede significa que nenhum dos lados pode provar qual evento o outro lado observou primeiro.

```figure
mcp-reliability-race
```

O `RequestCoordinator` da lição armazena um único estado terminal. `complete()` não retorna resposta após o cancelamento. Um cancelamento tardio não pode alterar um registro concluído.

## Timeouts Precisam de Dois Relógios

Um único temporizador de inatividade não é suficiente.

Use dois limites:

1. **Timeout de inatividade (Idle timeout).** Quanto tempo a requisição pode ficar sem produzir atividade útil.
2. **Timeout máximo.** O orçamento absoluto de tempo de relógio desde o início da requisição.

O progresso pode reiniciar o relógio de inatividade. Ele nunca deve remover o prazo máximo.

```text
start: 0 ms
progress: 400 ms
progress: 800 ms
progress: 1200 ms
idle timeout: 500 ms
maximum timeout: 2000 ms
```

Aos 1500 ms, a requisição ainda está ativa porque o progresso mais recente tem apenas 300 ms. Aos 2000 ms, o prazo máximo a cancela mesmo que outro evento de progresso tenha chegado aos 1999 ms.

Progresso é opcional. Um servidor pode aceitar um token de progresso e não emitir atualizações. Nunca transforme a presença de um token em um timeout infinito.

Valores de progresso MCP devem aumentar. Notificações param após conclusão ou cancelamento. Limite a taxa de progresso para que um trabalhador rápido não inunde o transporte.

## Cancelamento de Requisição Não É `tasks/cancel`

Esses mecanismos resolvem tempos de vida diferentes.

| Mecanismo | Alvo | Sinal | O que sucesso significa |
|---|---|---|---|
| Cancelamento de requisição em stdio | Um RPC em voo | `notifications/cancelled` | Cliente abandonou a requisição; servidor deve parar se prático |
| Cancelamento de requisição em HTTP | Um fluxo de resposta em voo | Fechar o fluxo | Cliente abandonou a requisição; servidor deve parar se prático |
| `tasks/cancel` | Uma Task durável | Requisição MCP comum | Servidor reconheceu a intenção de cancelamento |

Um resultado bem-sucedido de `tasks/cancel` não prova que o trabalhador parou. A tarefa pode permanecer `working` até que um ponto de verificação do trabalhador observe a flag. O trabalho pode ser concluído antes desse ponto de verificação.

Não apague o estado durável da tarefa quando a conexão HTTP fechar. A razão para criar uma Task é que seu ciclo de vida sobrevive a uma requisição e uma conexão.

## Um Novo ID JSON-RPC Não É Idempotência

IDs JSON-RPC correlacionam requisições e respostas. Eles não identificam uma operação de negócio.

Suponha que um cliente envie uma cobrança com id `41`, perca a resposta e tente novamente com id `42`. O servidor vê duas mensagens diferentes. Sem uma chave de aplicação, ele não consegue saber que elas representam um único checkout.

Uma chave de idempotência identifica a intenção de negócio:

```json
{
  "name": "charge_account",
  "arguments": {
    "account": "acct-7",
    "cents": 1200,
    "idempotencyKey": "checkout-7"
  }
}
```

O servidor armazena:

- a chave;
- uma impressão digital (fingerprint) dos argumentos da operação;
- o resultado efetivado.

A mesma chave e os mesmos argumentos retornam o resultado armazenado. A mesma chave com argumentos diferentes é rejeitada. Isso evita que a reutilização acidental da chave modifique uma operação de negócio diferente.

### O limite do livro-razão deve ser atômico e durável

Esta sequência é insegura:

```text
check key
run mutation
store result
```

Dois trabalhadores podem observar uma chave ausente e ambos executarem a mutação. Uma falha após o efeito, mas antes do armazenamento, cria a mesma ambiguidade na retentativa.

A lição usa um livro-razão SQLite apoiado em arquivo. `BEGIN IMMEDIATE` serializa a verificação de chave, o efeito de negócio simulado, o contador de execução e o resultado armazenado em uma única transação. Duas conexões independentes do livro-razão competindo com a mesma chave observam, portanto, um único resultado efetivado e uma única execução. Fechar e reabrir o livro-razão mantém esse registro.

Todo valor de retorno é reconstruído a partir do JSON armazenado. O chamador nunca recebe o objeto mutável mantido pelo livro-razão, portanto alterar um dicionário retornado não pode corromper resultados posteriores de replay.

O efeito de negócio do simulador é o recibo e o contador de execução dentro da mesma transação SQLite. Um pagamento real, implantação ou chamada de API externa não se torna atômico apenas gravando uma tabela local. A produção precisa de uma transação de banco de dados compartilhada durável, um outbox transacional ou um provedor upstream que aplique a mesma chave de idempotência. Um lock de processo sozinho não protege múltiplas réplicas nem sobrevive a um reinício.

### Matriz de retentativas

Classifique retentativas antes de implementá-las.

| Classe | Exemplo | Regra de retentativa |
|---|---|---|
| Segura | Leitura determinística sem efeito colateral | Tentar novamente com um novo id JSON-RPC após entender o limite da falha |
| Condicional | Mutação com uma chave de idempotência durável | Tentar novamente com a mesma chave e argumentos idênticos |
| Insegura | Mutação sem deduplicação de negócio | Não tentar novamente automaticamente; reconciliar primeiro |

Anotações de ferramenta como `readOnlyHint` e `idempotentHint` permanecem dicas não confiáveis. O contrato da aplicação e a implementação do servidor decidem a segurança da retentativa.

## Contrapressão Faz Parte da Corretude

Um produtor SSE pode gerar progresso mais rápido do que um cliente, proxy ou rede consegue consumir. Uma fila ilimitada converte lentidão em esgotamento de memória.

Use uma fila limitada e defina o que pode ser perdido.

O progresso é substituível. Um valor de progresso posterior substitui um anterior para o mesmo token. Uma resposta final JSON-RPC não é substituível.

O buffer da lição aplica esta política:

1. Coalescer progresso adjacente para o mesmo token.
2. Descartar o progresso mais antigo quando a capacidade for atingida.
3. Marcar o fluxo como precisando de nova busca autoritativa.
4. Preservar a resposta final.
5. Recusar um estado em que preservar a resposta final exigiria descartar outra resposta final.

Isso é perda limitada com recuperação explícita. Perda silenciosa não é uma estratégia.

### Buffering de proxy

Um servidor pode transmitir corretamente enquanto um proxy reverso retém eventos em um buffer.

Para uma resposta SSE, envie:

```http
Content-Type: text/event-stream
Cache-Control: no-cache
X-Accel-Buffering: no
```

A especificação Streamable HTTP de 2026 recomenda `X-Accel-Buffering: no` para que proxies compatíveis entreguem eventos imediatamente.

Para fluxos silenciosos de longa duração, emita periodicamente um comentário SSE:

```text
:
```

O cliente ignora linhas de comentário. Intermediários veem tráfego e têm menos probabilidade de fechar uma conexão ociosa.

Keepalive não é progresso. Não reinicie o timeout de inatividade semântico de uma operação apenas porque um comentário de transporte chegou.

## Reconectar Significa Buscar Novamente

O Streamable HTTP moderno não suporta SSE retomável por meio de `Last-Event-ID`.

Após a queda de um fluxo `subscriptions/listen`:

1. Abra uma nova requisição de escuta com um novo id JSON-RPC.
2. Restaure o filtro de assinatura desejado.
3. Busque novamente ferramentas, recursos, prompts ou Tasks afetados a partir de métodos autoritativos.
4. Deduplique o estado da aplicação por identificadores estáveis.
5. Não reproduza uma mutação insegura apenas porque sua resposta foi perdida.

O plano de recuperação de exemplo define explicitamente `sendLastEventId` como falso e lista os recursos para buscar novamente.

### Evite uma debandada de reconexão

Se 10.000 clientes reconectarem exatamente em um segundo, o servidor em recuperação falha novamente.

Use backoff exponencial com jitter e um teto. A lição calcula jitter determinístico a partir do id do cliente e do número da tentativa para que os testes permaneçam reproduzíveis:

```text
attempt 0: up to 250 ms
attempt 1: up to 500 ms
attempt 2: up to 1000 ms
...
cap: 8000 ms
```

A produção pode usar aleatoriedade criptograficamente segura ou de runtime. O invariante é a distribuição, não uma fórmula específica.

## Construa na prática

`code/main.py` constrói cinco pequenos componentes de confiabilidade.

### `RequestCoordinator`

- inicia uma requisição em voo com prazos de inatividade e máximo;
- emite notificações monotônicas de progresso;
- produz o sinal correto de cancelamento stdio ou HTTP;
- ignora notificações de cancelamento inválidas;
- torna explícitas as corridas terminais de cancelamento e conclusão;
- reserva cancelamento enviado pelo servidor para assinaturas stdio.

### `MutationLedger`

- prova que dois IDs JSON-RPC executam duas vezes sem uma chave de negócio;
- usa uma transação SQLite apoiada em arquivo para verificação de chave, efeito simulado, contador de execução e commit de resultado;
- deduplique argumentos correspondentes sob uma chave de idempotência entre conexões independentes do livro-razão;
- rejeita uma chave reutilizada com argumentos diferentes;
- retorna cópias defensivas e preserva registros efetivados após reabertura.

### `DurableTaskService`

- reconhece uma requisição de cancelamento;
- mantém a tarefa `working` até um ponto de verificação do trabalhador;
- demonstra por que o reconhecimento não é status final.

### `BoundedSseBuffer`

- coalesce ou descarta progresso sob pressão;
- registra que uma nova busca autoritativa é necessária;
- nunca descarta a resposta final.

### Auxiliares de recuperação

- retornam cabeçalhos SSE seguros para proxy e comentários keepalive;
- criam um plano de reconexão e refetch;
- espalham retentativas com backoff exponencial determinístico e jitter.

## Use na prática

A partir da raiz do repositório:

```bash
cd phases/13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

A demonstração executa ambos os lados da corrida central, executa uma mutação deduplicada transacionalmente em um livro-razão temporário apoiado em arquivo, sobrecarrega um buffer de progresso limitado e mostra uma Task durável movendo-se de cancelamento reconhecido para cancelamento observado pelo trabalhador.

## Laboratório Interativo

Execute quatro ordenações de eventos sem adicionar sleeps.

1. Inicie a requisição `A`, cancele-a e depois chame `complete()`.
2. Inicie a requisição `B`, conclua-a e depois entregue o cancelamento.
3. Inicie a requisição `C`, emita progresso antes de cada prazo de inatividade e depois cruze o prazo máximo.
4. Inicie a requisição `D` sobre Streamable HTTP e feche seu fluxo de resposta.

Registre para cada cenário:

- o estado terminal da requisição;
- se existe uma resposta final;
- o sinal de cancelamento colocado na transmissão;
- qual evento o cliente deve ignorar.

Em seguida, mude `D` para stdio. A operação é idêntica, mas o sinal de cancelamento deve mudar.

## Laboratório Prático

Adicione uma mutação `reserve_inventory` ao `MutationLedger`.

Requisitos:

1. A chave vincula SKU, quantidade, tenant e nome da operação.
2. Uma retentativa com a mesma chave e mesmos argumentos retorna a primeira reserva.
3. Uma retentativa com quantidade alterada falha sem outra reserva.
4. Uma execução que efetivou mas perdeu sua resposta pode ser reconciliada pela chave.
5. O resultado não registra nenhum segredo nem dado de pagamento.
6. A retentativa automática é desabilitada quando o cliente não forneceu uma chave.
7. Adicione uma queda simulada de assinatura e busque novamente o registro de inventário antes de decidir o que fazer a seguir.
8. Inicie duas conexões do livro-razão em uma barreira e envie a mesma chave concorrentemente. Afirme que uma reserva foi efetivada.
9. Altere o primeiro objeto de reserva retornado. Reproduza a chave e prove que o resultado armazenado não mudou.
10. Feche e reabra o arquivo do livro-razão, depois reconcilie a reserva pela chave.

Mantenha o laboratório honesto: se o inventário vive em outro serviço, explique se esse serviço aceita a mesma chave de idempotência ou se um outbox transacional faz a ponte entre o commit local e o efeito remoto.

## Artefato Entregue

`outputs/skill-mcp-reliability-reviewer.md` é uma skill plana de revisão de confiabilidade. Forneça a ela uma operação MCP, transporte, política de timeout, comportamento de retentativa, política de fila e plano de recuperação. Ela retorna uma tabela de corridas, classificação de retentativa, limite de idempotência, verificações de controle de fluxo e fixtures de falha.

## Verifique na prática

A lição está concluída quando estas afirmações forem verdadeiras:

- O cancelamento stdio envia `notifications/cancelled` e não recebe resposta.
- O cancelamento Streamable HTTP fecha o fluxo da requisição e não envia POST de cancelamento.
- Cancelamento antes da conclusão suprime a resposta final.
- Conclusão antes do cancelamento preserva a resposta e ignora o cancelamento tardio.
- O progresso pode reiniciar o timeout de inatividade, mas nunca o timeout máximo.
- Um novo id JSON-RPC sozinho executa a mutação novamente.
- Uma chave de idempotência e argumentos idênticos executam uma vez sob uma corrida concorrente de duas conexões.
- Um registro efetivado sobrevive à reabertura e o replay retorna uma cópia defensiva.
- Alterar um resultado retornado não pode alterar o resultado armazenado.
- O buffer limitado permanece dentro da capacidade e preserva a resposta final.
- A reconexão usa uma nova requisição, não envia `Last-Event-ID` e busca novamente o estado afetado.
- O reconhecimento de `tasks/cancel` deixa a tarefa não terminal até que o trabalhador o observe.

## Modos de Falha em Produção

| Falha | Sintoma observável | Resposta correta |
|---|---|---|
| Cliente HTTP faz POST de notificação de cancelamento | Servidor e cliente discordam sobre o tempo de vida da requisição | Fechar o fluxo de resposta SSE da requisição |
| Servidor responde após cancelamento aceito | Cliente recebe um resultado tardio inutilizável | Parar o trabalho e suprimir mensagens adicionais quando o cancelamento vencer |
| Progresso reinicia todo prazo | Trabalho travado sobrevive para sempre | Manter um timeout máximo absoluto separado |
| Novo id RPC tratado como deduplicação | Cobrança, implantação ou exclusão roda duas vezes | Adicionar uma chave de idempotência de aplicação durável |
| Verificação de chave e efeito são separados | Trabalhadores concorrentes observam ambos uma chave ausente | Efetivar reivindicação de chave, registro de efeito e resultado atomicamente |
| Livro-razão em memória usado entre réplicas | Reinício ou outro trabalhador esquece commits anteriores | Usar armazenamento durável compartilhado ou idempotência upstream |
| Resultado mutável armazenado retornado diretamente | Mutação do chamador corrompe replays posteriores | Serializar resultados efetivados e retornar cópias defensivas |
| Chave reutilizada com argumentos alterados | Uma chave cria alias para duas intenções de negócio | Armazenar e comparar uma impressão digital de argumentos |
| Fila de progresso ilimitada | Memória sobe com um consumidor lento | Coalescer e descartar progresso substituível dentro de um limite |
| Resposta final descartada sob pressão | Cliente não consegue saber o resultado da requisição | Reservar capacidade ou despejar progresso, nunca a resposta final |
| Proxy faz buffer do SSE | Progresso chega em rajadas ou após timeout | Desabilitar buffering e configurar timeouts compatíveis no proxy |
| `Last-Event-ID` assumido | Cliente retoma de estado que o servidor não suporta | Reconectar com uma nova requisição e buscar novamente |
| Todos os clientes reconectam imediatamente | Recuperação cria outra indisponibilidade | Usar backoff exponencial limitado com jitter |
| Ack de Task tratado como cancelamento final | Trabalhador continua rodando depois que a UI diz parado | Fazer polling da Task até um status terminal |

## Conexão com o Capstone

O capstone do ecossistema de ferramentas deve tratar confiabilidade como evidência executável, não um parágrafo em um diagrama de arquitetura.

Exija estes artefatos:

- uma transcrição de corrida de cancelamento para cada transporte;
- uma tabela de retentativa para toda mutação exposta;
- um registro de chave de idempotência e fixture de incompatibilidade;
- uma transcrição concorrente da mesma chave, uma verificação de reabertura e uma verificação de alias de mutação;
- um resultado de sobrecarga de buffer limitado;
- cabeçalhos SSE de proxy reverso e política de inatividade;
- um plano de reconexão que nomeie métodos autoritativos de refetch;
- um trace de cancelamento durável de Task quando o capstone usar Tasks.

Uma requisição verde em um processo local prova apenas o caminho feliz. O capstone está pronto para produção quando respostas perdidas, cancelamento tardio, consumidores lentos e debandadas de reconexão têm resultados determinísticos.

## Termos-chave

| Termo | Significado |
|---|---|
| Cancelamento de requisição | Abandono de uma requisição MCP em voo |
| Corrida de cancelamento | Competição entre eventos terminais de conclusão e cancelamento |
| Timeout de inatividade | Limite desde a última atividade útil da requisição |
| Timeout máximo | Limite absoluto desde o início da requisição, não afetado pelo progresso |
| Chave de idempotência | Identificador de aplicação que deduplica uma intenção de negócio |
| Livro-razão atômico | Limite durável que efetiva a reivindicação da chave, o registro do efeito e o resultado como uma unidade |
| Contrapressão (Backpressure) | Controle aplicado quando produtores superam consumidores |
| Coalescência de progresso | Substituição de progresso mais antigo por um valor autoritativo mais novo |
| Refetch | Leitura do estado atual novamente após uma lacuna no fluxo |
| Jitter | Variação deliberada que espalha retentativas ao longo do tempo |

## Leitura complementar

- [MCP Cancellation](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/cancellation)
- [MCP Progress](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/progress)
- [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [MCP Tasks Extension](https://tasks.extensions.modelcontextprotocol.io/specification/draft/tasks)
