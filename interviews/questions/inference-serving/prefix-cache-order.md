---
id: prefix-cache-order
title: Por que um ID no topo do prompt mata o cache
card: inference-serving
kind: debug
level: 2
roles: [inference-engineer, applied-ai-engineer, agentic-ai-engineer]
rounds: [debugging, ml-depth]
tags: [prefix-cache, kv-cache, ttft, prompt-layout]
minutes: 8
lessons: [phases/17-infrastructure-and-production/06-sglang-radixattention]
manuals: [sglang-101#s-prefix-friendly-prompts, vllm-101#s-make-repeated-prompts-hit-the-prefix-cache]
practice: []
cheatsheet: [sglang-serving, serving-engines-compared]
related: [scenarios/prefix-cache-inflated-benchmark]
updated: 2026-11-03
---

Toda requisição para o seu serviço começa com o mesmo system prompt longo, e o prefix cache está ligado. O servidor relata quase nenhum token em cache, e o primeiro token é lento. Na semana passada um colega adicionou um ID de requisição no início do system prompt para rastreamento. O que aconteceu e o que você muda?

## Short answer

O prefix cache casa um prompt a partir do seu primeiro token e para no primeiro token que difere. Um ID novo no início faz todo token seguinte dar miss, então o servidor recalcula o prompt inteiro em cada requisição. Mova as partes que nunca mudam para a frente e coloque o ID depois delas. Depois comprove a correção com os contadores de tokens em cache.

## Full answer

### Por que a posição importa

Os valores de atenção de cada token dependem de todos os tokens anteriores. Portanto um cache só pode reutilizar um token quando todo o prefixo antes dele é igual. A árvore radix do SGLang compara tokens a partir do primeiro e para na primeira diferença. O vLLM faz o mesmo com blocos de 16 tokens. Ele cacheia apenas blocos cheios e para no primeiro bloco que difere.

### Quanto custa

O manual do SGLang mediu um system prompt de 2,999 tokens em três layouts:

| Layout | TTFT mediano | Tokens em cache medianos |
|---|---|---|
| O mesmo prompt toda vez | 45.1 ms | 2998.0 |
| Um ID aleatório no início | 1255.3 ms | 5 |
| O mesmo ID no final | 88.2 ms | 2985 |

Com o ID no início, apenas os 5 tokens antes dos dígitos aleatórios casaram. O primeiro token levou 28 vezes mais tempo. Com o ID no final, o custo foi 43 ms.

### A correção

1. Coloque as partes que nunca mudam primeiro: o system prompt, os schemas de tools e as instruções fixas.
2. Coloque as partes que mudam raramente em seguida, como os documentos de uma sessão.
3. Coloque as partes que mudam em toda requisição por último: a pergunta do usuário, a hora e o ID da requisição.
4. Envie o ID de rastreamento em um header ou em um campo da requisição, não no texto do prompt.

Verifique o chat template também. Alguns templates colocam a data dentro do system prompt.

### A prova

No vLLM, leia `vllm:prefix_cache_hits` e `vllm:prefix_cache_queries` em `/metrics`. Os acertos divididos pelas consultas são a taxa de acerto. No SGLang, inicie o servidor com `--enable-cache-report` e leia `usage.prompt_tokens_details.cached_tokens` em cada resposta. Um bom layout mostra quase todo token do prompt em cache após a primeira requisição.

## Follow-ups

- **Level 2:** A taxa de acerto ainda está baixa após a correção. Qual é a próxima causa a verificar? Expected: um pool cheio, porque o cache guarda blocos antigos apenas até que uma requisição em execução precise da memória.
- **Level 2:** Onde em uma requisição de chat uma mudança custa menos? Expected: na mensagem mais recente, porque o template a coloca por último, então apenas essa mensagem é recalculada.
- **Level 3:** Dois locatários enviam o mesmo system prompt. Qual é o risco e qual é o controle no vLLM? Expected: um locatário pode inferir pela temporização o que o outro enviou. Envie um `cache_salt` diferente para cada locatário, para que suas requisições nunca compartilhem blocos.
- **Level 3:** Uma equipe ajusta as camadas de cache e a política de despejo, e a taxa de acerto não se move. O que você verifica primeiro? Expected: o texto do prompt, procurando um valor que muda a cada requisição perto do início, como um hash aleatório ou um timestamp.

## Wrong answers

- "Dê mais memória ao cache." Um pool maior guarda mais blocos, mas um prompt que difere nos primeiros tokens não tem bloco para reutilizar.
- "O cache casa a maior parte compartilhada em qualquer lugar do prompt." O cache casa apenas a partir do primeiro token, então uma parte compartilhada após uma diferença nunca dá acerto.
- "Ligue o cache hierárquico." Uma segunda camada armazena mais prefixos. Ela não consegue casar um prefixo que é diferente em toda requisição.

## Taught in

A [seção de prompts amigáveis a prefixo](../../../manuals/sglang-101/sections/3-4-prefix-friendly-prompts.md) mede os três layouts, a [seção de prefix cache do vLLM](../../../manuals/vllm-101/sections/3-2-make-repeated-prompts-hit-the-prefix-cache.md) traz os contadores, e a [lição de RadixAttention](../../../phases/17-infrastructure-and-production/06-sglang-radixattention/) constrói a árvore radix.
