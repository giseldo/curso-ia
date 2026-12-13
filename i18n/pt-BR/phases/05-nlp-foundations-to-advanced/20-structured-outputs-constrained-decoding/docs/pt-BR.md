# Saídas Estruturadas e Decodificação Restrita

> Peça JSON a um LLM. Receba JSON na maioria das vezes. Em produção, "na maioria" é o problema. A decodificação restrita transforma "na maioria" em "sempre" editando os logits antes da amostragem.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 17 (Chatbots), Fase 5 · 19 (Tokenização por Subpalavras)
**Tempo:** ~60 minutos

## O problema

Um classificador envia um prompt a um LLM: "Retorne um de {positive, negative, neutral}." O modelo retorna "The sentiment is positive — this review is overwhelmingly favorable because the customer explicitly states that they ...". Seu parser quebra. O F1 do seu classificador é 0,0.

A geração em formato livre não é um contrato. É uma sugestão. Um sistema em produção precisa de um contrato.

Existem três camadas em 2026.

1. **Prompting.** Pedir com educação. "Retorne apenas o objeto JSON." Funciona ~80% em modelos de fronteira, menos em modelos menores.
2. **APIs nativas de saída estruturada.** OpenAI `response_format`, uso de ferramentas da Anthropic, modo JSON do Gemini. Confiável em schemas suportados. Preso ao fornecedor.
3. **Decodificação restrita (Constrained decoding).** Modificar os logits em cada passo de geração para que o modelo *não possa* emitir tokens inválidos. 100% válido por construção. Funciona em qualquer modelo local.

Esta lição constrói intuição para todas as três e define quando recorrer a cada uma.

## O conceito

![Decodificação restrita mascarando tokens inválidos em cada passo](../assets/constrained-decoding.svg)

**Como a decodificação restrita funciona.** Em cada passo de geração, o LLM produz um vetor de logits sobre todo o vocabulário (~100k tokens). Um *processador de logits* fica entre o modelo e o amostrador. Ele calcula quais tokens são válidos dada a posição atual na gramática-alvo — JSON Schema, regex, gramática livre de contexto — e define os logits de todos os tokens inválidos como menos infinito. O softmax sobre os logits restantes coloca massa de probabilidade apenas em continuações válidas.

Implementações em 2026:

- **Outlines.** Compila JSON Schema ou regex em uma máquina de estados finitos (FSM). Cada token recebe uma consulta de próximo token válido em $O(1)$. Baseado em FSM, portanto schemas recursivos precisam ser achatados.
- **XGrammar / llguidance.** Motores de gramática livre de contexto. Lidam com JSON Schema recursivo. Sobrecarga de decodificação próxima de zero. A OpenAI creditou o llguidance em sua implementação de saída estruturada de 2025.
- **Decodificação guiada do vLLM.** `guided_json`, `guided_regex`, `guided_choice`, `guided_grammar` integrados via backends Outlines, XGrammar ou lm-format-enforcer.
- **Instructor.** Wrapper baseado em Pydantic sobre qualquer LLM. Tenta novamente em caso de falha de validação. Multi-fornecedor, mas não modifica logits — depende de retentativas + prompts conscientes de saída estruturada.

### O resultado contraintuitivo

A decodificação restrita é frequentemente *mais rápida* do que a geração irrestrita. Dois motivos. Primeiro, ela encolhe o espaço de busca do próximo token. Segundo, implementações inteligentes pulam completamente a geração de tokens para tokens forçados (estrutura fixa como `{"name": "` — cada byte já está determinado).

### A armadilha que custa caro

A ordem dos campos importa. Coloque `answer` antes de `reasoning`, e o modelo se compromete com uma resposta antes de pensar. O JSON é válido. A resposta está errada. Nenhuma validação pega isso.

```json
// RUIM
{"answer": "yes", "reasoning": "because ..."}

// BOM
{"reasoning": "... therefore ...", "answer": "yes"}
```

A ordem dos campos do schema é lógica, não formatação.

