# Human-in-the-Loop: Propose-Then-Commit

> O consenso de 2026 sobre HITL é específico. Não é "o agente pergunta, o usuário clica em Aprovar". É propose-then-commit (propor e então confirmar): a ação proposta é persistida em um armazenamento durável com uma chave de idempotência; apresentada a um revisor com intenção, linhagem de dados, permissões tocadas, raio de impacto e um plano de rollback; confirmada (commit) apenas após reconhecimento positivo; verificada após a execução para confirmar que o efeito colateral realmente aconteceu. O `interrupt()` do LangGraph somado ao checkpointing em PostgreSQL, o `RequestInfoEvent` do Microsoft Agent Framework e o `waitForApproval()` da Cloudflare implementam todos o mesmo formato. O modo de falha canônico é a aprovação automática por inércia (rubber-stamp): "Aprovar?" é clicado sem revisão. A mitigação documentada é desafio-e-resposta (challenge-and-response) com um checklist explícito.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, máquina de estados propose-then-commit com idempotência), TypeScript
**Pré-requisitos:** Fase 15 · 12 (Execução durável), Fase 15 · 14 (Tripwires)
**Tempo:** ~60 minutos

## O problema

Um agente toma uma ação. O usuário precisa decidir: aprovar ou não. Se a decisão for instantânea, provavelmente não é uma revisão. Se a decisão for estruturada, é lenta, mas confiável. A questão de engenharia é como tornar uma revisão estruturada o caminho de menor resistência.

O padrão de HITL da era de 2023 era um prompt síncrono: "O agente quer enviar um e-mail para X com o corpo Y — aprovar?" O usuário clica em Aprovar. Todos sentem que o sistema está seguro. Na prática, essa superfície sofre pesadamente de aprovações automáticas sem leitura (rubber-stamping): usuários aprovam rápido, aprovações preveem pouco e, quando o agente erra, a trilha de auditoria mostra um longo histórico de aprovações das quais o usuário não consegue se lembrar.

O padrão de 2026 — propose-then-commit — move o HITL para um substrato durável, anexa metadados estruturados e exige confirmação positiva. Todo SDK de agente gerenciado entrega uma versão: LangGraph `interrupt()`, Microsoft Agent Framework `RequestInfoEvent`, Cloudflare `waitForApproval()`. Os nomes das APIs diferem; o formato não.

## O conceito

### A máquina de estados propose-then-commit

1. **Propor (Propose).** O agente produz uma ação proposta. Persistida em um armazenamento durável (PostgreSQL, Redis, Durable Object). Inclui:
   - intenção (por que o agente está fazendo isso)
   - linhagem de dados (qual fonte levou a essa proposta)
   - permissões tocadas (quais escopos / arquivos / endpoints)
   - raio de impacto (qual é o pior caso)
   - plano de rollback (se confirmado, como desfazemos)
   - chave de idempotência (única por proposta; reenvio retorna o mesmo registro)
2. **Apresentar (Surface).** O revisor vê a proposta com todos os metadados. O revisor é uma pessoa (não o agente revisando a si mesmo).
3. **Confirmar (Commit).** Reconhecimento positivo. A ação é executada.
4. **Verificar (Verify).** Após a execução, o efeito colateral é lido de volta e confirmado. Se a etapa de verificação falhar, o sistema está em um estado ruim conhecido e o alerta é acionado.

### A chave de idempotência

Sem uma chave de idempotência, um retry após uma falha transitória pode executar duas vezes uma ação aprovada. Exemplo concreto: usuário aprova "transferir US$ 100 de A para B". A rede oscila. O workflow tenta novamente. O usuário aprovou uma vez, mas a transferência é executada duas vezes. A chave de idempotência vincula a aprovação a um único efeito colateral exclusivo; a segunda execução não faz nada (no-op).

Esse é o mesmo padrão de idempotência que as APIs do Stripe e da AWS usam. Reutilizá-lo para aprovações de agentes é explícito na documentação do Microsoft Agent Framework.

### Durabilidade: por que aprovações duram mais que processos

A sala de espera de aprovação é um pedaço de estado que o agente não possui. O workflow é pausado (Lição 12). Quando a aprovação chega, o workflow retoma exatamente daquele ponto. É por isso que o LangGraph combina `interrupt()` com checkpointing em PostgreSQL e não apenas estado em memória — uma aprovação dois dias depois ainda encontra o workflow intacto.

### Aprovações rubber-stamp e a mitigação challenge-and-response

A interface padrão para HITL (botões "Aprovar" / "Rejeitar") produz aprovações rápidas sem revisão genuína. Mitigação documentada: um checklist de desafio-e-resposta que exige respostas positivas a perguntas específicas antes que o botão Aprovar seja habilitado. Formato concreto:

- "Você entende qual recurso isso toca? [ ]"
- "Você verificou se o raio de impacto é aceitável? [ ]"
- "Você tem um plano de rollback caso isso falhe? [ ]"

