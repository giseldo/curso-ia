---
id: a-cap-only-chooses-who-waits
title: Um limite de admissão apenas escolhe quem espera
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [design-review, system-design]
tags: [admission, max-num-seqs, p99-itl, ttft, retraction]
minutes: 10
lessons: []
manuals: [vllm-101#s-tune-chat-for-many-users, sglang-101#s-admission-and-retraction]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Com 32 usuários concorrentes seu serviço de chat em L4 transmite mal: o intervalo P99 entre tokens é 613 ms, e sua meta é 100 ms ou menos por token com primeiro token em até 1 segundo. Um colega propõe `--max-num-seqs 16` para que cada passo segure menos requisições. O que você espera e o que a medição diz?

## Short answer

Um limite não abre espaço para mais usuários; ele só decide qual requisição fica na fila. Com o limite em 16 e 32 usuários, cada fluxo ficou um pouco mais suave, ITL mediano de 69.8 contra 80.5 ms e ITL P99 de 595 contra 613, mas metade dos usuários esperou na fila, o primeiro token mediano foi de 1.8 para 12.3 s, e a vazão caiu 38 por cento para 171.8 tokens por segundo. Em 64 usuários nenhum limite que o manual testou trouxe o ITL P99 para baixo de 1.1 s, então a solução nessa placa é menos usuários por réplica, não um limite.

## Full answer

### Onde o fluxo quebrou

Qwen/Qwen3-8B na L4 na sessão com clock pleno, 512 tokens de prompt e 128 tokens de saída, três seeds:

| Usuários | Output tok/s | TTFT mediano | ITL P99 | Atingiu a meta | Clock SM mediano |
|---|---|---|---|---|---|
| 8 | 112.8 | 0.25 s | 67 ms | 75% | 1,485 MHz |
| 16 | 201.3 | 0.29 s | 85 ms | 64% | 1,455 MHz |
| 32 | 275.1 | 1.80 s | 613 ms | 0% | 1,275 MHz |
| 64 | 242.3 | 11.18 s | 1,233 ms | 0% | 1,005 MHz |

Essa varredura não zerou o prefix cache, então as linhas abaixo de 32 usuários parecem boas demais; com reset a parcela que atingiu a meta em 16 usuários caiu para 25 por cento e o ITL P99 ali foi 522 ms. Cada passo nessa GPU tem um orçamento de 2,048 tokens, e novos blocos de prompt dividem o passo com os fluxos em execução, então os fluxos pausam.

### O limite em 32 usuários

| Config | Output tok/s | TTFT mediano | ITL mediano | ITL P99 | Clock SM mediano |
|---|---|---|---|---|---|
| default, 256 | 275.1 | 1.8 s | 80.5 ms | 613 ms | 1,275 MHz |
| `--max-num-seqs 16` | 171.8 | 12.3 s | 69.8 ms | 595 ms | 1,365 MHz |

A execução com limite teve o clock mais alto, então o clock não explica a perda. O fluxo ficou um pouco mais suave, metade dos usuários esperou pelo primeiro token e a vazão caiu 38 por cento.

### Limites em 64 usuários

Com o clock travado em 900 MHz, duas seeds e um reset por execução, contra o SGLang na mesma placa:

| Config | TTFT mediano | ITL P99 | Output tok/s |
|---|---|---|---|
| SGLang default | 19.4 s | 143 to 153 ms | 225 to 231 |
| vLLM default | 11.8 s | 1,359 ms | 220 |
| `--max-num-seqs 32` | 17.2 to 20.6 s | 1,163 to 1,399 ms | 196 to 230 |
| `--max-num-active-seqs 48` | 11.8 s | 1,329 to 1,373 ms | 215 to 218 |
| `--max-num-active-seqs 16` | 44.8 to 48.8 s | 1,133 to 1,139 ms | 129 to 136 |

Nenhum limite trouxe o ITL P99 do vLLM perto do valor do SGLang. Com 16 ou 32 requisições rodando o ITL P99 permaneceu acima de 1.1 s e o primeiro token esperou de 17 a 65 s. Nessa placa um limite não corrige os intervalos longos em 64 usuários. Menos usuários por réplica corrige.

### O pool pequeno é a outra fila

Um pool de 6,560 tokens contra 24,096 em 32 usuários deu um tempo mediano até o primeiro token de 31.6 s contra 3.1 s e um primeiro token P99 de 48.0 contra 7.1 s. Uma requisição de 640 tokens precisa de 640 tokens de pool até o fim, então cerca de 10 requisições cabem no pool pequeno e as outras 22 esperaram uma requisição em execução terminar. A execução com pool pequeno também caiu para 248 MHz, mas um clock 3.6 vezes menor não explica um primeiro token 10 vezes mais tarde; a fila explica.

### Como o SGLang admite, e por que fila é a falha honesta

O SGLang só admite uma requisição quando uma previsão cabe no pool. Uma nova requisição precisa caber com seus tokens de prompt não em cache mais seus `max_new_tokens` restantes, limitados a 4,096. Cada requisição em execução reserva seus `max_new_tokens` restantes vezes uma razão que começa em 0.7 e cai para 0.098 ao longo de 600 passos de decode, porque a maioria das requisições para antes. Quando a previsão é otimista demais, o escalonador retrai requisições em execução de volta para a fila e elas fazem prefill novamente. Em um pool pequeno de 4,096 tokens com 16 usuários pedindo 512 tokens cada, exatamente cinco requisições rodaram por vez: cada token levou 24 ms depois que a requisição começou, e o usuário mediano esperou 27.9 s pelo primeiro token. Toda requisição teve sucesso. Uma fila longa com tokens rápidos é o controle de admissão fazendo seu trabalho; uma retração é o alarme, e mais de cerca de uma por minuto é um bug de configuração. Defina `max_new_tokens` realistas nos clientes: um cliente que pede 4,096 tokens e usa 200 torna a reserva de cada nova requisição cerca de 20 vezes grande demais.

### O que fazer

1. Defina as metas para o primeiro token e o tempo por token.
2. Varra usuários com um reset por execução e encontre a última contagem que atende às duas.
3. Se o uso de cache estiver quase cheio e requisições esperarem, o pool é pequeno demais: ganhe espaço com cache FP8 ou pesos FP8.
4. Se o pool tiver espaço e o ITL P99 estiver alto demais, a GPU está cheia: adicione uma GPU ou réplica e imponha o joelho da curva no cliente ou no gateway.
5. Leia o ITL P99 ao escolher um motor para chat. No GB10 os dois motores deram a mesma vazão em 32 e 64 usuários, e o ITL P99 do vLLM foi 478 contra 220 ms em 32 usuários.

## Follow-ups

- **Level 3:** O teste com teto teve clock maior que o padrão. Por que isso importa para a conclusão? Expected: um clock maior deveria ajudar a execução com limite, então o clock não explica sua vazão 38 por cento menor; a perda pertence ao limite.
- **Level 3:** Como o SGLang decide admitir uma requisição e o que acontece quando sua previsão erra? Expected: uma nova requisição precisa caber com seu prompt não em cache mais seu max_new_tokens restante, e requisições em execução reservam sua saída restante vezes uma razão que começa em 0.7 e cai para 0.098 ao longo de 600 passos de decode; quando a previsão é otimista demais o escalonador retrai requisições em execução para a fila e elas fazem prefill novamente.
- **Level 4:** O pool tem espaço, o intervalo de cauda ainda está acima da meta e um limite apenas desloca a espera. O que resta? Expected: a GPU está cheia; adicione uma GPU ou réplica e coloque menos usuários em cada uma, imponha o joelho da curva no cliente ou no gateway e leia o ITL P99 ao escolher um motor, porque na mesma vazão os dois motores diferiram cerca de duas vezes no GB10.

## Wrong answers

- "Um limite em requisições rodando abre espaço para mais usuários." Ele só decide qual requisição fica na fila; em 32 usuários o limite de 16 moveu a espera para a fila, com o primeiro token em 12.3 s, e custou 38 por cento da vazão.
- "Abaixe o comprimento máximo do modelo para ajudar a fila." O pool mantém o mesmo tamanho, então não ajuda quando o uso de cache está quase cheio; ganhe espaço com cache FP8 ou pesos FP8.
- "Clientes devem pedir um max_new_tokens grande por segurança." A previsão de admissão o reserva; um cliente que pede 4,096 tokens e usa 200 torna a reserva de cada nova requisição cerca de 20 vezes grande demais, então menos requisições são admitidas.
- "Uma fila significa que o servidor quebrou." Uma fila longa com tokens rápidos é o controle de admissão fazendo seu trabalho; as cinco requisições admitidas na execução de pool pequeno tiveram 24 ms por token enquanto o usuário mediano esperou 27.9 s, e uma retração, não uma fila, é o alarme.

## Taught in

[Ajuste o chat para muitos usuários](../../../manuals/vllm-101/sections/3-1-tune-chat-for-many-users.md) mede os limites e o pool pequeno, e [Admissão e retração](../../../manuals/sglang-101/sections/2-3-admission-and-retraction.md) explica a previsão.
