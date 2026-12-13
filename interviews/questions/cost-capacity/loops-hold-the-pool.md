---
id: loops-hold-the-pool
title: Poucas respostas infinitas lotam o pool para todos
card: cost-capacity
kind: debug
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [kv-pool, output-cap, graceful-shutdown, capacity]
minutes: 12
lessons: []
manuals: [sglang-101#s-operating-sglang, vllm-101#s-watch-vllm-in-production]
practice: []
cheatsheet: [sglang-serving, serving-engines-compared]
related: [cost-capacity/size-the-pool-from-peak, cost-capacity/autoscale-on-the-right-signal]
updated: 2026-11-03
---

Um servidor auto-hospedado mostra o pool de KV perto de lotado por horas enquanto a taxa de requisições está normal. Algumas requisições estão gerando há muitos minutos cada, e os usuários atrás das outras requisições esperam. O que está acontecendo e o que você muda hoje à noite e amanhã?

## Short answer

Um punhado de requisições está em loop de geração. Todo token de uma requisição em execução permanece no pool até que ela termine, então uma requisição que nunca para cresce até expulsar o restante. Hoje à noite, limite o tamanho da saída para que toda requisição termine e adicione presence penalty para as cargas que entram em loop. Amanhã, defina o grace period de desligamento a partir do novo limite, porque uma requisição que vai até o teto decide quanto tempo leva um reinício gracioso.

## Full answer

### O mecanismo

O pool guarda as chaves e os valores de todo token de toda requisição em execução. Uma requisição em loop continua gerando, então continua ocupando slots até atingir o limite de saída ou o tamanho de contexto. Sem um teto, uma única requisição em loop pode segurar uma grande fatia do pool por todo o contexto, e novas requisições esperam ou as em execução sofrem retração.

### Um relato de produção com o mesmo formato

O manual do SGLang resume um serviço acadêmico que serviu cem bilhões de tokens e enfrentou loops de modelo que seguravam KV cache. O tráfego deles vinha de ferramentas agênticas de código, com prompt mediano de 2,179 tokens e percentil 95 de 99,746 tokens. A correção foi operacional, não de kernel: um limite de saída de 32K tokens e presence penalty para as cargas que entram em loop. O conselho do manual é ler esse tipo de relato pela ordem das correções, e aquele serviço limitou a saída antes de ajustar qualquer outra coisa.

### Leia as métricas

A tabela de alertas do manual do vLLM tem o padrão: uso de cache acima de 0.95 por mais de um minuto, requisições em espera acima de zero e taxa de preempção acima de zero. Sua regra de pareamento aponta a causa: preempções com respostas longas significam que requisições em execução crescem até o pool acabar. As correções listadas são menor concorrência ou KV cache em FP8, e o teto de saída é o que transforma respostas longas em limitadas.

### Por que o teto vem antes do grace period

Um desligamento gracioso drena as requisições em execução antes de parar. O grace period precisa durar mais que a requisição mais longa, e a requisição mais longa é a que vai até o teto. A aritmética do manual do SGLang: uma resposta de 32K tokens a 30 tokens por segundo precisa de mais de 18 minutos. Limite a saída primeiro e depois defina o termination grace period a partir do teto, senão uma drenagem nunca termina a tempo e um rolling update mata requisições no meio da resposta.

### Amanhã

- Encontre os loops: requisições que terminaram com motivo length no teto, agrupadas por tenant e template de prompt.
- Defina tetos de saída por tenant acordados com o produto.
- Se as respostas longas forem sessões legítimas de agente, aumente o pool com KV cache em FP8 ou mais memória, e reduza o limite de concorrência.
- Alerte no par: uso de cache perto de um com taxa de requisições normal.

## Follow-ups

- **Level 3:** Por que uma requisição em loop prejudica outros usuários e não apenas a si mesma? Expected: o pool é compartilhado. Uma requisição que nunca termina mantém seus slots, então novas requisições esperam ou as em execução sofrem retração.
- **Level 3:** Como encontrar as requisições em loop depois do ocorrido? Expected: requisições que terminaram com o motivo length no teto, agrupadas por tenant e template de prompt.
- **Level 4:** Por que o teto de tamanho de saída vem primeiro, antes de escolher quanto tempo uma drenagem pode levar? Expected: o grace period precisa durar mais que a requisição mais longa, e a requisição mais longa vai até o teto. A aritmética do manual dá mais de 18 minutos para 32K tokens a 30 tokens por segundo.
- **Level 4:** As respostas longas são sessões válidas de agente. E então? Expected: aumente o pool com KV cache em FP8 ou mais memória, reduza o teto de concorrência e mantenha um teto de saída acordado com o produto.

## Wrong answers

- "Reiniciar o servidor para limpar o pool." Toda requisição em andamento falha, e os loops voltam no próximo prompt.
- "Aumentar a fração de memória." Um pool maior apenas atrasa o sintoma. Uma requisição sem teto enche qualquer pool.
- "Baixar a temperatura para parar os loops." Configurações de amostragem mudam a chance de um loop. Apenas um teto garante que uma requisição termine.

## Taught in

A [seção de operação do SGLang 101](../../../manuals/sglang-101/sections/7-1-operating-sglang.md) relata o teto de saída e a aritmética do grace period, e a [seção de monitoramento em produção do vLLM 101](../../../manuals/vllm-101/sections/5-2-watch-vllm-in-production.md) pareia o contador de preempções com o tamanho das respostas.
