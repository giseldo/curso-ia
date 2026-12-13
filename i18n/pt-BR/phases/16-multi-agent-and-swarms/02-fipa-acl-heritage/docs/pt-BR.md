# Herança do FIPA-ACL e Atos de Fala

> Antes do MCP, antes do A2A, existia o FIPA-ACL. Em 2000, a Foundation for Intelligent Physical Agents (FIPA, que se tornou um comitê de padrões da IEEE Computer Society em 2005) ratificou uma linguagem de comunicação entre agentes com vinte performativos, duas linguagens de conteúdo e um conjunto de protocolos de interação — contract net, subscribe/notify, request-when. Ela desapareceu da indústria porque a sobrecarga de ontologia era pesada demais para a web, mas o renascimento dos sistemas multiagente com LLMs está reimplementando silenciosamente as mesmas ideias sem a semântica formal: contratos JSON substituem os performativos, linguagem natural substitui as ontologias. Esta lição lê o FIPA-ACL a sério para que você consiga ver quais decisões de protocolo de 2026 são reinvenção, quais são novidade e onde a onda atual vai redescobrir problemas que os anos 2000 já resolveram.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 01 (Por que Multiagente)
**Tempo:** ~60 minutos

## O problema

O cenário de protocolos de agentes em 2026 está movimentado: MCP para ferramentas, A2A para agentes, ACP para auditoria corporativa, ANP para confiança descentralizada, NLIP para conteúdo em linguagem natural, além do CA-MCP e duas dúzias de propostas de pesquisa. Cada especificação se anuncia como fundamental.

A leitura honesta é que a maioria delas está redescobrindo uma árvore de decisões muito específica de vinte anos atrás. A teoria dos atos de fala de Austin (1962) e Searle (1969) nos deu "enunciados são ações". O KQML (1993) transformou isso em um protocolo de rede. O FIPA-ACL (ratificado em 2000) produziu a padronização de referência: vinte performativos, linguagens de conteúdo SL0/SL1, protocolos de interação para contract-net e subscribe-notify. JADE e JACK eram as plataformas de referência em Java. O esforço perdeu força por volta de 2010 porque a sobrecarga de ontologia era pesada demais e a web estava vencendo.

Quando você olha para o `tools/call` do MCP, para o ciclo de vida de tarefas do A2A ou para o armazenamento de contexto compartilhado do CA-MCP, está vendo uma releitura mais leve e nativa em JSON das decisões do FIPA. Conhecer essa herança diz duas coisas: quais novas "inovações" são na verdade reinvenções e quais antigos modos de falha as novas especificações vão redescobrir.

## O conceito

### Atos de fala, em um parágrafo

Austin percebeu que algumas frases não descrevem o mundo — elas o modificam. "Eu prometo." "Eu solicito." "Eu declaro." Ele chamou isso de enunciados performativos. Searle formalizou cinco categorias: assertivo, diretivo, comissivo, expressivo e declarativo. O KQML (Finin et al., 1993) tornou isso operacional para agentes de software: uma mensagem é um performativo (a ação) mais conteúdo (sobre o que é a ação). O FIPA-ACL corrigiu as lacunas do KQML e padronizou cerca de vinte performativos.

### Os vinte performativos do FIPA (lista parcial)

| Performativo | Intenção |
|---|---|
| `inform` | "Eu te digo que P é verdadeiro" |
| `request` | "Eu peço que você faça X" |
| `query-if` | "P é verdadeiro?" |
| `query-ref` | "Qual é o valor de X?" |
| `propose` | "Eu proponho fazermos X" |
| `accept-proposal` | "Eu aceito a proposta" |
| `reject-proposal` | "Eu rejeito a proposta" |
| `agree` | "Eu concordo em fazer X" |
| `refuse` | "Eu me recuso a fazer X" |
| `confirm` | "Eu confirmo que P é verdadeiro" |
| `disconfirm` | "Eu nego P" |
| `not-understood` | "Sua mensagem não pôde ser interpretada" |
| `cfp` | "Chamada para propostas sobre X" |
| `subscribe` | "Notifique-me quando X mudar" |
| `cancel` | "Cancele o X em andamento" |
| `failure` | "Eu tentei X e falhei" |

