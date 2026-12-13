# Capstone: Ecossistema de Ferramentas Stateless

> Um sistema de agentes em produção é um conjunto de limites, não uma pilha de recursos. Este capstone separa uma simulação legível em processo dos clientes de protocolo, servidor de autorização, sandbox e exportador de telemetria que uma implantação real ainda precisa.

**Tipo:** Construção
**Linguagens:** Python (stdlib, simulação em processo), TypeScript
**Pré-requisitos:** Fase 13 · 01 até 22, usando a revisão MCP `2026-07-28`
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Compor chamadas de ferramenta, resultados em formato de tarefa, trabalho delegado, recursos de UI, política de autorização e registros de trace em um único fluxo.
- Carregar versão de protocolo, identidade do cliente e capacidades em cada requisição MCP em vez de depender de uma sessão de conexão.
- Descobrir um servidor antes do uso e conduzir trabalho longo pela extensão oficial Tasks.
- Distinguir uma simulação no formato do protocolo de uma implementação real de MCP, A2A, OAuth ou OpenTelemetry.
- Mapear cada limite simulado para o componente de produção que deve substituí-lo.
- Manter `AGENTS.md`, uma Agent Skill, adaptadores de runtime, ferramentas e política de segurança em seus papéis corretos.
- Explicar quais afirmações podem ser verificadas pela saída local e quais precisam de testes de integração ao vivo.

## O problema

Projete um sistema de pesquisa e relatório. Um usuário pede artigos sobre protocolos de agentes. O sistema pesquisa um catálogo de artigos, delega a sumarização, gera um relatório, retorna um recurso de UI e registra o caminho pelo sistema.

Essa frase esconde vários contratos independentes:

- um esquema de ferramenta voltado para o modelo;
- um envelope de requisição stateless e contrato de descoberta de servidor;
- uma decisão de gateway para ator, escopo e identidade da ferramenta;
- um contrato de operação de longa duração;
- um protocolo de delegação;
- uma ponte host-para-app;
- propagação e exportação de trace;
- um procedimento operacional reutilizável.

`code/main.py` mantém esses limites visíveis com funções e dicionários Python comuns. Ele não abre um transporte, não contata o arXiv, não executa OAuth, não chama um servidor A2A, não renderiza um MCP App nem exporta telemetria. Isso torna o fluxo de controle fácil de inspecionar sem apresentar uma simulação como um serviço em conformidade.

## O conceito

### Arquitetura alvo

```mermaid
flowchart LR
  U[User] --> C[Agent client]
  C --> G[Authorization gateway]
  G --> M[Research MCP server]
  M --> T[Search and report tools]
  M --> R[Resources and prompts]
  M --> Q[Task store]
  M --> A[A2A client]
  A --> W[Writer agent]
  M --> UI[MCP App resource]
  C --> O[Telemetry exporter]
  G --> O
  M --> O
  A --> O
```

A arquitetura é uma composição conceitual de padrões públicos de protocolo. Não é uma afirmação sobre os detalhes internos privados de nenhum produto.

### Trace alvo

```mermaid
flowchart TD
  I[agent.invoke_agent] --> SD[server/discover]
  I --> L1[llm.chat]
  I --> S[tools/call: arxiv_search]
  I --> D[A2A SendMessage]
  D --> X[Opaque writer-agent execution]
  I --> G[tools/call: generate_report]
  G --> K[tasks/get polling]
  K --> V[completed Task with final result]
  V --> UI[ui:// report resource]
  I --> L2[llm.chat final synthesis]
```

Em uma implementação real, cada salto propaga o contexto de trace. Nomes de span e atributos devem seguir as convenções semânticas OpenTelemetry suportadas pela versão de instrumentação escolhida. Um identificador de trace compartilhado sozinho não prova ancestralidade correta, exportação ou ingestão no backend.

### Superfícies atuais de protocolo

Use os nomes de método definidos pelo protocolo atual, não nomes lembrados de um rascunho antigo:

| Limite | Superfície atual | O que o capstone simula |
|---|---|---|
| Descoberta MCP | `server/discover` obrigatório | Uma função direta retornando versões, capacidades e identidade do servidor |
| Contexto de requisição MCP | Versão, capacidades e identidade do cliente em cada `params._meta` | Novos metadados de requisição passados para cada chamada simulada |
| Chamada de ferramenta MCP | `tools/call` | Despacho direto de função Python |
| Polling de tarefa MCP | `io.modelcontextprotocol/tasks` com `tasks/get` | Um handle em trabalho seguido por uma tarefa concluída carregando seu resultado final |
| Delegação A2A | `SendMessage` em gRPC e JSON-RPC; `POST /message:send` em HTTP+JSON | Um span aninhado sem chamada remota ou atraso artificial |
| MCP App chamando uma ferramenta do servidor | `app.callServerTool({ name, arguments })` | Uma string HTML sem ponte ao vivo |
| Autorização OAuth | Servidor de autorização, metadados de recurso protegido, validação de audiência e escopo | Busca estática de token e pertinência de escopo |
| OpenTelemetry | SDK, propagador, exportador e coletor ou backend | Dicionários de span em memória |

