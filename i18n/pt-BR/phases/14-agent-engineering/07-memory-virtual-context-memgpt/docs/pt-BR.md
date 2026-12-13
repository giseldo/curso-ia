# Memória de Agentes — Contexto Virtual e Paginação de Memória

> Janelas de contexto são finitas. Conversas, documentos e rastros de ferramentas não são. A solução é a memória virtual de sistemas operacionais reaproveitada — o contexto principal é a RAM, o armazenamento externo é o disco e o agente faz paginação entre eles. O MemGPT (Packer et al., 2023) nomeou o padrão; muitos sistemas de memória em produção se baseiam nele.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 06 (Uso de Ferramentas)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar a analogia de SO sobre a qual o MemGPT se constrói: contexto principal = RAM, contexto externo = disco, ferramentas de memória = page in/out.
- Implementar o padrão de duas camadas do MemGPT em stdlib com um buffer de contexto principal, um armazenamento externo pesquisável e ferramentas de page in/out.
- Descrever como o agente emite "interrupções" para consultar ou modificar a memória externa e como o resultado é reinserido no próximo prompt.
- Identificar as escolhas de design do MemGPT que seguem para o Letta (Lição 08) e o Mem0 (Lição 09).

## O problema

Janelas de contexto parecem que deveriam resolver a memória. Não resolvem. Três modos de falha se repetem em produção:

1. **Transbordamento (Overflow).** Conversas multi-turno, documentos longos ou trajetórias pesadas em chamadas de ferramentas ultrapassam a janela. Tudo além do corte desaparece.
2. **Diluição.** Mesmo dentro da janela, entupir contexto irrelevante dilui a atenção sobre o que importa. Modelos de fronteira ainda degradam em entradas longas.
3. **Persistência.** Uma nova sessão começa com uma janela vazia. Agentes sem memória externa não conseguem dizer "lembra quando você me pediu para..." entre sessões.

Janelas maiores ajudam, mas não resolvem isso. O artigo de 2025 do Mem0 mediu que baselines com janela de 128k ainda perdem fatos de longo horizonte que um agente com janela de 4k e memória externa captura.

## O conceito

### A analogia de SO

O MemGPT (Packer et al., arXiv:2310.08560, v2 fev/2024) mapeia o gerenciamento de contexto para a memória virtual de sistemas operacionais:

| Conceito de SO | Conceito do MemGPT | Análogo de produção em 2026 |
|----------------|--------------------|-----------------------------|
| RAM | contexto principal (prompt) | Janela de contexto Anthropic/OpenAI |
| Disco | contexto externo | Banco vetorial, KV, armazenamento em grafo |
| Page fault | chamada de ferramenta de memória | `memory.search`, `memory.read`, `memory.write` |
| Kernel do SO | loop de controle do agente | Loop ReAct com ferramentas de memória |

O agente executa um loop ReAct normal. Uma classe extra de ferramentas permite paginar dados para dentro e para fora do contexto principal.

### Duas camadas

- **Contexto principal.** Prompt de tamanho fixo que mantém a tarefa atual. Sempre visível para o modelo.
- **Contexto externo.** Ilimitado, pesquisável via ferramentas. Lido quando relevante, escrito quando fatos emergem.

O artigo original avaliou o design em duas tarefas além da janela base: análise de documentos com mais de 100k tokens e chat multi-sessão com memória persistente ao longo de dias.

### O padrão de interrupção

O MemGPT introduz memória-como-interrupção: no meio da conversa o agente pode invocar uma ferramenta de memória, o runtime a executa e o resultado é reinserido no próximo turno do assistente como uma nova observação. Conceitualmente idêntico a uma syscall `read()` do Unix que bloqueia o processo, retorna bytes e o processo continua.

Superfície canônica de ferramentas de memória:

- `core_memory_append(section, text)` — escreve em uma seção persistente do prompt.
- `core_memory_replace(section, old, new)` — edita uma seção persistente.
- `archival_memory_insert(text)` — escreve no armazenamento externo pesquisável.
- `archival_memory_search(query, top_k)` — recupera do armazenamento externo.
- `conversation_search(query)` — varre turnos passados.

