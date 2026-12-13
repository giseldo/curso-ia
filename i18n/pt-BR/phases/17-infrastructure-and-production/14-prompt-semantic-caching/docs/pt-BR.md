# Economia de prompt caching e semantic caching

> **Snapshot de preços datado de 2026-04.** As afirmações numéricas abaixo refletem as tabelas de preços dos fornecedores na data de publicação desta lição; verifique nos docs linkados antes de citá-las adiante.

> O cache acontece em duas camadas. O cache de prompt/prefixo L2 (nível do provedor) reutiliza o KV de atenção para prefixos repetidos — a documentação de prompt caching da Anthropic anuncia até 90% de redução de custo e 85% de redução de latência em prompts longos; para o Claude 3.5 Sonnet, leituras de cache custam US$ 0,30/M contra US$ 3,00/M sem cache, com TTL de 5 minutos e um prêmio de escrita de 2x para a opção de TTL de 1 hora (docs.anthropic.com, 2026-04). O prompt caching da OpenAI se aplica automaticamente a prompts ≥1024 tokens e precifica a entrada em cache com cerca de 90% de desconto em relação à entrada nova (platform.openai.com, 2026-04); a taxa exata por modelo depende da tabela de preços vigente. O semantic caching L1 (nível de aplicação) dispensa o LLM por completo em acertos de similaridade de embeddings. A "acurácia de 95%" dos fornecedores se refere à correção da correspondência, não à taxa de acerto — taxas de acerto reportadas em produção vão de 10% (chat aberto) até 70% (FAQ estruturado), com agentes de voz em um conjunto fixo de prompts reportando 50-80%; nenhum provedor publica uma linha de base oficial, então trate isso como telemetria da comunidade, não como garantia. As armadilhas de produção: a paralelização mata o cache (N requisições paralelas emitidas antes da primeira escrita no cache podem inflar o gasto várias vezes) e conteúdo dinâmico dentro do prefixo impede qualquer acerto. A ProjectDiscovery reportou ter ido de 7% a 74% de taxa de acerto (2025-11) ao mover texto dinâmico para fora do prefixo cacheável.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, simulador de brinquedo de cache em duas camadas)
**Pré-requisitos:** Fase 17 · 04 (Internos de engines de serving), Fase 17 · 06 (RadixAttention do SGLang)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir o cache de prompt/prefixo L2 (reuso de KV no provedor) do semantic caching L1 (bypass do LLM em prompts similares).
- Explicar a marcação explícita `cache_control` da Anthropic e as duas opções de TTL (5 min vs 1 hora) com seus multiplicadores de preço.
- Calcular a economia mensal esperada dados a taxa de acerto, o mix de prompt/resposta e os preços dos tokens.
- Nomear o antipadrão de paralelização que infla contas em 5-10x e o antipadrão de conteúdo dinâmico que derruba a taxa de acerto.

## O problema

Você adiciona prompt caching ao seu serviço de RAG. A conta continua igual. Você mede a taxa de acerto; é 7%. Seus prompts parecem estáticos, mas não são — o prompt de sistema inclui a data atual formatada até o minuto, um ID de requisição e uma reordenação aleatória de exemplos para diversidade. Toda requisição escreve uma nova entrada no cache e lê zero.

Separadamente, seu agente executa dez chamadas de ferramenta em paralelo por pergunta do usuário. As dez chegam ao provedor antes que a primeira escrita no cache termine. Dez escritas, zero leituras. Sua conta é 5-10x o que "com cache" deveria custar.

Cache é um protocolo, não uma flag. Duas camadas, dois modos de falha diferentes.

## O conceito

### L2 — cache de prompt/prefixo do provedor

O provedor armazena o KV de atenção de um prefixo cacheável e o reutiliza na próxima requisição que combine com o prefixo. Você paga um custo de escrita uma vez, e as leituras são quase gratuitas.