Nomes de protocolo são apenas a primeira camada. Testes de produção devem exercitar serialização, falhas de autenticação, cancelamento, timeouts, retentativas e compatibilidade de versão na transmissão real.

### O MCP stateless muda o limite de integração

A revisão `2026-07-28` remove sessões de protocolo e o handshake `initialize` / `notifications/initialized`. Ela também remove `Mcp-Session-Id`. Toda requisição carrega estes campos `_meta` com namespace:

```json
{
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {
    "extensions": {
      "io.modelcontextprotocol/tasks": {}
    }
  },
  "io.modelcontextprotocol/clientInfo": {
    "name": "capstone-client",
    "version": "1.0.0"
  }
}
```

O servidor deve implementar `server/discover`. Resultados comuns usam `resultType: "complete"`; um handle de tarefa usa `resultType: "task"`. Cada resultado deve identificar o servidor em `_meta.io.modelcontextprotocol/serverInfo`.

A extensão de tarefas tem `tasks/get`, `tasks/update` e `tasks/cancel`. Uma ferramenta pode primeiro retornar `resultType: "task"`; `tasks/get` em si retorna `resultType: "complete"`, e a `Task` concluída contém o resultado final. Os antigos métodos `tasks/result` e `tasks/list` não fazem parte da extensão atual. Um cliente deve anunciar `io.modelcontextprotocol/tasks` na mesma requisição que pode receber um handle de tarefa. Se não o fizer, o servidor retorna `-32021` com `requiredCapabilities` no formato do objeto de capacidade de cliente ausente, incluindo `extensions.io.modelcontextprotocol/tasks`.

### Postura de segurança

A implantação pretendida usa defesa em profundidade:

- autorização OAuth com PKCE onde o tipo de cliente exigir;
- vinculação de recurso e audiência para tokens de acesso emitidos;
- RBAC de gateway que verifica a ferramenta solicitada e o escopo;
- credenciais upstream mantidas fora do contexto visível ao modelo;
- um manifesto de descrições de ferramentas fixado ou revisado;
- uma revisão da Regra dos Dois (Rule of Two) para entrada não confiável, dados sensíveis e ações consequentes;
- uma sandbox de execução cujos limites de sistema de arquivos, processo, rede, credenciais e recursos são aplicados fora da skill.

A demonstração implementa apenas tokens estáticos, verificações de escopo e hashes de descrição. Ela é útil para fluxo de política, não para validação de segurança.

### Skills são procedimento, não transporte

Uma Agent Skill pode dizer ao runtime como executar o fluxo de pesquisa, quais contratos de ferramenta esperar, quais evidências salvar e quando parar. Ela não pode fazer um servidor MCP existir, estabelecer compatibilidade A2A, conceder escopos ou criar uma sandbox.

```mermaid
flowchart TD
  RI[Repository instructions] --> H[Host runtime]
  SK[Agent Skill procedure] --> H
  H --> P[Invocation and permission policy]
  P --> MCP[MCP client adapter]
  P --> A2A[A2A client adapter]
  P --> EX[Sandboxed executor]
```

Entregue o diretório completo da skill quando o procedimento referenciar arquivos auxiliares. O artefato plano neste capstone mais antigo é um blueprint do curso, não evidência de que um host preserva um pacote portável. As Lições 24 a 27 constroem e testam o ciclo de vida completo do pacote.

### Metadados de artefato do curso são um adaptador local

O catálogo e o instalador do curso reconhecem arquivos planos chamados `skill-*.md`, mas isso é uma convenção do repositório em vez do contrato portável de pacote Agent Skills. Seu parser mínimo de frontmatter lê apenas chaves de nível superior. Esta lição, portanto, mantém os campos portáveis de identidade e os campos do catálogo do curso no mesmo nível:

```yaml
---
name: ecosystem-blueprint
description: Produce a full Phase 13 ecosystem architecture for a product need.
version: "1.0.0"
phase: "13"
lesson: "23"
tags: [mcp, capstone, ecosystem, architecture, a2a, otel]
---
```