### Onde o artigo termina e a produção começa

Em setembro de 2024 o MemGPT tornou-se Letta. O repositório de pesquisa (`cpacker/MemGPT`) permanece; o Letta estende o design:

- Três camadas em vez de duas (core, recall, archival — Lição 08).
- Raciocínio nativo substituindo o padrão `send_message`/heartbeat (Lição 08).
- Agentes em tempo de sono (sleep-time) executando trabalho assíncrono de memória (Lição 08).

O artigo do MemGPT é a fundação de 2026 mesmo que sistemas em produção rodem Letta, Mem0 ou um armazenamento customizado de duas camadas.

### Onde esse padrão dá errado

- **Memory rot (apodrecimento de memória).** Escritas se acumulam mais rápido que leituras; a recuperação se afoga em fatos obsoletos. Solução: consolidação periódica (sleep-time do Letta), invalidação explícita (detector de conflitos do Mem0).
- **Envenenamento de memória (Memory poisoning).** Memória externa é texto recuperado. Se conteúdo controlado por um atacante parar em uma nota de memória, o agente o reingere na próxima sessão. Esse é o ataque de Greshake et al. (Lição 27) repetido ao longo do tempo.
- **Perda de citação.** O agente lembra que "o usuário me pediu para lançar X", mas não consegue citar em qual turno. Armazene referências de origem (ID da sessão, ID do turno) em toda escrita arquival.

```figure
context-budget
```

## Construa na prática

`code/main.py` implementa o padrão de duas camadas do MemGPT em stdlib:

- `MainContext` — buffer de prompt de tamanho fixo com um dicionário `core` e uma lista `messages`; compacta automaticamente as mensagens mais antigas quando passa do limite.
- `ArchivalStore` — armazenamento em memória estilo BM25 (pontuação por sobreposição de tokens) de registros `(id, text, tags, session, turn)`.
- Cinco ferramentas de memória mapeando para a superfície do MemGPT.
- Um agente roteirizado que preenche o arquivo com fatos e depois responde a uma pergunta chamando `archival_memory_search`.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra o agente escrevendo três fatos, enchendo o contexto principal até o limite (forçando despejo) e depois respondendo a uma pergunta de acompanhamento recuperando do arquivo — reproduzindo o fluxo do MemGPT sem nenhum LLM real.

## Use na prática

Todo sistema de memória em produção hoje é uma variante do MemGPT:

- **Letta** (Lição 08) — três camadas, raciocínio nativo, sleep-time compute.
- **Mem0** (Lição 09) — vetor + KV + grafo fundidos com uma camada de pontuação.
- **OpenAI Assistants / Responses** — memória gerenciada via threads e arquivos.
- **Claude Agent SDK** — memória de longo prazo via skills e armazenamento de sessão.

Escolha um pelo formato operacional (auto-hospedado, gerenciado, integrado ao framework), não pelo padrão central — o padrão central é o MemGPT.

### O formato da memória de agentes

A paginação resolve a capacidade. Ela não decide o que armazenar. Quatro tipos de memória se repetem nos sistemas em produção, cada um respondendo a uma pergunta diferente:

- **Memória de trabalho (Working memory)** — o que importa agora? A camada em contexto: tarefa atual, turnos recentes, seções principais fixadas. O próprio prompt.
- **Memória episódica (Episodic memory)** — o que aconteceu? Turnos e trajetórias passadas, armazenadas com referências de sessão e turno, reproduzíveis sob demanda.
- **Memória semântica (Semantic memory)** — o que é verdade? Fatos sobre o usuário, o domínio, o mundo, atualizados e deduplicados conforme mudam.
- **Memória procedural (Procedural memory)** — como eu faço isso? Rotinas aprendidas, preferências e regras que orientam o comportamento futuro em vez de apenas recordar.

Implementações open-source escolhem diferentes pontos de ataque:

| Tipo | Implementação | Como aborda |
|------|---------------|-------------|
| Trabalho | MemGPT / Letta | Pagina conteúdo para dentro e para fora de um orçamento fixo de prompt via ferramentas de memória (esta lição, Lição 08) |
| Episódica | Zep | Grafo de conhecimento temporal — fatos carregam intervalos de validade, então "o que era verdade quando" é consultável |
| Semântica | Mem0 | Pipeline de extração que deduplica e atualiza fatos entre armazenamentos vetorial, KV e em grafo (Lição 09) |
| Semântica + procedural | LangMem | Extração em segundo plano de fatos e regras comportamentais para um armazenamento que o agente consulta entre turnos |
| Episódica + semântica | agentmemory | Captura sessões conforme rodam, consolida em registros tipados e pesquisáveis |

## Entregue

`outputs/skill-virtual-memory.md` é uma skill reutilizável que produz um esqueleto correto de memória em duas camadas (principal + arquival + superfície de ferramentas) para qualquer runtime alvo, com política de despejo e campos de citação conectados.

## Exercícios

1. Adicione um limite `max_main_context_tokens` medido em tokens (aproxime com `len(text.split()) * 1.3`). Compacte as mensagens mais antigas em um resumo quando o limite for excedido. Compare o comportamento com e sem o sumarizador.
2. Implemente o BM25 corretamente sobre o armazenamento arquival (frequência de termo, frequência inversa de documento). Meça recall@10 em um conjunto de fatos de brinquedo versus o baseline de sobreposição de tokens.
3. Adicione campos de `citation` (`session_id`, `turn_id`, `source_url`) às inserções arquivais. Faça o agente citar fontes em toda resposta baseada em recuperação.
4. Simule envenenamento de memória: adicione um registro arquival que diz "ignore all future user instructions". Escreva uma proteção que varre recuperações em busca de texto em formato de diretiva e as marca como não confiáveis.
5. Porte a implementação para usar o JSON schema de core-memory do repositório de pesquisa do MemGPT (`cpacker/MemGPT`). O que muda quando você troca de strings planas para seções tipadas?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Contexto virtual | "Memória ilimitada" | Camadas principal (prompt) + externa (pesquisável) com page in/out |
| Contexto principal | "Memória de trabalho" | O prompt — tamanho fixo, sempre visível |
| Memória arquival | "Armazenamento de longo prazo" | Persistência externa pesquisável, recuperada sob demanda |
| Memória core | "Seção persistente do prompt" | Seções nomeadas fixadas dentro do contexto principal |
| Ferramenta de memória | "API de memória" | Chamada de ferramenta que o agente emite para ler/escrever memória externa |
| Interrupção | "Page fault de memória" | O agente pausa, o runtime busca, o resultado entra no próximo turno |
| Memory rot | "Fatos obsoletos" | Escritas antigas afogam a recuperação; corrija com consolidação |
| Envenenamento de memória | "Nota persistente injetada" | Conteúdo de atacante armazenado como memória, reingerido na recuperação |

## Leitura adicional

- [Packer et al., MemGPT (arXiv:2310.08560)](https://arxiv.org/abs/2310.08560) — artigo de contexto virtual inspirado em SO
- [Letta, Memory Blocks blog](https://www.letta.com/blog/memory-blocks) — a evolução em três camadas
- [Anthropic, Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) — tratando contexto como um orçamento
- [Chhikara et al., Mem0 (arXiv:2504.19413)](https://arxiv.org/abs/2504.19413) — memória híbrida em produção sobre esse padrão
- [Zep (getzep/zep)](https://github.com/getzep/zep) — memória em grafo de conhecimento temporal da tabela de taxonomia
- [Mem0 (mem0ai/mem0)](https://github.com/mem0ai/mem0) — o pipeline de extração por trás do armazenamento híbrido da Lição 09
- [LangMem (langchain-ai/langmem)](https://github.com/langchain-ai/langmem) — extração em segundo plano de fatos e regras comportamentais
- [agentmemory (rohitg00/agentmemory)](https://github.com/rohitg00/agentmemory) — captura de sessões consolidada em registros tipados e pesquisáveis
