# Interfaces de demo de modelo — De uma função a um app compartilhável

> Uma demo de modelo tem um contrato: uma entrada, uma chamada de modelo e uma saída. Coloque um limite em cada parte antes de compartilhar o link.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 11 · 13 (Construindo uma aplicação LLM em produção), Fase 17 · 08 (Métricas de inferência), Fase 17 · 19 (AI Gateways)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Escrever o contrato de entrada, chamada de modelo e saída de uma demo, com um limite em cada parte.
- Construir um app HTTP com biblioteca padrão contendo uma página HTML, um endpoint JSON e um endpoint Server-Sent Events.
- Validar a entrada por ordem de custo e retornar erros JSON que digam ao usuário a próxima ação.
- Proteger uma demo pública com um token bucket por cliente, um teto de uso diário e um token de acesso opcional.
- Escrever logs de requisição que não guardem nenhum texto de entrada e nenhum endereço do cliente.
- Comparar a demo em biblioteca padrão com duas versões de framework e nomear os sinais de que uma demo precisa virar um produto.

## O problema

Seu modelo funciona em um notebook. Agora um revisor quer testar dez entradas, e um cliente quer ver um resultado no celular. Nenhum dos dois vai abrir seu notebook.

Uma célula de notebook não tem limites de entrada nem exibição de progresso. Seus erros são stack traces que só você consegue ler. Ela também roda com suas credenciais e seu orçamento. Se você colocar a célula atrás de uma URL pública sem alterações, pode esperar falhas como estas:

- Um usuário cola um documento de 40.000 caracteres. A chamada do modelo roda por um minuto e depois falha com um stack trace.
- Um script envia 500 requisições em um minuto. Cada requisição é uma chamada paga ao modelo.
- A página não mostra nada por oito segundos, então o usuário clica no botão mais quatro vezes.
- O log do servidor guarda toda entrada, incluindo a entrada com o número da conta de um cliente.

Uma interface de demo previne essas falhas com uma pequena quantidade de código. Esta lição constrói uma com a biblioteca padrão do Python, para que você veja cada parte. Depois, constrói a mesma demo com dois frameworks populares e compara o que cada um faz por padrão.

## O conceito

### Uma demo é um contrato

Toda demo tem três partes. A entrada é o que o usuário pode enviar. A chamada de modelo transforma a entrada em uma saída. A saída é o que o usuário vê, e isso inclui erros.

Escreva o contrato antes de escrever a página:

| Parte | Pergunta a responder | Resposta nesta lição |
|-------|----------------------|----------------------|
| Entrada | Qual tipo, qual tamanho, quais caracteres? | Uma string de 1 a 500 caracteres, sem caracteres de controle |
| Chamada de modelo | Quanto tempo leva uma chamada e quanto custa? | Um modelo simples de palavras-chave que roda em menos de um milissegundo sem custo |
| Saída | O que o usuário vê no sucesso e na falha? | Um rótulo, uma pontuação e uma resposta, ou um erro JSON com uma dica |

Um notebook não tem limite em nenhuma das três partes. Uma demo define um limite em cada parte, e o servidor aplica os limites a todo cliente.

```mermaid
flowchart LR
  Page["Formulário HTML"] --> Size["Checagem de tamanho do corpo"]
  Size --> Token["Checagem de token de acesso"]
  Token --> Bucket["Token bucket por cliente"]
  Bucket --> Valid["Validação de entrada"]
  Valid --> Cap["Teto de uso diário"]
  Cap --> Model["Chamada de modelo"]
  Model --> Reply["Resposta JSON ou eventos de token"]
  Size -.->|413| Err["Erro JSON com uma dica"]
  Token -.->|401| Err
  Bucket -.->|429| Err
  Valid -.->|422| Err
  Cap -.->|503| Err
```

As checagens rodam em ordem de custo. Uma requisição ruim para na primeira checagem em que falha, então custa quase nada ao servidor. A chamada de modelo vem por último, porque é o único passo que custa dinheiro.

### Valide antes de o modelo rodar

O navegador pode checar a entrada antes de enviar qualquer coisa. Os atributos `maxlength` e `required` em um `<textarea>` dão feedback ao usuário sem chamada de rede. Essas checagens ajudam apenas usuários honestos. Qualquer cliente pode enviar uma requisição sem a página, então o servidor repete cada checagem.

Coloque as checagens do servidor em ordem de custo:

