---
id: rl-experiment-hygiene
title: Um ganho de velocidade em RL que não era efeito
card: scenarios
kind: incident
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [design-review, ml-depth, behavioral]
tags: [rl, experiment-design, seeds, heat-pauses, logprob-gap, miles]
minutes: 25
lessons: []
manuals: [miles-101#s-keep-runs-comparable, miles-101#s-repeat-a-run, miles-101#s-choose-what-to-offload, miles-101#s-use-deterministic-inference, miles-101#s-ref-lab-notes]
practice: []
cheatsheet: []
related: [scenarios/thermal-throttle-voided-ab-test, scenarios/ray-oom-unified-memory]
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-0.6B
  hardware: uma GB10 com 128 GB de memória unificada, com guarda térmica que pausa a execução em 84 C
source:
  - manuals/miles-101/capture/gpu/out-gb10/unpaused-timing.txt
  - manuals/miles-101/sections/2-2-choose-what-to-offload.md
  - manuals/miles-101/sections/5-3-repeat-a-run.md
  - manuals/miles-101/capture/gpu/out-gb10/engine-settings.txt
  - manuals/miles-101/capture/gpu/out-gb10/image-identity.txt
  - manuals/miles-101/capture/gpu/out-l4/logprob-gap-by-dtype.txt
---

## Situation

Um colega posta um resultado no canal do time: manter a engine de rollout carregada entre fases deixa o rollout 12 por cento mais rápido. O post mostra duas execuções na GB10, uma linha de base com mediana de rollout de 59.1 s e a nova configuração em 52.0 s, e propõe tornar a nova configuração o padrão. O mesmo post reporta um ganho de recompensa de 0.01 de uma segunda alteração, em uma seed, com uma curva de loss que "parece melhor".

Uma pessoa revisora pede o manifesto de execução. As duas execuções tinham quatro dias de diferença. A fração de memória para a engine também não era a mesma na segunda execução. As medianas cobrem passos diferentes, porque a guarda térmica colocava o contêiner em espera sempre que a GPU atingia 84 C, 1,005 vezes naquela semana. Um terceiro colega, que quer que as log probabilidades do trainer e da engine concordem mais de perto, trocou a engine para FP16 e deixou o trainer em BF16.

## Evidence

- [o tempo de rollout por passo de cada execução, sobre todos os passos e sobre passos limpos](evidence/all-steps-against-clean-steps.txt)
- [o par do mesmo dia que mudou apenas o offload da engine](evidence/same-day-pair.txt)
- [três seeds da mesma execução de 48 passos](evidence/three-seeds.txt)
- [as configurações de engine de cinco execuções, lidas de seus logs](evidence/what-each-run-changed.txt)
- [o digest da imagem, o commit e a versão da engine que cada execução usou](evidence/what-we-ran.txt)
- [a diferença de log probabilidade entre a engine e um forward pass do trainer, por dtype](evidence/dtype-on-one-side.txt)

## Questions

1. Duas execuções, duas medianas, 12 por cento. Liste tudo o que diferiu entre as execuções antes de acreditar no número.
2. O par do mesmo dia mostra 60.7 s contra 56.7 s sobre passos limpos diferentes. Por que nem mesmo isso basta, e qual comparação basta?
3. Três seeds da linha de base terminaram em 0.758, 0.736 e 0.766. O que significa um ganho de 0.01 em uma seed, e o que o tornaria reportável?
4. A guarda térmica pausou o contêiner 1,005 vezes. Como uma pausa entra em uma mediana, e quais passos você pode cronometrar?
5. Preveja pela tabela de dtype o que FP16 apenas na engine faz com a diferença.
6. Escreva o manifesto que toda execução registra antes de começar, e a regra para reportar uma mudança.

## Walkthrough

Comece pela tabela de tempos. Cada linha tem duas medianas, uma sobre todos os passos e outra sobre os passos cujo rollout não sobrepôs nenhuma pausa térmica. Para a linha de base, `e6a-base`, são 83.9 s e 59.1 s, de 6 passos limpos em 12. Para as duas execuções do par de offload na fração 0.25 são 102.0 contra 60.7 s e 102.2 contra 56.7 s, de 4 e 3 passos limpos. A execução de 48 passos de antes de a guarda térmica existir, `plain-48`, tem 47.5 s nas duas colunas, porque nenhuma pausa pôde tocá-la. Uma execução de 16 respostas não tem nenhum passo limpo. Portanto, uma mediana sobre todos os passos é uma mediana sobre pausas, e a contagem de pausas difere entre quaisquer duas execuções.

O par do mesmo dia é a versão honesta da afirmação. Apenas `--no-offload-rollout` diferiu, a fração era 0.25 nas duas execuções e as medianas limpas foram 60.7 s contra 56.7 s. Mesmo isso não é um par justo, porque as duas medianas vêm de passos diferentes. O tempo de rollout acompanha o comprimento da resposta, e as respostas ficam mais curtas conforme o modelo aprende, de cerca de 800 tokens nos passos iniciais para cerca de 690 depois. Nos três passos que ficaram limpos em ambas as execuções, manter a engine carregada economizou 69.4 contra 68.0 s, 58.5 contra 56.7 s e 55.8 contra 55.2 s. Isso dá 0.6 a 1.8 s em um rollout de cerca de um minuto, 1 a 3 por cento, em uma seed. Os 12 por cento originais vieram de um par que também mudou a fração e comparou passos diferentes.

As três seeds dão o piso de ruído. As seeds 1234, 2 e 3 da mesma receita de 48 passos atingiram recompensas finais de 0.758, 0.736 e 0.766 nos últimos 8 passos, com comprimentos de resposta de 447, 480 e 456 tokens. Todas as três aprenderam, e a recompensa final ainda variou em 0.03 sem nada mudado. Uma seed não consegue enxergar um ganho de 0.01 dentro dessa variação. Uma mudança de 0.05 em duas seeds vale uma terceira execução.

A tabela de configurações da engine mostra como é um manifesto após o fato. Ela foi lida da linha de argumentos do servidor em cada log de execução, e mostra quais execuções diferem em apenas uma coluna: as rodadas em modo determinístico diferem da base na flag, no sampler e às vezes no backend, e a execução top-p difere apenas nas duas flags do sampler. A listagem de identidade é a outra metade, coletada antes das execuções: o digest da imagem, o commit dentro da imagem e a versão do build da engine. Sem essas três linhas, uma execução da semana passada não pode ser comparada com uma de hoje, porque a tag `latest` se move.

A tabela de dtype responde ao terceiro colega antes da execução. Com BF16 dos dois lados a diferença mediana por token foi 0.0073. Com FP16 apenas na engine foi 0.0085, e com FP16 apenas no trainer foi 0.0079. Nenhuma das duas ajudou. Com FP16 dos dois lados a mediana caiu para 0.00094, cerca de 7.8 vezes menor. A engine em BF16 ficou perto de 0.0076 mesmo contra um trainer em FP32, então o arredondamento da engine definiu esse piso. Uma mudança de dtype só compensa quando ambos os lados a fazem.

## Resolution

Os 12 por cento são retirados. A afirmação defensável é que manter a engine carregada economizou de 0.6 a 1.8 s em um rollout de cerca de um minuto nos passos que ficaram limpos em ambas as execuções de um par do mesmo dia, em uma seed, o que está dentro do ruído passo a passo dessa máquina sob pausas térmicas. O offload padrão permanece. A melhoria de 0.01 na recompensa não é reportável até aparecer em duas seeds e ficar fora da faixa de 0.736 a 0.766 das seeds da linha de base.

Antes de começar, toda execução agora registra o digest da imagem, o commit, a versão da engine, o comando completo, as seeds e os nomes dos arquivos de log. Durante a execução o trainer, a engine e a guarda térmica escrevem cada um seu próprio log, e ao final a execução grava uma linha de código de saída. Uma mudança recebe uma execução contra uma linha de base do mesmo dia com uma configuração diferente, duas seeds e uma comparação nos mesmos números de passo, apenas a partir de passos limpos. O dtype da engine e do trainer mudam juntos ou não mudam, e a inferência determinística fica reservada para repetir um experimento, porque fez a engine repetir exatamente seu passo 0 e deixou a diferença em 0.01518 contra 0.01526 enquanto custou de 40 a 45 por cento mais tempo de rollout.

## Wrong turns

- "Ambas as execuções tiveram pausas, então as medianas sobre todos os passos são justas." As pausas não são iguais. As duas execuções do par tiveram 4 e 3 passos limpos, e suas medianas de todos os passos de 102.0 e 102.2 s ficam quarenta segundos acima de suas medianas limpas.
- "A execução de antes da guarda térmica é a linha de base limpa." Seus 47.5 s cobrem 48 passos, com as respostas curtas tardias dentro. Nos mesmos 6 números de passo da execução posterior ela levou 60.9 s. Compare números de passo, não execuções inteiras.
- "Um ganho de 0.01 é pequeno, mas a curva parece melhor." Três seeds da mesma receita variam em 0.03 no final. Uma seed não consegue enxergar 0.01.
- "Troque a engine para FP16 para baixar a diferença." De um lado só a diferença foi 0.0085 e 0.0079, nada melhor que 0.0073 com BF16 nos dois. Ambos os lados ou nenhum.
- "Ligue a inferência determinística para as execuções serem comparáveis." Isso faz a engine se repetir e custa de 40 a 45 por cento do tempo de rollout. A diferença ficou entre 0.01515 e 0.01526, e o trainer ainda divergiu a partir do passo 1.

## Generalize

Uma diferença medida é uma afirmação sobre tudo o que diferiu entre duas execuções, então anote o que diferiu antes de anotar o número. Mantenha fixos a máquina, o código e a identidade dos dados, mude uma coisa, pague por uma segunda seed e compare igual com igual até o passo. Um resultado que sobrevive a isso é pequeno, e é seu.

## Taught in

O manual do Miles traz o manifesto na [página de execuções comparáveis](../../../manuals/miles-101/sections/7-2-keep-runs-comparable.md), as seeds e os passos limpos na [página de repetição](../../../manuals/miles-101/sections/5-3-repeat-a-run.md), o par do mesmo dia na [página de offload](../../../manuals/miles-101/sections/2-2-choose-what-to-offload.md), as execuções determinísticas na [página da engine repetível](../../../manuals/miles-101/sections/4-5-use-deterministic-inference.md) e a regra de passos limpos nas [notas de laboratório](../../../manuals/miles-101/sections/r-3-lab-notes.md).
