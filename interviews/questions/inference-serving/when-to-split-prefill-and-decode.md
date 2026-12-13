---
id: when-to-split-prefill-and-decode
title: Quando a desagregação prefill-decode compensa
card: inference-serving
kind: design
level: 3
roles: [inference-engineer]
rounds: [system-design, design-review]
tags: [disaggregation, kv-transfer, p99-itl, router, prefill]
minutes: 12
lessons: []
manuals: [vllm-101#s-split-prefill-and-decode, sglang-101#s-prefill-decode-disaggregation]
practice: []
cheatsheet: []
related: []
updated: 2026-12-05
---

Seus usuários de chat veem um fluxo suave até alguém colar um documento longo, e então todo fluxo pausa enquanto o servidor faz o prefill dele. Um colega propõe desagregação prefill-decode: servidores de prefill e servidores de decode separados. Quando essa divisão compensa, o que ela não faz e como você decidiria?

## Short answer

Separe prefill de decode quando o problema medido for a cauda da latência entre tokens e prompts longos a causarem, porque um servidor de prefill então nunca divide um passo com um fluxo. Isso não aumenta o throughput: a documentação diz isso, custa uma transferência de KV para cada requisição além de mais servidores e um roteador, e um estudo de 2025 descobriu que até o ganho na cauda depende da carga e do caminho que move o cache. Decida com uma medição: um servidor primeiro, depois cópias atrás de um gateway, e a divisão por último, comparada com as mesmas GPUs rodando como servidores comuns na sua carga real.

## Full answer

### O que resolve e o que não resolve

Em um servidor um prompt longo divide cada passo com os fluxos em execução, e todo fluxo espera um pouco mais pelo próximo token. Chunked prefill encurta a pausa mas não consegue removê-la. Dois tipos de servidor a removem: um servidor de prefill calcula o prompt e constrói seu KV cache, e um servidor de decode recebe esse cache e escreve a resposta.

A documentação do vLLM diz que prefill desagregado não aumenta o throughput. Ele dá controle sobre o primeiro token e o fluxo como dois números separados, e controla a cauda da latência entre tokens. Mesmo esse ganho é uma condição, não um padrão: o estudo que comparou servidores divididos com servidores que rodam os dois estágios descobriu que ele depende da carga de requisições e do caminho que move o cache.

### Como o cache se move

No SGLang o roteador, `sgl-router`, inicia cada troca. Ele escolhe um servidor de prefill e um servidor de decode, adiciona o host e a porta de bootstrap do servidor de prefill e um número aleatório de sala de 63 bits, e envia a mesma requisição para ambos. O servidor de decode reserva slots de KV e publica seus endereços. O servidor de prefill roda um prefill normal e grava as páginas de KV direto nesses slots, uma escrita RDMA unilateral com o backend de transferência padrão, ou sobre TCP em um cluster sem placas RDMA. O servidor de decode vê a transferência terminar e adiciona a requisição ao seu batch em execução. Toda transferência passa por bootstrapping, waiting, transferring e success, e qualquer estágio pode falhar. A porta de bootstrap tem padrão 8998, ambos os timeouts 300 segundos e a contagem de filas de transferência 4.

No vLLM cada servidor recebe um conector de KV e um papel, `kv_producer` ou `kv_consumer`, e o conector comum precisa de uma biblioteca que o wheel não instala, fixada em 1.4.1. Um roteador envia cada requisição ao servidor de prefill primeiro, lê os parâmetros de transferência da resposta e envia a requisição ao servidor de decode com eles. Se uma transferência falhar, a política padrão falha a requisição; `kv_load_failure_policy` definido como `recompute` recalcula o prompt no servidor de decode em vez disso.

Nunca envie uma requisição direto para um servidor de papel. O escalonador afirma que uma sala de bootstrap existe e pede para usar o roteador.

### A ordem para decidir

1. Meça TTFT e latência entre tokens em um servidor com um benchmark que misture prompts longos e curtos.
2. Adicione cópias data-parallel atrás de um roteador e meça novamente.
3. Divida apenas quando a cauda entre tokens ainda subir quando prompts longos chegarem, e compare a divisão com as mesmas GPUs como servidores comuns na sua carga real.

### Dimensione os dois lados

Prompts longos com respostas curtas precisam de mais capacidade de prefill. Prompts curtos com respostas longas precisam de mais capacidade de decode. Um teste em oito GPUs descobriu que em alta concorrência um servidor de prefill para três servidores de decode venceu todas as métricas, enquanto em baixa concorrência três para um e dois para dois deram um primeiro token melhor. Isso mostra a direção, não a sua proporção. Meça o primeiro token e o fluxo em cada lado e mova um servidor por vez.

### O que deu errado para outras equipes

- Um par com um servidor de prefill e um de decode teve um primeiro token maior que um servidor comum com a mesma divisão de GPUs. Uma biblioteca de transferência antiga era a causa, e uma atualização corrigiu. Sem a linha de base de servidor único ninguém teria sabido.
- Em 64 requisições concorrentes uma configuração registrou muitas falhas de bootstrap e `Aborted by AbortReq` no lado de prefill, enquanto 4 a 7 requisições concorrentes funcionavam. O timeout do roteador para o cliente de prefill era curto demais, e uma correção posterior o aumentou. A regra: um abort significa que o cliente ou o roteador abortou, então cheque timeouts antes de suspeitar da transferência.
- Com o overlap scheduler ligado, uma implantação viu o throughput subir cerca de 10 por cento e o primeiro token piorar muito, porque a transferência de KV esperou pelo próximo disparo de kernel; a correção foi uma flag que o manual não encontrou na versão fixada.

### O que observar após a divisão

Os contadores `bootstrap-failed` e `transfer-failed` precisam permanecer zerados. Os medidores de latência e velocidade de transferência mostram o custo de cada movimentação. Os medidores de pré-alocação e fila de transferência do decode mostram requisições que esperam por memória ou por transferência. Em todo benchmark, leia os tokens de saída retokenizados antes do throughput.

## Follow-ups

- **Level 3:** Nas mesmas GPUs, o primeiro token do par dividido chega mais tarde que o do servidor comum. Do que você suspeita primeiro? Expected: do caminho de transferência, uma biblioteca de transferência antiga ou um timeout do roteador; um incidente corrigiu com uma atualização, e apenas a linha de base de servidor único mostrou que a divisão piorou.
- **Level 3:** O prefill registra aborts em uma carga de 64 usuários e funciona de 4 a 7. Onde está a falha? Expected: nos timeouts do roteador ou do cliente, que abortaram requisições que ainda estavam rodando, não na transferência; uma correção posterior aumentou o timeout do roteador.
- **Level 4:** Como você escolhe a proporção de servidores de prefill para decode? Expected: pelos seus comprimentos de prompt e resposta e pela concorrência; prompts longos com respostas curtas precisam de mais prefill e o inverso mais decode; um teste descobriu que um prefill para três servidores de decode venceu em alta concorrência e três para um ou dois para dois deu um primeiro token melhor em baixa concorrência, então meça os dois lados e mova um servidor por vez.

## Wrong answers

- "Desagregação aumenta o throughput." A documentação diz que não; ela dá controle sobre o primeiro token e o fluxo como dois números e custa uma transferência de KV por requisição e mais servidores.
- "Envie requisições direto para o servidor de decode para pular o roteador." O escalonador afirma que uma sala de bootstrap existe e pede para enviar requisições ao roteador; a sala é como os dois servidores encontram a metade um do outro de uma requisição.
- "Uma transferência com falha cai de volta para um prefill normal." A política padrão do vLLM falha a requisição; defina a política de falha como recompute se quiser que o servidor de decode recalcule o prompt.
- "Chunked prefill já resolve isso." Ele encurta a pausa mas não consegue removê-la, porque o bloco ainda divide o passo com os decodes em execução; a divisão remove o compartilhamento ao custo de uma transferência e de um segundo conjunto de falhas.

## Taught in

[Divida prefill e decode](../../../manuals/vllm-101/sections/6-3-split-prefill-and-decode.md) e [a seção de desagregação do SGLang](../../../manuals/sglang-101/sections/6-3-prefill-decode-disaggregation.md) cobrem a configuração, os limites e os incidentes.