1. Leia o cabeçalho `Content-Length`. Recuse um corpo acima do limite antes de lê-lo.
2. Faça o parse do corpo JSON. Recuse um corpo que não seja um objeto JSON.
3. Cheque os campos. Recuse texto vazio, texto acima do limite e caracteres de controle.
4. Gaste uma chamada de modelo apenas em uma requisição que passou por todas as checagens.

| Checagem que falhou | Status HTTP | Código de erro |
|---------------------|-------------|----------------|
| Sem cabeçalho `Content-Length` | 411 Length Required | `length_required` |
| `Content-Length` não é um número | 400 Bad Request | `bad_length` |
| Corpo acima de 4.096 bytes | 413 Content Too Large | `body_too_large` |
| Corpo para antes de chegarem `Content-Length` bytes | 408 Request Timeout | `request_timeout` |
| Content-Type não é JSON | 415 Unsupported Media Type | `unsupported_media_type` |
| Corpo não é um objeto JSON | 400 Bad Request | `bad_json` |
| Texto ausente, vazio, longo demais ou com caracteres de controle | 422 Unprocessable Content | `missing_text`, `empty_text`, `text_too_long`, `control_characters` |

A RFC 9110 define esses códigos de status e seus nomes.

Exemplos fazem parte do design de entrada. Um exemplo mostra ao usuário como é uma boa entrada. Ele também dá a um revisor um teste com um clique. Escolha um exemplo para cada classe de saída. Esta demo tem um exemplo positivo, um negativo e um neutro.

### Mostre que o modelo está trabalhando

Uma chamada de modelo pode levar vários segundos. Sem feedback, o usuário não consegue distinguir um modelo lento de uma página quebrada. Um usuário que não vê mudança pode clicar de novo, e então o servidor recebe uma segunda requisição paga.

A página nesta lição dá quatro tipos de feedback:

- Desabilita o botão de envio enquanto uma requisição roda.
- Mostra o tempo decorrido e o atualiza a cada 100 milissegundos.
- Mostra o tempo até o primeiro token quando o primeiro token chega.
- Mostra o tempo total quando a requisição termina.

Quando você estudou [métricas de inferência](../../08-inference-metrics-goodput/), o tempo até o primeiro token (TTFT) era uma métrica do servidor. A página da demo mostra o mesmo número ao usuário, medido no navegador.

### Envie a saída como um stream

Um modelo de linguagem produz sua resposta um token por vez. Se o servidor esperar pelo último token, o usuário espera pela geração completa. Se o servidor enviar cada token quando estiver pronto, o usuário começa a ler após o primeiro token.

Server-Sent Events (SSE) é o formato padrão para isso. A resposta tem o content-type `text/event-stream`. Cada evento é um grupo de linhas `event:` e `data:`, e uma linha em branco encerra o evento. O padrão HTML da WHATWG define o formato.

```text
event: token
data: {"index":0,"text":"Label:"}

event: token
data: {"index":1,"text":" positive."}

event: done
data: {"label":"positive","score":1.0,"tokens":11}
```

O navegador tem uma interface `EventSource` para SSE, mas ela só envia requisições GET. Uma requisição GET coloca a entrada na URL, e servidores web e proxies gravam URLs em seus logs de acesso. Esta demo envia uma requisição POST com um corpo JSON em vez disso. A página lê a resposta com `fetch()` e `response.body.getReader()`, e faz o parse do formato de evento por conta própria.

Um stream tem um problema que uma resposta JSON única não tem. O servidor envia status 200 antes do primeiro token. Se o modelo falhar depois disso, o servidor não pode mudar o status. Então o servidor envia um evento `error` no stream, e a página exibe esse evento como um erro.

Quando você construiu a [aplicação LLM em produção](../../../11-llm-engineering/13-production-app/), um framework enviou os tokens via SSE para você. Esta lição escreve o mesmo protocolo manualmente, para que você veja cada linha que o servidor envia.

### Escreva erros sobre os quais o usuário possa agir

Uma mensagem de erro tem dois papéis. Ela diz ao usuário o que aconteceu e diz ao usuário o que fazer em seguida. Um stack trace não cumpre nenhum dos dois papéis para um estranho.

Todo erro nesta demo tem o mesmo formato JSON:

```json
{
  "error": {
    "code": "text_too_long",
    "message": "The text has 812 characters. The limit is 500.",
    "hint": "Shorten the text to 500 characters or fewer.",
    "request_id": "a8f3c2b435e3"
  }
}
```

- `code` é um nome estável. Código cliente e testes comparam contra ele.
- `message` declara o fato, com os números de que o usuário precisa.
- `hint` dá ao usuário uma ação.
- `request_id` conecta um relato de usuário a um registro de log.

