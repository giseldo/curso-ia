# APIs e Chaves

> Toda API de IA funciona da mesma forma: envie uma requisição, receba uma resposta. Os detalhes mudam, o padrão não.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~30 minutos

## Objetivos de aprendizagem

- Armazenar chaves de API com segurança usando variáveis de ambiente e arquivos `.env`
- Fazer uma chamada à API de LLM usando tanto o SDK Python da Anthropic quanto HTTP bruto
- Comparar os formatos de requisição/resposta via SDK e via HTTP bruto para depuração
- Identificar e tratar erros comuns de API, incluindo autenticação e limites de taxa (*rate limits*)

## O problema

A partir da Fase 11, você vai chamar APIs de LLM (Anthropic, OpenAI, Google). Nas fases 13 a 16, você vai construir agentes que usam essas APIs em loops. Você precisa saber como as chaves de API funcionam, como armazená-las com segurança e como fazer sua primeira chamada de API.

## O conceito

```mermaid
sequenceDiagram
    participant C as Seu Código
    participant S as Servidor da API
    C->>S: Requisição HTTP (com chave de API)
    S->>C: Resposta HTTP (JSON)
```

Toda chamada de API tem:
1. Um endpoint (URL)
2. Uma chave de API (autenticação)
3. Um corpo de requisição (o que você quer)
4. Um corpo de resposta (o que você recebe de volta)

```figure
s0-secret-inject
```

## Construa na prática

### Passo 1: Armazene chaves de API com segurança

Nunca coloque chaves de API no código. Use variáveis de ambiente.

```bash
export ANTHROPIC_API_KEY="sk-ant-..."
export OPENAI_API_KEY="sk-..."
```

Ou use um arquivo `.env` (adicione-o ao `.gitignore`):

```text
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
```

### Passo 2: Primeira chamada de API (Python)

```python
import os

import anthropic

client = anthropic.Anthropic()

MODEL = os.environ.get("LLM_MODEL", "claude-sonnet-5")

response = client.messages.create(
    model=MODEL,
    max_tokens=256,
    messages=[{"role": "user", "content": "What is a neural network in one sentence?"}]
)

print(response.content[0].text)
```

`LLM_MODEL` seleciona o ID do modelo da Anthropic, e o padrão é o alias Sonnet sem data. Outros provedores (OpenAI, Google e outros) seguem o mesmo padrão de uma chave mais um ID de modelo, mas cada um tem seu próprio SDK, endpoint e esquema de requisição/resposta.

### Passo 3: Primeira chamada de API (TypeScript)

```typescript
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const MODEL = process.env.LLM_MODEL ?? "claude-sonnet-5";

const response = await client.messages.create({
  model: MODEL,
  max_tokens: 256,
  messages: [{ role: "user", content: "What is a neural network in one sentence?" }],
});

console.log(response.content[0].text);
```

### Passo 4: HTTP bruto (sem SDK)

```python
import os
import urllib.request
import json

url = "https://api.anthropic.com/v1/messages"
headers = {
    "Content-Type": "application/json",
    "x-api-key": os.environ["ANTHROPIC_API_KEY"],
    "anthropic-version": "2023-06-01",
}
body = json.dumps({
    "model": os.environ.get("LLM_MODEL", "claude-sonnet-5"),
    "max_tokens": 256,
    "messages": [{"role": "user", "content": "What is a neural network in one sentence?"}],
}).encode()

req = urllib.request.Request(url, data=body, headers=headers, method="POST")
with urllib.request.urlopen(req) as resp:
    result = json.loads(resp.read())
    print(result["content"][0]["text"])
```

É isso que os SDKs fazem por baixo dos panos. Entender a chamada HTTP bruta ajuda na hora de depurar.

## Use na prática

Para este curso:

| API | Quando você precisa dela | Camada gratuita |
|-----|--------------------------|-----------------|
| Anthropic (Claude) | Fases 11-16 (agentes, ferramentas) | US$ 5 de crédito no cadastro |
| OpenAI | Fase 11 (comparação) | US$ 5 de crédito no cadastro |
| Hugging Face | Fases 4-10 (modelos, conjuntos de dados) | Gratuito |

Você não precisa de todas elas agora. Configure-as quando a lição exigir.

## Entregue

Esta lição produz:
- `outputs/prompt-api-troubleshooter.md` - diagnostica erros comuns de API

## Exercícios

1. Obtenha uma chave de API da Anthropic e faça sua primeira chamada de API
2. Teste a versão em HTTP bruto e compare o formato da resposta com a versão do SDK
3. Use intencionalmente uma chave de API errada e leia a mensagem de erro

### Dicas

**Exercício 1.** Crie uma chave no Anthropic Console, coloque-a em `ANTHROPIC_API_KEY` como mostrado na lição e execute `code/first_api_call.py`. A chamada funcionou quando o script imprimir a resposta do modelo sem erros.

**Exercício 2.** Ambas as funções em `code/first_api_call.py` imprimem apenas o texto e a contagem de tokens. Adicione `print(response)` em `call_with_sdk()` e `print(result)` em `call_raw_http()`, depois execute o script para ver as duas respostas completas. Compare os nomes dos campos: o JSON bruto tem os mesmos campos `content`, `usage` e `stop_reason` que o SDK transforma em atributos do objeto.

**Exercício 3.** Defina `ANTHROPIC_API_KEY` com um valor falso apenas em um terminal e execute o script novamente. Encontre o código de status HTTP e o tipo de erro na saída; uma falha de autenticação retorna o status 401.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Chave de API (*API key*) | "Senha para a API" | Uma string única que identifica sua conta e autoriza requisições |
| Limite de taxa (*Rate limit*) | "Estão me limitando" | Máximo de requisições por minuto/hora para evitar abuso e garantir uso justo |
| Token | "Uma palavra" (no contexto de API) | Uma unidade de cobrança: tokens de entrada e saída são contados e cobrados separadamente |
| Streaming | "Respostas em tempo real" | Receber a resposta palavra por palavra em vez de esperar a resposta completa |
