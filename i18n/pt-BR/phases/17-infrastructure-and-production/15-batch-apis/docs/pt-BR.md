# Batch APIs — o desconto de 50% como padrão da indústria

> Todo grande provedor oferece uma API de batch assíncrona com 50% de desconto e prazo de ~24 horas. OpenAI, Anthropic, Google e a maioria das plataformas de inferência (camada batch da Fireworks, batch da Together) implementam o mesmo padrão. Empilhe batch com prompt caching e os pipelines noturnos caem para ~10% do custo síncrono sem cache. A regra é brutalmente simples: se tolera horas de latência, pertence ao batch. Pipelines de geração de conteúdo, classificação de documentos, extração de dados, geração de relatórios, rotulagem em massa, tagging de catálogo — qualquer coisa que tolere 24 horas de latência é dinheiro deixado na mesa até migrar para batch. O padrão de produção de 2026 é triar toda nova carga de LLM em três faixas: interativa (síncrona com cache), semi-interativa (fila assíncrona com fallback), batch (noturna, com entrada em cache empilhada). Cargas que fingem ser interativas mas toleram minutos de latência são as que mais desperdiçam.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, simulador de brinquedo de custo batch vs síncrono)
**Pré-requisitos:** Fase 17 · 14 (Prompt e Semantic Caching)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Nomear as três APIs de batch de provedores (OpenAI, Anthropic, Google) e as garantias comuns de 50% de desconto + 24h de prazo.
- Calcular o custo de empilhar batch + entrada em cache em uma carga noturna de classificação e comparar com a linha de base síncrona sem cache.
- Triar uma carga em interativa / semi-interativa / batch e justificar a faixa.
- Nomear as duas armadilhas: interatividade parcial (o usuário espera algo mais rápido que 24h) e deriva de schema de saída (o formato do arquivo de batch difere por provedor).

## O problema

Seu time entrega um pipeline noturno de geração de relatórios. 50.000 documentos, resumir cada um, agrupar os resumos, redigir um briefing executivo. Rodando de forma síncrona leva 4 horas a US$ 2.000/noite. Você ouve falar de batch APIs.

O batch dá 50% de desconto. Você também habilita prompt caching no prompt de sistema (compartilhado entre as 50 mil chamadas). Empilhados, a conta cai para US$ 180/noite — ~9% da linha de base. Mesmo pipeline, três mudanças de configuração.

O batch é a alavanca mais barata do kit de custos de LLM que ninguém puxa. O motivo é principalmente organizacional: os times pensam "tempo real" quando o SLA na verdade é "até de manhã". Esta lição é sobre não deixar 90% da conta na mesa.

## O conceito

### As três APIs de batch

**OpenAI Batch API**: upload de arquivo JSONL com uma lista de requisições. Prazo prometido de 24 horas (na prática, geralmente ~2-8 horas). 50% de desconto em tokens de entrada e saída. Endpoint `/v1/batches`. Entradas elegíveis a cache também recebem o preço de entrada em cache por cima.

**Anthropic Message Batches**: upload JSONL. Prazo de 24 horas. 50% de desconto. Suporta `cache_control` — as escritas no cache são explícitas, as leituras acontecem automaticamente dentro do batch.

**Google Vertex AI Batch Prediction**: entrada via BigQuery ou GCS. Desconto semelhante de 50% para o Gemini. Integra-se aos pipelines do Vertex.

### Semântica: assíncrono, não lento

Batch é "prometo retornar em até 24 horas" — não "isso vai levar 24 horas". O P50 típico é de 2-6 horas. O provedor agenda seu batch em janelas fora do pico, quando o estoque de GPUs está subutilizado.

### Empilhando com cache

Uma sumarização de 50 mil documentos com o mesmo prompt de sistema de 4K tokens:

- Síncrono sem cache: 50000 × ($input × 4000 + $output × 200) a taxas cheias.
- Síncrono com cache: prompt de sistema em cache após a primeira escrita; as 49999 restantes têm entrada 10x mais barata.
- Batch com cache: tudo isso mais 50% de desconto em leitura e escrita.

A pilha: batch + cache = ~10% da conta síncrona sem cache. Toda carga que roda à noite e tem um prompt de sistema compartilhado deveria usar isso.

### Triagem de cargas

**Interativa** — o usuário espera pela resposta. O TTFT importa. Chamada síncrona com prompt caching. Não dá para fazer batch.

**Semi-interativa** — o usuário submete uma tarefa e volta em minutos. Fila assíncrona com fallback para síncrono se o batch não estiver disponível. Pense em indexação de RAG de volume moderado.

