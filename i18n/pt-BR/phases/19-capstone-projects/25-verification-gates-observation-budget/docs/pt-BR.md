# Lição Capstone 25: Verification Gates e o Orçamento de Observação

> Um harness de agente sem uma camada de verificação é um desejo disfarçado. Esta lição constrói a cadeia determinística de gates que decide se uma chamada de ferramenta tem permissão para disparar, quanto de sua saída o agente pode ver e quando o loop precisa parar porque o agente leu demais. A cadeia é uma função de pequenos gates nomeados mais um livro-razão de observações que rastreia cada token mostrado ao modelo.

**Tipo:** Build
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 19 · 20-24 (Trilha A1: loop de agente, registro de ferramentas, armazenamento de mensagens, construtor de prompt, roteador de modelo), Fase 14 · 33 (instruções como restrições), Fase 14 · 36 (contratos de escopo), Fase 14 · 38 (verification gates)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um protocolo `VerificationGate` com um método determinístico `evaluate(call)`.
- Compor gates de orçamento, recência, whitelist e regex em uma cadeia com semântica de curto-circuito.
- Rastrear cada observação através de um `ObservationLedger` indexado por ferramenta e turno.
- Recusar uma chamada de ferramenta quando o orçamento cumulativo de observação seria excedido.
- Expor um registro estruturado `GateDecision` que a observabilidade downstream possa ingerir.

## O problema

Quando um harness de agente deixa o modelo chamar ferramentas livremente, três classes de bugs aparecem na primeira hora de uso real.

O primeiro é a observação ilimitada. Um grep em um repositório de 200 mil linhas despeja meio milhão de tokens de saída no próximo turno. O modelo vê uma correspondência por kilobyte e o resto do contexto é desperdiçado. A conta de tokens é alta e o agente fica pior, não melhor, na tarefa.

O segundo é a recência obsoleta. Uma tarefa de longa duração acumula cinquenta chamadas de ferramentas. O modelo relê o primeiro read_file do turno três como se fosse estado ao vivo. Edições feitas no turno quarenta e sete nunca aparecem porque o construtor de prompt serializou as observações mais antigas primeiro.

O terceiro é o desvio de privilégio (privilege creep). Uma tarefa de pesquisa começa chamando `web_search` e, de alguma forma, acaba rodando `shell` porque o modelo inventou um nome de ferramenta e o harness assumiu permissivo por padrão. Quando alguém lê o trace, um arquivo lixo está em /tmp e um curl rodou contra uma API privada.

Um verification gate é o componente do harness que diz não. Não é um modelo. Não é um juiz. É uma função determinística de `(call, history, ledger)` que retorna ALLOW ou DENY com um motivo. O motivo é registrado. O modelo é avisado. O loop continua ou aborta.

## O conceito

```mermaid
flowchart LR
  Call[tool_call] --> Chain[Gate chain]
  Chain -->|ALLOW| Dispatch[dispatch tool]
  Chain -->|DENY| Reason[reason]
  Reason --> Store[append to message store]
  Reason --> Refusal[increment refusal_count]
  Reason --> Loop[loop continues<br/>or aborts at threshold]
```

Um gate é qualquer coisa com um método `evaluate(call, ctx) -> GateDecision`. A cadeia é uma lista ordenada. A avaliação faz curto-circuito na primeira negação. A ordem importa: gates estruturais baratos rodam antes de gates caros de contagem de tokens.

Esta lição entrega quatro gates:

- `WhitelistGate`. Nomes de ferramentas permitidos formam um conjunto explícito. Qualquer coisa fora é negada. Este é o gate mais barato e roda primeiro.
- `RegexGate`. Argumentos da ferramenta são comparados contra uma regex. Útil para recusar chamadas shell com `rm -rf` ou chamadas HTTP para IPs internos. Puro sobre o payload da chamada.
- `RecencyGate`. O modelo só vê observações dos últimos N turnos. Observações mais antigas são mascaradas. O gate recusa uma chamada de ferramenta cujo resultado estenderia uma janela de observação que já expirou.
- `BudgetGate`. Os tokens cumulativos que o modelo leu ao longo da sessão têm um teto. Quando o livro-razão diz que o teto foi atingido, toda chamada de ferramenta adicional é negada.

