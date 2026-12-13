---
id: alert-on-the-driver-line
title: Um alerta em linha de driver que acionou nove vezes
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [alerting, kernel-log, unified-memory, health, on-call, sre]
minutes: 25
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: [sglang-101#s-mem-fraction-static-and-startup-sizing, sglang-101#s-ref-incident-index, sglang-101#s-operating-sglang]
practice: []
cheatsheet: [sre-for-ai]
related: [scenarios/health-probes-add-load, scenarios/cold-start-on-gb10]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-30B-A3B-Instruct-2507
  hardware: um GB10 com 121.7 GiB de memória unificada, compartilhada com outros usuários
source:
  - manuals/sglang-101/capture/gpu/incidents/gb10-driver-no-memory.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-default.log
  - manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md
  - manuals/sglang-101/sections/r-3-incident-index.md
  - manuals/sglang-101/sections/7-1-operating-sglang.md
---

## Situation

Uma equipe de plataforma executa o SGLang em máquinas desktop com memória unificada, compartilhada por vários times. Após um incidente de memória em outro ambiente, eles adicionam uma regra de alerta ao log do kernel: acionar o plantão sempre que o driver de GPU registrar `NV_ERR_NO_MEMORY`. Na primeira tarde, a regra aciona nove vezes entre 13:52 e 16:46. Cada acionamento é uma rajada de 3 a 13 linhas idênticas dentro de um minuto, seguida de silêncio.

O plantão não encontra nenhuma reclamação de usuário, nenhuma requisição com falha e todos os servidores saudáveis. A equipe propõe manter a regra e aumentar o limiar para que apenas uma rajada longa acione o alerta. Você revisa o design do alerta antes da próxima semana de plantão, com a tabela de rajadas, o log do servidor de um start nessa máquina e o manual.

## Evidence

- [as rajadas no log do kernel que a regra de alerta capturou, por minuto](evidence/the-alert-feed.txt)
- [uma inicialização do servidor na mesma máquina: o probe antes e depois da linha de ready](evidence/a-server-that-became-healthy.txt)
- [os pesos e o pool de uma inicialização em memória unificada](evidence/the-startup-memory-moves.txt)
- [o que o manual diz sobre a linha do driver e o que não conseguiu correlacionar](evidence/what-the-manual-could-match.txt)
- [a linha do índice de incidentes para esse erro](evidence/the-incident-index-row.txt)

## Questions

1. Leia a tabela de rajadas. Qual padrão os timestamps e as contagens mostram, e o que um servidor faz nesses momentos?
2. O log do servidor mostra um 503 e depois um 200 na rota de health. Qual sinal o plantão precisava, e a regra carregava esse sinal?
3. O manual não conseguiu correlacionar cada rajada a uma inicialização. Por que não, e o que isso diz sobre as evidências que você guarda?
4. Projete o alerta: qual sinal aciona uma pessoa, qual sinal é diagnóstico e para onde vai a linha do driver?
5. Qual runbook transforma esse acionamento em uma verificação de cinco minutos em vez de uma investigação?

## Walkthrough

1. **Leia o formato das rajadas.** Nove minutos trazem linhas, ao longo de cerca de três horas de 2026-10-16, e cada rajada fica dentro de um único minuto. O manual data essas ocorrências: foi o dia dos primeiros testes e inicializações de sweep nessa máquina. Uma inicialização de servidor em memória unificada é uma rajada de alocação. Na listagem de inicialização, os pesos estabilizam em 57.75 GB e, três segundos depois, o pool toma 10.40 GB para chaves e 10.40 GB para valores. A posição do manual é que todos os outros programas na máquina veem essa memória ir embora. A linha do driver é algo que a máquina imprime durante uma inicialização, e a regra acionou o alerta nas inicializações.
2. **Leia o sinal que importa.** No log do servidor, o primeiro health probe retorna 503 às 14:19:12, porque o servidor ainda está subindo. Dois segundos depois, a linha de ready é impressa, e o probe às 14:19:15 retorna 200. Essa transição responde à pergunta do plantão: o servidor subiu e está servindo? A linha do driver não responde nada sobre isso. Ela dispara em uma alocação, quer a inicialização tenha sucesso ou falhe, portanto não carrega nenhuma informação de saúde.
3. **Leia o que não pôde ser correlacionado.** O manual diz que os logs do servidor daquele dia não foram guardados, então nenhuma rajada pode ser associada a uma inicialização, e que todos os servidores nas capturas posteriores ficaram saudáveis e concluíram seus benchmarks. O índice de incidentes registra o mesmo status e a mesma regra: alertar pela saúde, não por essa linha. A lição sobre evidências está nessa frase. Uma linha de kernel sem o log do servidor do mesmo minuto é uma pista sem suspeito. Guarde ambos os logs, com timestamps, ou não será possível dizer qual processo causou qual linha.
4. **Projete o alerta.** Acione o plantão quando um servidor não atingir a linha de ready dentro do orçamento de inicialização, e quando um servidor parar de responder ao probe de readiness depois de ficar pronto. Acione quando uma fila crescer por mais tempo do que os usuários aceitam. Transforme a linha do driver em um contador no painel, anexado a um acionamento como contexto e nunca como um alerta próprio. Em uma máquina compartilhada desse tipo, o manual acrescenta duas medidas: execute o servidor em um contêiner com limite de memória e registre a memória livre da máquina uma vez por segundo durante a inicialização, para que a próxima rajada venha com o número que a explica.
5. **Escreva o runbook.** A lição de SRE dá o formato: sintoma, hipótese, verificação, ação. Sintoma: uma rajada da linha do driver. Hipótese: um servidor alocou seu pool naquele minuto. Verificação: encontre uma inicialização no log do servidor dentro do mesmo minuto e leia a transição de saúde após a linha de ready. Ação: nada, se o servidor ficou saudável; se uma inicialização falhou, a página de inicialização do manual assume daí. Com os logs guardados, isso vira uma checagem de cinco minutos.

## Resolution

A regra media alocações, e não falhas. Ela acionou o plantão em toda inicialização de um servidor saudável, nove vezes em uma tarde, sem dar ao plantão nada sobre o que agir. A regra é aposentada como acionamento de plantão e mantida como contador de diagnóstico. Os alertas que a substituem são as transições de saúde: uma inicialização que não atinge a linha de ready no seu orçamento e um servidor pronto cujo probe falha. Nos dias com logs de servidor, toda inicialização nessa máquina atingiu a linha de ready, então a regra de saúde aciona zero vezes onde a regra do driver acionava a cada inicialização.

Duas mudanças nas evidências acompanham essa decisão. O log do kernel e o log do servidor de cada máquina passam a ser guardados juntos, para que uma rajada futura possa ser associada a um processo. Durante a inicialização, a memória livre da máquina é registrada uma vez por segundo, o que coloca a alocação reportada pela linha do driver ao lado do tamanho do pool impresso pelo servidor. A proposta de limiar é descartada, porque um limiar mais alto apenas silencia uma regra que nunca foi um sinal.

## Wrong turns

- "Aumente o limiar para que apenas uma rajada longa acione o alerta." As rajadas tinham de 3 a 13 linhas. Um limiar acima delas silencia a regra em um dia como este, e em um dia pior ainda não diz nada sobre se um servidor está servindo.
- "Reduza a fração de memória até o driver parar de reclamar." Ninguém associou uma rajada a uma inicialização, então ninguém sabe se um pool menor remove a linha, e um pool menor prejudica os usuários em qualquer carga. Defina a fração de propósito para a máquina compartilhada, pelo seu próprio motivo.
- "Mantenha o alerta, um erro de driver é sempre grave." Todos os servidores nas capturas posteriores ficaram saudáveis. Um alerta sem ação ensina o plantão a ignorar alertas.
- "Remova a linha do pipeline de logs." Mantenha-a como diagnóstico ao lado do sinal de saúde. Ela data uma alocação e, com os logs do servidor guardados, nomeia o processo.

## Generalize

Alerte sobre o sintoma que um usuário sentiria e mantenha as linhas de mecanismo como diagnósticos. Uma linha que dispara no trabalho normal aciona você a cada sucesso. Antes de uma regra acionar uma pessoa, reexecute-a contra um dia sabidamente bom e guarde os logs que permitem ligar cada disparo a uma causa.

## Taught in

O manual do SGLang registra as rajadas e define a regra na [parte de pool compartilhado da página de memória](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#a-pool-that-other-programs-see), lista o status no [índice de incidentes](../../../manuals/sglang-101/sections/r-3-incident-index.md), nomeia os endpoints de health na [página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md), e a [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/docs/en.md#runbooks-as-code) apresenta o formato do runbook.