A RFC 9457 define um formato padrão de erro para APIs HTTP, chamado *problem details*. Esta demo usa um formato menor para o mesmo propósito. Use a RFC 9457 quando outras equipes chamarem sua API.

### Compartilhe uma demo pública com segurança

Um link público muda quem pode enviar requisições. Planeje um controle para cada risco:

| Risco | Controle nesta demo | Controle para um público maior |
|-------|---------------------|--------------------------------|
| Um cliente envia requisições demais | Um token bucket por cliente, com 429 e `Retry-After` | Limites por usuário após login |
| Estranhos encontram o link | Um token de acesso opcional no cabeçalho `Authorization` | Single sign-on com um provedor de identidade |
| O custo total cresce sem limite | Um teto de uso diário, com 503 e `Retry-After` | Limites de gasto e alertas no provedor de modelo |
| Entrada muito grande ou incomum | Limite de tamanho do corpo, limite de comprimento do texto, checagem de caracteres de controle | Moderação de conteúdo na entrada e na saída |
| Logs guardam entrada privada | Registros com o comprimento da entrada e um hash com chave do cliente | Período de retenção e controle de acesso nos logs |

Um token bucket usa dois números. A capacidade é a maior rajada que um cliente pode enviar. A taxa de recarga (*refill rate*) é a taxa de requisições no longo prazo. Cada requisição consome um token, e o balde recarrega continuamente até sua capacidade:

```text
tokens = min(capacity, tokens + refill_rate * seconds_since_last_request)
accept the request if tokens >= 1, then subtract 1
```

Quando o balde está vazio, o servidor responde `429 Too Many Requests`. A RFC 6585 define o status 429 e permite que o servidor adicione um cabeçalho `Retry-After`. Esta demo sempre adiciona o cabeçalho, com o número de segundos até o próximo token. A página lê o cabeçalho e desabilita o botão por esse tempo.

A demo usa o endereço IP do cliente como chave do balde. Atrás de um proxy reverso, toda requisição vem do endereço do proxy, então todos os usuários compartilham um único balde. Nesse caso, leia o endereço do cliente de um cabeçalho que seu próprio proxy define. Não confie nesse cabeçalho vindo de nenhuma outra fonte, porque um cliente pode colocar qualquer valor nele.

Quando você estudou [AI gateways](../../19-ai-gateways/), o gateway aplicava limites de taxa por tenant. Uma demo precisa do mesmo controle em escala menor. Um limite de taxa controla cada cliente, mas não controla o total. Cem clientes que permanecem abaixo do limite ainda podem consumir o orçamento inteiro. Um teto de uso conta todas as chamadas de modelo em um dia e recusa chamadas após um número fixo.

Logs precisam do mesmo cuidado que a entrada. O handler padrão `http.server` escreve o endereço IP do cliente e a linha de requisição no erro padrão (*stderr*). Se a entrada estiver na URL, a entrada vai para o log. Esta demo substitui essa linha de log. Cada requisição escreve um registro com a rota, o status, o código de erro, a latência e o comprimento da entrada. O endereço do cliente vira um hash com chave (*keyed hash*), para que você possa contar requisições por cliente sem armazenar o endereço.

Diga aos usuários o que você guarda. A página da demo informa que o servidor guarda o comprimento do texto e nunca o texto em si.

### Quando uma demo vira um produto

Uma demo atende pessoas conhecidas em sessões curtas a partir de um único processo. Estes sinais indicam que a demo agora é um produto:

- Pessoas de fora da sua equipe a usam toda semana.
- Alguém pede uma meta de disponibilidade (*uptime*) ou relata uma queda.
- Usuários pedem para fazer login, salvar resultados ou ver seu histórico.
- O custo semanal de modelo é uma linha no orçamento.
- A entrada inclui dados cobertos por um contrato ou por uma lei.

| Propriedade | Demo | Produto |
|-------------|------|---------|
| Usuários | Pessoas conhecidas, sessões curtas | Pessoas desconhecidas, uso diário |
| Estado | Nenhum | Contas, histórico, resultados salvos |
| Disponibilidade | Melhor esforço, um processo | Meta escrita, réplicas, um responsável de plantão |
| Controle de custo | Um teto de uso diário | Cotas por usuário e faturamento |
| Observabilidade | Um registro de log por requisição | Traces, métricas e alertas |

Quando você vir esses sinais, mova a demo para a stack de produção da lição de aplicação LLM em produção. Essa stack adiciona autenticação real, modelos de fallback, tracing e rastreamento de custo por usuário.

```figure
demo-token-bucket
```

## Construa na prática