A lista completa está em `fipa00037.pdf` (FIPA ACL Message Structure). O objetivo não é decorá-la — o objetivo é perceber que cada um desses itens corresponde a uma primitiva que um protocolo de LLM acaba readicionando cedo ou tarde.

### Mensagem canônica FIPA-ACL

```text
(inform
  :sender       agent1@platform
  :receiver     agent2@platform
  :content      "((price IBM 83))"
  :language     SL0
  :ontology     finance
  :protocol     fipa-request
  :conversation-id   conv-42
  :reply-with   msg-17
)
```

Sete campos carregam o envelope do protocolo; um campo (`content`) carrega o payload. O restante dos campos é exatamente o que você reinventa toda vez que acopla retentativas, encadeamento de conversa e ontologia em um protocolo JSON.

### As duas plataformas legadas

**JADE** (Java Agent DEvelopment framework, 1999–década de 2020) foi o runtime compatível com FIPA mais utilizado. Agentes estendiam uma classe base, trocavam mensagens ACL, rodavam dentro de contêineres e se coordenavam usando "comportamentos". A biblioteca de protocolos de interação já vinha com contract-net, subscribe-notify, request-when e propose-accept.

**JACK** (Agent Oriented Software, comercial) enfatizava raciocínio BDI (Belief-Desire-Intention) sobre mensagens FIPA. Mais formal, menos adotado.

Ambos declinaram quando a pilha web absorveu os casos de uso multiagente. MCP e A2A são os "contêineres" de runtime de 2026.

### Por que o FIPA perdeu força

- **Sobrecarga de ontologia.** O FIPA exigia uma ontologia compartilhada para analisar `content`. Entrar em acordo sobre ontologias é um processo de padronização de anos. A web simplesmente usou HTTP + JSON.
- **Semântica formal que ninguém usava.** SL (Semantic Language) dava condições de verdade rigorosas, mas a maioria dos sistemas em produção usava conteúdo em formato livre e ignorava o formalismo.
- **Aprisionamento de ferramentas (lock-in).** O JADE era exclusivo de Java; o JACK era comercial. Equipes poliglotas contornaram ambos.
- **A internet venceu a pilha.** REST, depois JSON-RPC e depois gRPC substituíram o transporte da ACL.

### O renascimento com LLMs é um FIPA-lite

Compare um `request` do FIPA com um `tools/call` do MCP:

```text
(request                                {
  :sender  agent1                         "jsonrpc": "2.0",
  :receiver tool-server                   "method":  "tools/call",
  :content "(lookup stock IBM)"           "params":  {"name":"lookup_stock",
  :ontology finance                                   "arguments":{"symbol":"IBM"}},
  :conversation-id c42                    "id": 42
)                                        }
```

Mesmo envelope, sintaxe diferente. Ambos carregam: quem, para quem, intenção, payload, id de correlação. Nenhum é uma revolução sobre o outro — são trade-offs diferentes sobre o mesmo desenho.

O levantamento de 2025 de Liu et al. ("A Survey of Agent Interoperability Protocols: MCP, ACP, A2A, ANP", arXiv:2505.02279) torna essa linhagem explícita: MCP corresponde a atos de fala de uso de ferramentas, A2A a atos de fala entre agentes pares, ACP a atos de fala de trilha de auditoria, ANP a extensões de identidade descentralizada. As novas especificações são descendentes da ACL com sintaxe JSON e semântica mais frouxa.

### O trade-off, dito de forma direta

**O que o FIPA te dava e as especificações modernas descartam:**

- Semântica formal — você pode provar que `inform` implica que o remetente acredita no conteúdo.
- Um catálogo canônico de performativos — você não precisa rediscutir "devemos ter um `cancel`?".
- Décadas de padrões de protocolos de interação — contract-net, subscribe-notify, propose-accept — com propriedades de corretude conhecidas.

**O que as especificações modernas te dão e o FIPA não dava:**