Não é burocracia por si só — é uma função de coerção positiva. O revisor que não consegue marcar as caixas ou pede esclarecimento (escalonamento) ou recusa (padrão seguro). A pesquisa de segurança de agentes da Anthropic cita explicitamente o HITL orientado por checklist como mitigação para padrões de aprovação rubber-stamp.

### O que conta como consequente

Nem toda ação precisa de propose-then-commit. A orientação de 2026:

- **Ações consequentes** (sempre HITL): escritas irreversíveis, transações financeiras, comunicação externa, alterações em banco de dados de produção, operações destrutivas no sistema de arquivos.
- **Ações reversíveis** (às vezes HITL): edições em arquivos locais, alterações em ambiente de staging, escritas reversíveis com rollback claro.
- **Leituras e inspeções** (nunca HITL): leitura de um arquivo, listagem de recursos, chamada a uma API somente leitura.

### Verificação pós-ação

"O commit rodou" não é o mesmo que "o efeito colateral aconteceu". Partições de rede e condições de corrida podem produzir um workflow que acha que teve sucesso enquanto o backend não persistiu. A etapa de verificação relê o recurso de destino após o commit para confirmar. Esse é o mesmo padrão de transações de banco de dados com cláusulas `RETURNING` ou `GetObject` da AWS após `PutObject`.

### Artigo 14 do EU AI Act

O Artigo 14 exige supervisão humana efetiva para sistemas de IA de alto risco na UE. "Efetiva" não é decorativo. A linguagem regulatória exclui especificamente padrões rubber-stamp. Propose-then-commit com challenge-and-response é o formato que sobrevive ao escrutínio do Artigo 14 nos documentos de conformidade do Microsoft Agent Governance Toolkit.

```figure
mx-propose-then-commit
```

## Use na prática

`code/main.py` implementa uma máquina de estados propose-then-commit em Python stdlib. O armazenamento durável é um arquivo JSON. A chave de idempotência é um hash de (thread_id, action_signature). O driver simula três casos: um fluxo limpo de aprovação, um retry após falha transitória (que não deve executar duas vezes) e um padrão rubber-stamp versus um fluxo challenge-and-response.

## Entregue

`outputs/skill-hitl-design.md` analisa um workflow de HITL proposto quanto ao formato propose-then-commit e sinaliza metadados, idempotência, verificação ou camadas de challenge-and-response ausentes.

## Exercícios

1. Execute `code/main.py`. Confirme que um retry de uma proposta aprovada usa o registro durável e não reexecuta. Agora altere a chave de idempotência para incluir um timestamp e mostre que o retry executa duas vezes.

2. Estenda o registro de proposta com um campo `rollback`. Simule uma execução cuja etapa de verificação falha. Mostre o rollback disparando automaticamente.

3. Leia a documentação do `RequestInfoEvent` do Microsoft Agent Framework. Identifique um campo de metadados que a API inclui e que falta no motor didático. Adicione-o e explique contra o que ele protege.

4. Projete um checklist de challenge-and-response para uma ação específica (ex.: "publicar em uma conta pública no Twitter"). Quais três perguntas o revisor deve responder? Por que essas três?

5. Escolha um caso em que um prompt síncrono "Aprovar?" seria suficiente (sem necessidade de armazenamento durável). Explique por quê e nomeie a classe de risco que você está aceitando.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Propose-then-commit | "Aprovação em duas fases" | Proposta persistida + confirmação positiva + verificação |
| Chave de idempotência | "Token seguro para retry" | Única por proposta; segunda execução não faz nada (no-op) |
| Linhagem de dados | "De onde veio" | O conteúdo de origem específico que levou à proposta |
| Raio de impacto | "Pior caso" | Escopo de efeito se a ação der errado |
| Rubber-stamp | "Aprovação rápida" | "Aprovar" clicado sem revisão genuína |
| Challenge-and-response | "Checklist forçado" | Revisor deve reconhecer positivamente perguntas específicas |
| RequestInfoEvent | "Primitiva do MS Agent Framework" | Requisição HITL durável com metadados estruturados |
| `interrupt()` / `waitForApproval()` | "Primitivas de framework" | Equivalentes no LangGraph / Cloudflare do mesmo formato |

## Leitura complementar

- [Microsoft Agent Framework — Human in the loop](https://learn.microsoft.com/en-us/agent-framework/workflows/human-in-the-loop) — `RequestInfoEvent`, aprovações duráveis.
- [Cloudflare Agents — Human in the loop](https://developers.cloudflare.com/agents/concepts/human-in-the-loop/) — `waitForApproval()` e Durable Objects.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — HITL como mitigação para risco de longo horizonte.
- [EU AI Act — Article 14: Human oversight](https://artificialintelligenceact.eu/article/14/) — linha de base regulatória para sistemas de alto risco.
- [Anthropic — Claude's Constitution (January 2026)](https://www.anthropic.com/news/claudes-constitution) — enquadramento constitucional em torno da supervisão.