O código está em um arquivo, `code/main.py`, sem dependências fora da biblioteca padrão. Execute o autoteste primeiro:

```bash
python3 code/main.py
npx tsx code/main.ts
```

O autoteste verifica o validador, o token bucket, o formato de stream e uma viagem de ida e volta HTTP real. Ele inicia o servidor em uma porta livre, envia três requisições, para o servidor e sai. Inicie o servidor para um navegador apenas quando precisar:

```bash
python3 code/main.py --serve
npx tsx code/main.ts --serve
```

Abra `http://127.0.0.1:8000` em um navegador. Pressione Ctrl+C para parar o servidor.

### Passo 1: A chamada de modelo

O modelo é um contador simples de palavras-chave. Ele rotula o texto como positivo, negativo ou neutro. Também produz uma resposta curta, um token por vez.

```python
def classify(text):
    words = WORD_RE.findall(text.lower())
    positive = sum(1 for word in words if word in POSITIVE)
    negative = sum(1 for word in words if word in NEGATIVE)
    score = (positive - negative) / max(1, positive + negative)
    if score > 0:
        label = "positive"
    elif score < 0:
        label = "negative"
    else:
        label = "neutral"
    return {"label": label, "score": round(score, 3), "positive_cues": positive,
            "negative_cues": negative, "words": len(words)}


def generate(text):
    result = classify(text)
    reply = (
        f"Label: {result['label']}. Positive cues: {result['positive_cues']}. "
        f"Negative cues: {result['negative_cues']}. Words read: {result['words']}."
    )
    parts = reply.split(" ")
    yield parts[0]
    for part in parts[1:]:
        yield " " + part
```

Um modelo real substitui `generate` e nada mais. Coloque uma chamada de API ou um modelo local dentro dela. Mantenha a assinatura: uma string entra e tokens saem. O validador, os limites e a página permanecem iguais.

### Passo 2: Validação e respostas de erro

Uma classe de exceção carrega todo erro. Ela guarda o status HTTP, um código estável, uma mensagem, uma dica e cabeçalhos de resposta opcionais.

```python
class DemoError(Exception):
    def __init__(self, status, code, message, hint, headers=None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.hint = hint
        self.headers = dict(headers or {})


def validate_text(payload, max_chars=MAX_CHARS):
    if "text" not in payload:
        raise DemoError(422, "missing_text", 'The field "text" is missing.', 'Add a "text" field with your input.')
    text = payload["text"]
    if not isinstance(text, str):
        raise DemoError(422, "text_not_string", 'The field "text" is not a string.', "Send the input as a string.")
    text = text.strip()
    if not text:
        raise DemoError(422, "empty_text", "The text is empty.", "Type a sentence or pick an example.")
    if len(text) > max_chars:
        raise DemoError(422, "text_too_long", f"The text has {len(text)} characters. The limit is {max_chars}.",
                        f"Shorten the text to {max_chars} characters or fewer.")
    if CONTROL_RE.search(text):
        raise DemoError(422, "control_characters", "The text contains control characters.",
                        "Remove the hidden characters, then send the text again.")
    return text
```

O validador remove espaços em branco iniciais e finais primeiro. Um texto só de espaços falha então como vazio, e a dica diz ao usuário o que digitar. `check_body_size` e `parse_json_body` usam o mesmo padrão para os casos 411, 413, 415 e 400. `error_body` transforma qualquer `DemoError` no formato JSON da seção de conceito.

### Passo 3: O token bucket

```python
class TokenBucket:
    def __init__(self, capacity, refill_per_second, now):
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        if refill_per_second <= 0:
            raise ValueError("refill_per_second must be positive")
        self.capacity = float(capacity)
        self.refill_per_second = float(refill_per_second)
        self.tokens = float(capacity)
        self.updated = now

    def take(self, now, cost=1.0):
        elapsed = max(0.0, now - self.updated)
        self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_per_second)
        self.updated = now
        if self.tokens >= cost:
            self.tokens -= cost
            return 0.0
        return (cost - self.tokens) / self.refill_per_second
```

`take` retorna 0.0 quando aceita a requisição. Caso contrário, retorna os segundos até que o balde tenha tokens suficientes. O servidor arredonda esse valor para cima e o envia em `Retry-After`.

`RateLimiter` mantém um balde por cliente em um `OrderedDict`. Um lock protege o dicionário, porque `ThreadingHTTPServer` lida com cada requisição em sua própria thread. Quando o dicionário tem mais que `max_clients` entradas, o limitador remove o cliente com a requisição mais antiga. Um cliente removido recebe um balde cheio na próxima requisição. Defina `max_clients` acima do número de clientes ativos que você espera.

