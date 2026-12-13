---
id: request-id-at-prompt-start
title: Um ID de requisição que abre o prompt
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, applied-ai-engineer, agentic-ai-engineer]
rounds: [debugging, ml-depth]
tags: [prefix-cache, prompt-layout, radix-cache, cached-tokens, ttft]
minutes: 15
lessons: [phases/17-infrastructure-and-production/06-sglang-radixattention]
manuals: [sglang-101#s-prefix-friendly-prompts, sglang-101#s-radixcache, vllm-101#s-make-repeated-prompts-hit-the-prefix-cache]
practice: []
cheatsheet: [sglang-serving]
related: [scenarios/prefix-cache-inflated-benchmark, inference-serving/prefix-cache-order]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória, e uma GB10 como segunda máquina
source:
  - manuals/sglang-101/capture/gpu/out-l4/cache-experiment.txt
  - manuals/sglang-101/capture/gpu/out-l4/server-default.log
  - manuals/sglang-101/capture/gpu/out-gb10/cache-experiment.txt
  - manuals/sglang-101/sections/3-4-prefix-friendly-prompts.md
---

## Situation

Um produto de agente envia toda requisição através de um relay. Para rastreamento, o relay coloca uma nova primeira linha no system prompt, no formato `Request id <hex>.`, com um valor novo em cada chamada. O system prompt em si tem 2,999 tokens de comprimento e nunca muda. O time serve `Qwen/Qwen3-8B` com SGLang em uma L4, com `--enable-cache-report` ligado.

Usuários reportam que o primeiro token leva cerca de dois segundos em todo turno, mesmo quando repetem uma pergunta. O time dobra a fração de memória, testa outra política de despejo e liga o cache hierárquico. A espera não muda. O endpoint de métricas reporta uma taxa de acerto de cache perto de zero.

## Evidence

- [cinco requisições cujo system prompt começa com um id de requisição](evidence/id-at-start.txt)
- [as mesmas cinco requisições com um system prompt estável](evidence/stable-prompt.txt)
- [o mesmo id de requisição movido para o final do system prompt](evidence/id-at-end.txt)
- [o log do scheduler enquanto as três formas passavam](evidence/scheduler-view.txt)
- [o resumo do mesmo experimento em uma GB10 com um modelo maior](evidence/second-machine.txt)

## Questions

1. A primeira listagem mostra cinco requisições. O que a contagem de tokens em cache diz sobre onde a correspondência parou?
2. Como a árvore radix faz o casamento de um prompt, e por que nada depois da primeira diferença pode bater?
3. Na terceira listagem o id vem por último no prompt. Preveja a contagem de tokens em cache antes de lê-la, depois explique a diferença.
4. Quais três lugares podem confirmar um hit ou um miss em um servidor em execução, do mais próximo da requisição ao mais geral?
5. O time ajustou primeiro os tiers de cache e a política de despejo. Por que nenhuma dessas configurações ajudou, e em qual ordem você muda prompts e flags do servidor?

## Walkthrough

Leia a primeira listagem um campo de cada vez. Cada requisição envia cerca de 3,030 tokens de prompt e o servidor reporta `cached_tokens` de 3 a 6. O primeiro token leva de 900.0 a 916.2 ms em toda rodada. Assim, cada requisição paga o prefill completo do system prompt, e os únicos tokens que o cache encontrou são os poucos que vêm antes dos dígitos hex aleatórios.

A segunda listagem é o controle. A mesma pergunta após um system prompt estável reporta 2,998 tokens em cache de 2,999 a partir da segunda rodada, e o primeiro token chega em 80.5 a 81.2 ms. A primeira rodada mostra 3 tokens em cache e 913.2 ms, porque preencheu o cache. Portanto o servidor e o modelo conseguem atender esse prompt cerca de onze vezes mais rápido quando o prompt coincide.

A terceira listagem move o mesmo id aleatório para o final do system prompt. A contagem sobe para 2,983 a 2,987 tokens em cache. Após a primeira rodada, o primeiro token leva de 91.8 a 92.0 ms. Os tokens são quase os mesmos nas três formas. Apenas a ordem difere. A árvore radix compara tokens a partir do primeiro e para na primeira diferença. Nada após uma diferença pode coincidir, porque os valores de atenção de todo token posterior dependem de todo token anterior. Um cache que reutilizasse os tokens posteriores devolveria respostas erradas.

O log do scheduler mostra a mesma história pelo lado do servidor. As rodadas estáveis registram `#cached-token: 2998` com um token novo. Depois, cinco lotes de prefill registram cerca de 3,025 a 3,029 tokens novos com 3 a 6 em cache. Então as rodadas com id no final registram 45 a 50 tokens novos com 2,983 a 2,987 em cache. A última listagem repete o experimento em uma GB10 com um modelo mixture-of-experts. Os tempos são diferentes, 632.2 ms contra 44.75 ms, e as contagens de tokens em cache são iguais: 6 contra 2,998.

## Resolution

O relay colocava um valor variável no início da única parte do prompt que toda requisição compartilha. Uma única edição resolveu. Tire o id de rastreamento do system prompt e envie-o como metadado da requisição, ou coloque-o no final. Em nossa medição na L4 o primeiro token mediano caiu de 908.3 ms com o id no início para 92.0 ms com o id no final, e a contagem mediana de tokens em cache subiu de 5 para 2,986 de cerca de 3,030.

Prove a correção em três lugares. Inicie o servidor com `--enable-cache-report` e leia `cached_tokens` no bloco de uso de cada resposta. Leia `#cached-token` em cada linha `Prefill batch` do log do scheduler. Leia `sglang:cache_hit_rate` em `/metrics`. No vLLM, leia `vllm:prefix_cache_hits_total` e `vllm:prefix_cache_queries_total`. As configurações de cache que o time mudou primeiro não eram o problema, porque nenhuma política de despejo ou tier no host consegue casar tokens que diferem desde o início.

## Wrong turns

- "Aumente a fração de memória para o cache guardar mais." O pool não estava cheio. Os misses vieram da ordem do prompt, então um pool maior guarda mais blocos com os quais nada casa.
- "Ligue o cache hierárquico." Um tier no host guarda prefixos despejados, e nada foi despejado. O prefixo nunca casou desde o começo.
- "A taxa de acerto é baixa porque as perguntas diferem." A pergunta tem cerca de 30 tokens no final de um prompt de 2,999 tokens. Uma pergunta variável custa cerca de 30 tokens de prefill, não 2,999.
- "Faça hash do system prompt e roteie por ele." Roteamento importa quando vários servidores dividem o tráfego, mas aqui era um servidor só, e o prompt já diferia em toda requisição antes de o roteamento poder ajudar.

## Generalize

Trate o layout do prompt como parte do sistema de serving. Coloque o conteúdo que nunca muda primeiro, o conteúdo que muda por sessão em seguida e o conteúdo que muda por requisição por último. Mantenha ids, timestamps, hashes e seeds aleatórias fora do system prompt, e mantenha definições de ferramentas e chaves JSON em uma ordem fixa. Antes de mudar qualquer flag de cache, leia a contagem de tokens em cache nas suas requisições reais. Uma correção de prompt pode recuperar uma taxa de acerto que nenhuma flag de servidor consegue.

## Taught in

O manual do SGLang mede as três formas de prompt na [página de prompts amigáveis a prefixo](../../../manuals/sglang-101/sections/3-4-prefix-friendly-prompts.md) e explica a árvore na [página do RadixCache](../../../manuals/sglang-101/sections/3-3-radixcache.md), o manual do vLLM traz a mesma regra na [página de prefix cache](../../../manuals/vllm-101/sections/3-2-make-repeated-prompts-hit-the-prefix-cache.md), e a [lição de RadixAttention](../../../phases/17-infrastructure-and-production/06-sglang-radixattention/docs/en.md) constrói o mecanismo do zero.
