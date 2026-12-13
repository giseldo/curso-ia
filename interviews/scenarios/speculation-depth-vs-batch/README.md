---
id: speculation-depth-vs-batch
title: Profundidade de especulação contra tamanho de lote
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth, system-design]
tags: [speculative-decoding, eagle3, draft-depth, acceptance-length, batch-size, kv-pool]
minutes: 25
lessons: []
manuals: [vllm-101#s-speed-up-decode-with-eagle3, vllm-101#s-how-speculative-decoding-checks-drafts, sglang-101#s-speculative-decoding]
practice: []
cheatsheet: [speculative-decoding]
related: [scenarios/thermal-throttle-voided-ab-test]
updated: 2026-11-03
system:
  version: vLLM 0.31.0 and SGLang 0.5.22
  model: Qwen/Qwen3-8B with the Tengyunw/qwen3_8b_eagle3 draft
  hardware: uma L4 com 24 GB de memória, clock SM travado em 900 MHz, e uma GB10 como segunda máquina
source:
  - manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md
  - manuals/sglang-101/sections/4-4-speculative-decoding.md
  - manuals/sglang-101/capture/gpu/out-l4/server-load-eagle3.log
  - manuals/sglang-101/capture/gpu/out-gb10/server-eagle3.log
  - manuals/vllm-101/capture/gpu/out-l4/eagle3-long-outputs.txt
---

## Situation

Um time serve `Qwen/Qwen3-8B` em uma L4 e quer respostas mais curtas para seus usuários. Eles ligam o EAGLE3 com um draft treinado e definem a profundidade do draft como 5, porque um draft mais profundo chuta mais tokens em cada passo. Com um usuário o tempo por token cai quase pela metade, e a demo é um sucesso.

O teste de carga com 32 usuários conta outra história. Cada token ainda chega mais rápido, mas o servidor não escreve mais tokens totais por segundo do que sem especulação, enquanto o primeiro token agora leva vários segundos. O time conclui que a especulação não escala e agenda sua remoção. Um segundo time, que serve um modelo de outra família em uma GB10 com o mesmo método, reporta que o ganho se mantém com 64 usuários e pergunta o que o primeiro time fez de errado.

## Evidence

- [EAGLE3 em três profundidades de draft contra sem especulação, com o clock travado](evidence/depth-sweep-locked.txt)
- [o mesmo draft na outra engine, tempo por token contra saída na L4](evidence/dense-model-on-l4.txt)
- [as linhas de inicialização do servidor com o draft carregado na L4](evidence/draft-pool-cost.txt)
- [o único aviso que define o limite de requisições](evidence/the-silent-cap.txt)
- [EAGLE3 com seu próprio draft em um modelo mixture-of-experts na GB10](evidence/moe-model-on-gb10.txt)
- [o comprimento de aceitação em respostas de cerca de 2,000 tokens, ambas as engines](evidence/acceptance-long-answers.txt)

## Questions

1. Por que um draft mais profundo compensa com um usuário e custa com 32? Nomeie o que um palpite errado gasta em cada caso.
2. Pela varredura de profundidade, qual profundidade vence com 32 usuários e qual com um usuário, e como você sabe que o ganho é real e não ruído?
3. Na L4 cada token ficou mais rápido em toda carga, e a saída parou de crescer a partir de 32 usuários. Quais duas linhas de inicialização explicam isso, e o que cada uma custa?
4. Na GB10, um modelo MoE com seu próprio draft EAGLE3 manteve o ganho com 64 usuários. O modelo, o draft e a placa mudaram todos. Qual mudança você acha que explica a maior parte do resultado, e como testaria?
5. A aceitação ficou entre 2.32 e 2.69 tokens por passo em respostas longas. Por que você ainda a mediria nas respostas mais longas que seus usuários recebem?
6. Projete o rollout: qual profundidade, quais limites você define manualmente, quais métricas lê e quais execuções vêm antes da produção.

## Walkthrough

Um modelo draft chuta os próximos tokens, e o modelo alvo verifica todos os palpites em um único passo. Com um usuário a GPU tem computação ociosa em cada passo, então os palpites extras são quase gratuitos e cada palpite aceito é um token que o alvo não precisou calcular sozinho. Com 32 usuários cada passo já está cheio, e todo palpite errado tira computação de um token real de outro usuário.

O teste variando a profundidade mostra essa troca com o clock travado em 900 MHz. Com 32 usuários a execução sem especulação deu 208.8 tokens por segundo. Profundidade 1 deu 271.1, profundidade 3 deu 333.6 e profundidade 5 deu 289.5. Profundidade 3 é 1.6 vezes a linha de base, e sua faixa de seeds não se sobrepôs a nenhuma outra configuração. Profundidade 5 perdeu saída contra a 3, então seus palpites extras custaram mais do que entregaram. Com um usuário a profundidade 3 cortou o tempo por token de 39.4 para 27.8 ms contra a profundidade 1, e a profundidade 5 em 26.2 ms empatou com ela dentro da dispersão das seeds. A execução de um usuário sem especulação caiu para 210 MHz, abaixo da trava, então fica fora da comparação. Mais um custo se esconde na mediana: o ITL em 32 usuários subiu de 84 ms para 133 ms na profundidade 3, porque cada passo agora entrega vários tokens de uma vez e o stream chega em grupos maiores e menos frequentes.

A segunda listagem é a outra engine com o mesmo draft na mesma placa. Cada token saiu com tempo 1.6 a 2.3 vezes menor em todas as cargas. Em 32 usuários a saída foi 271.43 contra 271.17 tokens por segundo sem o draft, razão de 1.00, e em 64 usuários 235.49 contra 255.40. O log de subida explica. Com o draft carregado, o pool de KV comportou 9,951 tokens contra 24,094 sem ele, cerca de 15 das nossas requisições de 640 tokens, porque o draft tomou sua fatia da placa. E o servidor definiu `max_running_requests=48` por conta própria. A quarta listagem é o aviso que faz isso: quando ninguém define o limite, a engine o redefine para 48 para speculative decoding, imprime isso uma vez e a linha rola para fora da tela. Em 32 usuários o primeiro token levou 7,950 ms com o draft contra 2,931 ms sem, porque o pool comportava cerca de 15 requisições e o restante esperava.

A execução na GB10 é o contraexemplo, com uma ressalva: aquela execução usou outro modelo, outro draft e outra placa, então não isola a arquitetura. Em um modelo mixture-of-experts o tempo por token caiu 1.56 vezes ou mais em toda carga, com pico de 1.89 vezes em 32 e 1.84 em 64, e o comprimento de aceitação permaneceu na faixa de 2.71 a 2.74 tokens por passo. Um modelo denso lê todos os seus pesos em cada passo, então um lote maior já usa a computação ociosa de que a especulação precisa. Um modelo mixture-of-experts lê apenas os experts escolhidos pelos tokens do passo, e a passagem de verificação pontua quatro posições por requisição com os pesos de expert que já leu. Mesmo lá o teto apertou: em 64 usuários a saída foi 276.32 contra 235.38, mas a mediana de primeiro token foi 7,772 ms contra 557 ms, porque 48 requisições rodaram e 16 esperaram.

A última listagem é a aceitação em respostas longas com 8 usuários: 2.68 e 2.32 tokens por passo em dois datasets para uma engine, 2.69 e 2.35 para a outra, com a primeira posição do draft aceita 0.77 e 0.67 das vezes e cada posição seguinte menos. Não caiu de respostas de 128 tokens para respostas de cerca de 2,000 tokens. Essa é nossa medição, em dois datasets. Um estudo de 2026 sobre respostas de raciocínio que chegavam perto de 20,000 tokens encontrou o comprimento de aceitação cair de cerca de 3.7 para cerca de 1.5, e outro mostrou que prompts sintéticos superestimam o ganho de prompts reais. Portanto o número confiável é o das suas próprias respostas mais longas.

## Resolution

Para esse modelo e draft na L4, a profundidade certa é 3. Com o clock travado ela deu 1.6 vezes a saída em 32 usuários e empatou com a profundidade 5 em um usuário, enquanto a profundidade 5 perdeu saída sob carga. O primeiro time mediu a profundidade 5 com um usuário e leu esse resultado como propriedade da especulação.

Duas configurações decidiram o teste de carga, e nenhuma delas foi a profundidade do draft. O draft encolheu o pool para 9,951 tokens, o que comporta cerca de 15 das 32 requisições, e a engine limitou as requisições em execução em 48 sem ser solicitada, o que trava em 64 usuários. Leia a linha do pool e o aviso de teto depois de carregar um draft, defina `--max-running-requests` você mesmo e conte quantas das suas requisições cabem no pool menor. Depois meça no seu próprio tráfego sem `--ignore-eos`: a aceitação pelos contadores de tokens do draft e aceitos, a mediana de tempo por token e a saída, e o P99 de ITL e P99 de TTFT, porque uma mediana melhor pode esconder uma cauda pior. Trave ou registre o clock para cada par. O segundo time acertou para sua máquina e errou ao generalizar: em um modelo mixture-of-experts o ganho se manteve conforme o lote cresceu, e em um modelo denso 8B não.

## Wrong turns

- "Um draft mais profundo sempre dá mais tokens por passo." Em 32 usuários a profundidade 5 deu 289.5 tokens por segundo e a profundidade 3 deu 333.6. Passada a profundidade que a aceitação sustenta, cada palpite extra é computação tirada de outro usuário.
- "Especulação não escala, remova." O empate de saída no modelo denso veio de um pool de 9,951 tokens, não do draft. Em 32 usuários o teto de 48 não travou; em 64 usuários travou. O modelo mixture-of-experts manteve 1.84 vezes em 64 usuários.
- "Compare também com a execução sem especulação com um usuário." Aquela execução caiu para 210 MHz enquanto as outras mantiveram 900. Uma diferença de clock tão grande esconde o efeito, então a linha fica de fora.
- "A aceitação do benchmark de 128 tokens é a aceitação que veremos." Nossas respostas longas a mantiveram, mas um estudo de respostas perto de 20,000 tokens a viu cair de cerca de 3.7 para cerca de 1.5. Meça sua própria cauda.
- "Suba o limite de requisições em execução e a fila desaparece." O pool comporta cerca de 15 requisições de 640 tokens. Um limite maior não adiciona memória, apenas adiciona espera em outra linha do log.

## Generalize

Um recurso que gasta capacidade ociosa compensa quando há capacidade ociosa e custa quando não há, então seu valor é função da carga, da arquitetura do modelo e da memória que consome, não uma propriedade do recurso. Meça-o em toda a faixa de carga que você atende, leia cada linha de inicialização que um novo componente altera e trate um padrão que um componente define para você como uma configuração sob sua responsabilidade.

## Taught in

O manual do vLLM faz a varredura da profundidade na [página do EAGLE3](../../../manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md) e explica a verificação na [página de speculative decoding](../../../manuals/vllm-101/sections/8-7-how-speculative-decoding-checks-drafts.md), e o manual do SGLang mede o caso denso e o mixture-of-experts e nomeia o limite de requisições na [sua página de speculative decoding](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md).