O limitador recebe um argumento `clock`. Os testes passam um `FakeClock`, para que um teste possa avançar o tempo em dez segundos sem espera. `UsageCap` usa o mesmo padrão de relógio para o total diário. Ele conta chamadas em janelas fixas de 86.400 segundos e retorna os segundos até a próxima janela quando a contagem está cheia.

### Passo 4: O stream

```python
def sse_event(event, data):
    payload = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    return f"event: {event}\ndata: {payload}\n\n".encode("utf-8")


def stream_events(text, generate_fn=generate, delay=0.0, sleep=time.sleep):
    count = 0
    try:
        for token in generate_fn(text):
            yield sse_event("token", {"index": count, "text": token})
            count += 1
            if delay:
                sleep(delay)
    except Exception:
        yield sse_event("error", MODEL_ERROR)
        return
    result = classify(text)
    yield sse_event("done", {"label": result["label"], "score": result["score"], "tokens": count})
```

`json.dumps` escreve uma quebra de linha dentro de uma string como os dois caracteres `\n`. Cada evento, portanto, tem uma linha de dados sem quebra de linha bruta nela. Uma quebra de linha bruta nos dados quebraria o formato do evento.

O gerador captura uma falha do modelo e envia um evento `error`, porque o servidor já enviou a linha de status. Os argumentos `delay` e `sleep` desaceleram o stream para um navegador e mantêm os testes rápidos.

### Passo 5: O handler de requisições

`DemoHandler` estende `BaseHTTPRequestHandler`. O handler POST executa as checagens na ordem da seção de conceito:

```python
def do_POST(self):
    app = self.server.app
    request_id = uuid.uuid4().hex[:12]
    client_id = self.client_address[0]
    started = time.perf_counter()
    route = self.path if self.path in self.routes else "other"
    status, code, chars = 200, None, 0
    try:
        declared = self.headers.get("Content-Length")
        try:
            if route == "other":
                raise DemoError(404, "not_found", "This endpoint does not exist.",
                                "Send requests to /api/predict or /api/stream.")
            size = check_body_size(declared, app.config.max_body_bytes)
        except DemoError:
            self.drain(int(declared) if declared and declared.isdigit() else 0)
            raise
        try:
            body = self.rfile.read(size)
        except TimeoutError:
            self.close_connection = True
            raise DemoError(408, "request_timeout", "The request body did not arrive in time.",
                            "Send the request again with the full body.") from None
        app.admit(client_id, self.headers.get("Authorization"))
        text = app.read_text(self.headers.get("Content-Type"), body)
        chars = len(text)
        app.charge()
        if route == "/api/predict":
            self.send_json(200, predict(text), request_id)
        else:
            code = self.send_stream(text, request_id)
    except DemoError as err:
        status, code = err.status, err.code
        self.send_error_json(err, request_id)
    except TimeoutError:
        status, code = 408, "request_timeout"
        self.close_connection = True
    except Exception:
        status, code = 500, "internal_error"
        self.send_error_json(DemoError(500, "internal_error", "The server failed on this request.",
                                       "Try again. Quote the request id if you report the problem."), request_id)
    finally:
        latency_ms = (time.perf_counter() - started) * 1000
        app.log.record(request_id, route, client_id, status, chars, latency_ms, code)
```

`admit` checa o token de acesso e o token bucket. `charge` checa o teto diário. Ele roda por último, então apenas requisições válidas contam contra o teto. Toda requisição escreve um registro de log no bloco `finally`, e isso inclui requisições rejeitadas. O registro guarda `route`, nunca o caminho bruto, porque um caminho pode carregar uma query string com texto do usuário.

Quatro detalhes evitam falhas fáceis de deixar passar:

- `timeout = 10` na classe do handler fecha uma conexão quando o cliente para de enviar. Sem isso, um cliente que declara 100 bytes e envia 10 segura uma thread do servidor para sempre. O handler envia um erro JSON 408 com o `request_id` e fecha a conexão. Um timeout após o início do stream apenas fecha a conexão, porque a linha de status já foi enviada.
- `log_message` retorna sem saída. Isso remove a linha de log padrão com o endereço do cliente e a linha de requisição.
- `drain` lê e descarta até 64 KiB de um corpo recusado. A RFC 1122 diz que o TCP envia um reset quando um host fecha uma conexão com dados não lidos. O cliente pode então perder a resposta 413.
- `send_stream` captura `BrokenPipeError` e fecha o gerador. Quando o usuário fecha a aba, o modelo para e a requisição não custa mais nada.

