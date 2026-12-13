# Runtimes de Agentes em Produção — Instanciação Rápida e Workflows Tipados

> Um runtime de agentes em produção otimiza o que frameworks de prototipagem ignoram: custo de instanciação, superfícies de workflow tipadas e um backend pronto para servir. A dupla de 2026: o Agno (Python) mira instanciação de agentes em microssegundos e backends FastAPI sem estado. O Mastra entrega agentes, ferramentas, workflows, roteamento unificado de modelos e armazenamento composto sobre o substrato do Vercel AI SDK.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 13 (LangGraph)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Identificar as metas de desempenho do Agno e quando elas importam.
- Nomear as três primitivas do Mastra — Agents, Tools, Workflows — e os adaptadores de servidor suportados.
- Explicar por que um backend FastAPI sem estado com escopo por sessão é o caminho recomendado do Agno em produção.
- Escolher Agno vs Mastra para uma dada stack (Python-first vs TypeScript-first).

## O problema

LangGraph, AutoGen e CrewAI são pesados em framework. Equipes que querem "apenas o loop do agente, rápido, no meu runtime" recorrem ao Agno (Python) ou ao Mastra (TypeScript). Ambos trocam algumas das primitivas pertencentes ao framework por velocidade bruta e um encaixe mais justo à stack ao redor.

## O conceito

### Agno

- Runtime Python, anteriormente Phi-data.
- "Sem grafos, cadeias ou padrões convolutos — apenas Python puro."
- Metas de desempenho da documentação: ~2μs de instanciação de agente, ~3,75 KiB de memória por agente, ~23 provedores de modelos.
- Caminho de produção: backend FastAPI sem estado com escopo por sessão. Cada requisição inicia um agente novo; o estado da sessão vive em um BD.
- Multimodal nativo (texto, imagem, áudio, vídeo, arquivo) e RAG agêntico.

As metas de velocidade importam quando você tem milhares de agentes de vida curta por segundo (fan-in de chat, pipelines de avaliação). Elas importam menos quando um agente roda por 10 minutos.

### Mastra

- TypeScript, construído sobre o Vercel AI SDK.
- Três primitivas: **Agents**, **Tools** (tipadas com Zod), **Workflows**.
- Unified Model Router — mais de 3.300 modelos em 94 provedores (março de 2026).
- Armazenamento composto: memória, workflows e observabilidade para backends diferentes; ClickHouse recomendado para observabilidade em escala.
- Apache 2.0 com diretórios `ee/` sob licença enterprise source-available.
- Adaptadores de servidor para Express, Hono, Fastify, Koa; integração de primeira classe com Next.js e Astro.
- Traz o Mastra Studio (localhost:4111) para depuração.
- Mais de 22k estrelas no GitHub, mais de 300k downloads semanais no npm na 1.0 (jan/2026).

### Posicionamento

Nenhum dos dois está tentando ser o LangGraph. Eles competem em:

- **Encaixe de linguagem.** Agno para equipes Python-first; Mastra para TypeScript-first.
- **Ergonomia de runtime.** Agno = sobrecarga quase zero; Mastra = integrado ao ecossistema Vercel.
- **Observabilidade.** Ambos integram com Langfuse/Phoenix/Opik (Lição 24), mas o Mastra Studio é de primeira parte.

### Quando escolher cada um

- **Agno** — backend Python, muitos agentes de vida curta, requisitos fortes de desempenho, equipe FastAPI.
- **Mastra** — backend TypeScript, deploy em Next.js / Vercel, roteamento unificado multi-provedor de modelos, ferramentas tipadas com Zod.
- **LangGraph** (Lição 13) — quando estado durável e raciocínio explícito em grafo importam mais do que velocidade bruta.
- **OpenAI / Claude Agent SDK** — quando você quer o formato produtizado do provedor (Lições 16–17).

### Onde esse padrão dá errado

- **Desempenho pelo desempenho.** Escolher o Agno porque "2μs" soa bem quando a carga de trabalho é uma chamada lenta de agente por requisição. A sobrecarga não é o gargalo.
- **Aprisionamento de ecossistema.** A integração com sabor Vercel do Mastra é um ponto positivo na Vercel, um negativo em outros lugares.
- **Confusão de licença enterprise.** Os diretórios `ee/` do Mastra são source-available, não Apache 2.0. Leia as licenças se estiver planejando fazer fork.

```figure
wb-runtime-spawn
```

## Construa na prática

Esta lição é primariamente comparativa — nenhum artefato único de código faria justiça a ambos os frameworks. Veja `code/main.py` para um exemplo de brinquedo lado a lado: um fluxo mínimo de "rodar um agente, transmitir a saída em streaming, persistir sessão" implementado duas vezes (uma no formato Agno, outra no formato Mastra).

Execute:

```
python3 code/main.py
```

Dois rastros estruturalmente diferentes, mas funcionalmente equivalentes.

## Use na prática

- **Agno** — backend Python que precisa de velocidade e formato FastAPI.
- **Mastra** — backend TypeScript com muitos provedores e primitivas de workflow.
- Ambos trazem hooks de observabilidade de primeira parte. Ambos integram com Langfuse.

## Entregue

`outputs/skill-runtime-picker.md` escolhe Agno, Mastra, LangGraph ou um SDK de provedor com base na stack, orçamento de latência e formato operacional.

## Exercícios

1. Leia a documentação do Agno. Porte o loop ReAct em stdlib (Lição 01) para o Agno. O que desapareceu? O que ficou?
2. Leia a documentação do Mastra. Porte o mesmo loop para o Mastra. O que mudou na tipagem de ferramentas (Zod vs nada)?
3. Benchmark: meça a latência de instanciação de agente na sua stack. Os 2μs do Agno importam para a sua carga de trabalho?
4. Projete uma migração: se você vinha rodando CrewAI em Python, o que quebra se você migrar para o Agno?
5. Leia os termos da licença `ee/` do Mastra. Quais restrições afetariam um fork open-source?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Agno | "Agentes rápidos em Python" | Runtime de agentes sem estado com escopo por sessão |
| Mastra | "Agentes TypeScript no Vercel AI SDK" | Agents + Tools + Workflows + Model Router |
| Unified Model Router | "Acesso multi-provedor" | Cliente único para mais de 3.300 modelos em 94 provedores |
| Armazenamento composto | "Múltiplos backends" | Memória/workflows/observabilidade cada um em um armazenamento diferente |
| Mastra Studio | "Depurador local" | UI em localhost:4111 para inspecionar agentes |
| Source-available | "Não é OSS" | Licença permite leitura do código-fonte, mas restringe uso comercial |

## Leitura adicional

- [Agno Agent Framework docs](https://www.agno.com/agent-framework) — metas de desempenho, integração FastAPI
- [Mastra docs](https://mastra.ai/docs) — primitivas, adaptadores de servidor, Model Router
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — a alternativa de grafo com estado
- [Comet Opik](https://www.comet.com/site/products/opik/) — comparações de observabilidade citadas pelas integrações do Mastra
