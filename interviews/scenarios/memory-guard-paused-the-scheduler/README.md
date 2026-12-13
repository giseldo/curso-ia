---
id: memory-guard-paused-the-scheduler
title: Um guarda de memória pausou o scheduler no meio do start
card: scenarios
kind: incident
level: 4
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [unified-memory, gb10, kv-pool, memory-guard, startup, alerting]
minutes: 30
lessons: []
manuals: [sglang-101#s-mem-fraction-static-and-startup-sizing, sglang-101#s-ref-incident-index]
practice: []
cheatsheet: []
related: [scenarios/cold-start-on-gb10, scenarios/ray-oom-unified-memory]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-30B-A3B-Instruct-2507
  hardware: um GB10 com memória unificada, um desktop que outros usuários compartilham
source:
  - manuals/sglang-101/capture/gpu/incidents/gb10-memory-guard-pauses.txt
  - manuals/sglang-101/capture/gpu/incidents/gb10-driver-no-memory.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-default.log
  - manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md
  - manuals/sglang-101/sections/r-3-incident-index.md
---

## Situation

Uma equipe consegue tempo em um desktop GB10 compartilhado por várias pessoas e inicia um servidor SGLang para `Qwen/Qwen3-30B-A3B-Instruct-2507`. Três inicializações em uma tarde travam após o carregamento dos pesos. O log do servidor para, o processo do scheduler está vivo mas não faz nada por um tempo, e então o log continua como se nada tivesse acontecido. Ninguém vê erro.

Naquela tarde, o canal de plantão também recebe acionamentos de um alerta no log do kernel. Nove rajadas de uma linha do driver NVIDIA que diz `Out of memory` chegam entre 13:52 e 16:46, até 13 linhas em um minuto. A equipe junta as duas coisas: o driver está com defeito, e o servidor vaza memória até o driver falhar. Eles pedem para mover o modelo para uma placa dedicada menor. O dono do desktop pede que você revise antes de qualquer mudança de hardware.

## Evidence

- [o log do guarda em torno da primeira pausa](evidence/first-pause.txt)
- [mais duas pausas na hora seguinte](evidence/two-more-pauses.txt)
- [os pesos e o pool de uma inicialização padrão que foi guardada](evidence/the-pool-size.txt)
- [a linha do driver no log do kernel, contada por minuto](evidence/driver-bursts.txt)
- [o que o manual pode e não pode dizer sobre as três pausas](evidence/what-is-not-proven.txt)
- [as rajadas do driver e a posição do manual](evidence/alert-on-health.txt)
- [como iniciar em uma máquina compartilhada com memória unificada](evidence/the-container-rule.txt)

## Questions

1. O scheduler parou e depois continuou, e o log do servidor não mostra erro. Qual processo o parou, e sob qual regra?
2. O guarda viu um processo crescer dezenas de GiB em cinco segundos. Qual alocação provavelmente é essa, e como conferir contra um start cujo log foi mantido?
3. As três pausas reportam crescimentos diferentes. O que você pode concluir apenas pelo log do guarda, e o que não pode?
4. Nove rajadas da linha do driver caíram em um dia. O que o manual afirma sobre elas, e o que seria necessário para vincular uma rajada a um start?
5. Qual alerta você mantém e qual você remove, e qual é o procedimento de início para essa máquina daqui em diante?

## Walkthrough

1. **Leia o log do guarda primeiro.** O desktop executa um daemon de guarda de memória para os outros usuários. Ele para o processo que cresce mais rápido quando a memória livre fica baixa. Sua primeira entrada diz `Critical: 34.2 GiB left before the freeze zone`, e no mesmo segundo ele pausou `sglang::schedul` porque cresceu 36.7 GiB em 5s. Oito segundos depois o guarda registrou `Back to normal: 28.9 GiB available`. O scheduler era o processo que crescia mais rápido na máquina, então o guarda agiu corretamente pela própria regra. Esse é o travamento que a equipe viu, e nenhum log do servidor o registra, porque o servidor não foi avisado de nada.
2. **Compare o crescimento com uma inicialização guardada.** A inicialização padrão que o manual guardou mostra o que o scheduler aloca logo após os pesos: um pool de KV que comporta 227,243 tokens, com 10.40 GB para K e 10.40 GB para V, alocado em poucos segundos, com 54.84 GB livres antes e 31.22 GB livres depois. O manual interpreta os 36.7 GiB como o tamanho de uma alocação de pool de KV. Ele também observa um relato de campo de 25 a 40 GB de alocações de curta duração fora da fração, vindas do autotuner e da captura de grafos, e diz abertamente que o log do guarda não separa o pool delas. Logo o crescimento é a alocação de inicialização de um servidor em memória unificada, e sua divisão exata não está provada.
3. **Leia as outras duas pausas com o mesmo cuidado.** Elas reportam 9.4 GiB e 28.1 GiB de crescimento, e em cada vez o guarda reportou normal dentro de segundos. Os logs de servidor dessas três inicializações não foram guardados, então ninguém pode dizer qual alocação cada pausa pegou. A tabela do manual de seis inicializações guardadas mostra por que um único número enganaria de qualquer modo: os mesmos pesos mediram entre 54.78 e 57.92 GB, e os pools variaram de 216,775 a 258,017 tokens, porque o cache de arquivos do kernel mudou durante cada carregamento. O que o log do guarda prova é um processo que cresce dezenas de GiB em segundos e depois para de crescer. Um vazamento manteria o guarda ocupado após a linha do pool, e nenhuma entrada mostra isso.
4. **Leia as rajadas do driver como contagem, não como veredito.** A linha do kernel é `NV_ERR_NO_MEMORY` do alocador do driver. As rajadas têm data de 2026-10-16, o dia dos primeiros testes e inicializações de sweep, com 3 a 13 linhas por minuto. O manual não guardou logs de servidor daquele dia, então não pode associar uma rajada a uma inicialização e se recusa a fazê-lo. O que ele pode afirmar é que todo servidor nas capturas posteriores ficou saudável e concluiu seus benchmarks. Para ligar uma rajada a uma inicialização seriam necessários o log do servidor com timestamps e o log de memória livre da máquina no mesmo minuto.
5. **Transforme a leitura em procedimento.** A posição do manual para um GB10 compartilhado tem quatro passos: iniciar o SGLang em um contêiner com limite de memória, iniciar abaixo da fração de 0.7 que o kit usou, registrar a memória livre da máquina uma vez por segundo durante a inicialização e só aumentar a fração depois de ver o pico. Acrescente mais dois da mesma página: passar `--mem-fraction-static` de propósito e avisar os outros usuários da máquina antes de iniciar. Quanto ao guarda, o manual combinou com o dono de desligá-lo durante o tempo de suas execuções. Sobre o alerta, a posição é uma frase: não alerte apenas pela linha do driver, alerte quando um servidor não ficar saudável.

## Resolution

Até onde a evidência mostra, o servidor não vazou memória e o driver não estava defeituoso. Um guarda que vigia a máquina inteira pausou o scheduler enquanto ele alocava seu pool, três vezes, e o retomou em segundos todas as vezes. As rajadas do driver caíram no mesmo dia, e as capturas não trazem nenhum vínculo entre qualquer rajada e uma inicialização com falha ou um usuário que tenha visto erro.

A equipe manteve o modelo no GB10 e mudou a forma de iniciá-lo: uma fração explícita, um contêiner com teto de memória, um log de memória livre durante a inicialização e um acordo com o dono sobre o guarda enquanto o servidor roda. O acionamento pela linha do kernel foi substituído por um alerta de saúde na linha de ready do servidor e em seu endpoint de health, que na inicialização guardada retornou 503 antes da linha de ready e 200 depois dela. A medição que sustenta a mudança é o conjunto de inicializações posteriores, que chegaram às suas linhas de pool e rodaram seus benchmarks sem pausa e sem acionamento.

Duas coisas ficam em aberto, e o relato diz isso. Nenhuma captura liga uma rajada do driver a uma inicialização, e o relato de campo de alocações fora da fração é anterior a esta versão e não foi medido aqui.

## Wrong turns

- "O servidor vaza memória até o driver falhar." O guarda registrou normal dentro de segundos de cada pausa, e nenhuma entrada mostra crescimento após o pool estar no lugar. Um pool de dezenas de GB alocado em segundos é o design, não um vazamento.
- "Troque o driver." As rajadas não carregam nenhuma falha visível ao usuário nas capturas, e todo servidor posterior ficou saudável. Uma linha no log do kernel não é um incidente até que um usuário ou um probe veja um.
- "Aumente a fração, assim o pool é alocado de uma vez e o guarda para de reclamar." A fração define o tamanho do pool. Um pool maior cresce mais rápido e deixa menos para os outros usuários. Reduza-a, limite o contêiner e observe o pico.
- "Associe cada rajada a uma inicialização pelos timestamps." Sem os logs de servidor daquele dia a associação é um chute, e o manual recusou fazê-la. Guarde os logs que permitem correlacionar antes de correlacionar.
- "Mova para uma placa dedicada menor." Isso troca uma máquina compartilhada por um pool menor e abre mão do resultado de que o GB10 atendeu todas as execuções posteriores. Corrija o procedimento de início primeiro, depois decida.

## Generalize

Em memória unificada, um pool de KV é memória que a máquina inteira cede em poucos segundos, e todo guarda, daemon e usuário naquela máquina vê essa memória ir embora. Trate o início de um servidor como um evento que você anuncia, limita e registra, não como algo que acontece dentro de um único processo. Quando um alerta dispara, pergunte o que ele mediu e quem foi prejudicado. Guarde os logs que permitem conectar um evento a uma causa e, quando faltarem, registre por escrito que o vínculo não está provado em vez de afirmá-lo.

## Taught in

A página de memória do SGLang 101 registra as pausas e as rajadas do driver em [um pool que outros programas veem](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#a-pool-that-other-programs-see) e traz o procedimento de início em [memória fora da fração](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#memory-outside-the-fraction), e [o índice de incidentes](../../../manuals/sglang-101/sections/r-3-incident-index.md#our-capture) lista ambos com seu status.