`BaseHTTPRequestHandler` usa HTTP/1.0 por padrão. O fim de um corpo em stream é então o momento em que o servidor fecha a conexão. Um servidor que usa HTTP/1.1 envia o corpo com *chunked transfer coding* para o mesmo propósito.

### Passo 6: A página

`render_page` retorna um documento HTML com um estilo inline e um script inline. A página não carrega nenhum script, fonte ou imagem externa. O script lê o stream assim:

```javascript
const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";
while (true) {
  const chunk = await reader.read();
  if (chunk.done) { break; }
  buffer += decoder.decode(chunk.value, { stream: true });
  let cut = buffer.indexOf("\n\n");
  while (cut >= 0) {
    const frame = parseFrame(buffer.slice(0, cut));
    buffer = buffer.slice(cut + 2);
    cut = buffer.indexOf("\n\n");
    if (frame.event === "token") { output.textContent += frame.data.text; }
  }
}
```

Um chunk de rede pode terminar no meio de um evento. O leitor mantém a parte incompleta em `buffer` até a linha em branco chegar.

A página escreve a saída do modelo com `textContent` e nunca com `innerHTML`. A saída do modelo é texto não confiável. Suponha que a página insira uma resposta como HTML e a resposta contenha um elemento com um atributo `onerror`. Esse atributo pode então executar código no navegador do usuário.

O servidor também envia um cabeçalho `Content-Security-Policy` com `default-src 'none'`. A política permite um script inline e um estilo inline, identificados por seus hashes SHA-256. O navegador recusa qualquer outro script, incluindo um script que um atacante injete na página.

```python
def csp_hash(source):
    digest = hashlib.sha256(source.encode("utf-8")).digest()
    return "'sha256-" + base64.b64encode(digest).decode("ascii") + "'"
```

### Passo 7: Execute e tente quebrar

Inicie o servidor e depois use `curl` em um segundo terminal. Envie sete requisições seguidas para um servidor recém-iniciado. O balde comporta cinco tokens e recebe um novo token a cada dois segundos:

```bash
for i in 1 2 3 4 5 6 7; do
  curl -s -o /dev/null -w '%{http_code} ' -X POST http://127.0.0.1:8000/api/predict \
    -H 'Content-Type: application/json' -d '{"text": "ok"}'
done
```

```text
200 200 200 200 200 429 429
```

Espere dez segundos e depois envie um texto vazio:

```bash
curl -s -X POST http://127.0.0.1:8000/api/predict \
  -H 'Content-Type: application/json' -d '{"text": ""}'
```

```json
{"error": {"code": "empty_text", "message": "The text is empty.", "hint": "Type a sentence or pick an example.", "request_id": "e3e3599feaea"}}
```

Observe o stream de eventos com `curl -N`, que desativa o buffering de saída:

```bash
curl -N -X POST http://127.0.0.1:8000/api/stream \
  -H 'Content-Type: application/json' -d '{"text": "The screen is bright."}'
```

Para exigir um token de acesso, defina `DEMO_ACCESS_TOKEN` antes de iniciar o servidor. A página então mostra um campo para o token.

```bash
export DEMO_ACCESS_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')"
echo "$DEMO_ACCESS_TOKEN"
python3 code/main.py --serve
npx tsx code/main.ts --serve
```

Execute os testes:

```bash
python3 -m unittest discover -s code/tests -v
```

Os testes HTTP iniciam o servidor na porta 0, para que o sistema operacional escolha uma porta livre. `tearDown` para o servidor e verifica se sua thread encerrou.

## Use na prática

Dois frameworks Python constroem o mesmo tipo de demo com menos código: Gradio e Streamlit. Ambos os exemplos abaixo importam o contrato de `main.py`, então o validador e o modelo permanecem iguais. Você não precisa de nenhum dos dois frameworks para rodar `main.py` ou os testes.

### Componentes em torno de uma função

O Gradio coloca uma interface web em torno de uma função Python. Componentes de entrada e saída descrevem o contrato, e uma função geradora envia saída parcial.

```python
import os

import gradio as gr

from main import EXAMPLES, MAX_CHARS, DemoError, classify, generate, validate_text


def label_text(text):
    try:
        clean = validate_text({"text": text})
    except DemoError as err:
        raise gr.Error(f"{err.message} {err.hint}")
    label = classify(clean)["label"]
    reply = ""
    for token in generate(clean):
        reply += token
        yield reply, label


demo = gr.Interface(
    fn=label_text,
    inputs=gr.Textbox(label="Text to label", lines=5, max_length=MAX_CHARS),
    outputs=[gr.Textbox(label="Reply"), gr.Textbox(label="Label")],
    examples=list(EXAMPLES),
    flagging_mode="never",
)

if __name__ == "__main__":
    demo.queue(max_size=20).launch(auth=("demo", os.environ["DEMO_PASSWORD"]))
```

