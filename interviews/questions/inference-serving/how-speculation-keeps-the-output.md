---
id: how-speculation-keeps-the-output
title: Como a decodificação especulativa mantém a saída igual
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, screen]
tags: [speculative-decoding, eagle3, ngram, acceptance, rejection-sampling]
minutes: 8
lessons: [phases/17-infrastructure-and-production/05-eagle3-speculative-decoding]
manuals: [vllm-101#s-how-speculative-decoding-checks-drafts, sglang-101#s-speculative-decoding, vllm-101#s-use-n-gram-speculation-for-copy-heavy-work]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

A decodificação especulativa promete vários tokens por passo sem mudar o que o modelo escreve. Explique como o motor cumpre essa promessa, de onde vem a aceleração e por que o ganho encolhe conforme mais usuários dividem o servidor.

## Short answer

Um propositor barato chuta os próximos tokens, e o modelo alvo roda uma vez sobre todos os palpites e calcula sua própria distribuição em cada posição. Um amostrador por rejeição mantém cada palpite que o alvo suporta, amostra um token correto do alvo na primeira rejeição e para, então um passo entrega pelo menos um token e no máximo o número de palpites mais um, com a mesma distribuição de saída da decodificação comum. O ganho vem do tempo ocioso da GPU: um batch pequeno de decode espera por memória, e conforme o batch cresce esse tempo ocioso desaparece, então as checagens de palpites rejeitados passam a custar cômputo real.

## Full answer

### Chutar, depois checar

Um passo de decode em um batch pequeno lê todos os pesos para produzir um token por requisição, e a maior parte da GPU fica ociosa enquanto espera pela memória. A especulação usa esse tempo ocioso. Com amostragem greedy um palpite só fica se igualar o token principal do alvo naquela posição. Com amostragem aleatória a regra de rejeição mantém a distribuição de saída igual à distribuição do alvo. No SGLang os limiares de aceitação têm padrão 1.0, então uma requisição greedy produz os mesmos tokens que produziria sem especulação.

O comprimento de aceitação é o número de tokens confirmados por passo de verificação: os rascunhos aceitos mais um token bônus do alvo. Uma requisição real de Qwen3-8B na nossa L4 obteve cerca de 1.8 tokens por passo.

### Os propositores

| Método | De onde vêm os palpites |
|---|---|
| `ngram` | texto anterior na mesma requisição que casa com os últimos tokens |
| `suffix` | uma árvore de sufixos sobre prompts e respostas anteriores |
| `eagle`, `eagle3` | um pequeno head de rascunho que lê os estados ocultos do alvo |
| `*_mtp` | heads extras de previsão que vêm com alguns modelos |
| `draft_model` | um modelo pequeno separado |

N-gram não custa quase nada e não precisa de pesos extras. Ele compensa quando a resposta copia o prompt: uma edição de documento, um resumo que cita a fonte, uma mudança de código que mantém a maioria das linhas, extração de uma entrada longa. Na nossa L4 com prompts aleatórios ele cortou o tempo por token de 241.7 para 76.6 ms com um usuário, e com quatro usuários o ITL P99 subiu de 290 para 1,691 ms. Ele também desliga o agendamento assíncrono, com apenas um aviso no log. Um head EAGLE3 precisa de treinamento para o seu alvo; o head público para Qwen3-8B tem uma camada e um vocabulário de rascunho de 32,000 tokens.

### Por que o ganho cai com a carga

O tempo ocioso só existe enquanto o passo lê mais memória do que calcula. Conforme o batch cresce, o passo faz mais cômputo para cada byte, e o tempo ocioso desaparece. As checagens de palpites rejeitados passam então a custar cômputo real. Um relato mostra os dois extremos na mesma GPU e modelo: no batch 1 a saída foi de 42.0 para 92.5 tokens por segundo, e na concorrência 20 caiu de 217.8 para 164.4. A resposta do mantenedor foi que a especulação é feita para batches pequenos. O modo dinâmico segue essa regra: ele define o número de palpites pelo batch size e para de chutar em batches grandes.

### A aritmética da lição

Os tokens esperados por forward do alvo são 1 + K x alfa, com K sendo o comprimento do rascunho e alfa a taxa de aceitação. Para K de 5 e alfa de 0.7, com cerca de 10 por cento de sobrecarga de verificação, isso dá 4.5 dividido por 1.1, cerca de 4.1 vezes. Ganhos reais se agrupam em torno de 2 a 3 vezes, porque alfa raramente é tão alto em tráfego de produção e a sobrecarga cresce com o batch. A lição coloca o alfa de equilíbrio em alta concorrência perto de 0.45 a 0.55.

### O que observar

O motor exporta os tokens propostos e os aceitos. Divida aceitos por propostos para a taxa de aceitação e leia a média de tokens por passo. Uma taxa de aceitação alta sem ganho no tempo por token significa que o batch já está limitado por cômputo.

## Follow-ups

- **Level 2:** Qual propositor não precisa de modelo extra e quando ele compensa? Expected: n-gram, que casa os últimos tokens da saída com texto anterior na requisição; ele compensa em edições, citações, mudanças de código e extração, e falha em chat aberto.
- **Level 3:** A aceitação está alta mas o tempo por token não caiu. O que isso diz? Expected: o batch já está limitado por cômputo; o tempo ocioso de memória que a especulação usa acabou, então as checagens custam tanto quanto economizam.
- **Level 3:** Com amostragem greedy, como a checagem decide em cada posição? Expected: um palpite só fica se igualar o token principal do alvo ali; a primeira divergência é substituída pelo token do alvo e o resto é descartado.
- **Level 4:** Por que uma verificação nunca confirma mais tokens do que a profundidade de palpites mais um? Expected: o alvo calcula uma distribuição em cada posição do rascunho e uma além do último palpite, então quando todos os palpites passam o amostrador ainda sorteia um token bônus dessa última distribuição; em uma rejeição ele amostra um token correto ali e para.

## Wrong answers

- "A especulação muda um pouco a saída, então você troca um pouco de qualidade por velocidade." Com amostragem greedy um palpite só fica se igualar o token principal do alvo, e com amostragem aleatória a regra de rejeição mantém a distribuição de saída igual à do alvo, então a qualidade não muda, embora uma execução amostrada possa diferir de uma execução sem especulação.
- "O rascunho é de onde vem a velocidade, então um rascunho mais rápido sempre ajuda." O ganho vem do tempo ocioso da GPU em um batch pequeno; um rascunho rápido com baixa aceitação adiciona checagens que custam cômputo, e na concorrência 20 um relato perdeu um quarto do seu throughput.
- "Ligue para o teste de estresse também." No batch 1 um relato mais que dobrou sua velocidade e na concorrência 20 ficou mais lento; a resposta do mantenedor foi que a especulação é para batches pequenos.

## Taught in

[Como a decodificação especulativa checa rascunhos](../../../manuals/vllm-101/sections/8-7-how-speculative-decoding-checks-drafts.md) e [a seção de decodificação especulativa do SGLang](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md) explicam a regra, [a seção de n-gram](../../../manuals/vllm-101/sections/4-2-use-n-gram-speculation-for-copy-heavy-work.md) mede o propositor gratuito, e [a lição de EAGLE-3](../../../phases/17-infrastructure-and-production/05-eagle3-speculative-decoding/docs/en.md) traz a aritmética de aceitação.
