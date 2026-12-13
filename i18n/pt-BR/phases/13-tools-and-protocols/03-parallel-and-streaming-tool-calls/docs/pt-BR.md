# Chamadas Paralelas de Ferramentas e Streaming com Ferramentas

> Três consultas independentes de previsão do tempo serializadas resultam em três viagens de ida e volta. Execute-as em paralelo e o tempo total cai para a chamada mais lenta. Todo provedor de fronteira agora emite múltiplas chamadas de ferramentas em um único turno. O ganho é real; o encanamento é sutil. Esta lição percorre ambas as metades: o fan-out paralelo e a remontagem de argumentos em streaming, com ênfase na armadilha da correlação por id.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, pool de threads + harness de streaming)
**Pré-requisitos:** Fase 13 · 02 (mergulho profundo em function calling)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar por que `parallel_tool_calls: true` existe e quando desabilitá-lo.
- Correlacionar chunks de argumentos em streaming ao id correto da chamada de ferramenta durante fan-out paralelo.
- Remontar strings parciais de `arguments` em JSON completo sem fazer parse antecipado.
- Executar um benchmark de clima em três cidades que demonstra latência sequencial vs paralela.

## O problema

Sem chamadas paralelas, um agente respondendo "qual é o clima em Bengaluru, Tóquio e Zurique" faz isto:

```
user -> LLM
LLM -> call get_weather(Bengaluru)
host -> run executor, reply with result
LLM -> call get_weather(Tokyo)
host -> run executor, reply with result
LLM -> call get_weather(Zurich)
host -> run executor, reply with result
LLM -> final text answer
```

Três viagens de ida e volta ao LLM, cada uma pagando também a latência do executor. Aproximadamente 4x o tempo de relógio ideal.

Com chamadas paralelas:

```
user -> LLM
LLM -> call get_weather(Bengaluru); call get_weather(Tokyo); call get_weather(Zurich)
host -> run all three executors concurrently, reply with three results
LLM -> final text answer
```

Uma viagem de ida e volta ao LLM. O tempo de executor é o máximo dos três, não a soma. Benchmarks em produção na OpenAI, Anthropic e Gemini mostram redução de 60 a 70 por cento no tempo de relógio em cargas de fan-out.

O preço é a complexidade de correlação. Quando as três chamadas terminam fora de ordem, seus resultados precisam carregar o `tool_call_id` correspondente para que o modelo consiga alinhá-los. Quando resultados vêm em streaming, você precisa montar fragmentos parciais de argumentos em JSON completo antes de executar. O Gemini 3 adicionou ids únicos em parte para resolver um problema real em que duas chamadas paralelas à mesma ferramenta eram indistinguíveis.

## O conceito

### Habilitando paralelismo

- **OpenAI.** `parallel_tool_calls: true` ligado por padrão. Defina `false` para forçar serial.
- **Anthropic.** Paralelo via `disable_parallel_tool_use: false` (padrão no Claude 3.5 e superiores). Defina `true` para serial.
- **Gemini.** Sempre capaz de paralelismo; `tool_config.function_calling_config.mode = "AUTO"` deixa o modelo decidir.

Desabilite o paralelismo quando as ferramentas tiverem dependências de ordenação (`create_file` depois `write_file`), quando a saída de uma chamada informa a entrada de outra, ou quando o limitador de taxa não suportar fan-out.

### Correlação por id

Toda chamada que o modelo emite tem um `id`. Todo resultado que o host retorna precisa incluir o mesmo id. Sem isso, os resultados ficam ambíguos.

- **OpenAI.** `tool_call_id` em cada mensagem de papel `tool`.
- **Anthropic.** `tool_use_id` em cada bloco `tool_result`.
- **Gemini.** `id` em cada `functionResponse` (Gemini 3 e superiores; o Gemini 2 casava por nome, o que quebrava para chamadas paralelas com o mesmo nome).

### Executando chamadas concorrentemente

O host executa o executor de cada chamada em sua própria thread, corrotina ou worker remoto. O harness mais simples usa um pool de threads; em produção usa-se asyncio com `asyncio.gather` ou concorrência estruturada. A ordem de conclusão é imprevisível — o id é o identificador.