Cada `yield` substitui o valor inteiro de saída. A função, portanto, produz a resposta completa até o momento em cada passo.

Defina `flagging_mode` propositalmente antes de compartilhar um link. O modo padrão mostra um botão de sinalização (*flag*). Quando um usuário o pressiona, o Gradio grava a entrada e a saída em um arquivo CSV no servidor. O valor `"never"` remove o botão.

`queue(max_size=20)` limita o número de requisições em espera. O limite de concorrência padrão é uma chamada em execução por evento. Um modelo lento então atende um usuário por vez até que você aumente o limite. O Gradio também cria endpoints de API quando o app inicia, para que scripts possam chamar a demo sem a página. Seu limite de taxa precisa se aplicar a esses endpoints também.

### Um script que reexecuta a cada entrada

O Streamlit executa seu script inteiro de cima a baixo cada vez que o usuário altera um widget. Um formulário coleta os valores dos widgets e os envia em um único lote quando o usuário pressiona o botão de envio.

```python
import streamlit as st

from main import EXAMPLES, MAX_CHARS, DemoError, classify, generate, validate_text

st.title("Toy sentiment demo")
st.caption("Do not paste private data.")

example = st.selectbox("Start from an example", ["", *EXAMPLES])
with st.form("demo"):
    text = st.text_area("Text to label", value=example, max_chars=MAX_CHARS)
    submitted = st.form_submit_button("Run model")

if submitted:
    try:
        clean = validate_text({"text": text})
    except DemoError as err:
        st.error(f"{err.message} {err.hint}")
    else:
        st.write_stream(generate(clean))
        st.write(f"Label: {classify(clean)['label']}")
```

`st.write_stream` recebe o gerador diretamente e escreve cada chunk quando ele chega. Carregue um modelo real com `@st.cache_resource`, porque o script roda de novo a cada envio. O decorador mantém uma cópia do modelo para todas as sessões.

### O que cada opção faz por padrão

| Necessidade | Biblioteca padrão (esta lição) | Gradio | Streamlit |
|-------------|--------------------------------|--------|-----------|
| Formulário, exemplos, área de resultado | Você escreve o HTML | `Interface` os constrói a partir de componentes e `examples` | Widgets como `st.text_area` e `st.selectbox` |
| Limite de comprimento da entrada | `maxlength` na página e uma checagem no servidor | `max_length` no `Textbox` | `max_chars` no `st.text_area` |
| Saída parcial | Você escreve SSE e o leitor de stream | Uma função geradora, em que cada `yield` substitui a saída | `st.write_stream` com um gerador de chunks |
| Exibição de progresso | Você escreve o temporizador | Uma exibição de progresso na área de saída, configurada por `show_progress` | `st.write_stream` mostra cada chunk quando chega |
| Erros para o usuário | JSON com `code`, `message`, `hint`, `request_id` | `raise gr.Error(...)` mostra a mensagem | `st.error(...)` mostra a mensagem |
| Concorrência | Uma thread por requisição, sem limite | Uma fila, com uma chamada em execução por evento por padrão | Cada interação roda o script de novo para aquela sessão |
| Link público | Você roda o servidor e o domínio | `launch(share=True)` gera um link que expira após uma semana | Você implanta o app em um servidor |
| Login | Uma checagem de bearer token | `launch(auth=...)` com nomes de usuário e senhas | `st.login()` com um provedor OpenID Connect |
| Limite de taxa e teto de custo | Token bucket e teto diário | Seu código, com o endereço do cliente da requisição | Seu código |
| Entrada que a ferramenta grava em disco | Apenas o comprimento da entrada, no log | Amostras sinalizadas em um arquivo CSV, a menos que `flagging_mode="never"` | Seu código decide |

Os frameworks economizam mais trabalho na página: o formulário, os exemplos, a exibição de progresso e a saída parcial. Eles economizam menos trabalho nos riscos de um link público. Em todas as três versões, o limite de taxa, o teto de custo e a privacidade dos logs são responsabilidade sua. A versão em biblioteca padrão mostra cada uma dessas partes, para que você saiba o que checar em um framework.

## Entregue

Esta lição produz `outputs/skill-demo-interface-checklist.md`. Dê a ela uma descrição de uma demo de modelo ou seu código. Ela retorna uma revisão de aprovação ou reprovação do contrato, do feedback, dos erros e dos controles para um link público. Cada falha vem com uma correção.