- Payloads nativos em JSON compatíveis com toda ferramenta moderna.
- Conteúdo em linguagem natural que LLMs conseguem interpretar sem uma ontologia codificada manualmente.
- Transporte da pilha web (HTTP, SSE, WebSocket).
- Descoberta de capacidades via `server/discover` do MCP e Agent Cards do A2A em tempo real.

Semântica de intenção mais frouxa em troca de implementação mais fácil. Essa é a troca exata.

### Protocolos de interação que vale a pena portar

O FIPA trouxe cerca de 15 protocolos de interação. Três valem a pena ser levados para sistemas multiagente com LLMs:

1. **Contract Net Protocol (CNP).** O gerente emite `cfp` (call for proposals); licitantes respondem com `propose`; o gerente aceita/rejeita. Este é o padrão canônico de mercado de tarefas (Fase 16 · 16 Negociação).
2. **Subscribe/Notify.** O assinante envia `subscribe`; o publicador envia `inform` sempre que o tópico muda. Este é todo barramento de eventos em 2026.
3. **Request-When.** "Faça X quando a condição Y for verdadeira." Ação adiada com pré-condições. O análogo em 2026 são tarefas adiadas em motores de fluxo de trabalho duráveis (Fase 16 · 22 Escala em Produção).

Cada um se mapeia de forma limpa para filas de mensagens modernas, HTTP + polling ou streaming SSE.

### O que quebra quando você descarta a ontologia

Sem uma ontologia compartilhada, os agentes inferem o significado a partir do conteúdo em linguagem natural. O modo de falha documentado em 2026 é o **desvio semântico (semantic drift)**: dois agentes usam a mesma palavra (`"customer"`) para conceitos sutilmente diferentes, o agente receptor age com base na interpretação errada e nenhum validador de esquema pega isso. A exigência de ontologia do FIPA teria rejeitado a mensagem em tempo de análise.

Mitigações sem ir para uma ontologia completa:

- JSON Schema em `content` — rejeita erros estruturais na rede.
- Artefatos tipados (A2A) — rejeitam modalidade errada.
- Performativo explícito no envelope — torna a intenção inequívoca mesmo quando o conteúdo é linguagem natural.

### As especificações de 2026, mapeadas para a herança de atos de fala

| Especificação moderna | Análogo FIPA | O que mantém | O que descarta |
|---|---|---|---|
| MCP `tools/call` | `request` | intenção explícita, id de correlação | semântica formal, ontologia |
| MCP `resources/read` | `query-ref` | intenção explícita, id de correlação | semântica formal |
| Ciclo de vida de Tarefa A2A | contract-net + request-when | ciclo de vida assíncrono, transições de estado | garantias formais de completude |
| Eventos de streaming A2A | subscribe/notify | push assíncrono | assinatura por predicado tipado |
| Contexto compartilhado CA-MCP | blackboard (Hayes-Roth 1985) | memória compartilhada multi-escritor | modelo de consistência lógica |
| NLIP | conteúdo em linguagem natural | nativo para LLM | esquema |

Lendo a tabela de cima para baixo, o padrão é: manter a primitiva estrutural, descartar o formalismo e deixar os LLMs contornarem a ambiguidade.

```figure
sw-contract-net
```

## Construa na prática

`code/main.py` implementa um tradutor FIPA-ACL usando apenas a biblioteca padrão (pure-stdlib). Ele codifica e decodifica o envelope ACL canônico e mostra como todo formato de mensagem MCP / A2A se reduz aos mesmos sete campos. A demonstração:

- Codifica cinco mensagens no estilo MCP e A2A como FIPA-ACL.
- Decodifica o FIPA-ACL de volta para o equivalente moderno.
- Executa uma negociação Contract Net simples entre um gerente e três licitantes usando `cfp`, `propose`, `accept-proposal`, `reject-proposal`.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

A saída é um rastreamento lado a lado mostrando cada mensagem moderna tanto em sua forma JSON de 2026 quanto em sua forma FIPA-ACL, e em seguida uma ida e volta de uma licitação contract-net. As mesmas primitivas de protocolo sobrevivem à ida e volta; apenas a sintaxe muda.