```figure
constrained-decoder
```

## Construa na prática

### Passo 1: geração restrita por regex do zero

Veja `code/main.py` para uma implementação autônoma de FSM. A ideia central em 30 linhas:

```python
def mask_logits(logits, valid_token_ids):
    mask = [float("-inf")] * len(logits)
    for tid in valid_token_ids:
        mask[tid] = logits[tid]
    return mask


def generate_constrained(model, tokenizer, prompt, fsm):
    ids = tokenizer.encode(prompt)
    state = fsm.initial_state
    while not fsm.is_accept(state):
        logits = model.next_token_logits(ids)
        valid = fsm.valid_tokens(state, tokenizer)
        logits = mask_logits(logits, valid)
        tok = sample(logits)
        ids.append(tok)
        state = fsm.transition(state, tok)
    return tokenizer.decode(ids)
```

A FSM rastreia quais partes da gramática já satisfizemos até agora. `valid_tokens(state, tokenizer)` calcula quais tokens do vocabulário podem avançar a FSM sem sair de um caminho de aceitação.

### Passo 2: Outlines para JSON Schema

```python
from pydantic import BaseModel
from typing import Literal
import outlines


class Review(BaseModel):
    sentiment: Literal["positive", "negative", "neutral"]
    confidence: float
    evidence_span: str


model = outlines.models.transformers("meta-llama/Llama-3.2-3B-Instruct")
generator = outlines.generate.json(model, Review)

result = generator("Classify: 'The wait staff was attentive and the food arrived hot.'")
print(result)
# Review(sentiment='positive', confidence=0.93, evidence_span='attentive ... hot')
```

Zero erros de validação. Nunca. A FSM torna a saída inválida inalcançável.

### Passo 3: Instructor para Pydantic agnóstico a fornecedor

```python
import instructor
from anthropic import Anthropic
from pydantic import BaseModel, Field


class Invoice(BaseModel):
    vendor: str
    total_usd: float = Field(ge=0)
    line_items: list[str]


client = instructor.from_anthropic(Anthropic())
invoice = client.messages.create(
    model="claude-opus-4-7",
    max_tokens=1024,
    response_model=Invoice,
    messages=[{"role": "user", "content": "Extract from: 'Acme Corp $420. Widget, Gizmo.'"}],
)
```

Mecanismo diferente. O Instructor não toca nos logits. Ele formata o schema no prompt, faz o parse da saída e tenta novamente em caso de falha de validação (padrão 3 vezes). Funciona com qualquer fornecedor. Retentativas adicionam latência e custo. A portabilidade entre fornecedores é o ponto de venda.

### Passo 4: APIs nativas de fornecedores

```python
from openai import OpenAI

client = OpenAI()
response = client.responses.create(
    model="gpt-5",
    input=[{"role": "user", "content": "Classify: 'The food was cold.'"}],
    text={"format": {"type": "json_schema", "name": "sentiment",
          "schema": {"type": "object", "required": ["sentiment"],
                     "properties": {"sentiment": {"type": "string",
                                                  "enum": ["positive", "negative", "neutral"]}}}}},
)
print(response.output_parsed)
```

Decodificação restrita no servidor. Paridade de confiabilidade com o Outlines para schemas suportados. Sem gerenciamento de modelo local. Prende você ao fornecedor.

## Armadilhas