## Exercícios

1. Defina `BUCKET_CAPACITY` como 2 e `REFILL_PER_SECOND` como 1. Preveja a saída do loop de sete requisições. Depois execute e compare.
2. Adicione um campo `language` ao corpo da requisição. Aceite apenas `"en"`. Retorne um erro 422 com uma dica para qualquer outro valor e adicione dois testes.
3. Encontre uma frase que o modelo simples rotula errado, como "The screen is not good." Adicione-a como um quarto exemplo, com uma nota na página explicando a limitação.
4. Coloque a demo atrás de um proxy reverso na sua máquina. Adicione uma opção `trust_proxy` que leia `X-Forwarded-For` apenas do endereço do proxy. Escreva um teste que prove que um cliente não pode escolher sua própria chave de balde.
5. Substitua `generate` por uma chamada a uma API de modelo que retorne tokens como um stream. Mantenha o validador, os limites e o formato de evento. Compare o tempo até o primeiro token na página com a latência no log do servidor.

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| Contrato da demo | "A UI" | Os limites de entrada, a chamada de modelo e o formato de saída, incluindo erros |
| Token bucket | "Um rate limiter" | Um contador por cliente que recarrega a uma taxa fixa até uma capacidade. Cada requisição usa um token |
| Retry-After | "Tente depois" | Um cabeçalho de resposta com o número de segundos, ou uma data, após o qual o cliente pode tentar novamente |
| Server-Sent Events | "Streaming" | Uma resposta `text/event-stream` de linhas `event:` e `data:`, com uma linha em branco após cada evento |
| Tempo até o primeiro token | "Latência" | O tempo da requisição até o primeiro token na tela do usuário |
| Teto de uso | "O orçamento" | Um limite no número total de chamadas de modelo em uma janela de tempo, para todos os clientes juntos |
| Hash com chave | "Um ID anônimo" | Um HMAC do endereço do cliente com um salt secreto. É um pseudônimo: qualquer um com o salt pode testar um endereço conhecido |
| Content Security Policy | "CSP" | Um cabeçalho de resposta que diz ao navegador quais scripts, estilos e conexões a página pode usar |

## Leitura complementar

- [Python `http.server` documentation](https://docs.python.org/3/library/http.server.html): as classes de servidor, o padrão HTTP/1.0, a linha de log padrão e o aviso de que o módulo não é para produção.
- [WHATWG HTML Standard, server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html): o formato de stream de eventos e a interface `EventSource`.
- [MDN, Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events): exemplos do formato de evento e da API do navegador.
- [MDN, Using readable streams](https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams): como ler o corpo de uma resposta `fetch()` pedaço por pedaço.
- [MDN, Using the Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch): requisições com corpo JSON e tratamento de resposta.
- [MDN, 429 Too Many Requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429) e [MDN, Retry-After](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After): o status de limite de taxa e seu cabeçalho.
- [MDN, Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP): hashes para scripts inline e a diretiva `default-src`.
- [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585.html): códigos de status HTTP adicionais, incluindo 429.
- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html): semântica HTTP, incluindo 413, 415 e 422.
- [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html): problem details, um formato de erro JSON padrão para APIs HTTP.
- [RFC 1122](https://www.rfc-editor.org/rfc/rfc1122.html): requisitos de host, incluindo o reset TCP no fechamento com dados não lidos (seção 4.2.2.13).
- [Gradio, Sharing your app](https://gradio.app/guides/sharing-your-app): links de compartilhamento, autenticação, a página da API e limites de taxa.
- [Gradio, Streaming outputs](https://gradio.app/guides/streaming-outputs): funções geradoras como saída parcial.
- [Gradio, Interface](https://gradio.app/docs/gradio/interface): `examples`, `flagging_mode` e `concurrency_limit`.
- [Gradio, Using flagging](https://gradio.app/guides/using-flagging): onde amostras sinalizadas vão parar no disco.
- [Streamlit, Basic concepts](https://docs.streamlit.io/get-started/fundamentals/main-concepts): o fluxo de dados de reexecução.
- [Streamlit, st.write_stream](https://docs.streamlit.io/develop/api-reference/write-magic/st.write_stream) e [Streamlit, Caching](https://docs.streamlit.io/develop/concepts/architecture/caching): saída parcial e um modelo que carrega uma vez.
- [Streamlit, st.login](https://docs.streamlit.io/develop/api-reference/user/st.login): login com um provedor OpenID Connect.
