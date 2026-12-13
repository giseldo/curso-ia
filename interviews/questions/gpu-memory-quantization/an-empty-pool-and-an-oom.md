---
id: an-empty-pool-and-an-oom
title: O pool estava 95 por cento vazio e o servidor morreu
card: gpu-memory-quantization
kind: debug
level: 3
roles: [inference-engineer]
rounds: [debugging, ml-depth]
tags: [mem-fraction, kv-pool, out-of-memory, shared-machine, startup]
minutes: 10
lessons: []
manuals: [sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um servidor SGLang em uma estação de trabalho compartilhada rodou por quatro minutos e então um benchmark com 32 requisições em andamento o derrubou com OOM. O log do scheduler logo antes da queda mostra `token usage: 0.05`. Explique como o pool estava 95 por cento vazio e o servidor ainda assim ficou sem memória, e o que você configura.

## Short answer

O pool KV é dimensionado uma única vez na inicialização a partir de um snapshot da memória livre, e a fração automática entregou 87.2 por cento do que estava livre para os pesos e o pool. Trinta e duas requisições mantinham 16,095 tokens, 5 por cento de um pool de 312,581 tokens, então o pool havia reservado 33 GB e usado menos de 2 GB, e as ativações do próximo forward pass precisaram de memória fora do pool que o sistema operacional não tinha mais. Em uma máquina que executa qualquer outra coisa, passe `--mem-fraction-static` manualmente; com 0.4 o mesmo benchmark concluiu todas as 128 requisições com concorrência 32.

## Full answer

### Duas inicializações, dois tamanhos de pool

O manual iniciou o servidor duas vezes com o mesmo comando e sem fração. A primeira inicialização viu 27.81 GB de memória de sistema disponível, pegou um orçamento KV de 24.25 GB e dimensionou um pool de 227,022 tokens. A segunda inicialização viu 38.29 GB disponíveis, pegou 33.39 GB e dimensionou 312,581 tokens. Nada mudou no SGLang entre as execuções; outros programas usaram menos memória na segunda inicialização. Ambos os orçamentos foram 87.2 por cento da memória livre, porque a fração automática resolveu para 0.872.

### A queda

A última linha de decodificação antes da queda mostrou 32 requisições em execução com 16,095 tokens a um uso de tokens de 0.05. O pool havia reservado 33 GB e usado menos de 2 GB disso. O próximo forward pass precisou de memória para suas ativações fora do pool, o sistema operacional não tinha mais nada livre, um buffer de comando falhou, o scheduler morreu e o servidor encerrou toda a sua árvore de processos. Um pool vazio e uma queda por falta de memória foram o mesmo evento.

### Como o SGLang decide a divisão

A fração é a parcela de memória para os pesos mais o pool KV. Todo o resto, ativações, grafos e outros programas, vive fora dela. Em uma GPU, o valor automático vem de uma reserva: 512 MB mais 1.5 MB para cada token do chunk de prefill, mais para tensor e pipeline parallelism e para grafos, e pelo menos 10 GiB em uma GPU com mais de 60 GB. A fração é a memória menos a reserva, dividida pela memória. Quando a capacidade do dispositivo não pode ser lida, ela se torna 0.95. Após os pesos carregarem, o SGLang mede a memória livre novamente, e o orçamento KV é essa memória livre menos a parcela fora da fração do que estava livre antes do carregamento. No backend de laptop a regra é mais simples: o menor valor entre a fração do working set do dispositivo e a fração da memória de sistema disponível naquele instante, e esse segundo termo é o snapshot que mudou.

### Onde o padrão falha

- Uma máquina compartilhada: o snapshot na inicialização não se mantém durante a vida do servidor.
- Capacidade desconhecida: a fração vira 0.95 e deixa 5 por cento para ativações, o que um relato atingiu como erro de falta de memória logo no primeiro prefill.
- Memória que a estimativa desconhece: cópias de modelo draft que permanecem na memória enquanto o pool alvo é dimensionado, e um prompt de 64K tokens que ficou sem memória na atenção embora o log reportasse espaço para 274,934 tokens.

### A correção, e a outra direção

Com `--mem-fraction-static 0.4`, o orçamento passou a ser 19.39 GB, 0.4 do snapshot de 48.49 GB, e o pool comportou 181,574 tokens, muito mais do que 32 requisições de 640 tokens precisam. Um pool menor não custou nada nessa carga de trabalho, porque a carga nunca o preencheu. Em uma GPU dedicada, confie primeiro no valor automático. Aumente-o em passos de 0.02 apenas quando o log do scheduler mostrar um pool cheio e retrações. Encontre o limite superior em staging com seus prompts mais longos, rode produção um ou dois passos abaixo dele e reduza-o quando prompts longos falharem com erros de falta de memória na atenção.

### O que medir

Leia a linha `max_total_num_tokens` na inicialização, que é o resultado de todo o cálculo. Observe `token usage` nas linhas de decodificação; perto de 1.0 o pool está cheio. Leia a memória livre da máquina durante o prefill mais pesado pelo sistema operacional. No backend de laptop a métrica de memória de cache marcou 0.0 porque esse backend aloca seu pool fora da contabilidade da métrica; a linha de log do pool, cerca de 19,860 MB, é o número a usar.

## Follow-ups

- **Level 3:** Por que a segunda execução obteve um pool maior que a primeira quando nada mudou no SGLang? Expected: outros programas usaram menos memória na segunda inicialização, então o snapshot de memória livre subiu de 27.81 para 38.29 GB e o pool cresceu junto, de 24.25 para 33.39 GB na mesma fração automática.
- **Level 3:** Que memória a fração cobre e o que vive fora dela? Expected: os pesos mais o pool KV; ativações, grafos, memória temporária de autotuning e todos os outros programas vivem fora dela, razão pela qual um pool em 87 por cento da memória livre não deixou nada para o próximo forward pass.
- **Level 4:** Em uma GPU dedicada, quando você aumenta a fração e em quanto? Expected: apenas quando o log do scheduler mostrar um pool cheio e retrações, em passos de 0.02; encontre o limite superior em staging com seus prompts mais longos, rode produção um ou dois passos abaixo dele e reduza quando prompts longos falharem com erros de falta de memória na atenção.

## Wrong answers

- "Um uso de tokens de 0.05 significa que o servidor estava longe de ficar cheio." Significa que o pool estava quase vazio; o pool havia tomado a memória e as ativações fora dele ficaram sem espaço, então um pool vazio e uma queda por falta de memória foram o mesmo evento.
- "Aumente a fração para que o pool fique maior e a queda desapareça." A queda veio da memória fora do pool; uma fração maior tira ainda mais das ativações e dos outros programas, e 0.4 foi o que resolveu.
- "A fração automática é ajustada, então deixe como está." Ela assume que a máquina pertence ao motor; em uma máquina compartilhada o snapshot da inicialização não se mantém durante a vida do servidor, e quando a capacidade não pode ser lida ela vira 0.95 e falha no primeiro prefill.
- "A linha do pool informa a memória que o servidor usa." O pool é a maior parte e não o todo; um relato mediu de 25 a 40 GB de alocações de curta duração fora da contabilidade vindas do autotuner e da captura de grafos.

## Taught in

[--mem-fraction-static and startup sizing](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md) traz o log da queda, a fórmula e as inicializações na GB10.
