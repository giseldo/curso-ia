---
id: shared-prefix-first
title: Por que a parte compartilhada do prompt vai primeiro
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-depth]
tags: [prefix-cache, radix-cache, kv-cache, ttft, prompt-order]
minutes: 8
lessons: [phases/17-infrastructure-and-production/06-sglang-radixattention]
manuals: [vllm-101#s-make-repeated-prompts-hit-the-prefix-cache, sglang-101#s-prefix-friendly-prompts, sglang-101#s-radixcache]
practice: []
cheatsheet: []
related: [inference-serving/prefix-cache-order, inference-serving/low-hit-rate-with-a-stable-template]
updated: 2026-11-03
---

Toda requisição para o seu serviço de chat repete o mesmo system prompt longo, e o motor tem prefix caching ligado por padrão. O que decide se a próxima requisição reutiliza o trabalho da última? Como você organizaria o prompt e como mostraria um acerto com um número em vez de um palpite?

## Short answer

O cache casa tokens a partir do primeiro em diante e para na primeira diferença, então um acerto precisa dos mesmos tokens na mesma ordem no início do prompt. Coloque as partes que nunca mudam primeiro, as partes que mudam por sessão em seguida, e a pergunta, a hora e qualquer ID de requisição por último. Comprove o acerto pelo servidor: o campo `cached_tokens` no bloco `usage`, a contagem `#cached-token` na linha de log de prefill ou os contadores de prefix cache em `/metrics`.

## Full answer

### O que um acerto economiza

Na nossa L4 com Qwen/Qwen3-8B, o vLLM 0.31.0 rodou 4 grupos de 16 prompts em 8 usuários. Os prompts de um grupo compartilhavam um system prompt do comprimento na tabela, depois adicionavam uma pergunta de 128 tokens e pediam 64 tokens de volta.

| Tokens de prompt compartilhados | TTFT mediano, cache ligado | TTFT mediano, cache desligado |
|---|---|---|
| nenhum | 408 ms | 392 ms |
| 256 | 488 ms | 753 ms |
| 1,024 | 396 ms | 1,213 ms |
| 2,048 | 410 ms | 2,550 ms |
| 4,096 | 375 ms | 13,353 ms |

Com o cache ligado, o primeiro token levou cerca de 400 ms em todo comprimento. Sem ele, o primeiro token cresceu com a parte compartilhada, porque toda requisição recalculou o prompt inteiro. A linha de 1,024 é a comparação mais limpa, porque ambas as execuções mantiveram 1,410 MHz ou mais; ali o cache cortou o primeiro token cerca de 3 vezes e deu 50 por cento mais saída. O SGLang 1.0 na mesma placa deu o mesmo formato: 486 ms contra 14,537 ms em 4,096 tokens compartilhados, com a execução sem cache com throttling para 975 MHz.

### Por que a ordem decide

Os valores de atenção de todo token dependem de todo token anterior. Um cache que reutilizasse tokens após uma mudança devolveria respostas erradas, então o prefix caching é exato por construção e implacável pela mesma construção. No vLLM o casamento roda um bloco de 16 tokens por vez e apenas blocos cheios são cacheados: uma parte compartilhada de 20 tokens dá um bloco em cache, e os últimos 4 tokens são calculados toda vez. No SGLang a árvore radix casa token por token, e o último token do prompt sempre passa pelo prefill, porque o modelo precisa de seus logits para amostrar o primeiro token de saída. Um prompt de 2,999 tokens reportou 2,998 tokens em cache.

### A ordem

1. As partes que nunca mudam: o system prompt, os schemas de tools em ordem fixa, as instruções fixas.
2. As partes que mudam raramente: os documentos de uma sessão, os turnos anteriores, enviados sem alteração.
3. As partes que mudam em toda requisição: a pergunta do usuário, a hora, o ID da requisição.

Verifique o chat template também. Alguns templates colocam a data dentro do system prompt. Um objeto JSON cujas chaves mudam de ordem é uma sequência de tokens diferente.

### Comprove o acerto

- vLLM: `vllm:prefix_cache_hits_total` dividido por `vllm:prefix_cache_queries_total` de `/metrics`, e a linha de log que imprime `Prefix cache hit rate`, que marcou 87.2 por cento no meio da execução com prefixo compartilhado.
- SGLang: inicie com `--enable-cache-report` e leia `cached_tokens` no bloco `usage`, leia `#cached-token` e `#new-token` em toda linha `Prefill batch`, ou leia o medidor `sglang:cache_hit_rate`, que marcou 0.94 após o benchmark de prefixo compartilhado e 0.0 com o cache desligado.

Se a taxa de acerto estiver baixa, a ordem do prompt é quase sempre a causa. Um pool cheio é a próxima causa, porque o cache mantém blocos antigos apenas até uma requisição em execução precisar da memória. O roteamento é a terceira: com vários servidores, uma requisição que cai em um servidor sem seu prefixo dá miss qualquer que seja o prompt, e um relato subiu sua taxa de acerto de 64.7 para 92.1 por cento roteando cada conversa para o mesmo servidor.

### Mantenha locatários separados

Dois usuários com o mesmo prefixo compartilham blocos, e a temporização de um pode revelar o que o outro enviou. Um campo `cache_salt` por locatário entra na chave do bloco, então salts diferentes nunca compartilham. O adaptador LoRA também faz parte da chave.

## Follow-ups

- **Level 2:** No vLLM toda requisição começa com os mesmos 20 tokens. Quantos vêm do cache? Expected: 16, um bloco cheio; os últimos 4 são calculados toda vez porque apenas blocos cheios são cacheados.
- **Level 3:** O prompt é estável, um servidor acerta bem e a frota ainda dá miss. Cite duas causas fora do prompt. Expected: um pool cheio que descarta blocos antes que a próxima requisição chegue, e um roteador que envia uma sessão para um servidor que nunca viu seu prefixo; roteamento fixo (sticky) moveu um relato de 64.7 para 92.1 por cento.
- **Level 3:** Por que o SGLang relata 2,998 tokens em cache em uma entrada de 2,999 e nunca 2,999? Expected: o último token do prompt sempre passa pelo prefill, porque o modelo precisa de seus logits para amostrar o primeiro token de saída.
- **Level 4:** Um cliente escreve um snapshot da lista de tarefas no final do system prompt e o atualiza a cada turno. O que a árvore faz? Expected: toda atualização muda o system prompt, então todo token depois dele dá miss, incluindo todo o histórico atrás dele; no incidente do manual isso invalidou mais de 100,000 tokens por turno, e a correção é mover o snapshot para depois do histórico ou para metadados da requisição.

## Wrong answers

- "O cache está ligado, então prompts repetidos acertam." A correspondência é exata a partir do primeiro token; um timestamp, um ID de requisição ou uma lista de ferramentas reordenada perto do início faz todo bloco seguinte dar miss, e um ID aleatório no início casou apenas 5 tokens de um prompt de 3,034 tokens.
- "Coloque a pergunta do usuário primeiro para o modelo lê-la primeiro." A pergunta muda em toda requisição, então o system prompt compartilhado atrás dela nunca casa; coloque a parte fixa primeiro e a pergunta por último.
- "Desligue o cache para um benchmark justo." O cache fica ligado em produção, então o teste precisa zerá-lo entre execuções, não removê-lo; com ele desligado o primeiro token em 4,096 tokens compartilhados levou 13,353 ms no vLLM e 14,706 ms no SGLang.
- "Meça a taxa de acerto pelo tempo de resposta do cliente." Leia-a do servidor, no bloco usage, na linha de prefill ou nos contadores; uma segunda resposta mais rápida também pode vir de uma GPU mais quente ou fria.

## Taught in

[Faça prompts repetidos acertarem o prefix cache](../../../manuals/vllm-101/sections/3-2-make-repeated-prompts-hit-the-prefix-cache.md), [Prompts amigáveis a prefixo](../../../manuals/sglang-101/sections/3-4-prefix-friendly-prompts.md) e [RadixCache](../../../manuals/sglang-101/sections/3-3-radixcache.md) medem o cache em ambos os motores, e [a lição de RadixAttention](../../../phases/17-infrastructure-and-production/06-sglang-radixattention/docs/en.md) traz a regra de ordenação.
