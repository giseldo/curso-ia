---
id: split-ratio-mismatch
title: Uma divisão igual que cai em 47 a 53
card: production-mlops
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [debugging, ml-breadth]
tags: [ab-testing, srm, randomization, assignment]
minutes: 8
lessons: [phases/17-infrastructure-and-production/21-ab-testing-llm-features, phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/peeking-at-an-ab-test, production-mlops/hash-bucket-assignment]
updated: 2026-11-03
---

Um experimento atribui usuários igualmente para controle e variante. Após uma semana, o painel mostra 47 por cento dos usuários no controle e 53 por cento na variante, e a variante está à frente na métrica primária. O que você conclui e o que faz em seguida?

## Short answer

Não leia o resultado. Uma divisão configurada como igual que entrega 47 a 53 ao longo de uma semana de tráfego é um sample ratio mismatch, o que significa que a atribuição ou o logging está quebrado e os dois grupos não são mais comparáveis. Encontre a causa no caminho de atribuição, corrija e reinicie o experimento.

## Full answer

### O que a checagem diz

Um hash de atribuição coloca cada usuário em um braço. Ao longo de uma semana, a divisão entregue deve ficar muito próxima da configurada. Quando não fica, a resposta da lição é direta: algo está quebrado. Os dois tipos de plataforma de experimentos da lição rodam essa checagem para você, e ela deve vir antes de qualquer leitura.

### Por que a vitória é inválida

O que quer que tenha perdido usuários de um braço pode estar correlacionado com o desfecho. Se clientes lentos falham antes de registrar exposição em um braço, esse braço parece mais rápido e mais satisfeito. O ganho medido então é o abandono, não a variante. Nenhuma correção posterior restaura a randomização.

### Onde procurar

1. **A função de atribuição.** O projeto capstone de app em produção atribui com um hash determinístico do id do usuário, para que um usuário fique em um braço. Um sorteio aleatório por requisição, ou um hash em um campo que muda, quebra a divisão.
2. **Logging de exposição.** Um braço pode perder eventos, por exemplo quando o caminho da variante registra após uma chamada que pode falhar.
3. **Erros de cliente.** Uma variante que quebra antes de registrar remove seus usuários da contagem.
4. **Bots e retries.** Um bot ou um loop de retry que cai em um braço o infla.
5. **Caches.** Um cache na frente da atribuição pode servir a decisão de um braço para muitos usuários.

### Depois

Corrija a causa, descarte os dados e reinicie. Pré-registre a checagem de mismatch para que ela bloqueie a leitura automaticamente, e ninguém precise discutir sobre uma variante vencedora.

## Follow-ups

- **Level 2:** Por que calcular o hash do id do usuário em vez de sortear um braço a cada requisição? Expected: o mesmo usuário cai no mesmo braço em todas as requisições, então a experiência é consistente e a contagem de exposições é por usuário.
- **Level 3:** Cite duas causas que colocam mais usuários na variante do que no controle. Expected: uma falha de logging que descarta exposições do controle, ou um caminho da variante que trata bots ou retries de forma diferente.
- **Level 3:** Dá para corrigir o mismatch estatisticamente e aproveitar o resultado? Expected: não. O mismatch mostra que os grupos não são comparáveis, e nenhuma correção restaura a randomização.

## Wrong answers

- "Três por cento está dentro do ruído." Em uma semana de tráfego, essa diferença sob divisão justa é muito improvável, e a checagem de mismatch existe exatamente para sinalizar esse caso.
- "A variante vence por mais do que a diferença, então lance." A diferença pode estar correlacionada com o desfecho, então o ganho pode ser o próprio abandono.
- "Remover usuários da variante até os grupos empatarem." Remover usuários depois do fato adiciona um segundo viés em cima do primeiro.

## Taught in

A [lição de testes A/B](../../../phases/17-infrastructure-and-production/21-ab-testing-llm-features/) define a checagem de sample ratio mismatch, e a [lição da aplicação de produção](../../../phases/11-llm-engineering/13-production-app/) calcula o hash do id do usuário para escolher um braço.
