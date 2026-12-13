---
id: fraction-too-low-six-times-slower
title: Fatia de 0.02 do motor e rollout seis vezes mais lento
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [rl, kv-pool, mem-fraction-static, rollout-time, miles]
minutes: 20
lessons: []
manuals: [miles-101#s-troubleshoot-by-symptom, miles-101#s-stop-ray-killing-the-job, miles-101#s-read-your-first-ten-steps, miles-101#s-ref-lab-notes, sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: []
related: [scenarios/ray-oom-unified-memory]
updated: 2026-11-03
system:
  version: Miles main 08752a12 com sua própria build do SGLang 0.5.22
  model: Qwen/Qwen3-0.6B
  hardware: um GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/frac-low-kv.txt
  - manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md
  - manuals/miles-101/sections/2-3-stop-ray-killing-the-job.md
  - manuals/miles-101/sections/r-3-lab-notes.md
  - manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md
---

## Situation

Uma equipe treina com GRPO em um GB10. Na semana anterior, um modelo maior foi parado por um kill de memória, e a equipe aprendeu a temer o total do nó. Alguém define a fatia de memória do motor, `--sglang-mem-fraction-static`, como 0.02 para as próximas execuções, para deixar ao trainer o máximo de espaço possível. O padrão do launcher é 0.4.

Na manhã seguinte, uma execução de checagem de um passo terminou, com recompensa na faixa usual. O passo levou muito mais tempo do que no dia anterior. Ninguém viu um erro. Um engenheiro culpa a proteção térmica, outro culpa um disco lento, e um terceiro diz que o motor deve ter caído em um kernel lento. Você recebe o log da execução de checagem, o log da mesma checagem em 0.25 e o log de uma rodada padrão em 0.4.

## Evidence

- [o tamanho do pool, o tempo de rollout e a recompensa de três execuções](evidence/three-runs.txt)
- [a linha de KV cache da execução lenta na inicialização](evidence/engine-pool-line.txt)
- [a única flag que diferiu entre as execuções](evidence/what-each-run-set.txt)
- [as configurações padrão de execução do manual](evidence/default-run-settings.txt)
- [como o motor transforma a fração em um pool](evidence/how-the-split-works.txt)
- [a entrada de troubleshooting para a fração de memória do motor](evidence/manual-entry.txt)

## Questions

1. Três tempos de rollout, três tamanhos de pool. Qual número se moveu com o tempo, e qual não se moveu?
2. A recompensa da execução lenta está normal. Por que isso não inocenta a execução?
3. A linha de KV cache é impressa antes do primeiro passo. O que nela indica que o passo será lento, e quão lenta está a GPU?
4. Conte as sequências que um passo precisa gerar e a resposta mais longa. O que um pool desse tamanho comporta por vez?
5. Em qual direção você altera a fatia, de quanto em quanto por tentativa, e o que você lê após cada tentativa?
6. O motor não ficou sem memória e não caiu. Por que a direção baixa dessa flag é mais difícil de notar do que a direção alta?

## Walkthrough

1. **Alinhe as três execuções.** Leia `perf/rollout_time` em cada linha. A execução com a fatia baixa levou 386 s para um rollout. A execução em 0.25 levou 61 s, e a execução normal em 0.4 levou cerca de um minuto também. As recompensas foram 0.61328125, 0.66015625 e 0.625. A recompensa não seguiu a configuração. O tempo seguiu, em cerca de seis vezes.
2. **Leia os tamanhos de pool nas mesmas linhas.** A execução lenta teve `max_total_num_tokens=3082`. As outras duas tiveram 211,813 e 347,841. O pool é o número de tokens que o motor consegue manter no seu KV cache ao mesmo tempo. O tempo de rollout se moveu com o pool, e nada mais nas três linhas diferiu.
3. **Leia a linha do motor que veio primeiro.** Na inicialização, o motor lento imprimiu `KV Cache is allocated` com 3082 tokens, e um tamanho de K e um tamanho de V de 0.16 GB cada. Essa linha aparece antes de qualquer passo rodar. Um leitor que conhece o valor normal para a máquina vê o problema aqui, minutos antes de o primeiro passo lento terminar.
4. **Conte o trabalho de um passo.** Os padrões do manual são 32 prompts por passo, 8 respostas por prompt e um limite de resposta de 1,024 tokens. Um passo gera 256 respostas. Um pool de 3082 tokens comporta três respostas no limite de comprimento por vez, e menos ainda com seus prompts. O motor precisa executar o passo como uma longa série de lotes pequenos. Nada está quebrado. A GPU fica quase ociosa enquanto espera por espaço.
5. **Siga a flag até o pool.** A fatia nomeia a memória para os pesos do modelo mais o pool de KV juntos. Depois que os pesos carregam, o motor mede a memória livre de novo e entrega ao pool o que sobrou da fatia. Em 0.02 da memória, os pesos até de um modelo pequeno tomam a maior parte da fatia, e o pool fica com o resto.
6. **Use a entrada do manual.** A página de troubleshooting lista ambas as falhas dessa flag. Uma fatia alta demais não deixa espaço para ativações e grafos CUDA, então o CUDA reporta falta de memória. Uma fatia baixa demais nem sempre para o motor, então a checagem é ler `#tokens` na linha de KV cache. A correção para o caso baixo é subir a fatia em 0.05 ou 0.1 por vez.

## Resolution

A fatia do motor de 0.02 deixou um pool de 3082 tokens, e o rollout de um passo levou 386 s contra 61 s em 0.25 e cerca de um minuto no padrão de 0.4. A recompensa permaneceu na faixa porque as respostas foram o mesmo trabalho, apenas em muito mais rodadas. A correção é voltar a fatia para 0.4, ou para 0.25 quando o trainer precisar de mais espaço, e nunca abaixo do ponto em que o pool deixa de comportar um passo inteiro.

A medição que comprova é o par de números na inicialização e após o primeiro passo: `#tokens` na linha de KV cache e `perf/rollout_time`. Em 0.25 o pool comportou 211,813 tokens e o rollout levou 61 s. Registre ambos para cada nova configuração da flag, e mude a fatia de 0.05 ou 0.1 por vez. O kill de memória da semana anterior era um problema do trainer, e uma fatia menor do motor não o evitou, como mostra o incidente do Ray.

## Wrong turns

- "A recompensa está boa, logo a execução está boa." A recompensa mede o que o modelo aprendeu, não o que o passo custou. Com seis vezes o tempo de rollout, o mesmo treino consome seis vezes as horas de GPU.
- "A proteção térmica pausou a execução." Uma pausa adiciona tempo de relógio a um passo, mas a linha de pool de 3082 tokens explica o tempo sem nenhuma pausa, e a execução em 0.25 no mesmo dia levou 61 s.
- "Aumente o número de requisições em andamento." O motor admite requisições apenas enquanto o pool tem espaço para seus tokens. Com 3082 tokens é o pool, e não o teto de requisições, que define o lote.
- "Reduza ainda mais a fatia, o trainer é o que importa." O kill do trainer na semana anterior aconteceu em 0.4 e de novo em 0.2, então a fatia não era a causa ali. Abaixo de 0.25 o trainer ganha pouco e o rollout perde muito.

## Generalize

Uma configuração pode estar errada nas duas direções, e as duas falhas têm aparências diferentes. Memória demais para um componente o derruba, o que todo mundo vê. Memória de menos o deixa lento, o que ninguém vê até a conta chegar. Conheça o valor normal da linha de dimensionamento que cada componente imprime na inicialização, leia-a antes do primeiro passo e, quando alterar uma fatia, mova em passos pequenos e registre o tamanho e o tempo juntos.

## Taught in

O manual do Miles nomeia as duas formas como uma fatia do motor dá errado em sua [tabela de sintomas](../../../manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md), mostra que uma fatia menor não salvou o trainer na [página do Ray](../../../manuals/miles-101/sections/2-3-stop-ray-killing-the-job.md), traz os padrões de execução nas [notas de laboratório](../../../manuals/miles-101/sections/r-3-lab-notes.md), e o manual do SGLang explica como a fatia vira um pool em sua [página de dimensionamento de memória](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md).
