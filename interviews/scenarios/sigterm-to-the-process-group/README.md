---
id: sigterm-to-the-process-group
title: Um rolling update que derrubou todas as respostas
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [shutdown, sigterm, drain, rolling-update, kubernetes, grace-period]
minutes: 20
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: [sglang-101#s-operating-sglang]
practice: []
cheatsheet: [sre-for-ai, sglang-serving]
related: [scenarios/health-probes-add-load]
updated: 2026-12-05
system:
  version: SGLang 0.5.22 on its MLX path
  model: mlx-community/Qwen3-0.6B-4bit
  hardware: um laptop com memória unificada, que não captura CUDA graphs
source:
  - manuals/sglang-101/capture/out/server-default.log
  - manuals/sglang-101/capture/out/shutdown-exploratory.log
  - manuals/sglang-101/capture/out/shutdown-exploratory.txt
  - manuals/sglang-101/sections/7-1-operating-sglang.md
---

## Situation

Um time de plataforma implanta pods SGLang com rolling update. O contêiner inicia o servidor por meio de um pequeno script wrapper. Quando o orquestrador pede ao pod para parar, o wrapper encaminha o sinal recebido para todo o seu grupo de processos. Todo deploy produz uma rajada de requisições com falha. Os usuários que estavam no meio de uma resposta recebem um stream quebrado, e o log do pod de cada servidor parado reporta um crash, embora não houvesse nada errado com o modelo.

A pessoa de plantão lê o final de um log e encontra o crash nele. O time tem duas propostas: aumentar o período de carência de encerramento de 30 s para cinco minutos, e adicionar retry no gateway para os streams quebrados. Você revisa a evidência antes que qualquer mudança vá ao ar.

## Evidence

- [o final do log de um servidor parado, como o time leu](evidence/group-signal.txt)
- [o que o servidor faz ao receber SIGTERM no processo principal](evidence/how-the-drain-works.txt)
- [um SIGTERM apenas no processo principal, com uma requisição em execução](evidence/main-process-signal.txt)
- [a requisição conclui e o servidor encerra](evidence/drain-finishes.txt)
- [o que o cliente viu durante o dreno](evidence/what-the-client-saw.txt)
- [as duas saídas que pulam o dreno e a regra do período de carência](evidence/two-exits-skip-the-drain.txt)

## Questions

1. O log diz que um subprocesso caiu com código de saída -15. O que é esse código de saída, e quem o enviou?
2. Leia a descrição do dreno. Qual processo precisa receber o sinal, e o que acontece com o endpoint de health enquanto o dreno roda?
3. A segunda captura envia o sinal para um processo enquanto uma requisição roda. Rastreie a requisição do sinal até o código de saída.
4. Um período de carência maior foi proposto. O que decide o valor certo, e por que o teto de saída vem primeiro?
5. Nomeie as duas formas pelas quais um servidor pula o dreno, e a armadilha de variável de ambiente na versão capturada.

## Walkthrough

1. **Leia o código de saída.** Um código de saída negativo é um número de sinal, e 15 é SIGTERM. Na primeira listagem o pai registra que recebeu SIGTERM e começa a drenar, e no mesmo segundo seu filho scheduler morre pelo mesmo sinal. Dois processos não recebem um sinal no mesmo instante a menos que o remetente tenha endereçado o grupo. O wrapper fez isso. O scheduler morreu primeiro, o pai encontrou um filho morto, seguiu o caminho de crash, dormiu 5 segundos para diagnóstico e matou a árvore. Toda requisição em execução morreu com o scheduler. O crash no log é sintoma do wrapper, não uma falha no servidor.
2. **Leia quem controla o dreno.** O manual descreve o caminho. No SIGTERM o servidor HTTP define `gracefully_exit`, e `/health` passa a responder 503. Um watchdog no tokenizer manager verifica a flag a cada 5 s e registra as requisições restantes a cada 5 s até não restar nenhuma. Então envia `ShutdownReq` aos schedulers e dá a eles 15 s para sair antes de matá-los. O dreno mora no processo principal. Um scheduler que recebe o sinal diretamente nunca recebe a solicitação de shutdown, então o dreno não pode começar.
3. **Leia a parada limpa.** Na segunda captura, a sonda enviou SIGTERM apenas ao processo do servidor durante o atendimento de uma requisição de 3000 tokens. Os lotes de decode continuam após a linha do sinal, e um segundo depois o log diz que uma verificação de health chegou durante o shutdown e retornou 503. Esse 503 é o que o orquestrador precisa: pare de enviar tráfego para cá, o pod está saindo. Dez segundos depois a requisição retorna 200, o watchdog registra zero requisições restantes e o processo do servidor encerra.
4. **Leia o que o cliente viu.** Health 200 antes do sinal, 503 durante o dreno, a requisição concluída com todos os 3000 tokens e motivo de término `length` após 14.2 s, e código de saída 0. Nada foi perdido, e o servidor saiu cerca de treze segundos após o sinal.
5. **Leia as duas saídas que pulam o dreno.** Um servidor que já está `UnHealthy` sai imediatamente. O mesmo acontece com um servidor com a variável de força de shutdown definida, e o nome dela depende da versão. Na 0.5.22, a versão deste incidente, o watchdog lia apenas `SGL_FORCE_SHUTDOWN`, e definir apenas `SGLANG_FORCE_SHUTDOWN` não fazia nada. Na 1.0 o watchdog lê `SGLANG_FORCE_SHUTDOWN`, e um servidor com `SGL_FORCE_SHUTDOWN` definido para na inicialização com erro. A evidência cita o manual, que agora traz a regra da 1.0. A mesma evidência traz a regra para o tempo de tolerância: maior que uma requisição no teto de saída, e uma resposta de 32K tokens a 30 tokens por segundo precisa de mais de 18 minutos.

## Resolution

O wrapper era o incidente. Ele transformou um SIGTERM em um sinal para todo processo, o scheduler morreu antes de o pai conseguir drenar e o pai reportou um crash que não causou. A correção é tornar `sglang serve` o processo principal do contêiner, com `exec` no script ou como entrypoint, para que o sinal do orquestrador chegue apenas ao servidor. A captura é a prova: com o sinal enviado a um processo, a requisição de 3000 tokens terminou, `/health` retornou 503 durante o dreno e o código de saída foi 0.

Depois dimensionamos a parada. Limite `max_tokens` primeiro, e defina um tempo de tolerância acima de uma requisição nesse teto. Um período de carência de cinco minutos sem teto de saída ainda corta toda resposta que durar mais de cinco minutos. Para uma parada forçada em ambiente de teste no SGLang 1.0, defina `SGLANG_FORCE_SHUTDOWN=1`. No servidor 0.5.22 capturado apenas o nome antigo `SGL_FORCE_SHUTDOWN` funcionava, e a 1.0 recusa iniciar com ele. O retry no gateway fica de fora: um dreno conclui a resposta no pod que guarda o cache dela, e um retry recomeça a resposta do primeiro token em outro pod.

## Wrong turns

- "Aumente o período de carência para cinco minutos." O sinal atingiu o filho scheduler diretamente, então o dreno nunca começou. Nenhum período de carência ajuda um dreno que não inicia, e um período menor que uma resposta no teto de saída ainda corta respostas.
- "Faça retry dos streams quebrados no gateway." Um retry paga pelo prompt e pelos tokens gerados uma segunda vez em outro pod. O dreno conclui a resposta onde ela roda.
- "Defina uma variável de force-shutdown para parada rápida em staging." Uma parada forçada pula o dreno, o que é o incidente. O nome também depende da versão: 0.5.22 lê apenas SGL_FORCE_SHUTDOWN, e 1.0 lê apenas SGLANG_FORCE_SHUTDOWN e recusa iniciar com o nome antigo.
- "O scheduler caiu, então abra um bug contra a engine." Código de saída -15 é um sinal, não uma falha. O log diz quem morreu primeiro e quem enviou o sinal.

## Generalize

Uma parada graciosa é um protocolo entre um remetente e um receptor. Saiba qual processo mantém o dreno, garanta que apenas esse processo receba o sinal e dimensione o tempo dado a ele pelo trabalho mais longo permitido. Depois teste a parada com uma requisição em andamento e leia o código de saída, porque uma parada que funciona em um servidor ocioso não prova nada.

## Taught in

O manual do SGLang registra ambas as paradas e a armadilha de nome de variável na [parte de shutdown da página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md#graceful-shutdown-signal-the-main-process-only), e a [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/docs/en.md#runbooks-as-code) dá o formato de runbook que transforma essa leitura em uma verificação repetível.
