---
id: a-worker-died-mid-run
title: Um worker morreu no meio da execução e o usuário pagou
card: multi-agent
kind: design
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [durable-execution, checkpoint, idempotency, outbox, rainbow-deploy]
minutes: 15
lessons: [phases/16-multi-agent-and-swarms/22-production-scaling-queues-checkpoints]
manuals: []
practice: []
cheatsheet: [production-agent-runtimes, multi-agent]
related: []
updated: 2026-11-03
---

Seu protótipo multiagente roda em um único processo com um event loop em memória. Em produção, execuções duram horas enquanto aguardam entrada humana, processos worker travam e perdem tudo, o pico de carga é dez vezes a média e os usuários são cobrados por execução, então um efeito colateral reexecutado gera cobrança dupla. Projete a camada que fica abaixo dos agentes e diga o que você construiria primeiro.

## Short answer

Coloque uma camada de execução durável abaixo dos agentes: persista o estado completo da execução após cada passo sob um id de execução, para que quando um worker travar seu lease expire e qualquer outro worker retome a partir do último checkpoint. Isso exige estado serializável, retomada determinística e efeitos colaterais idempotentes. Para a cobrança, use uma chave de deduplicação por execução e um outbox para que efeitos colaterais sejam gravados primeiro como intenção e executados uma vez, use I/O assíncrono para as chamadas de modelo e implante novas versões ao lado das antigas para que execuções em andamento nunca sejam mortas. Construa primeiro a versão mais simples, um serviço web com um banco de dados relacional, e adote um motor de workflow quando um problema medido exigir.

## Full answer

### O caminho de retomada

```text
worker crashes mid-step
  -> lease times out
  -> another worker picks up the run id
  -> resumes from the last checkpoint
  -> no duplicate side effect
```

Três requisitos fazem isso funcionar:

1. **Estado serializável.** Tudo o que o agente mantém deve poder ser persistido. Uma closure com uma conexão ativa de banco de dados não sobrevive a um crash.
2. **Retomada determinística.** Dados o mesmo estado e as mesmas entradas, o agente toma as mesmas ações, ou recorre a um resultado gravado para as chamadas de modelo.
3. **Efeitos colaterais idempotentes.** Toda chamada externa carrega uma chave, ou grava primeiro em uma tabela e é executada por um processo separado.

Runtimes baseados em grafo gravam um checkpoint após cada passo sob um thread id. Motores de workflow gravam após cada atividade. Runtimes orientados a eventos mantêm um journal. O padrão é o mesmo.

### A execução em espera

Uma execução que aguarda horas por um humano não deve prender um worker. O runtime persiste a execução, libera o worker e qualquer worker retoma quando a entrada chega. É isso que torna o checkpoint a unidade do sistema, e não o processo.

### Exatamente uma vez, efetivamente

Entrega pelo menos uma vez (at-least-once) mais um consumidor idempotente é o único tipo de exatamente-uma-vez que você consegue.

| Movimento | O que faz |
|---|---|
| Chave de deduplicação por execução | Incluída em toda chamada de efeito colateral para que uma retentativa seja reconhecida |
| Outbox | A intenção é gravada em uma tabela e um executor separado a executa e marca como concluída |
| Transação compensatória | Quando o efeito teve sucesso e a gravação de rastreamento falhou, agende a operação reversa |

Esses são padrões de banco de dados. A única taxa específica de agentes é que chamadas de modelo são lentas.

### Concorrência

Chamadas de modelo são limitadas por I/O (I/O bound), e uma thread esperando pelo próximo token fica ociosa 99 por cento do tempo. A 10,000 chamadas concorrentes, threads de cerca de 1 MB cada precisam de cerca de 10 GB apenas para stacks, enquanto fibras cooperativas cabem em um processo. Use I/O assíncrono para a camada de modelo e threads ou processos apenas para trabalho limitado por CPU, como embeddings.

### Deploys

Agentes com estado de longa duração não podem sofrer hot-swap. Execute várias versões do runtime ao mesmo tempo, envie uma fatia das novas execuções para a nova versão e aposente a versão antiga quando suas execuções terminarem.

### O que construir primeiro

O contraponto da lição é que a maioria das equipes faz over-engineering antes de medir. Um serviço web e um banco de dados relacional, com cada execução como uma linha, concorrência otimista no estado, um worker simples em segundo plano e retentativas em nível de aplicação, sustenta cargas abaixo de cerca de 100 execuções concorrentes em tarefas gerenciáveis. Adote um motor de execução durável quando encontrar um problema concreto que o desenho simples não resolva: esperas de horas em escala, coordenação entre regiões ou políticas complexas de compensação.

## Follow-ups

- **Level 3:** Por que a chamada de modelo é a parte difícil da retomada determinística? Expected: ela não é determinística, então a retomada precisa reproduzir o resultado gravado da chamada em vez de fazê-la novamente.
- **Level 3:** O que o lease faz? Expected: ele marca uma execução como pertencente a um worker por um tempo limitado, para que um crash libere a execução para outro worker sem que dois workers a executem ao mesmo tempo.
- **Level 4:** Como você testa o outbox? Expected: execute o mesmo efeito colateral duas vezes pelo executor e verifique uma única chamada externa, depois derrube o executor entre o efeito e a marcação e verifique que a compensação ou a reexecução idempotente deixa um único efeito.
- **Level 4:** Qual recurso de um motor de workflow é mais difícil de replicar manualmente, e isso é motivo para adotá-lo? Expected: uma escolha fundamentada como timers duráveis para esperas de horas ou políticas de compensação, com a regra de que a adoção segue uma falha medida do desenho simples.

## Wrong answers

- "Reexecute tudo desde o início quando um worker morrer." Isso repete todo efeito colateral que já aconteceu, que é a cobrança dupla do enunciado.
- "Use uma thread por execução; é mais simples." Threads ficam ociosas enquanto esperam tokens, e a dez mil chamadas concorrentes apenas as stacks esgotam a memória.
- "Adote um motor de workflow no primeiro dia para garantir." O desenho simples sustenta cerca de cem execuções concorrentes, e a cerimônia do motor custa tempo até que um problema medido justifique o custo.

## Taught in

A [lição de escala em produção](../../../phases/16-multi-agent-and-swarms/22-production-scaling-queues-checkpoints/) constrói o armazenamento de checkpoints, a fila por agente e a demonstração assíncrona, e estabelece a regra de começar simples.