## Use na prática

`outputs/skill-fipa-mapper.md` é uma skill que lê qualquer especificação de protocolo de agente e produz o mapeamento FIPA-ACL. Use-a antes de adotar um novo protocolo para responder: "Isso é genuinamente novo ou é `inform` com sintaxe JSON?"

## Entregue

Não traga o FIPA-ACL de volta. Traga de volta a sua lista de verificação:

- Qual é a primitiva de intenção (performativo) de cada mensagem?
- Existe um id de correlação para requisição-resposta e cancelamento?
- Existe uma linguagem de conteúdo explícita (JSON-RPC, texto simples, artefato tipado estruturado)?
- Os protocolos de interação são cidadãos de primeira classe ou você está reimplementando contract-net do zero?
- O que acontece quando dois agentes discordam sobre o significado do conteúdo (desvio semântico)?

Documente essas cinco perguntas para qualquer novo protocolo antes de colocá-lo em produção.

## Exercícios

1. Execute `code/main.py`. Observe a codificação de ida e volta. Identifique qual performativo FIPA corresponde a `tools/call`, `resources/read` e criação de tarefa no A2A.
2. Estenda a demonstração de contract-net com um performativo `cancel` que permita ao gerente retirar a tarefa no meio da licitação. Que caso de falha o `cancel` resolve que apenas retentativas não resolvem?
3. Leia a FIPA ACL Message Structure (http://www.fipa.org/specs/fipa00037/) seções 4.1–4.3. Escolha um performativo não coberto nesta lição e descreva seu análogo moderno em JSON-RPC.
4. Leia Liu et al., arXiv:2505.02279. Para cada um dos protocolos MCP, A2A, ACP e ANP, liste as famílias de performativos FIPA que eles mantêm e descartam.
5. Projete um JSON-Schema mínimo para o campo `content` de um performativo `request` no seu próprio sistema. O que esse esquema te dá que a linguagem natural pura não dá, e qual é o custo disso?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ato de fala (Speech act) | "Um enunciado que faz algo" | Austin/Searle: enunciados como ações. O pai teórico da ACL. |
| FIPA | "Aquela coisa antiga de XML" | Foundation for Intelligent Physical Agents. Padronizou a ACL em 2000; tornou-se um comitê de padrões da IEEE Computer Society em 2005. |
| ACL | "Agent Communication Language" | Formato de envelope do FIPA: performativo + conteúdo + metadados. |
| Performativo | "O verbo" | A classe de intenção de uma mensagem: `inform`, `request`, `propose`, `cfp`, etc. |
| KQML | "O predecessor do FIPA" | Knowledge Query and Manipulation Language (1993). Mais simples, mais restrito. |
| Ontologia | "Vocabulário compartilhado" | Uma definição formal dos conceitos sobre os quais a linguagem de conteúdo fala. |
| SL0 / SL1 | "Linguagens de conteúdo do FIPA" | Semantic Language níveis 0 e 1 — a família de linguagens formais de conteúdo. |
| Contract Net | "Mercado de tarefas" | O gerente emite cfp; licitantes propõem; o gerente aceita. O protocolo de interação canônico. |
| Protocolo de interação | "Padrão de mensagens" | Uma sequência de performativos com corretude conhecida: request-when, subscribe-notify, etc. |

## Leitura adicional

- [Liu et al. — A Survey of Agent Interoperability Protocols: MCP, ACP, A2A, ANP](https://arxiv.org/html/2505.02279v1) — o levantamento canônico de 2025 conectando especificações modernas à herança FIPA
- [FIPA ACL Message Structure Specification (fipa00037)](http://www.fipa.org/specs/fipa00037/) — o formato de envelope ratificado em 2000
- [FIPA Communicative Act Library Specification (fipa00037)](http://www.fipa.org/specs/fipa00037/) — o catálogo completo de performativos
- [MCP specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28) — o equivalente atual sem estado para uso de ferramentas de `request`/`query-ref`
- [A2A specification](https://a2a-protocol.org/latest/specification/) — o equivalente moderno entre agentes pares de contract-net e subscribe-notify
