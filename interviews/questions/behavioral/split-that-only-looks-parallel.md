---
id: split-that-only-looks-parallel
title: Decida se vale dividir trabalho entre workers
card: behavioral
kind: tradeoff
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, inference-engineer]
rounds: [behavioral]
tags: [delegation, isolation, merge-contract, parallelism]
minutes: 12
lessons: [phases/14-agent-engineering/45-delegate-with-isolation]
manuals: []
practice: []
cheatsheet: [delegation-feedback]
related: [behavioral/plan-you-would-reject, behavioral/agent-decides-alone]
updated: 2026-11-03
---

Seu gerente quer terminar uma funcionalidade mais rápido e sugere rodar dois agentes de código, ou dois engenheiros, em paralelo nela. Conte sobre uma vez em que precisou tomar essa decisão. Como você decidiu, e o que colocou de pé antes de alguém começar?

## Short answer

Eu delego apenas quando o trabalho é realmente independente: duas investigações que respondem incógnitas diferentes, duas implementações com arquivos e contratos disjuntos, um revisor que só lê ou uma verificação externa lenta que roda enquanto o trabalho local continua. Quando as partes precisam dos mesmos arquivos, da mesma decisão em aberto ou do mesmo ambiente mutável, mantenho em série, porque uma divisão paralela transforma uma tarefa clara em um problema de coordenação. Antes de alguém começar, cada unidade recebe objetivo, dono, caminhos exclusivos de escrita, dependências, prova e passagem de bastão.

## Full answer

### O teste de paralelismo

Ter mais workers disponíveis não é motivo. A divisão se justifica quando pelo menos uma destas vale:

- duas investigações conseguem responder incógnitas diferentes por conta própria;
- duas implementações possuem arquivos e contratos disjuntos;
- um revisor consegue inspecionar um artefato pronto sem alterá-lo;
- uma verificação externa lenta pode rodar enquanto o trabalho local continua.

### Uma unidade de trabalho é um contrato

"Cuide do backend" não é uma unidade. "Implemente a verificação de duplicidade em um arquivo nomeado e prove com o teste focado de conta" é. Cada unidade registra o objetivo, um dono responsável, caminhos exclusivos, unidades concluídas pelas quais espera, a evidência exata que retorna e uma passagem de bastão com arquivos alterados, decisões tomadas e risco restante.

### Três camadas de isolamento

1. Sistema de arquivos: worktrees ou sandboxes separados impedem edições compartilhadas acidentais.
2. Posse: o contrato impede dois workers de editarem o mesmo caminho de propósito.
3. Estado: logs e saídas separados impedem um worker de sobrescrever a evidência do outro.

Isolamento de sistema de arquivos não resolve posse. Duas worktrees limpas ainda podem produzir dois designs conflitantes. O contrato de merge precisa fechar interfaces compartilhadas antes de o trabalho começar.

### O que o integrador faz

O integrador confirma que cada passagem de bastão bate com seu escopo, lê a saída da prova em vez do resumo, combina mudanças em ordem de dependência, roda o gate completo entre unidades, rejeita crescimento oculto de escopo e registra conflitos como novas decisões em vez de edições silenciosas. Se integrar significa reescrever a maior parte do resultado de um worker, a divisão estava errada.

### A decisão que eu tomei

Na vez em que isso mais importou, as duas metades pareciam independentes, mas ambas precisavam que o mesmo tipo de resposta mudasse. Rodei uma unidade curta para fixar esse contrato primeiro e depois deixei as duas implementações rodarem em paralelo contra ele. O passo em série foi mais curto que o conflito de merge que evitou.

## Follow-ups

- **Level 3:** Uma unidade de documentação pede para ser dona do diretório inteiro da aplicação. O que acontece? Expected: o plano é bloqueado, porque esse caminho pai se sobrepõe aos caminhos da unidade de implementação.
- **Level 3:** A dependência de um worker fica inválida no meio do caminho. Qual é a regra? Expected: uma regra escrita de cancelamento decidida antes do início, para que o worker pare e devolva uma passagem de bastão em vez de construir sobre um contrato morto.
- **Level 4:** Onde o humano fica no loop quando agentes fazem o trabalho? Expected: nas escolhas que mudam comportamento público, risco, autoridade ou custo irreversível; agentes assumem investigação delimitada, implementação, verificação e revisão.
- **Level 4:** Como saber depois do fato que a decomposição estava certa? Expected: o integrador combinou as passagens de bastão sem reescrevê-las, e o conjunto final de arquivos alterados bateu com a união dos contratos das unidades.

## Wrong answers

- "Dois agentes são sempre mais rápidos que um." Trabalho paralelo economiza tempo de relógio apenas quando as partes são independentes; caso contrário, eleva a taxa de falha.
- "Worktrees separadas resolvem os conflitos." Elas evitam edições compartilhadas acidentais, não dois designs conflitantes de uma mesma interface.
- "O integrador conserta o que não encaixar." Se a maior parte de um resultado precisa ser reescrita na integração, a divisão original foi o erro.

## Taught in

A [lição de delegação](../../../phases/14-agent-engineering/45-delegate-with-isolation/) traz o teste de paralelismo, o contrato de unidade e as camadas de isolamento.
