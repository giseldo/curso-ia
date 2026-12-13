---
id: three-reboots-in-one-day
title: Três reinícios em um dia sob carga de RL
card: scenarios
kind: incident
level: 4
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review, system-design]
tags: [reboot, thermal, heat-guard, unified-memory, rl, guardrails]
minutes: 30
lessons: [phases/17-infrastructure-and-production/24-chaos-engineering-llm, phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: [miles-101#s-ref-lab-notes, sglang-101#s-sglang-as-an-rl-rollout-engine]
practice: []
cheatsheet: [sre-for-ai]
related: [scenarios/rl-experiment-hygiene, scenarios/thermal-throttle-voided-ab-test]
updated: 2026-11-03
system:
  version: Miles main 08752a12 with its own SGLang 0.5.22 build
  model: Qwen/Qwen3-0.6B
  hardware: uma GB10 com 128 GB de memória unificada, máquina desktop sob execução de RL de 48 passos
source:
  - manuals/sglang-101/capture/gpu/incidents/gb10-boot-list.txt
  - manuals/sglang-101/sections/7-2-sglang-as-an-rl-rollout-engine.md
  - manuals/miles-101/capture/gpu/heat-guard.sh
  - manuals/miles-101/capture/gpu/out-gb10/thermostat.log
  - manuals/miles-101/sections/r-3-lab-notes.md
---

## Situation

Um time de pesquisa executa um treino GRPO de 48 passos de `Qwen/Qwen3-0.6B` em uma máquina desktop com uma GB10. Em 2026-10-18 a máquina reinicia três vezes. A execução morre com ela todas as vezes, e todo outro job na máquina também. A lista de boots mostra que os três boots duraram 13, 26 e 74 minutos. O journal não tem panic, não tem out-of-memory kill e não tem linha de erro antes de nenhum dos três encerramentos. O time quer uma causa e uma correção antes de iniciar as próximas duas seeds.

Duas propostas estão na mesa. Uma diz que a engine ficou sem memória e pede uma fração de memória menor para a engine. A outra diz que a máquina é inadequada para RL e pede uma GPU em nuvem. Você tem a lista de boots, um script de guarda que alguém escreveu naquela manhã, o log dele e as notas de laboratório do manual.

## Evidence

- [a lista de boots da máquina, lida quatro dias depois](evidence/the-boot-list.txt)
- [o que o manual registra sobre a carga daquele dia e a guarda](evidence/what-ran-that-day.txt)
- [o loop da guarda térmica](evidence/the-guard-loop.txt)
- [as primeiras pausas e a mudança de regra](evidence/the-first-hour-of-the-guard.txt)
- [a guarda quatro dias depois](evidence/a-later-afternoon.txt)
- [a guarda térmica e a contagem de pausas nas notas de laboratório](evidence/the-pause-count.txt)

## Questions

1. Leia a lista de boots. O que os três boots curtos têm em comum, e o que o último boot daquele dia mostra?
2. O journal não dá causa. Nomeie as causas candidatas para uma máquina que para sem linha de log, e diga quais a evidência descarta.
3. Leia o loop da guarda. O que ele observa, o que ele faz e para que servem seus dois temporizadores?
4. A guarda pausou o contêiner 1,005 vezes. O que isso faz com toda medição dessas execuções, e quais números sobrevivem?
5. A lição de caos pede um plano de segurança com kill switch e limites de raio de explosão. Onde essa guarda se encaixa nesse desenho, e o que falta nela?
6. Você precisa declarar a causa no postmortem. O que você pode escrever, e o que não deve escrever?

## Walkthrough

1. **Leia os boots.** Os boots dos dois dias anteriores rodaram durante todo o dia útil. No dia do incidente a máquina subiu às 04:22 e sumiu em um quarto de hora, subiu às 04:44 e durou meia hora, subiu às 07:52 e durou pouco mais de uma hora. O boot que começou às 10:44 rodou até 03:00 da manhã seguinte, e o boot de 2026-10-21 entrou pelo dia seguinte. Todo boot curto terminou sem registro de desligamento. O log da guarda começa às 10:57 daquela mesma manhã, dentro do primeiro boot que durou.
2. **Descarte o que puder.** Quatro causas param uma máquina inteira e podem deixar o journal silencioso: kernel panic, memory kill, evento de energia e desligamento térmico. Um panic deixa rastro no journal, e não há nenhum. Um memory kill nessa máquina é um evento registrado que para um processo: o Ray escreve a linha de memória do nó e mata um worker, e a máquina continua de pé, como mostra o cenário de out-of-memory do Ray. Isso descarta a proposta de baixar a fração de memória da engine, porque o sintoma não bate. Energia e calor permanecem, e a evidência não consegue separá-los diretamente, porque ninguém registrou a temperatura da GPU no momento de nenhuma parada. O que a evidência consegue mostrar é o que aconteceu depois que o calor foi contido.
3. **Leia a guarda.** A cada 5 s o script lê a temperatura da GPU. Quando um contêiner Miles está rodando e a temperatura está em 84 ou acima, ele pausa o contêiner e anota o horário. Enquanto pausado, retoma quando a temperatura está em 74 ou abaixo e pelo menos 45 s se passaram, ou após 120 s de qualquer jeito. Se o contêiner sumiu, ele o esquece, e ao sair retoma o que tiver pausado, para nenhuma execução ficar congelada. Os dois temporizadores são um piso e um teto: o piso dá tempo para a GPU esfriar, e o teto limita o custo de qualquer pausa.
4. **Leia a primeira hora.** A primeira regra era 80 e 68. O log mostra uma pausa a 80 C e uma retomada a 68 C quinze segundos depois, depois pausa após pausa dentro de um minuto. O time mudou a regra manualmente duas vezes naquela manhã, e a partir das 11:27 rodou em 84 e 74. Quatro dias depois o padrão é estável: pausa em 84 ou 85 C, retoma em 72 ou 73 C após 45 s, cerca de uma vez por minuto sob carga. O registro de laboratório conta 1,005 pausas até 2026-10-22.
5. **Leia o que as pausas custaram.** Ao longo das 9.3 horas das seeds 2 e 3, o contêiner ficou pausado por cerca de 58 por cento do tempo. Uma pausa para o processo e não muda sua aritmética, então o manual lê a recompensa, os comprimentos de resposta, a parcela de respostas cortadas e a diferença de log-probabilidade como válidos, e diz que não testou isso com uma execução pausada e uma não pausada da mesma seed. Os tempos de rollout não são válidos, e o manual não os reporta para essas seeds. Todo número de tempo de relógio de uma execução protegida precisa da convenção de medição em passos sem pausa das notas de laboratório: cronometre apenas passos que não sobrepõem nenhuma pausa, e compare números de passo.
6. **Posicione a guarda no plano de segurança.** A lição de caos nomeia um plano de segurança de kill switch, janelas de supressão, contenção de raio de impacto e portões de orçamento de erro. A guarda é uma contenção de raio de impacto em um contêiner, com um resume-on-exit que age como kill switch para a própria guarda. Faltam nela um alerta, um log de temperatura próprio além das linhas de pausa e retomada, um limite na parcela total pausada de uma execução e um teste de que a pausa deixa os resultados inalterados. É uma mitigação, não um diagnóstico.
7. **Escreva o postmortem.** A afirmação honesta é que a máquina parou três vezes sob carga sustentada de RL sem causa no journal, que uma guarda mantendo a GPU em ou abaixo de 84 C estava rodando durante todo boot posterior, e que nenhuma parada voltou a ocorrer sob ela. Isso é uma correlação com um mecanismo plausível. A frase "desligamento térmico confirmado" precisa de uma leitura de temperatura através de uma parada ou de um log de eventos de hardware, e nenhum dos dois existe.

## Resolution

A causa não está registrada, e o postmortem diz isso. A mitigação é uma guarda que trata o calor da máquina como orçamento: pausar o contêiner a 84 C, retomar a 74 C após pelo menos 45 s e nunca segurar uma pausa por mais de 120 s. Com a guarda ligada, o boot que começou às 10:44 em 2026-10-18 rodou até 03:00 do dia seguinte, o boot de 2026-10-21 entrou por 2026-10-22 enquanto a guarda registrava pausas pela tarde, e a máquina não parou mais ao longo de 1,005 pausas. O custo também é medido: 58 por cento do tempo de relógio das seeds 2 e 3 foi gasto pausado, então seus tempos de rollout não são reportados, e toda cronometragem posterior segue a medição apenas em passos sem pausa.

A proposta de memória é recusada, porque um memory kill é um evento registrado que para um processo e deixa a máquina de pé. A proposta de nuvem é adiada, porque a máquina se manteve por quatro dias sob a guarda. Os próximos passos são os que transformariam a correlação em causa: registrar a temperatura da GPU uma vez por segundo em um arquivo que sobreviva a um reboot, ler o log de eventos de hardware após qualquer parada e rodar a mesma carga uma vez sem a guarda em um dia em que uma parada não custe nada.

## Wrong turns

- "Baixe a fração de memória da engine, deve ser out of memory." Um memory kill escreve uma linha e para um processo, e o journal não tem nenhuma enquanto a máquina inteira parou. Uma fração menor também encolhe o pool para todo rollout.
- "O journal está vazio, então foi energia, chame a infraestrutura." Não está descartado, e vale verificar. Mas as paradas vieram sob carga sustentada em um dia e não voltaram depois que a GPU foi mantida em ou abaixo de 84 C. Registre a correlação e mantenha ambas as candidatas abertas.
- "Defina a guarda em 80 C por segurança." A primeira regra rodou em 80 e 68, e o log mostra uma pausa por minuto. O time subiu para 84 e 74 naquela manhã. Um limite mais apertado compra mais pausas, e toda pausa entra no tempo de passo.
- "Mantenha a guarda e confie nos tempos de passo." As seeds 2 e 3 gastaram 58 por cento do tempo pausadas. Cronometre apenas passos que não sobrepõem nenhuma pausa, e compare números de passo, como fazem as notas de laboratório.
- "Chame de desligamento térmico no postmortem." Nenhuma temperatura foi registrada no momento de nenhuma parada. Escreva o que foi visto: três paradas sem causa, e nenhuma parada desde a guarda.

## Generalize

Quando uma máquina para sem linha de log, o postmortem honesto nomeia as candidatas, a evidência que descarta cada uma e a mitigação aplicada com seu custo. Uma guarda que mantém um recurso abaixo de um limite é um plano de segurança para um contêiner: ela compra disponibilidade com tempo de relógio, então as regras de medição mudam no dia em que você a liga, e o postmortem diz "não voltou a ocorrer sob a guarda", nunca "causa encontrada".

## Taught in

As notas de laboratório do Miles trazem a guarda e a regra de passos limpos na [seção da guarda térmica](../../../manuals/miles-101/sections/r-3-lab-notes.md#the-heat-guard), o manual do SGLang registra os três desligamentos e a parcela pausada na [parte de mais duas seeds da página da engine de rollout](../../../manuals/sglang-101/sections/7-2-sglang-as-an-rl-rollout-engine.md#two-more-seeds), e a [lição de engenharia de caos](../../../phases/17-infrastructure-and-production/24-chaos-engineering-llm/docs/en.md#guardrails-are-mandatory) e a [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/docs/en.md#runbooks-as-code) dão o plano de segurança e o formato de runbook.
