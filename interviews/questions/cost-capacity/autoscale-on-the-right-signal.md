---
id: autoscale-on-the-right-signal
title: Escale um serviço de modelo por fila e sinais de cache
card: cost-capacity
kind: design
level: 3
roles: [inference-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [autoscaling, kubernetes, probes, cold-start]
minutes: 15
lessons: [phases/17-infrastructure-and-production/10-cold-start-mitigation]
manuals: [vllm-101#s-run-vllm-on-kubernetes, vllm-101#s-watch-vllm-in-production, sglang-101#s-operating-sglang]
practice: []
cheatsheet: [gpu-kubernetes, serving-engines-compared]
related: [cost-capacity/warm-pool-or-cold-start, cost-capacity/size-the-pool-from-peak]
updated: 2026-11-03
---

Seu serviço de modelo roda como um Deployment comum com autoscaler baseado em uso de CPU. Durante um pico de tráfego, o autoscaler adicionou réplicas tarde, continuou adicionando enquanto os novos pods ainda carregavam pesos e uma liveness probe reiniciou o pod mais ocupado no meio do pico. Reprojete o escalonamento e as probes.

## Short answer

Escale pelos sinais do próprio motor, não por CPU: a contagem de requisições em espera e o uso de KV cache mostram que um servidor está saturado muito antes da CPU. Dê à startup probe uma janela maior que o cold start medido, para que um pod carregando não receba tráfego nem seja reiniciado, e torne a liveness probe barata, para que um servidor ocupado não perca seu pod mais ativo para uma probe que ficou parada na fila. Mantenha os pesos e o cache de compilação em armazenamento persistente, para que uma nova réplica fique pronta em uma fração do tempo.

## Full answer

### Por que CPU é o sinal errado

Carga de GPU não é carga de CPU. Um motor saturado mostra requisições em espera acima de zero e uso de cache perto de um enquanto a CPU parece tranquila. O manual do vLLM diz isso diretamente sobre o Deployment comum: ele roteia ao acaso e escala pelo sinal errado. As camadas de roteamento que o manual lista leem `vllm:num_requests_waiting`, `vllm:num_requests_running` e `vllm:kv_cache_usage_perc` para escolher uma réplica, e um autoscaler deve ler as mesmas séries.

### Leia os sinais aos pares

| Leitura | Significado |
|---|---|
| espera acima de 0, uso de cache abaixo de 0.9 | o tamanho do batch ou o orçamento de tokens limita a admissão, não a memória |
| espera acima de 0, uso de cache perto de 1 | o pool limita a admissão, então adicione memória ou réplicas |
| primeiro token lento sem nada esperando | prompts longos ou tokenizador lento, não é problema de capacidade |
| preempções com respostas longas | requisições em execução crescem até o pool esgotar |

A segunda linha é motivo para adicionar réplica, porque o pool está cheio. Na primeira linha, aumente primeiro o limite de batch ou o orçamento de tokens, enquanto o pool ainda tem espaço. Se a fila permanecer depois disso, ou se o limite já estiver no ponto que a meta de latência exige, adicione uma réplica, porque cada réplica traz seu próprio limite de batch e orçamento de tokens.

### Probes que combinam com um início lento

O exemplo do manual dá à startup probe 90 checagens em intervalos de 10 segundos, o que dá 15 minutos, e observa que sua própria máquina levou cerca de 8 minutos na primeira inicialização. Defina a janela a partir do seu cold start medido. Para readiness, envie uma requisição real curta, o que prova que o motor consegue gerar, ou use o endpoint de ready em um motor que o tenha. Para liveness, use um caminho de health barato. O manual do SGLang desliga a geração no endpoint de health, porque uma probe que gera fica na fila sob carga, dá timeout após 20 segundos e marca um servidor ocupado como não saudável. Em um incidente, cada probe que falhou também deixou uma requisição órfã no agendador, então as probes aumentaram a carga que deveriam detectar.

### Pare o overshoot

Novos pods levam minutos para carregar. O autoscaler vê o sinal ainda alto e adiciona mais. Dê a ele uma janela de estabilização pelo menos tão longa quanto o cold start, limite as réplicas adicionadas por etapa e encurte o próprio cold start: pesos em disco local, cache de compilação em volume persistente e pré-carregamento antes de o servidor receber tráfego. A lição de cold start adiciona o warm pool para o caminho interativo, para que a primeira réplica nunca seja fria.

### Reduza a escala sem perder trabalho

Remova o pod do balanceador de carga, envie SIGTERM apenas para o processo principal e defina um grace period pelo menos tão longo quanto a requisição mais longa no limite de saída. Um kill forçado, ou um sinal para todo o grupo de processos, derruba todas as requisições em andamento.

## Follow-ups

- **Level 3:** Qual par de leituras indica que o pool é o gargalo, e não o limite de batch? Expected: requisições em espera acima de zero com uso de cache perto de um. Com uso de cache abaixo de 0.9, o tamanho do batch ou o orçamento de tokens é que limita a admissão.
- **Level 3:** Por que uma health probe que gera tokens prejudica sob carga? Expected: a requisição dela espera na fila como qualquer outra, dá timeout e marca um servidor ocupado como não saudável. Em um incidente, cada probe com falha também deixou uma requisição órfã para trás.
- **Level 4:** Como evitar que o autoscaler passe do ponto durante um cold start? Expected: uma janela de estabilização pelo menos tão longa quanto o cold start medido, um limite de réplicas adicionadas por etapa e um cold start menor usando pesos e caches de compilação persistentes.
- **Level 4:** Do que um scale-down precisa para nenhuma requisição ser perdida? Expected: remover o pod do balanceador de carga, enviar SIGTERM apenas ao processo principal e ter um grace period pelo menos tão longo quanto a requisição mais longa no teto de saída.

## Wrong answers

- "Escalar por utilização de GPU em vez de CPU." A utilização pode aparecer alta com requisições esperando e baixa com o pool cheio. A fila e o uso de cache são os sinais que o motor expõe para isso.
- "Tornar a liveness probe mais rigorosa para pods ruins reiniciarem mais rápido." Sob carga, uma probe rigorosa reinicia pods saudáveis e ocupados. A correção é uma probe barata e uma janela longa de inicialização.
- "Adicionar réplicas mais rápido para vencer o pico." Réplicas que levam minutos para carregar não ajudam durante o pico e custam dinheiro depois. Encurte o cold start e mantenha uma margem aquecida.

## Taught in

A [seção de Kubernetes do vLLM 101](../../../manuals/vllm-101/sections/6-4-run-vllm-on-kubernetes.md) define as probes e aponta o sinal de escalonamento errado, a [seção de monitoramento em produção](../../../manuals/vllm-101/sections/5-2-watch-vllm-in-production.md) lê as métricas aos pares, a [seção de operação do SGLang 101](../../../manuals/sglang-101/sections/7-1-operating-sglang.md) explica o incidente da health probe e a drenagem, e a [lição de mitigação de cold start](../../../phases/17-infrastructure-and-production/10-cold-start-mitigation/) dimensiona o warm pool.
