---
id: draft-lost-across-replicas
title: O rascunho que sumiu na segunda réplica
card: protocols
kind: debug
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [mcp, stateless, replicas, state-handle, load-balancer]
minutes: 10
lessons: [phases/13-tools-and-protocols/09-mcp-transports, phases/19-capstone-projects/13-mcp-server-with-registry]
manuals: []
practice: []
cheatsheet: [mcp-server-build]
related: [protocols/post-only-streamable-http, protocols/stateless-request-metadata]
updated: 2026-11-03
---

Um servidor MCP de documentos roda em duas instâncias atrás de um load balancer. Sua ferramenta `draft_create` guarda o novo rascunho em um dicionário dentro do processo e retorna `{"ok": true}`. A chamada seguinte, `draft_append`, falha cerca de metade das vezes com "sem rascunho", e as falhas param quando o operador ativa sticky routing no balanceador. Explique a falha, diga por que a correção do operador está errada e redesenhe as duas ferramentas.

## Short answer

A primeira chamada criou o rascunho na memória de uma réplica e não devolveu nenhum nome para ele, porque o design assumiu que a conexão identifica o rascunho. A segunda chamada é um novo POST que pode cair na outra réplica, que tem metadados de protocolo válidos e nenhum jeito de carregar o rascunho. Roteamento com afinidade esconde o bug até um reinício, um rollout ou um failover mover a requisição seguinte. Retorne um handle opaco cunhado pelo servidor em `draft_create`, guarde o rascunho em um armazenamento durável compartilhado e faça `draft_append` receber o handle como argumento comum.

## Full answer

### A falha mecânica

1. A requisição A chega à réplica um e cria um rascunho naquele processo.
2. A resposta não retorna nenhum handle do rascunho.
3. A requisição B é um novo POST e chega à réplica dois.
4. A réplica dois não consegue nomear nem carregar o rascunho, então a chamada falha ou lê o objeto local errado.
5. O roteamento com afinidade parece corrigir o sintoma até a próxima requisição mudar de destino.

Metade dos appends falha porque metade das requisições cai na outra réplica. Nada na revisão atual amarra duas requisições: não há `Mcp-Session-Id`, e toda requisição é interpretável de forma independente.

### A fronteira correta

O contexto de protocolo fica em cada requisição. O estado durável da aplicação vive em um armazenamento compartilhado sob um handle que o servidor cunha e devolve ao cliente. A chamada seguinte fornece o handle, qualquer réplica carrega o mesmo registro, e a autorização vincula o registro ao principal e tenant autenticados. A memória da réplica pode fazer cache do registro. Ela não pode ser a única cópia de que a corretude depende.

### O par redesenhado

- `draft_create` retorna `{"draftId": "<unguessable>"}` de um armazenamento compartilhado, vinculado ao principal, com expiração.
- `draft_append` recebe `draftId` como argumento, autoriza o principal para aquele rascunho em toda chamada e aplica controle de concorrência e idempotência no append.

### Escolha o mecanismo pelo tempo de vida

| Tempo de vida | Mecanismo |
|---|---|
| uma chamada | variáveis locais da requisição |
| uma continuação MRTR curta | `requestState` protegido por integridade ecoado pelo cliente |
| um rascunho ou tarefa durável | um handle explícito mais persistência compartilhada, expiração, controle de concorrência e idempotência |

Nenhum desses é uma sessão de protocolo MCP.

### Prove

Coloque duas réplicas stateless atrás de um balanceador e envie pelo menos `100` requisições concorrentes. Rotee chamadas consecutivas alternando entre réplicas e mostre que a corretude não depende de afinidade. Substitua memória oculta de processo por um handle explícito onde quer que o fluxo precise de persistência.

## Follow-ups

- **Level 3:** Onde a memória da réplica ainda pode ser usada? Expected: como cache do registro armazenado, nunca como a única cópia exigida para corretude.
- **Level 3:** Como testar que a correção se sustenta? Expected: alterne réplicas em chamadas consecutivas e rode muitas requisições concorrentes; todo append precisa achar seu rascunho sem afinidade.
- **Level 4:** Do que o handle precisa além de ser aleatório? Expected: vínculo ao principal e tenant autenticados, expiração, autorização em cada uso e regras de concorrência mais idempotência para appends.
- **Level 4:** Por que não carregar o rascunho em `requestState` em vez de um armazenamento? Expected: `requestState` serve para uma continuação curta de input-required; um rascunho durável precisa de persistência compartilhada, e um valor ecoado pelo cliente não é armazenamento.

## Wrong answers

- "Roteamento com afinidade resolveu, então publique assim." Afinidade quebra em reinício, rollout, reagendamento ou failover. A corretude não pode depender de qual réplica responde.
- "Replique o dicionário entre os dois processos." Isso esconde contexto de protocolo em um armazenamento como substituto para a sessão removida. A solução é um handle explícito e armazenamento compartilhado que o cliente consiga nomear.
- "Use `Mcp-Session-Id` para achar o rascunho." A revisão atual ignora esse cabeçalho e nunca o cunha.

## Taught in

A [lição de transportes](../../../phases/13-tools-and-protocols/09-mcp-transports/) rastreia a falha de réplica oculta passo a passo, e o [projeto final](../../../phases/19-capstone-projects/13-mcp-server-with-registry/) exige duas réplicas sem afinidade.