Um bug comum: responder com resultados na ordem da lista de chamadas em vez da ordem de conclusão. Isso geralmente funciona porque o modelo só se importa com `tool_call_id`, mas se um resultado for descartado ou duplicado, uma lista de resposta reordenada fora da ordem em que os resultados chegaram torna a lacuna mais difícil de encontrar nos logs. Prefira responder na ordem de conclusão com ids explícitos.

### Streaming de chamadas de ferramentas

Quando o modelo faz streaming, `arguments` chegam em pedaços. Três fluxos separados de chunks para três chamadas paralelas se intercalam no fio. Você precisa de um acumulador por id.

Formato por provedor:

- **OpenAI.** Cada chunk é `choices[0].delta.tool_calls[i].function.arguments` (string parcial). O chunk carrega `index` (posição na lista de chamadas). Você acumula por índice, lê `id` quando aparece pela primeira vez e faz parse do JSON quando `finish_reason = "tool_calls"`.
- **Anthropic.** Os eventos de stream são `message_start`, depois um `content_block_start` por bloco com tipo `tool_use` (contendo id, name, input vazio). Eventos `content_block_delta` carregam chunks `input_json_delta`. `content_block_stop` fecha cada bloco.
- **Gemini.** `streamFunctionCallArguments` (Gemini 3 e superiores) emite chunks com um `functionCallId` para que chamadas se intercalem de forma limpa. Antes do Gemini 3, o streaming retornava uma chamada completa por vez.

### JSON parcial e a armadilha do parse antecipado

Você não pode fazer parse de `arguments` até que esteja completo. Um JSON parcial como `{"city": "Beng` não é válido e vai lançar exceção. O portão correto é o sinal de fim de chamada do provedor: `finish_reason = "tool_calls"` da OpenAI, `content_block_stop` da Anthropic ou o evento de fim de stream do Gemini. Só então tente `json.loads`. Uma abordagem mais robusta usa um parser JSON incremental que gera eventos conforme a estrutura se completa; o guia de streaming da OpenAI recomenda isso para UX que exibe um indicador de "pensando" ao vivo. Contagem de chaves não é confiável como teste de completude (chaves dentro de strings entre aspas ou conteúdo escapado causam falsos positivos) e deve ser usada apenas como heurística informal de depuração.

### Conclusão fora de ordem

```
call_A: fast API, returns first
call_B: slow API, returns second
call_C: median API, returns third
```

A resposta do host ainda precisa citar os ids:

```
[{role: "tool", tool_call_id: "call_A", content: ...},
 {role: "tool", tool_call_id: "call_B", content: ...},
 {role: "tool", tool_call_id: "call_C", content: ...}]
```

A ordem na resposta não importa para corretude na OpenAI ou Anthropic. O Gemini aceita qualquer ordem desde que os ids correspondam.

### Benchmark: sequencial vs paralelo

O harness em `code/main.py` simula três executores com latências de 400, 600 e 800 ms. O sequencial roda em 1800 ms no total. O paralelo roda em max(400, 600, 800) = 800 ms. A diferença é constante, não proporcional, então a economia cresce com a contagem de ferramentas.

Ressalva do mundo real: chamadas paralelas estressam APIs downstream. Um fan-out de 10 vias para um serviço com limite de taxa vai falhar. A Fase 13 · 17 cobre contrapressão (backpressure) em nível de gateway; a semântica de retentativas está planejada para uma fase futura.

### Tempo de relógio do fan-out em streaming

Se o próprio modelo faz streaming, você pode começar a executar assim que os argumentos de uma chamada estiverem completos, em vez de esperar todas as chamadas finalizarem. Essa é uma otimização que a OpenAI documenta, mas nem todos os SDKs expõem. O harness desta lição faz isso: assim que o stream simulado entrega um objeto de argumentos completo, o host dispara aquela chamada.

```figure
tp-parallel-fanout
```

## Use na prática

`code/main.py` tem duas metades. A primeira executa três chamadas simuladas de previsão do tempo sequencialmente e em paralelo usando `concurrent.futures.ThreadPoolExecutor` e imprime o tempo de relógio. A segunda metade reproduz uma resposta de streaming simulada — chunks de `arguments` para três chamadas paralelas intercalados em um único stream — e os remonta por id com `StreamAccumulator`. Sem LLM, sem rede, apenas a lógica de remontagem.

O que observar:

- O cronômetro sequencial bate 1,8 segundos. O cronômetro paralelo bate 0,8 segundos nas mesmas latências simuladas.
- O acumulador lida com chunks chegando fora de ordem armazenando em buffer por id e fazendo parse apenas quando o JSON de cada chamada está completo.
- O executor dispara assim que os argumentos de um id finalizam, não depois que todos os streams terminam.

## Entregue

Esta lição produz `outputs/skill-parallel-call-safety-check.md`. Dado um registro de ferramentas, a skill audita quais ferramentas são seguras para paralelizar, quais têm dependências de ordenação e quais sobrecarregariam limites de taxa downstream — retornando um registro revisado com flags `parallel_safe` por ferramenta.

## Exercícios

1. Execute `code/main.py` e varie as latências simuladas. Confirme que a razão paralelo-para-sequencial é aproximadamente `max/sum` (execuções reais desviam levemente do ideal por causa de agendamento de threads, serialização e overhead do harness). Em qual distribuição de latência o paralelismo deixa de importar?

2. Estenda o acumulador para lidar com um caso de "chamada cancelada no meio do stream", descartando seu buffer e emitindo um evento `cancelled`. Qual provedor documenta esse caso explicitamente? Verifique a semântica de `content_block_stop` da Anthropic e o comportamento de `finish_reason: "length"` da OpenAI.

3. Substitua o pool de threads por `asyncio.gather`. Faça benchmark de ambos. Você deve ver pequenos ganhos no async por causa do menor custo de troca de contexto, mas apenas se os executores fizerem E/S real.

4. Escolha duas ferramentas que NÃO devem paralelizar (por exemplo, `create_file` depois `write_file`). Adicione um grafo `ordering_dependency` ao registro e condicione o fan-out paralelo a esse grafo. Essa é a infraestrutura mínima para agendamento ciente de dependências, que uma fase futura de engenharia de agentes formaliza.

5. Leia a seção de parallel function calling da OpenAI e a documentação de `disable_parallel_tool_use` da Anthropic. Identifique o único tipo de ferramenta do mundo real em que a Anthropic recomenda desabilitar o paralelismo. (Dica: mutações consequenciais no mesmo recurso.)

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Chamadas paralelas de ferramentas | "Fan-out em um turno" | O modelo emite múltiplas chamadas de ferramentas em uma única mensagem do assistant |
| `parallel_tool_calls` | "A flag da OpenAI" | Habilita ou desabilita emissão de múltiplas chamadas |
| `disable_parallel_tool_use` | "O inverso da Anthropic" | Flag de opt-out; o padrão é paralelismo habilitado |
| Id da chamada de ferramenta | "Alça de correlação" | Identificador por chamada que a mensagem de resultado deve ecoar |
| Acumulador | "Buffer de stream" | Buffer de string por id para chunks parciais de `arguments` |
| Conclusão fora de ordem | "Mais rápida primeiro" | Chamadas paralelas terminam em ordem imprevisível; ids são a cola |
| Grafo de dependências | "Restrições de ordenação" | Ferramentas cujas saídas alimentam entradas de outras; não podem paralelizar |
| Armadilha do parse antecipado | "JSON.parse explodiu" | Tentar fazer parse de uma string `arguments` incompleta |
| `streamFunctionCallArguments` | "Recurso do Gemini 3" | Chunks de argumentos em streaming com id único por chamada |
| Resposta em ordem de conclusão | "Não espere por todas" | Responder com resultados conforme chegam, indexados por id |

## Leitura adicional

- [OpenAI — Parallel function calling](https://platform.openai.com/docs/guides/function-calling#parallel-function-calling) — comportamento padrão e a flag de opt-out
- [Anthropic — Parallel tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use) — `disable_parallel_tool_use` e agrupamento de resultados
- [Google — Gemini function calling parallel section](https://ai.google.dev/gemini-api/docs/function-calling) — chamadas paralelas correlacionadas por id a partir do Gemini 3
- [OpenAI — Streaming responses with tools](https://platform.openai.com/docs/api-reference/responses-streaming) — remontagem de argumentos em chunks para streams da OpenAI
- [Anthropic — Streaming messages](https://docs.anthropic.com/en/api/messages-streaming) — `content_block_delta` com `input_json_delta`