**Anthropic (séries Claude 3.5 / 3.7 / 4)**: marcador explícito `cache_control` na requisição. Você marca quais blocos são cacheáveis. TTL: 5 minutos (a escrita custa 1,25x a base) ou 1 hora (a escrita custa 2x a base). Leituras de cache: US$ 0,30/M no Claude 3.5 Sonnet vs US$ 3,00/M sem cache — 10x mais barato (docs.anthropic.com, em 2026-04). As taxas diferem por modelo (Opus/Haiku são publicados separadamente); sempre confira a página de preços vigente.

**OpenAI**: cache automático para prompts ≥1024 tokens (platform.openai.com, 2026-04). Sem flag explícita. A entrada em cache é cerca de 10x mais barata que a nova nas tabelas atuais de gpt-4o/gpt-5. Nem a documentação nem as notas de versão publicam uma linha de base oficial de taxa de acerto; relatos da comunidade se concentram em 30–60% com design cuidadoso de prompt. Monitore `usage.cached_tokens` para medir a sua.

**Google (Gemini)**: context caching via API explícita; o contexto de 1M tokens faz o cache compensar ainda mais.

**Auto-hospedado (vLLM, SGLang)**: a Fase 17 · 06 cobre o RadixAttention — o mesmo padrão na sua própria computação.

### L1 — semantic caching em nível de aplicação

Antes de chamar o LLM, faça o hash do prompt, gere o embedding e procure uma requisição em cache semelhante (similaridade de cosseno acima de um limiar, tipicamente 0,95+). No acerto, retorne a resposta em cache. Na falha, chame o LLM e armazene o resultado.

Open-source: Redis Vector Similarity, GPTCache, Qdrant. Comercial: Portkey Cache, Helicone Cache.

As alegações de acurácia dos fornecedores se referem a quantas vezes a resposta em cache devolvida era semanticamente apropriada — não a quantas vezes você acerta. Taxas de acerto em produção:

- Chat aberto: 10-15%.
- FAQ estruturado / suporte: 40-70%.
- Perguntas de código: 20-30% (pequenas variantes matam os acertos).
- Agentes de voz repetindo prompts: 50-80% (a normalização de voz fixa o conjunto).

### O antipadrão da paralelização

Seu agente faz 10 chamadas de ferramenta em paralelo. As 10 têm o mesmo prompt de sistema de 4K tokens. As escritas no cache da Anthropic são por requisição; a primeira escrita termina cerca de 300 ms depois que o provedor vê o prompt. As requisições 2-10 chegam na mesma janela de milissegundos e cada uma vê uma falha de cache. Você paga 10 prêmios de escrita e 0 descontos de leitura.

Solução: faça batch com sequencial-primeiro — faça a requisição 1 sozinha e dispare 2-10 depois que o cache da 1 for populado. Adiciona 300 ms à primeira chamada de ferramenta; evita a inflação de 5-10x na conta.

### O antipadrão do conteúdo dinâmico

Seu prompt de sistema é assim:

```
You are a helpful assistant. The current time is 14:32:17.
User ID: abc123. Today is Tuesday...
```

Toda requisição é única. Toda requisição escreve. Zero acertos.

Solução: mova tudo que é realmente estático para o prefixo cacheável; anexe o conteúdo dinâmico depois da fronteira do cache:

```
[cacheable]
You are a helpful assistant. [rules, examples, instructions]
[/cacheable]
[dynamic, not cached]
Current time: 14:32:17. User: abc123.
```

A ProjectDiscovery foi de 7% para 74% de taxa de acerto de cache assim e publicou a anatomia.

### Empilhe batch + cache em cargas noturnas

As Batch APIs (Fase 17 · 15) dão 50% de desconto com prazo de 24 horas. A entrada em cache por cima rende ~10x sobre isso. Cargas noturnas de classificação, rotulagem e geração de relatórios podem cair para ~10% do custo síncrono sem cache ao empilhar.

### Números que você deve lembrar

Os preços foram capturados em 2026-04 dos docs dos fornecedores linkados e mudam a cada poucos meses — reverifique antes de confiar neles.