O livro-razão de observações é a contabilidade. Toda chamada de ferramenta bem-sucedida grava uma linha: nome da ferramenta, turno, tokens emitidos, cumulativo. O livro-razão responde a duas perguntas: quanto o modelo viu no total e quanto viu da ferramenta X. O gate de orçamento lê a primeira. Um gate de orçamento por ferramenta, que você escreverá como exercício, lê a segunda.

```figure
cg-gate-chain
```

## Arquitetura

```mermaid
flowchart TD
  Harness[AgentHarness<br/>lessons 20-24] --> Chain[GateChain<br/>WhitelistGate / RegexGate<br/>RecencyGate / BudgetGate]
  Chain -->|ALLOW| Dispatch[tool_dispatch]
  Dispatch --> Result[Tool result]
  Result -->|write| Ledger[ObservationLedger<br/>per-tool count<br/>cumulative]
  Ledger -->|record| Store[MessageStore]
```

O harness pergunta à cadeia. A cadeia concorda ou recusa. Se concordar, a ferramenta roda, o livro-razão registra e o resultado é anexado ao armazenamento de mensagens. Se recusar, o modelo recebe a recusa como uma mensagem de sistema e o loop decide se tenta novamente ou aborta.

## O que você vai construir

A implementação é um único `main.py` mais testes.

1. As dataclasses `Observation` e `ToolCall` definem os formatos do fio.
2. `ObservationLedger` registra linhas `(turn, tool, tokens)` e responde `cumulative()` e `per_tool(name)`.
3. `GateDecision` carrega `(allow, reason, gate_name)`.
4. `VerificationGate` é o protocolo. Cada gate implementa `evaluate(call, ctx)`.
5. `GateChain` envolve uma lista ordenada. Chama cada gate, retorna a primeira negação ou retorna permissão se todos os gates passarem.
6. A demo executa um pequeno loop sintético de agente. Três turnos. O terceiro turno dispara o gate de orçamento e o loop relata uma recusa limpa com uma contagem de recusas diferente de zero.

O contador de tokens é intencionalmente uma heurística simples `len(text) // 4`. O ponto desta lição é o encanamento dos gates, não o tokenizer. Em produção, conecte um tokenizer real.

## Por que a ordem da cadeia importa

Uma negação é mais barata que uma permissão. `WhitelistGate` roda em busca hash $O(1)$. `RegexGate` roda em $O(\text{pattern} \cdot \text{argv})$. `RecencyGate` lê uma pequena fatia do armazenamento de mensagens. `BudgetGate` lê todo o livro-razão. Você os ordena por custo crescente para que uma chamada negada faça curto-circuito antes de fazer o trabalho caro.

Você também os ordena por raio de explosão. Whitelist é a afirmação mais forte: esta ferramenta não está no contrato. O gate de regex vem em seguida: este argumento não está no contrato. Recência vem depois: o harness ainda se importa, mas a chamada é estruturalmente legal. Orçamento é o último porque, por definição, só dispara quando todo o resto passou.

## Como isso se compõe com o resto da Trilha A

As lições anteriores deram a você o loop, o registro de ferramentas, o armazenamento de mensagens, o construtor de prompt e o roteador de modelo. Esta lição adiciona a camada entre o modelo e as ferramentas. A Lição 26 entrega o sandbox ao qual o dispatcher repassa a chamada de ferramenta quando a cadeia de gates diz ALLOW. A Lição 27 entrega o eval harness que registra contagens de recusas como um sinal de qualidade. A Lição 28 conecta as decisões dos gates em spans do OpenTelemetry. A Lição 29 costura tudo em um agente de codificação funcional.

## Executando

```bash
cd phases/19-capstone-projects/25-verification-gates-observation-budget
python3 code/main.py
npx tsx code/main.ts
python3 -m pytest code/tests/ -v
```

A demo imprime um trace turno a turno incluindo cada decisão de gate e termina com código zero. Os testes cobrem o livro-razão, cada gate isoladamente, o curto-circuito da cadeia e o loop sintético de ponta a ponta.
