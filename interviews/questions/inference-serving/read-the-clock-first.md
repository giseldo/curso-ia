---
id: read-the-clock-first
title: Leia o clock da GPU antes do throughput
card: inference-serving
kind: debug
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, screen]
tags: [benchmark, thermal-throttle, sm-clock, telemetry, l4]
minutes: 8
lessons: []
manuals: [sglang-101#s-sglang-benchmark-serving, vllm-101#s-speed-up-decode-with-eagle3]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Sua primeira varredura em uma L4 diz que grafos CUDA não fazem nada: com um usuário o tempo mediano por token é 103.4 ms com grafos e 103.4 ms sem, e as três seeds nesse limite variam de 10.0 a 14.9 tokens por segundo, metade da mediana. O que você verifica antes de reportar que grafos não fazem nada?

## Short answer

Verifique o clock da GPU e a temperatura durante a execução antes de acreditar em qualquer um dos números. A L4 do manual ficou a 87 C com desaceleração térmica por software ativa e clock SM de 360 MHz de 2040 durante aquela varredura, então o servidor em teste não era a causa. Uma varredura com resfriamento até 72 C e o clock registrado deu 60.16 ms por token com um usuário contra 103.38 quente, e 270.11 contra 194.16 tokens por segundo no limite de 32: a varredura quente reportou até 28 por cento menos throughput, com o mesmo comando na mesma placa.

## Full answer

### O que a telemetria mostrou

Uma consulta ao driver durante a varredura retornou a linha: 87 C, 58.36 W de um limite de 72.00 W, clock SM de 360 MHz contra um máximo de 2040, o bit de desaceleração térmica por software ativo e 100 por cento de utilização. A L4 é uma placa de 72 W com resfriamento passivo, e a segunda placa no mesmo chassi rodava outro trabalho ao mesmo tempo. A varredura havia medido uma GPU quente.

### A correção no método

O script de varredura agora amostra o driver uma vez por segundo em um arquivo ao lado de cada execução. Antes de cada execução ele espera até 900 s para a GPU esfriar abaixo de um limite, 65 C por padrão e 72 C para esse chassi. O resumo adiciona o clock SM mediano, a maior temperatura e a parcela de amostras com bit de desaceleração térmica a cada ponto. Uma execução abaixo de um piso de clock é descartada e repetida, até três vezes.

As execuções resfriadas também não estão na velocidade máxima. Seu clock SM mediano foi de 1,080 a 1,515 MHz de 2,040, e nos limites de 1 e 64 a pior seed ainda teve o bit térmico em 41 a 49 por cento de suas amostras. O resfriamento remove o pior erro, e o clock registrado diz quanto ainda resta.

### Sobrecarga esquenta a placa

Sob uma taxa fixa de chegada a L4 concluiu menos requisições quanto mais eram oferecidas: 2.02 por segundo com 4 oferecidas, 1.94 com 8 e 1.68 com 16. O clock SM mediano caiu de 1,320 MHz em 4 oferecidas para 540 MHz em 16, e em 16 o bit térmico estava ligado em 70 por cento das amostras. Em uma placa com resfriamento passivo sobrecarga custa throughput além de latência. O GB10 mostrou o mesmo em 16 oferecidas por segundo: 89 C e 7.3 por cento das amostras em desaceleração térmica, enquanto seu clock ficou em 2,496 MHz até 4 por segundo.

### Trave ou registre

Para comparar duas configurações, trave o clock SM com a ferramenta do driver, em 900 MHz nas execuções do manual, e libere a trava depois. Uma trava define o clock máximo e não pode impedir a GPU de sofrer throttling abaixo dele: uma execução sem especulação caiu para 210 MHz sob trava de 900 MHz e foi descartada. Compare duas execuções apenas no mesmo clock. Quando os clocks diferirem por pouco, leia a razão entre as execuções em vez dos tempos absolutos e informe o clock no relatório.

A posição do manual: um benchmark sem o clock e a temperatura de cada execução não é evidência.

## Follow-ups

- **Level 2:** Quais duas colunas você adiciona a toda linha de resultado? Expected: o clock SM mediano e a maior temperatura ou a parcela de amostras com a flag térmica, para que um leitor possa descartar execuções quentes.
- **Level 3:** Você travou o clock em 900 MHz e uma execução ainda reporta 210 MHz. Como? Expected: uma trava define o clock máximo e não pode impedir a GPU de sofrer throttling abaixo dele; descarte essa execução, repita após um resfriamento e compare apenas execuções no mesmo clock.
- **Level 3:** Em sobrecarga open-loop a placa entregou menos respostas ao receber mais carga. Por quê? Expected: a fila cresceu e a placa esquentou, então o clock caiu de 1,320 para 540 MHz e 70 por cento das amostras mostraram desaceleração térmica em 16 por segundo; em uma placa com resfriamento passivo sobrecarga custa throughput além de latência.
- **Level 4:** Seu chassi não consegue resfriar a placa abaixo de 72 C. Como você ainda compara duas configurações? Expected: rode ambas em uma sessão e alterne-as, registre o clock de cada execução, descarte execuções abaixo de um piso e repita-as, leia razões entre execuções em clocks semelhantes em vez de tempos absolutos e imprima o clock ao lado de cada número.

## Wrong answers

- "A GPU mostra 100 por cento de utilização, então roda na velocidade máxima." Utilização diz que a GPU estava ocupada, não quão rápida; a mesma placa marcou 100 por cento a 360 MHz de 2040 com a flag térmica ativa.
- "Uma variação de metade da mediana entre seeds é ruído normal." Em uma placa fria as faixas ficaram dentro de cerca de 10 por cento de suas medianas; uma variação de metade da mediana é sinal de clock mudando, então leia a telemetria.
- "Uma trava de clock torna toda execução comparável." Ela limita o teto do clock e não pode impedir um throttle; uma execução sob a trava caiu para 210 MHz e precisou ser descartada.
- "Registre o clock uma vez no início da varredura." O clock caiu de 1,320 para 540 MHz ao longo de uma varredura open-loop conforme a fila cresceu; amostre-o uma vez por segundo durante cada execução e reporte a mediana por execução.

## Taught in

[A seção de benchmark do SGLang](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md) mostra a varredura com throttling e a telemetria, e [Acelere o decode com EAGLE3](../../../manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md) traz a regra da trava de clock.