- Leitura em cache da Anthropic: US$ 0,30/M no Claude 3.5 Sonnet, cerca de 10x mais barato que a entrada nova (docs.anthropic.com).
- Prêmio de escrita de cache da Anthropic: 1,25x (TTL de 5 min) ou 2x (TTL de 1 hora).
- Auto-cache da OpenAI: aplica-se a prompts ≥1024 tokens; entrada em cache precificada em cerca de 10% da entrada nova nas tabelas atuais (platform.openai.com).
- Taxa de acerto do semantic cache (relatada pela comunidade): ~10% em chat aberto; até ~70% em FAQ estruturado; 50-80% em agentes de voz com conjunto fixo de prompts. Não é uma linha de base documentada por fornecedor.
- ProjectDiscovery: 7% → 74% de taxa de acerto ao mover o dinâmico para fora do prefixo (blog do projeto, 2025-11).
- Antipadrão da paralelização: relatos típicos de inflação de 5–10x na conta quando N requisições paralelas perdem a primeira escrita no cache.

```figure
semantic-cache-hit
```

## Use na prática

`code/main.py` simula o cache L1 + L2 em cargas mistas. Reporta taxas de acerto, conta e mostra a penalidade da paralelização.

## Entregue

Esta lição produz `outputs/skill-cache-auditor.md`. Dados o template de prompt e o tráfego, audita a cacheabilidade e recomenda uma reestruturação.

## Exercícios

1. Execute `code/main.py`. Alterne a flag de paralelização. Quanto a conta muda?
2. Seu prompt de sistema tem uma data. Mova-a para fora. Mostre a conta da taxa de acerto antes/depois.
3. Calcule o break-even do TTL de 1 hora (escrita 2x) vs TTL de 5 minutos (escrita 1,25x) dada a sua taxa de chegada de requisições.
4. O semantic cache com limiar de 0,95 acerta 20%. Com 0,85 acerta 50%, mas você vê respostas em cache incorretas. Escolha o limiar certo e justifique.
5. Você faz batch de 10 subconsultas paralelas por pergunta do usuário. Reescreva para ser amigável ao cache sem adicionar latência ponta a ponta.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Cache de prompt L2 | "cache de prefixo" | O provedor armazena o KV de um prefixo repetido |
| `cache_control` | "marcador de cache da Anthropic" | Atributo explícito que marca blocos cacheáveis |
| Prêmio de escrita no cache | "taxa de escrita" | Custo extra da primeira falha-para-cache (1,25x ou 2x) |
| Semantic cache L1 | "cache de embeddings" | Hash e embedding em nível de app antes de chamar o LLM |
| GPTCache | "lib de cache de LLM" | Biblioteca OSS popular de cache L1 |
| Taxa de acerto de cache | "acertos / total" | Fração de requisições atendidas pelo cache |
| Antipadrão da paralelização | "a armadilha das N escritas" | N requisições paralelas perdem o cache N vezes |
| Armadilha do conteúdo dinâmico | "a armadilha da hora no prompt" | Bytes dinâmicos no prefixo matam a taxa de acerto |
| RadixAttention | "cache intra-réplica" | Implementação de cache de prefixo do SGLang |

## Leituras adicionais

- [Anthropic Prompt Caching](https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching) — semântica oficial do `cache_control` e dos TTLs.
- [OpenAI Prompt Caching](https://platform.openai.com/docs/guides/prompt-caching) — comportamento do cache automático e elegibilidade.
- [TianPan — Semantic Caching for LLMs Production](https://tianpan.co/blog/2026-04-10-semantic-caching-llm-production)
- [ProjectDiscovery — Cut LLM Costs 59% With Prompt Caching](https://projectdiscovery.io/blog/how-we-cut-llm-cost-with-prompt-caching)
- [DigitalOcean / Anthropic — Prompt Caching](https://www.digitalocean.com/blog/prompt-caching-with-digital-ocean)