- **Schemas recursivos.** O Outlines achata a recursão até uma profundidade fixa. Saídas em árvore (comentários aninhados, AST) precisam do XGrammar ou llguidance (baseados em CFG).
- **Enums enormes.** Um enum de 10.000 opções compila devagar ou dá timeout. Troque por um recuperador: preveja os top-k candidatos primeiro e restrinja a esses.
- **Gramática restrita demais.** Force a regex `date: "YYYY-MM-DD"` e o modelo não consegue emitir `"unknown"` para datas ausentes. O modelo compensa inventando uma data. Permita `null` ou um sentinela.
- **Comprometimento prematuro.** Veja a armadilha da ordem dos campos acima. Sempre coloque o raciocínio primeiro.
- **Modo JSON de fornecedor sem schema.** O modo JSON puro garante apenas JSON válido, não válido *para o seu caso de uso*. Sempre forneça um schema completo.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Modelo OpenAI/Anthropic/Google, schema simples | Saída estruturada nativa do fornecedor |
| Qualquer fornecedor, fluxo Pydantic, tolera retentativas | Instructor |
| Modelo local, precisa de 100% de validade, schema plano | Outlines (FSM) |
| Modelo local, schema recursivo | XGrammar ou llguidance |
| Servidor de inferência auto-hospedado | Decodificação guiada do vLLM |
| Processamento em lote com retentativas aceitáveis | Instructor + modelo mais barato |

## Entregue

Salve como `outputs/skill-structured-output-picker.md`:

```markdown
---
name: structured-output-picker
description: Choose a structured output approach, schema design, and validation plan.
version: 1.0.0
phase: 5
lesson: 20
tags: [nlp, llm, structured-output]
---

Given a use case (provider, latency budget, schema complexity, failure tolerance), output:

1. Mechanism. Native vendor structured output, Instructor retries, Outlines FSM, or XGrammar CFG. One-sentence reason.
2. Schema design. Field order (reasoning first, answer last), nullable fields for "unknown", enum vs regex, required fields.
3. Failure strategy. Max retries, fallback model, graceful `null` handling, out-of-distribution refusal.
4. Validation plan. Schema compliance rate (target 100%), semantic validity (LLM-judge), field-coverage rate, latency p50/p99.

Refuse any design that puts `answer` or `decision` before reasoning fields. Refuse to use bare JSON mode without a schema. Flag recursive schemas behind an FSM-only library.
```

## Exercícios

1. **Fácil.** Envie um prompt para um modelo pequeno de pesos abertos (ex.: Llama-3.2-3B) sem decodificação restrita para `Review(sentiment, confidence, evidence_span)`. Meça a fração que faz parse como JSON válido em 100 avaliações.
2. **Médio.** Mesmo corpus com o modo JSON do Outlines. Compare taxa de conformidade, latência e acurácia semântica.
3. **Difícil.** Implemente do zero um decodificador restrito por regex para números de telefone (`\d{3}-\d{3}-\d{4}`). Verifique 0 saídas inválidas em 1000 amostras.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Decodificação restrita | Forçar saída válida | Mascarar logits de tokens inválidos em cada passo de geração. |
| Processador de logits | O que restringe | Função: `(logits, state) -> masked_logits`. |
| FSM | Máquina de estados finitos | Representação de gramática compilada; consulta de próximo token válido em $O(1)$. |
| CFG | Gramática livre de contexto | Gramática que lida com recursão; mais lenta, mas mais expressiva que FSM. |
| Ordem dos campos do schema | Faz diferença? | Sim — o primeiro campo compromete; sempre coloque raciocínio antes da resposta. |
| Decodificação guiada | O nome do vLLM para isso | Mesmo conceito, integrado ao servidor de inferência. |
| Modo JSON | A versão inicial da OpenAI | Garante sintaxe JSON; NÃO garante correspondência com o schema. |

## Leitura adicional

- [Willard, Louf (2023). Efficient Guided Generation for LLMs](https://arxiv.org/abs/2307.09702) — o artigo do Outlines.
- [XGrammar paper (2024)](https://arxiv.org/abs/2411.15100) — decodificação restrita rápida baseada em CFG.
- [vLLM — Structured Outputs](https://docs.vllm.ai/en/latest/features/structured_outputs.html) — integração com servidor de inferência.
- [OpenAI — Structured Outputs guide](https://platform.openai.com/docs/guides/structured-outputs) — referência da API + pegadinhas.
- [Instructor library](https://python.useinstructor.com/) — Pydantic + retentativas entre fornecedores.
- [JSONSchemaBench (2025)](https://arxiv.org/abs/2501.10868) — benchmark de 6 frameworks de decodificação restrita.