`name` e `description` são os campos portáveis de identidade. `version`, `phase`, `lesson` e `tags` são extensões de catálogo específicas do curso. O parser do curso exige `tags` como uma lista inline para que `--tag capstone` possa correspondê-la.

Uma skill de diretório portável pode usar o mapa opcional `metadata` para dados de extensão com valores em string. Isso não torna `metadata` intercambiável com o esquema de catálogo deste repositório. Se este arquivo plano aninhar `version` ou `tags` abaixo de `metadata`, o parser mínimo ignora essas chaves indentadas, o catálogo registra uma versão vazia e a filtragem por tag não consegue encontrar o artefato. Hosts de produção devem usar um parser YAML seguro e validar seu próprio esquema documentado.

### Simulação versus produção

| Camada | `code/main.py` | Substituição em produção | Evidência obrigatória |
|---|---|---|---|
| Descoberta | `server_discover()` mais `TOOLS` estático | `server/discover` seguido de `tools/list` consciente de cache | Transcrição de transmissão, ordem determinística e validação de esquema |
| Autenticação | Dicionário indexado por token | Autorização OAuth e validação no servidor de recursos | Testes de emissor, audiência, escopo, expiração e falha |
| Autorização | Pertinência de escopo | Política de gateway vinculada a ator, ferramenta, alvo e tenant | Casos de auditoria de permissão e negação |
| Pesquisa | Fixtures estáticas de artigos | API de pesquisa ou servidor MCP | Testes de proveniência de fonte, ranqueamento e erro |
| Tarefas | Handle local mais `tasks/get` imediato | Armazenamento durável `io.modelcontextprotocol/tasks` com `tasks/get`, `tasks/update`, `tasks/cancel` e TTL | Testes de transição de estado, entrada, cancelamento e recuperação |
| Delegação | Sleep mais span aninhado | Cliente A2A e Agent Card remoto | Testes de contrato, timeout, retentativa e opacidade |
| App | String HTML e URI | Recurso MCP Apps e ponte `App` | Testes de CSP, permissões, chamada de ferramenta e navegador |
| Telemetria | Lista em memória | SDK OTel e exportador | Recebimento no coletor e asserções de trace-parent |
| Sandbox | Nenhuma | Executor isolado aplicado pelo host | Testes de escape, egresso, segredo e limite de recursos |

Esta tabela é o limite de entrega. Uma execução local verde valida apenas a simulação.

### Mapa da Fase 13

| Lições | Contribuição |
|---|---|
| 01-05 | Interfaces de ferramenta, chamadas, esquemas, resultados estruturados e validação determinística |
| 06-14 | Envelopes de requisição MCP stateless, descoberta, transportes, recursos, prompts, extensões e Apps |
| 15-18 | Defesas contra envenenamento, OAuth, gateways, registries e autenticação em produção |
| 19 | Mensagem A2A e delegação de tarefas |
| 20 | Design de trace OpenTelemetry GenAI |
| 21 | Roteamento de provedor de modelo |
| 22 | Contrato portável de skill e limite de runtime |

```figure
t3-capstone-chain
```

## Construa na prática

Execute o harness em processo:

```bash
cd phases/13-tools-and-protocols/23-capstone-tool-ecosystem
python3 code/main.py
npx tsx code/main.ts
```

Inspecione seis coisas:

1. `server/discover` anuncia a revisão `2026-07-28` e a extensão Tasks.
2. Alice consegue ler e gerar um relatório, enquanto a chamada com escopo de escrita de Bob é negada.
3. Todo span local em uma execução do orquestrador compartilha um identificador de trace e registra identificadores de span pai.
4. O relatório começa como um handle de tarefa. `tasks/get` retorna uma tarefa concluída cujo resultado final contém texto e uma referência `ui://`.
5. O redator delegado permanece opaco porque o orquestrador registra apenas o span de fronteira.
6. Nenhuma saída afirma que ocorreu uma conexão de rede, troca OAuth, exportação para coletor, renderização em navegador ou execução em sandbox.

O script roda duas vezes, portanto produz dois traces raiz. Entradas de auditoria são locais ao processo e reiniciam na próxima execução.

## Use na prática

Promova uma camada por vez:

1. Substitua `server_discover()` e a lista estática de ferramentas por chamadas reais `server/discover` e `tools/list`. Envie versão, identidade e capacidades em cada requisição.
2. Substitua tokens estáticos por um servidor de autorização e validação de recurso protegido.
3. Implemente a extensão `io.modelcontextprotocol/tasks` e teste `tasks/get`, `tasks/update`, `tasks/cancel`, timeout, TTL e recuperação após reinício. Não adicione `tasks/result` ou `tasks/list`.
4. Substitua o stub de delegação por um cliente A2A que resolve um Agent Card e envia uma mensagem.
5. Construa o App com o SDK oficial e chame ferramentas do servidor por meio de `app.callServerTool`.
6. Exporte spans para um coletor de teste e afirme a ancestralidade no receptor.
7. Execute a execução de ferramentas e scripts dentro do contrato de sandbox da Lição 26.
8. Empacote o procedimento como um pacote de diretório completo e passe no portão de lançamento da Lição 27.

Cada promoção precisa de um teste de integração que cruze o novo limite. Não exclua os testes de política de nível inferior quando a transmissão se tornar real.

## Entregue

Esta lição produz `outputs/skill-ecosystem-blueprint.md`, um artefato de curso legado de arquivo único. Ele solicita uma arquitetura de uma página cobrindo primitivas, segurança, delegação, telemetria, empacotamento e o risco operacional mais difícil. Seus campos de catálogo de nível superior são exercitados pelos parsers reais de catálogo e instalador do repositório.

Como não é um pacote de diretório, ele não pode carregar referências, scripts, ativos ou fixtures de avaliação. Use o formato de pacote das Lições 22 e 24 a 27 ao publicar uma skill reutilizável fora deste curso.

## Exercícios

1. Execute `code/main.py`. Separe fatos provados pela saída de afirmações de produção que ainda precisam de evidência de integração.
2. Adicione um segundo backend estático e defina a regra de colisão para duas ferramentas com o mesmo nome. Em seguida, substitua ambas as listas por chamadas reais `tools/list`.
3. Substitua o stub do redator por um servidor de teste A2A. Registre o Agent Card, a requisição de mensagem, o caminho de timeout e o artefato retornado.
4. Adicione um armazenamento de tarefas que sobreviva a um reinício de processo. Prove que um cliente pode retomar com `tasks/get`, respeitar `pollIntervalMs` e ler o resultado final da tarefa concluída sem `tasks/result`.
5. Construa um MCP App mínimo e verifique `app.callServerTool` em um navegador com uma CSP restritiva e permissões explícitas.
6. Exporte os spans simulados por meio de um SDK OTel para um coletor local. Afirme recebimento, identificadores de trace, ancestralidade e status de erro.
7. Escreva `AGENTS.md` para regras de manutenção em todo o repositório e um pacote de skill separado para o procedimento reutilizável de pesquisa. Explique por que nenhum dos arquivos concede autoridade de ferramenta.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Capstone | "Tudo conectado junto" | Uma integração em estágios cujos limites simulados e ao vivo permanecem explícitos |
| Simulação no formato do protocolo | "É basicamente MCP" | Dados e chamadas locais que lembram um protocolo sem implementar seu contrato de transmissão |
| Extensão Tasks | "Chamada longa de ferramenta" | Um ciclo de vida opcional `io.modelcontextprotocol/tasks` com identidade durável, polling, entrada do cliente, resultado final e semântica de cancelamento |
| Limite de opacidade | "O outro agente resolve isso" | O chamador vê a interface declarada e artefatos, não o raciocínio privado ou estado interno |
| Adaptador de runtime | "Integração de skill" | Código do host que mapeia procedimento portável para descoberta, invocação, ferramentas, política e contexto |
| Evidência de integração | "Passou" | Uma transcrição, artefato ou observação do lado do receptor provando que o limite real foi cruzado |

## Leitura complementar

- [Especificação MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28) para requisições stateless, descoberta, ferramentas, autorização e comportamento de transporte.
- [Principais mudanças do MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog) para remoção de sessão, metadados por requisição, MRTR, extensões e obsolescências.
- [Extensão MCP Tasks](https://tasks.extensions.modelcontextprotocol.io/specification/draft/tasks) para `tasks/get`, `tasks/update`, `tasks/cancel` e resultados finais carregados por tarefas terminais.
- [SDK MCP Apps](https://github.com/modelcontextprotocol/ext-apps/blob/main/docs/overview.md) para `App` e `app.callServerTool`.
- [Protocolo A2A](https://a2a-protocol.org/latest/) para Agent Cards, entrega de mensagens, tarefas, artefatos e bindings de transporte.
- [Convenções semânticas OpenTelemetry GenAI](https://opentelemetry.io/docs/specs/semconv/gen-ai/) para convenções de trace e atributos.
- [Especificação Agent Skills](https://agentskills.io/specification) para o contrato portável de pacote usado pela camada procedural.
