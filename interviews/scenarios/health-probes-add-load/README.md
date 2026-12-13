---
id: health-probes-add-load
title: Health probes que adicionam carga
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [health-check, readiness, liveness, kubernetes, probes, shutdown]
minutes: 15
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: [sglang-101#s-check-that-the-server-is-healthy, sglang-101#s-operating-sglang, vllm-101#s-check-that-the-server-is-healthy, vllm-101#s-run-vllm-in-production]
practice: []
cheatsheet: [sre-for-ai]
related: [scenarios/load-knee-and-admission-cap]
updated: 2026-11-03
system:
  version: SGLang 0.5.22 contra vLLM 0.31.0
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória
source:
  - manuals/sglang-101/capture/gpu/out-l4/server-default.log
  - manuals/sglang-101/sections/7-1-operating-sglang.md
  - manuals/vllm-101/capture/gpu/out-l4/livecheck-2026-10-22.txt
  - manuals/vllm-101/sections/1-2-check-that-the-server-is-healthy.md
---

## Situation

Uma equipe de plataforma executa pods do SGLang no Kubernetes. O liveness probe consulta `/health` a cada poucos segundos com um timeout curto, e um probe que falha reinicia o pod. Durante um pico de tráfego, os pods mais ocupados reiniciam em loop. Um probe expira, o pod é morto no meio de suas respostas, seus usuários migram para os outros pods, e o próximo pod mais ocupado falha no probe. O serviço só se recupera quando o pico passa.

O log do scheduler de um pod reiniciado mostra os próprios probes, como lotes de prefill de um token entre as requisições dos usuários. O chamado propõe duas mudanças: um timeout maior para o probe e um limite de memória maior para o pod.

## Evidence

- [o health probe perto da linha de ready do nosso servidor L4](evidence/probe-in-the-log.txt)
- [os três endpoints de health e as duas configurações por trás deles](evidence/three-endpoints.txt)
- [o que o código afirma e o que dois incidentes mostraram](evidence/the-docstring-and-the-incident.txt)
- [as rotas de um servidor vLLM com chave de API, com e sem a chave](evidence/the-other-engine.txt)
- [o primeiro health check de um servidor vLLM após a inicialização](evidence/vllm-health-semantics.txt)

## Questions

1. Leia o log perto da linha de ready. O que o servidor fez quando o probe perguntou sobre sua saúde, e o que isso custa sob carga?
2. Nomeie os três endpoints e a pergunta que cada um responde.
3. O código diz que o probe não custa nada quando o servidor está ocupado. Por que isso é verdade para o trabalho e falso para o tempo?
4. Projete os probes: readiness, liveness e uma checagem profunda. Dê o endpoint, a configuração, o timeout e o que acontece em uma falha.
5. O outro motor responde sua rota de health sem gerar. O que isso muda para uma verificação profunda lá?
6. Um reinício no meio das respostas também precisa de uma parada limpa. Qual sinal, para qual processo, e quanto tempo você espera?

## Walkthrough

Leia as oito linhas do log em ordem. Às 14:43:37 o probe consultou `/health` e recebeu 503, porque o servidor ainda estava iniciando. O servidor então enviou a si mesmo uma requisição para `/generate`, congelou o garbage collector e imprimiu a linha de ready. Dois segundos depois o scheduler registrou um lote de prefill de um token novo, e logo após o probe recebeu seu 200. Nada mais estava rodando. Esse lote de um token era o probe. Por padrão, `/health` não apenas responde, ele envia uma requisição pelo modelo e aguarda o resultado.

A segunda listagem nomeia os três endpoints. `/ready` retorna 200 quando o gerenciador de tokenizer está pronto, e não envia nada ao modelo. `/health` e `/health_generate` compartilham um handler: retornam 503 enquanto o servidor inicia ou desliga, e caso contrário enviam uma requisição de um token com `max_new_tokens` igual a 1 e aguardam qualquer saída do detokenizer. `SGLANG_ENABLE_HEALTH_ENDPOINT_GENERATION` vem ligado por padrão, então um `/health` simples também gera. A espera é `SGLANG_HEALTH_CHECK_TIMEOUT`, 20 s por padrão, após o qual o handler marca o servidor como não saudável e retorna 503.

A terceira listagem é a parte sutil. A docstring está certa sobre o trabalho: qualquer saída do scheduler conta como prova de vida, então um servidor ocupado não precisa terminar o token do probe. Ela está errada sobre o tempo. A requisição do probe espera na mesma fila que os usuários, e quando o primeiro token de alguém leva mais tempo que o timeout do probe, o probe falha. Os dois incidentes mostram as duas metades. Um relato viu o health check falhar sem resposta do detokenizer por 20 segundos, em um modelo grande sob alta carga. Um segundo descobriu que um probe expirado deixava sua requisição no scheduler, então probes com falha se acumulavam. Sob um pico, o probe é um usuário que desiste após 20 s e manda o orquestrador matar o servidor.

As duas últimas listagens são o outro motor. Suas rotas `/health`, `/ping` e `/load` respondem 200 sem chave de API, e seu primeiro health check após a inicialização é seguido pela lista de modelos, não por um lote de prefill. O manual diz por quê: essa rota de health responde 200 quando o motor está rodando e não gera um token, então um 200 não prova que uma requisição completa. Nesse motor a rota de health é um liveness check por design, e uma checagem profunda significa uma requisição curta.

## Resolution

Os probes foram o incidente. O liveness probe gerava um token em toda chamada, esperava na fila de usuários, expirava sob carga e matava o pod mais ocupado, o que movia a carga dele para o próximo pod.

Defina `/ready` como readiness probe, para que um pod entre no serviço quando puder aceitar requisições. Para liveness, defina `SGLANG_ENABLE_HEALTH_ENDPOINT_GENERATION=false`, após o que `/health` retorna 200 sem requisição ao scheduler, e mantenha esse probe no pod. Mova `/health_generate` para uma checagem profunda mais lenta que alerta uma pessoa e não reinicia nada. O timeout do probe então deixa de importar sob carga, e o limite de memória nunca foi o problema. No outro motor, use `/health` para liveness como está, e faça da checagem profunda uma requisição curta.

Depois corrija a parada. Apenas um SIGTERM para o processo principal drena as requisições em andamento: o servidor retorna 503 em `/health` durante a drenagem, registra as requisições restantes a cada 5 s e sai quando nenhuma resta. Um sinal para todo o grupo de processos ou uma saída forçada interrompe trabalho em andamento. Defina o período de graça de encerramento maior que a requisição mais longa no limite de saída, e limite `max_tokens` primeiro, ou uma drenagem nunca termina a tempo.

## Wrong turns

- "Aumente o timeout do probe para um minuto." O probe ainda espera na fila de usuários, e um probe expirado deixou sua requisição no scheduler em um relato. Um timeout maior esconde a sobrecarga por mais tempo e depois mata o pod mesmo assim.
- "Aumente o limite de memória do pod." Os pods não ficaram sem memória. Eles foram mortos pelo orquestrador depois que um probe esperou tempo demais.
- "Use o endpoint que gera para liveness, porque prova que o modelo funciona." Uma checagem profunda que reinicia o pod mais ocupado sob carga é o incidente. Uma checagem profunda deve alertar uma pessoa.
- "Mate o pod rápido para os outros assumirem." Um sinal para o grupo de processos matou primeiro o filho do scheduler e falhou todas as requisições em andamento. Apenas um SIGTERM para o processo principal drena.

## Generalize

Um probe é um cliente, e um cliente que espera na mesma fila que os usuários vai falhar exatamente quando os usuários esperam, que é quando um reinício mais machuca. Separe as perguntas: o processo consegue aceitar requisições, o processo está vivo e o modelo consegue produzir um token. Dê a cada pergunta seu próprio endpoint, seu próprio agendamento e sua própria consequência, e nunca deixe a pergunta lenta disparar um reinício.

## Taught in

O manual do SGLang mostra o probe no log na [página de health](../../../manuals/sglang-101/sections/1-2-check-that-the-server-is-healthy.md) e traz as configurações de probe, os incidentes e a drenagem na [página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md), o manual do vLLM explica sua rota de health em sua [página de health](../../../manuals/vllm-101/sections/1-2-check-that-the-server-is-healthy.md) e os probes de produção na [página de produção](../../../manuals/vllm-101/sections/7-2-run-vllm-in-production.md), enquanto a [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/docs/en.md) cobre runbooks para essa classe de loop.
