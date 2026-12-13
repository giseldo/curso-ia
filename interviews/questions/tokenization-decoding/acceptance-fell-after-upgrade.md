---
id: acceptance-fell-after-upgrade
title: Latência média melhorou e a cauda piorou
card: tokenization-decoding
kind: debug
level: 4
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, system-design]
tags: [speculative-decoding, acceptance-rate, draft-drift, tail-latency, monitoring]
minutes: 12
lessons: [phases/19-capstone-projects/14-speculative-decoding-server, phases/17-infrastructure-and-production/05-eagle3-speculative-decoding, phases/10-llms-from-scratch/15-speculative-decoding-eagle3]
manuals: []
practice: []
cheatsheet: [speculative-decoding]
related: [tokenization-decoding/choose-the-draft-for-a-new-model, tokenization-decoding/speedup-from-alpha]
updated: 2026-11-03
---

Duas mudanças entraram em produção na mesma semana: o modelo alvo avançou para a próxima versão e um novo cliente cujo tráfego é majoritariamente código foi roteado para o mesmo cluster. A decodificação especulativa estava ligada há meses. Desde então, a latência média entre tokens caiu 25 por cento, o P99 subiu 15 por cento e o throughput na concorrência habitual caiu. Diagnostique o problema.

## Short answer

Ambas as mudanças atacam a taxa de aceitação. A cabeça de draft foi treinada contra a versão anterior do alvo, então sua distribuição sofreu drift e mais drafts são rejeitados; o tráfego de código desloca a distribuição de entrada para longe dos dados gerais de chat em que a cabeça foi treinada, onde a aceitação cai para a faixa de 0.4 a 0.6. Um draft rejeitado custa uma verificação e uma nova geração, duas passadas que se serializam sob um batch cheio, o que é exatamente uma cauda que piora enquanto a média ainda melhora. Leia a aceitação por fatia de tráfego e por versão do alvo nas métricas especulativas do motor, retreine ou reverta para uma cabeça alinhada com o novo alvo, e condicione a especulação por classe de requisição.

## Full answer

### Por que média e cauda se movem em direções opostas

A maioria das requisições ainda aceita a maioria dos drafts, então sua latência entre tokens cai e a média melhora. As requisições que rejeitam cedo pagam os passos do draft, a verificação e uma segunda passada no alvo para a correção, e sob um batch cheio essas passadas formam fila umas atrás das outras. A cauda é onde vivem as requisições rejeitadas. Observe o P99, não o P50.

### Causa um: um draft uma versão atrasado

Um draft de estado oculto é treinado para prever o próximo token de um alvo específico a partir das features desse alvo. Uma nova versão do alvo altera as features e a distribuição, e a concordância do draft com ele cai. O primeiro exercício do capstone é medir essa degradação e construir o alerta para ela.

### Causa dois: um domínio que a cabeça nunca viu

Uma cabeça treinada em chat geral fica em 0.6 a 0.8 de aceitação lá e em 0.4 a 0.6 em tráfego de código, médico ou jurídico. Tokens de código são previsíveis para um draft treinado em código e mal previstos por um que não foi. Abaixo de uma aceitação de cerca de 0.55 em alta concorrência a especulação é negativa no saldo, então o novo cliente pode ter empurrado o cluster para baixo do piso.

### O diagnóstico

1. Extraia do motor os tokens de draft aceitos e propostos por requisição, divida o primeiro pelo segundo e separe por versão do alvo e por cliente ou classe de requisição. Um número único para todo o cluster esconde ambas as causas.
2. Compare a fatia de chat antes e depois da atualização: se caiu, o drift de versão é real.
3. Compare a fatia de código contra a fatia de chat na mesma versão: se estiver bem mais baixa, a mudança de domínio é real.
4. Confirme a história da cauda agrupando o P99 por aceitação; a cauda lenta deve ser a fatia de baixa aceitação.

### A correção

- Retreine a cabeça contra a nova versão do alvo, ou reverta o alvo até que a cabeça alinhada esteja pronta.
- Roteie o cliente de código para um pool de decodificação simples, ou treine uma cabeça específica para código; o job de treino é leve perto do fine-tuning do alvo.
- Condicione a especulação por classe de requisição na aceitação medida, com um fallback n-gram ou sem draft abaixo do piso.
- Alerte sobre a aceitação por fatia para que a próxima mudança de versão não possa ir ao ar sem o draft.

## Follow-ups

- **Level 3:** Por que a média pode melhorar enquanto o throughput cai? Expected: as requisições aceitas ficam mais rápidas, mas as rejeitadas consomem duas passadas no alvo cada, e em um batch cheio esse trabalho extra desloca outras requisições.
- **Level 4:** Projete o alerta em duas frases. Expected: calcule a aceitação por fatia e por versão do alvo em uma janela curta e compare com a linha de base registrada no lançamento; acione o alerta quando uma fatia cruzar o piso ou cair uma parcela fixa em relação à sua linha de base.
- **Level 4:** Qual é o fallback quando a aceitação cai apenas em uma fatia? Expected: mude essa fatia para um draft n-gram ou para decodificação simples enquanto a cabeça é retreinada, e mantenha a especulação onde ela ainda compensa.
- **Level 4:** Como isso muda o seu processo de release? Expected: uma atualização de alvo sobe junto com um draft treinado contra ela, e o benchmark que aprova a release reporta aceitação e P99 por fatia.

## Wrong answers

- "Aumente o comprimento do draft para recuperar throughput." Mais drafts com baixa aceitação são em sua maioria rejeitados e seu custo ainda é pago; a cauda piora.
- "Desligue a especulação em todo lugar." A fatia de chat ainda pode compensar; condicione por fatia e corrija a cabeça.
- "O novo alvo é apenas mais lento; especulação não tem nada a ver com isso." Um benchmark de decodificação simples do novo alvo resolve isso em minutos, e a média melhorando enquanto a cauda piora aponta para rejeições.

## Taught in

O [capstone de servidor de decodificação especulativa](../../../phases/19-capstone-projects/14-speculative-decoding-server/) define a medição de drift e os exercícios de fallback, a [lição de EAGLE-3 em produção](../../../phases/17-infrastructure-and-production/05-eagle3-speculative-decoding/) explica a cauda e o piso de aceitação, e a [lição de EAGLE-3](../../../phases/10-llms-from-scratch/15-speculative-decoding-eagle3/) explica por que o draft está ligado a uma versão do alvo.
