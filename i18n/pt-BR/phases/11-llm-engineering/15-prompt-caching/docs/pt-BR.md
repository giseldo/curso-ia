# Prompt Caching e Context Caching

> Seu system prompt tem 4.000 tokens. Seu contexto RAG tem 20.000 tokens. Você envia ambos com cada requisição. Você também paga por ambos — toda vez. O prompt caching permite que o provedor mantenha esse prefixo aquecido do lado dele e cobre 10% da taxa normal na reutilização. Usado corretamente, ele reduz o custo de inferência em 50–90% e a latência do primeiro token em 40–85%.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 11 · 01 (Engenharia de Prompt), Fase 11 · 05 (Engenharia de Contexto), Fase 11 · 11 (Caching e Custo)
**Tempo:** ~60 minutos

## O problema

Um agente de código envia o mesmo system prompt de 15.000 tokens para o Claude em cada turno de uma conversa. Vinte turnos a $3/M de tokens de entrada dão $0,90 apenas em custo de entrada — antes de qualquer mensagem real do usuário. Multiplique por 10.000 conversas diárias e a fatura bate $9.000/dia por um texto que nunca muda.

Você não pode encolher o prompt sem prejudicar a qualidade. Você não pode evitar enviá-lo — o modelo precisa dele em cada turno. A única jogada é parar de pagar preço cheio por um prefixo que o provedor já viu.

Essa jogada é o prompt caching. A Anthropic lançou em agosto de 2024 (com uma variante de TTL estendido de 1 hora em 2025), a OpenAI automatizou mais tarde naquele ano, o Google lançou context caching explícito junto com o Gemini 1.5, e todos os três agora oferecem isso como recurso de primeira classe em seus modelos de fronteira.

## O conceito

![Prompt caching: write once, read cheap](../assets/prompt-caching.svg)

**A mecânica.** Quando o prefixo de uma requisição corresponde a um de uma requisição recente, o provedor serve o KV-cache da execução anterior em vez de recodificar os tokens. Você paga um pequeno prêmio de escrita na primeira vez e um grande desconto de leitura em todas as vezes seguintes.

**Três sabores de provedor em 2026.**

| Provedor | Estilo de API | Desconto em acerto | Prêmio de escrita | TTL padrão | Mínimo cacheável |
|---------|---------------|--------------------|-------------------|------------|------------------|
| Anthropic | Marcadores explícitos `cache_control` em blocos de conteúdo | 90% de desconto na entrada | Sobretaxa de 25% | 5 min (extensível para 1 hora) | 1.024 tokens (Sonnet/Opus), 2.048 (Haiku) |
| OpenAI | Detecção automática de prefixo | 50% de desconto na entrada | nenhum | Até 1 hora (melhor esforço) | 1.024 tokens |
| Google (Gemini) | API explícita `CachedContent` | Cobrado por armazenamento; leitura a ~25% do normal | Taxa de armazenamento por token·hora | Definido pelo usuário (padrão 1 hora) | 4.096 tokens (Flash), 32.768 (Pro) |

**O invariante.** Todos os três fazem cache apenas de prefixos. Se qualquer token diferir entre requisições, tudo após o primeiro token diferente é um miss. Coloque as partes *estáveis* no topo e as partes *variáveis* embaixo.

### O layout amigável ao cache

```
[system prompt]          <-- cache this
[tool definitions]       <-- cache this
[few-shot examples]      <-- cache this
[retrieved documents]    <-- cache if reused, else don't
[conversation history]   <-- cache up to last turn
[current user message]   <-- never cache (different every time)
```

Viole a ordem — coloque a mensagem do usuário acima do system prompt, intercale recuperações dinâmicas entre few-shots — e o cache nunca acerta.

### O cálculo de ponto de equilíbrio (break-even)

O prêmio de escrita de 25% da Anthropic (TTL de 5 minutos) se paga na primeira leitura, porque uma leitura de cache custa 0,1x. 1 escrita + 1 leitura tem média de 0,675x de custo por requisição (economiza 32%); 1 escrita + 10 leituras tem média de 0,205x (economiza 80%). O TTL de 1 hora cobra 2x pela escrita, então esse bloco precisa de duas leituras para sair no lucro. Regra prática: faça cache de qualquer coisa que você espera reutilizar pelo menos 3 vezes dentro do TTL; isso supera o ponto de equilíbrio em qualquer TTL.

```figure
prompt-cache-hit
```

## Construa na prática

### Passo 1: Prompt caching da Anthropic com marcadores explícitos

```python
import anthropic

client = anthropic.Anthropic()

SYSTEM = [
    {
        "type": "text",
        "text": "You are a senior Python reviewer. Follow the rubric exactly.\n\n" + RUBRIC_15K_TOKENS,
        "cache_control": {"type": "ephemeral"},
    }
]

def review(code: str):
    return client.messages.create(
        model="claude-opus-4-7",
        max_tokens=1024,
        system=SYSTEM,
        messages=[{"role": "user", "content": code}],
    )
```

