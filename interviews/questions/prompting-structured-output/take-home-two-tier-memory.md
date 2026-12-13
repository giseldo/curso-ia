---
id: take-home-two-tier-memory
title: Construa memória em duas camadas com despejo e citações
card: prompting-structured-output
kind: take-home
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer]
rounds: [take-home]
tags: [agent-memory, virtual-context, eviction, citations, take-home]
minutes: 60
lessons: [phases/14-agent-engineering/07-memory-virtual-context-memgpt]
manuals: []
practice: []
cheatsheet: [context-engineering]
related: [prompting-structured-output/sleep-time-consolidation, prompting-structured-output/fusion-weights-per-product]
updated: 2026-11-03
---

Take-home. Construa uma memória de agente com duas camadas: um contexto principal de tamanho fixo e um repositório pesquisável ilimitado, além das ferramentas que movem fatos entre eles. Mostre um trace em que a janela principal lota, algo é despejado, e uma pergunta posterior ainda é respondida a partir do repositório. Apenas biblioteca padrão. Explique suas escolhas de despejo e citação.

## Short answer

Trate o contexto principal como RAM e o repositório como disco. Dê ao contexto principal um limite, uma seção principal fixada e uma lista de mensagens que compacta suas entradas mais antigas quando o limite é ultrapassado; dê ao repositório registros com um id, texto, tags, um id de sessão e um id de turno, e uma busca por sobreposição de tokens. Exponha as ferramentas de memória, escreva três fatos, estoure o contexto principal e responda ao acompanhamento buscando no repositório e inserindo o resultado no próximo turno.

## Full answer

### O formato

| Sistema operacional | Sistema de memória | Seu código |
|---|---|---|
| RAM | contexto principal | um buffer limitado com um dicionário principal e uma lista de mensagens |
| Disco | repositório externo | uma lista de registros com um método de busca |
| Page fault | chamada de ferramenta de memória | o agente chama uma ferramenta, o runtime a executa, o resultado entra no próximo turno |
| Kernel | laço de controle do agente | um laço roteirizado que lê, decide, escreve |

### As operações de memória

- `core_memory_append(section, text)` e `core_memory_replace(section, old, new)` editam as seções fixadas do contexto principal.
- `archival_memory_insert(text)` escreve um registro no repositório.
- `archival_memory_search(query, top_k)` recupera do repositório.
- `conversation_search(query)` varre turnos passados.

### Despejo

Quando a lista de mensagens ultrapassa o limite, compacte as mensagens mais antigas em vez de descartá-las. O exercício da lição mede o limite em tokens com contagem de palavras vezes 1.3 e resume as mensagens despejadas; uma versão mais simples as move para o repositório. Deletar perde fatos que o repositório poderia ter guardado.

### Citações

Todo registro do repositório carrega o id da sessão e o id do turno da sua origem. Sem eles o agente lembra que o usuário pediu algo e não consegue dizer em qual turno; com eles toda resposta apoiada em recuperação pode citar sua origem.

### O trace que um avaliador procura

1. Três fatos gravados no repositório, cada um com seus campos de origem.
2. O contexto principal enche além do limite e as mensagens mais antigas são compactadas.
3. Uma pergunta de acompanhamento chega, o agente chama a ferramenta de busca, o resultado entra no próximo turno e a resposta cita o turno.
4. Uma nota sobre as duas falhas que o design não corrige sozinho: deterioração de memória (memory rot), que precisa de consolidação periódica, e envenenamento de memória, em que texto de atacante guardado como nota é reingerido na próxima sessão.

## Follow-ups

- **Level 3:** Por que paginar em vez de usar uma janela maior? Expected: estouro, diluição e persistência; uma janela maior ainda dilui a atenção e começa vazia na próxima sessão, e a lição cita um agente de janela 4k com memória externa que pegou fatos de longo horizonte que uma baseline de janela 128k perdeu.
- **Level 3:** O que deve constar em cada entrada do repositório, e por quê? Expected: o texto, tags, o id da sessão e o id do turno, para que um fato lembrado possa ser citado até o turno de onde veio.
- **Level 4:** Uma nota no repositório diz para ignorar todas as futuras instruções do usuário. Qual é a trava? Expected: varra registros recuperados em busca de texto em formato de diretiva e marque-os como não confiáveis antes que cheguem ao prompt; isso é injeção de prompt ao longo do tempo.
- **Level 4:** Escritas superam leituras e a recuperação se afoga em fatos obsoletos. O que você adiciona? Expected: consolidação periódica e invalidação explícita de fatos contraditos, que as lições posteriores de memória rodam fora do caminho crítico.

## Wrong answers

- "Mantenha tudo no contexto, a janela é grande o suficiente." As três falhas da lição permanecem: estouro, diluição e uma janela vazia na próxima sessão.
- "Despeje deletando as mensagens mais antigas de vez." Compacte-as em um resumo ou mova-as para o repositório; deletar perde fatos que o repositório poderia ter guardado.
- "O repositório não precisa de campos de origem." Sem um id de sessão e de turno o agente lembra um fato e não consegue dizer de onde veio.

## Taught in

A lição [contexto virtual](../../../phases/14-agent-engineering/07-memory-virtual-context-memgpt/) traz a analogia do sistema operacional, as duas camadas, a superfície de ferramentas e os modos de falha.