**Batch** — o usuário espera resultados "até de manhã" ou "até o fim do dia". Pipelines de conteúdo, classificação em escala, análise offline. Sempre batch, sempre empilhe cache.

Erro comum: classificar tudo como interativo porque o pipeline é de produção. Produção não é uma especificação de latência — o SLA é.

### A armadilha da interatividade parcial

Alguns recursos parecem interativos, mas toleram 5-10 minutos. Exemplo: um relatório noturno de saúde do cliente com botão "atualizar". O usuário clica em atualizar; esperar 10 minutos é aceitável. O time entrega de forma síncrona. 50 atualizações concorrentes custam 10x o que custaria em batch com entrega por e-mail.

A pergunta a fazer: "O que 24 horas significam para esse usuário?" Se a resposta for "ele nem notaria", use batch.

### A armadilha do schema de saída

Os formatos de arquivo de batch diferem por provedor:

- OpenAI: JSONL, uma requisição por linha.
- Anthropic: JSONL, uma mensagem por linha; formato de resposta embutido.
- Vertex: tabela do BigQuery ou prefixo GCS com TFRecord.

Escrever "um cliente de batch único" entre provedores significa código adaptador por provedor. Gateways que anunciam batch multiprovedor (Portkey, algumas camadas do LiteLLM) ainda envolvem de forma fina o formato bruto.

### Números que você deve lembrar

- Desconto de batch entre provedores: 50% fixo em entrada + saída.
- SLA de prazo: 24 horas garantidas, 2-6 horas P50 típico.
- Batch + entrada em cache empilhados: ~10% do custo síncrono sem cache.
- Regra de triagem: se 24h de latência é aceitável, sempre use batch.

```figure
batch-lane-triage
```

## Use na prática

`code/main.py` calcula os custos de síncrono, síncrono+cache, batch e batch+cache para uma carga de 50 mil documentos. Reporta a economia em US$ e em porcentagem.

## Entregue

Esta lição produz `outputs/skill-batch-triager.md`. Dadas as características da carga, tria em interativa/semi/batch e estima a economia.

## Exercícios

1. Execute `code/main.py`. Para um pipeline de 100 mil documentos com prompt de sistema de 3K tokens e saída de 500 tokens, calcule a economia da pilha completa (batch + cache) vs a linha de base síncrona.
2. Escolha três recursos de um produto real que você conheça. Triar cada um em interativo/semi/batch.
3. Um usuário reclama que seu relatório levou 3 horas. Foi uma triagem errada de batch ou um caso interativo legítimo? Escreva o critério de decisão.
4. O SLA de retorno da sua API de batch é de 24h, mas o P99 é de 20 horas. Como comunicar isso ao usuário — qual é o comportamento do sistema a jusante no caso extremo?
5. Calcule o break-even: a partir de que comprimento de prefixo compartilhado batch + cache fica mais barato do que rodar à noite na sua própria GPU reservada?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Batch API | "desconto assíncrono" | 50% de desconto com prazo de 24h |
| JSONL | "formato de batch" | Uma requisição JSON por linha; padrão OpenAI/Anthropic |
| Message Batches | "batch da Anthropic" | Nome do produto de API de batch da Anthropic |
| Batch prediction | "batch do Vertex" | Produto de API de batch do Vertex AI |
| SLA de prazo | "promessa de 24h" | Garantia, não o típico; o típico é 2-6h |
| Triagem de carga | "decisão de interatividade" | Decisão de roteamento interativo / semi / batch |
| Schema de saída | "formato de resposta" | Layout JSONL por provedor; não portátil |
| Desconto empilhado | "batch + cache" | ~10% da conta síncrona sem cache quando ambos se aplicam |

## Leituras adicionais

- [OpenAI Batch API](https://platform.openai.com/docs/guides/batch) — formato JSONL e semântica de `/v1/batches`.
- [Anthropic Message Batches](https://docs.anthropic.com/en/docs/build-with-claude/batch-processing) — formato de batch e interação com `cache_control`.
- [Vertex AI Batch Prediction](https://cloud.google.com/vertex-ai/generative-ai/docs/multimodal/batch-prediction-gemini) — semântica de batch do Gemini.
- [Finout — OpenAI vs Anthropic API Pricing 2026](https://www.finout.io/blog/openai-vs-anthropic-api-pricing-comparison)
- [Zen Van Riel — LLM API Cost Comparison 2026](https://zenvanriel.com/ai-engineer-blog/llm-api-cost-comparison-2026/)