O marcador `cache_control` diz à Anthropic para armazenar o bloco por 5 minutos. Reutilize dentro dessa janela e ele acerta; reutilize depois que expirar e ele escreve novamente.

**Campos de uso na resposta:**

```python
response = review(code_a)
response.usage
# InputTokensUsage(
#     input_tokens=120,
#     cache_creation_input_tokens=15023,   # paid at 1.25x
#     cache_read_input_tokens=0,
#     output_tokens=340,
# )

response_b = review(code_b)
response_b.usage
# cache_creation_input_tokens=0
# cache_read_input_tokens=15023           # paid at 0.1x
```

Verifique ambos os campos no CI — se `cache_read_input_tokens` permanecer em zero entre requisições, suas chaves de cache estão sofrendo drift.

### Passo 2: TTL estendido de uma hora

Para jobs em lote de longa duração, o padrão de 5 minutos expira entre os jobs. Defina `ttl`:

```python
{"type": "text", "text": RUBRIC, "cache_control": {"type": "ephemeral", "ttl": "1h"}}
```

O TTL de 1 hora custa 2x o prêmio de escrita (50% acima da linha de base em vez de 25%), mas se paga rápido em qualquer lote que reutilize o prefixo mais de 5 vezes.

### Passo 3: Caching automático da OpenAI

A OpenAI não te dá nada para configurar. Qualquer prefixo acima de 1.024 tokens que corresponda a uma requisição recente recebe um desconto de 50% automaticamente.

```python
from openai import OpenAI
client = OpenAI()

resp = client.chat.completions.create(
    model="gpt-5",
    messages=[
        {"role": "system", "content": SYSTEM_PROMPT},   # long and stable
        {"role": "user", "content": user_msg},
    ],
)
resp.usage.prompt_tokens_details.cached_tokens  # the discounted portion
```

A mesma regra de layout amigável ao cache se aplica. Duas coisas matam o cache da OpenAI que não matam o da Anthropic: mudar o campo `user` (usado como componente de chave de cache) e reordenar ferramentas.

### Passo 4: Context caching explícito do Gemini

O Gemini trata o cache como um objeto de primeira classe que você cria e nomeia:

```python
from google import genai
from google.genai import types

client = genai.Client()

cache = client.caches.create(
    model="gemini-3.8-flash",
    config=types.CreateCachedContentConfig(
        display_name="rubric-v3",
        system_instruction=RUBRIC,
        contents=[FEW_SHOT_EXAMPLES],
        ttl="3600s",
    ),
)

resp = client.models.generate_content(
    model="gemini-3.8-flash",
    contents=["Review this code:\n" + code],
    config=types.GenerateContentConfig(cached_content=cache.name),
)
```

O Gemini cobra armazenamento por token·hora enquanto o cache viver, e lê a ~25% da taxa normal de entrada. Esse é o formato certo quando você reutiliza o mesmo prompt gigante em muitas sessões ao longo de dias.

### Passo 5: medindo a taxa de acerto em produção

Veja `code/main.py` para um contador simulado de três provedores que acompanha contagens de escrita/leitura/miss e calcula o custo combinado por 1K requisições. Condicione implantações a uma taxa de acerto alvo — a maioria das configurações Anthropic em produção deve ver >80% de fração de leitura após o aquecimento.

## Armadilhas que ainda vão para produção em 2026

- **Timestamps dinâmicos no topo.** `"Current time: 2026-04-22 15:30:02"` no topo do system prompt. Toda requisição erra o cache. Mova timestamps para baixo do ponto de quebra do cache.
- **Reordenação de ferramentas.** Serialize ferramentas em uma ordem estável — uma reordenação de dicionário entre implantações quebra todo acerto.
- **Quase-duplicatas em texto livre.** "You are helpful." vs "You are a helpful assistant." — um byte de diferença = miss completo.
- **Blocos pequenos demais.** A Anthropic impõe um piso de 1.024 tokens (2.048 para Haiku). Blocos menores silenciosamente não entram no cache.
- **Dashboards de custo cegos.** Divida "tokens de entrada" em em cache vs não em cache. Caso contrário, uma queda de tráfego parece uma vitória de cache.

## Use na prática

A stack de caching de 2026:

| Situação | Escolha |
|----------|---------|
| Agente com system prompt estável de 10k+, muitos turnos | Anthropic `cache_control` com TTL de 5 min |
| Job em lote reutilizando um prefixo por 30+ minutos | Anthropic com `ttl: "1h"` |
| Endpoints serverless no GPT-5, sem infra customizada | OpenAI automático (apenas torne seu prefixo estável e longo) |
| Reutilização multidia de um corpus gigante de código/docs | Gemini explícito `CachedContent` |
| Fallback entre provedores | Mantenha o layout do prefixo cacheável idêntico entre provedores para que qualquer acerto funcione |

Combine com caching semântico (Fase 11 · 11) para a camada de mensagem do usuário: prompt caching lida com reutilização *idêntica em tokens*, caching semântico lida com reutilização *idêntica em significado*.

## Entregue

Salve `outputs/skill-prompt-caching-planner.md`:

```markdown
---
name: prompt-caching-planner
description: Design a cache-friendly prompt layout and pick the right provider caching mode.
version: 1.0.0
phase: 11
lesson: 15
tags: [llm-engineering, caching, cost]
---

Given a prompt (system + tools + few-shot + retrieval + history + user) and a usage profile (requests per hour, TTL needed, provider), output:

1. Layout. Reordered sections with a single cache breakpoint marked; explain which sections are stable, which are volatile.
2. Provider mode. Anthropic cache_control, OpenAI automatic, or Gemini CachedContent. Justify from TTL and reuse pattern.
3. Break-even. Expected reads per write within TTL; net cost vs no-cache with math.
4. Verification plan. CI assertion that cache_read_input_tokens > 0 on the second identical request; dashboard split by cached vs uncached tokens.
5. Failure modes. List the three most likely reasons the cache will miss in this setup (dynamic timestamp, tool reorder, near-duplicate text) and how you will prevent each.

Refuse to ship a cache plan that places a dynamic field above the breakpoint. Refuse to enable 1h TTL without a reuse count that makes the 2x write premium pay back.
```

## Exercícios

1. **Fácil.** Pegue uma conversa de 10 turnos com um system prompt de 5.000 tokens contra o Claude. Execute sem `cache_control` e depois com. Relate a fatura de tokens de entrada para cada caso.
2. **Médio.** Escreva um harness de testes que, dado um template de prompt e um log de requisições, calcula a taxa de acerto esperada e a economia em dólares por provedor (Anthropic 5m, Anthropic 1h, OpenAI automático, Gemini explícito).
3. **Difícil.** Construa um otimizador de layout: dado um prompt e uma lista de campos marcados como `stable=True/False`, reescreva o prompt para colocar um único ponto de quebra de cache na posição máxima amigável ao cache sem perder informação. Verifique em um endpoint real da Anthropic.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Prompt caching | "Deixa prompts longos baratos" | Reutilizar um KV-cache do lado do provedor para prefixos correspondentes; 50-90% de desconto em tokens de entrada repetidos. |
| `cache_control` | "O marcador da Anthropic" | Atributo de bloco de conteúdo que declara "tudo até aqui é cacheável"; `{"type": "ephemeral"}`. |
| Escrita de cache | "Pagar o prêmio" | A primeira requisição que popula o cache; cobrada a ~1,25x da taxa de entrada na Anthropic, gratuita na OpenAI. |
| Leitura de cache | "O desconto" | Requisições subsequentes correspondentes ao prefixo; cobradas a 10% (Anthropic), 50% (OpenAI), ~25% (Gemini). |
| TTL | "Quanto tempo vive" | Segundos que o cache permanece aquecido; padrão de 5m na Anthropic (extensível 1h), melhor esforço até 1h na OpenAI, definido pelo usuário no Gemini. |
| TTL estendido | "Cache de 1 hora da Anthropic" | `{"type": "ephemeral", "ttl": "1h"}`; prêmio de escrita 2x, mas vale a pena para reutilização em lote. |
| Correspondência de prefixo | "Por que meu cache errou" | Caches só acertam quando cada token do início até o ponto de quebra é idêntico byte a byte. |
| Context caching (Gemini) | "O explícito" | Objeto de cache nomeado e cobrado por armazenamento do Google; melhor para reutilização multidia de grandes corpora. |

## Leitura complementar

- [Anthropic — Prompt caching](https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching) — `cache_control`, TTL de 1h, tabelas de ponto de equilíbrio.
- [OpenAI — Prompt caching](https://platform.openai.com/docs/guides/prompt-caching) — correspondência automática de prefixo.
- [Google — Context caching](https://ai.google.dev/gemini-api/docs/caching) — API `CachedContent` e preços de armazenamento.
- [Anthropic engineering — Prompt caching for long-context workloads](https://www.anthropic.com/news/prompt-caching) — post original de lançamento com números de latência.
- Fase 11 · 05 (Engenharia de Contexto) — onde fatiar o prompt para que o cache possa encaixar.
- Fase 11 · 11 (Caching e Custo) — combine prompt caching com um cache semântico nas mensagens do usuário.
- [Pope et al., "Efficiently Scaling Transformer Inference" (2022)](https://arxiv.org/abs/2211.05102) — o modelo de memória KV-cache que o prompt caching expõe aos usuários; explica por que um prefixo em cache é ~10× mais barato de reler do que recomputar.
- [Agrawal et al., "SARATHI: Efficient LLM Inference by Piggybacking Decodes with Chunked Prefills" (2023)](https://arxiv.org/abs/2308.16369) — prefill é a fase que o prompt caching encurta; este artigo explica por que o TTFT cai drasticamente no acerto de cache enquanto o TPOT não é afetado.
- [Leviathan et al., "Fast Inference from Transformers via Speculative Decoding" (2023)](https://arxiv.org/abs/2211.17192) — o prompt caching senta ao lado de decodificação especulativa, Flash Attention e MQA/GQA como alavancas que dobram a curva de custo de inferência; leia este para as outras três.
