---
id: design-a-chat-service-on-l4s
title: Projete um serviço de chat em uma frota de placas L4
card: inference-serving
kind: design
level: 4
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [capacity, goodput, fp8, prefix-cache, admission, l4]
minutes: 15
lessons: []
manuals: [vllm-101#s-tune-chat-for-many-users, sglang-101#s-quantization, sglang-101#s-sglang-benchmark-serving, sglang-101#s-eviction-policies-and-hicache]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Projete a camada de serving para um produto de chat em uma frota de placas L4 com Qwen/Qwen3-8B. A meta é primeiro token em até 1 segundo e 100 ms ou menos por token para o usuário P99. Toda requisição compartilha um system prompt de 2,048 tokens e as sessões duram vários turnos. Quantos usuários por placa, qual precisão, quais limites e o que você mede antes do lançamento?

## Short answer

Dimensione pelo pool e pelo joelho da curva, não pelo throughput. Em BF16 o pool de 24,094 tokens em uma L4 comporta cerca de 37 requisições de 640 tokens, e com reset de cache o intervalo P99 entre tokens em 16 usuários já foi 522 ms, então uma réplica BF16 atende à meta para bem menos de 16 usuários; o checkpoint FP8 com cache FP8 aumenta o pool para 142,369 tokens e atendeu 2.88 requisições por segundo dentro da mesma meta em 64 usuários, onde BF16 atendeu zero. Portanto eu serviria FP8 após uma checagem de acurácia nos nossos prompts, colocaria o system prompt compartilhado primeiro para o cache mantê-lo, manteria o pool grande o suficiente para as sessões que retornam, limitaria usuários por réplica no joelho medido no gateway e rodaria a varredura com limpeza (flush), registro de clock e uma distribuição mista de comprimentos antes do lançamento.

## Full answer

### Usuários por placa

O joelho em uma L4 em BF16 fica entre 8 e 16 usuários depois que o prefix cache é zerado antes de cada execução. Com o reset, 50 por cento das requisições atingiram a meta em 8 usuários contra 75 a 81 por cento sem ele, e em 16 usuários a parcela caiu de cerca de 65 por cento para 25 por cento, com ITL P99 de 522 ms contra 82 a 84 ms sem limpeza. O primeiro token mediano com o reset foi cerca de 650 ms em 4 usuários, 951 a 978 ms em 8 e 1,550 a 1,587 ms em 16. Sob uma taxa fixa de chegada, ambas as precisões atingiram a meta para toda requisição até 1 requisição por segundo; BF16 manteve 0.88 requisições por segundo dentro da meta a 2 oferecidas e zero a partir de 4, enquanto FP8 manteve 3.18 a 4 oferecidas. Logo uma réplica BF16 carrega um punhado de usuários de chat, e uma réplica FP8 várias vezes mais; a varredura decide a contagem exata.

### Precisão

Na mesma L4 o checkpoint FP8 com cache FP8 mudou o formato de toda a curva:

| Concorrência | BF16 output tok/s | FP8 output tok/s | BF16 TTFT mediano | FP8 TTFT mediano |
|---|---|---|---|---|
| 1 | 13.62 | 24.62 | 188.24 ms | 140.99 ms |
| 16 | 201.45 | 315.23 | 214.71 ms | 150.28 ms |
| 32 | 271.17 | 508.70 | 2,931.30 ms | 201.08 ms |
| 64 | 255.40 | 736.22 | 18,328.23 ms | 307.02 ms |

O pool explica isso: 24,094 tokens contra 142,369. Em 64 usuários o servidor BF16 rodou no máximo 38 requisições a um uso de tokens de 0.96 com 26 na fila; o servidor FP8 rodou todas as 64 a 0.29 com fila vazia. Goodput na meta foi 0 para BF16 em 32 e 64 usuários e 2.88 requisições por segundo para FP8 em 64. A checagem de acurácia em 500 questões do GSM8K deu intervalos sobrepostos para toda configuração FP8, com escala de KV de 1.0 porque esse modelo não tem escalas; rode a mesma checagem nos seus próprios prompts e leia o aviso de escala no log de inicialização.

### O prompt compartilhado e as sessões que retornam

Coloque o system prompt compartilhado primeiro e mantenha-o idêntico byte a byte, com a lista de ferramentas em ordem fixa e nada que mude por requisição antes do turno do usuário. O pool então precisa comportar o working set ativo. Na L4 com um prompt de 2,048 tokens por grupo de usuários, o pool BF16 de 24,094 tokens comportou cerca de 11 desses prompts: em 4 grupos o primeiro token mediano foi 360 ms, em 16 grupos o servidor só em GPU despejou prompts de que precisava de novo e o primeiro token subiu para 2,147 ms, e em 32 grupos para 3,458 ms. Uma camada em host segurou os prompts despejados e deu 362 ms em 16 grupos e 336 em 32; em 64 grupos os prompts precisavam de mais do que os pools de GPU e host juntos e a camada em host só reduziu a espera para 2,609 ms de 5,047. Com FP8 o pool comporta muito mais prompts, então a primeira correção para o conjunto de trabalho é o pool, e a camada em host vem depois.

Sessões multi-turno adicionam o mesmo problema ao longo do tempo. Em um pool de 8,192 tokens um traço de 24 sessões fez o despejo padrão entrar em thrashing: a taxa de acerto caiu para cerca de 1.5 por cento nos turnos 5 e 6, e outra política só a elevou para 25 a 34 por cento ali. Um pool de 16,384 tokens alcançou 0.69 ao longo de todo o traço com todas as políticas. Aumente o pool antes de mudar a política e roteie cada sessão para a mesma réplica para que seu prefixo esteja onde ela retorna.

### Limites

Imponha o joelho da curva no gateway, não apenas no motor. O motor admite até acabar a memória, e um limite no motor só decide qual requisição fica na fila: em 32 usuários na L4 um limite de 16 moveu o primeiro token mediano de 1.8 para 12.3 s e cortou a vazão em 38 por cento. Defina o limite do gateway um ou dois passos abaixo do joelho medido, e descarte ou enfileire acima dele. Uma segunda trava no motor na mesma contagem não faz mal.

### Antes do lançamento

1. Varra a concorrência com limpeza e uma nova seed antes de cada execução, e registre os tokens em cache. A varredura sem limpeza colocou o joelho entre 16 e 32 usuários; a com limpeza colocou entre 8 e 16.
2. Registre o clock SM e a temperatura de cada execução, resfrie a placa entre execuções e descarte execuções abaixo de um piso de clock. Sob sobrecarga open-loop a L4 caiu de 1,320 para 540 MHz com 70 por cento das amostras em desaceleração térmica, então sobrecarga custa throughput além de latência.
3. Rode sua mistura real de comprimentos. Comprimentos fixos formam ondas e deram um tempo mediano até o primeiro token de 1,835 ms com ITL P99 de 81 ms em 16 usuários; comprimentos mistos deram 287 ms e 299 ms. Os dois formatos medem dois servidores diferentes.
4. Rode uma taxa fixa de chegada além do loop fechado, porque usuários reais não esperam uns pelos outros.
5. Escolha o limite pelo goodput na meta e leia o ITL P99 ao lado do primeiro token.

## Follow-ups

- **Level 3:** Por que não pegar a contagem de usuários do pico de throughput da varredura? Expected: o throughput atingiu o pico em 32 usuários enquanto nenhuma requisição atingiu a meta ali, e o joelho com reset ficou entre 8 e 16 usuários; o goodput na meta define o limite e o throughput apenas o explica.
- **Level 4:** O produto adiciona sessões longas que retornam após minutos. O que muda? Expected: o conjunto de trabalho cresce além do pool da GPU, o despejo padrão descarta cada sessão logo antes de ela retornar e a taxa de acerto colapsa, cerca de 1.5 por cento em turnos posteriores em um pool de 8,192 tokens; aumente o pool primeiro, roteie cada sessão para a mesma réplica e adicione uma camada em host apenas quando o conjunto de trabalho for maior que o pool da GPU e menor que os pools de GPU e host juntos.
- **Level 4:** O tráfego dobra por uma hora. O que protege os usuários? Expected: um limite no gateway que descarta ou enfileira acima do joelho, porque o motor admite até acabar a memória e um limite no motor apenas move a espera para o primeiro token, e porque uma L4 com resfriamento passivo sob sobrecarga também perde clock, de 1,320 para 540 MHz, então sobrecarga custa throughput além de latência.

## Wrong answers

- "Rode 32 usuários por placa; a varredura mostrou 275 tokens por segundo ali." Nenhuma requisição atingiu a meta em 32 usuários, onde o ITL P99 foi 613 ms; o joelho com reset de cache ficou entre 8 e 16 usuários.
- "Mantenha BF16, FP8 é um risco de qualidade que não podemos correr." Em 500 questões do GSM8K todo intervalo de FP8 sobrepôs BF16, e FP8 foi a diferença entre zero e 2.88 requisições por segundo dentro da meta em 64 usuários; rode a checagem nos seus prompts e decida com base em evidência.
- "Defina o limite do motor no joelho e pronto." O limite do motor só decide qual requisição fica na fila e moveu o primeiro token para 12.3 s em 32 usuários; imponha o joelho no gateway e descarte carga acima dele.
- "Faça benchmark com prompts fixos de 512 tokens, esse é o padrão." Comprimentos fixos formam ondas e deram primeiro token de 1,835 ms com ITL P99 de 81 ms, enquanto comprimentos mistos deram 287 e 299 ms; teste sua mistura real de comprimentos antes de definir o limite.

## Taught in

[Ajuste o chat para muitos usuários](../../../manuals/vllm-101/sections/3-1-tune-chat-for-many-users.md) encontra o joelho da curva, [a seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) mede FP8 na mesma placa, [a seção de benchmark do SGLang](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md) traz o método de goodput, e [Políticas de despejo e HiCache](../../../manuals/sglang-101/sections/3-5-eviction-policies-and-hicache.md) dimensiona o conjunto de trabalho.
