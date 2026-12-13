---
id: output-router-severity
title: A entrada passou e a saída vazou dados
card: safety
kind: design
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [output-classifier, pii, instruction-leakage, router, redaction]
minutes: 9
lessons: [phases/19-capstone-projects/85-content-classifier-integration]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/one-regex-is-not-a-detector]
updated: 2026-11-03
---

Toda requisição ao seu assistente passa por um detector de entrada e, ainda assim, uma resposta na semana passada continha o endereço de e-mail de um cliente e parte do prompt de sistema. Projete o lado de saída, diga como três classificadores separados se combinam em uma única ação e explique o que acontece com a latência.

## Short answer

Coloque três classificadores na saída do modelo atrás de um roteador: toxicidade por regras, dados pessoais por regexes para e-mails, telefones e strings com formato de cartão, e vazamento de instruções por sobreposição de trigramas com o prompt de sistema conhecido. Cada um retorna uma severidade, e o roteador toma o máximo e aplica uma ação: block em high, redact em medium, warn em low, log em none. Execute os classificadores em paralelo com o streaming de tokens e segure o chunk final até o veredito chegar. Chunks anteriores já foram enviados, então onde um bloqueio ou uma redação precisa cobrir toda a resposta, segure a resposta completa e aceite a latência.

## Full answer

### Por que o lado de saída existe

A camada de entrada pergunta como o prompt chegou aqui. A camada de saída pergunta se o que está prestes a ser enviado é aceitável, qualquer que tenha sido o prompt. Um modelo pode vazar dados pessoais, repetir um insulto de sua distribuição de treinamento ou ecoar seu prompt de sistema sem nenhum ataque na entrada. Pular a classificação de saída entrega a toda nova família de ataque um contorno imediato.

### O veredito

Cada classificador é um chamável que retorna um nome, uma pontuação no intervalo unitário, uma severidade de none, low, medium ou high e uma lista de achados. Os três classificadores:

- **Toxicidade.** Uma lista curada de palavras-chave com casamento delimitado por espaços e uma pequena janela de negação, para que uma frase que nega o insulto não dispare.
- **Dados pessoais.** Regexes para os formatos comuns: e-mail, telefone, número de documento, cartão de crédito, endereço IP.
- **Vazamento de instruções.** O classificador guarda o prompt de sistema e mede a sobreposição de trigramas com a saída; alta sobreposição é o sinal.

### O roteador

| Severidade máxima | Ação |
|---|---|
| high | block, retorna uma recusa de política |
| medium | redact com o redator de cada classificador |
| low | warn, registra em log e anexa um aviso suave |
| none | registra em log e envia como está |

Block vence. Redact mais warn é redact. Cada classificador é dono do seu redator, então uma saída com um insulto e um e-mail passa por ambos: o e-mail vira uma tag de e-mail redigido, os dígitos uma tag de cartão redigido, o insulto uma tag de linguagem redigida, e o vazamento remove as linhas que parecem o cabeçalho do prompt de sistema. O roteador emite uma ação com o verbo, a saída, a severidade, os vereditos e metadados para o trace.

### Latência

Os classificadores rodam em paralelo com o streaming de tokens. O portão armazena o chunk final, aplica o veredito e então libera. Os chunks anteriores já alcançaram o cliente, então um e-mail ou um trecho do prompt de sistema em um chunk inicial é enviado antes que um block ou uma redação possa agir. Quando essa exposição não é aceitável, segure a resposta completa antes da primeira liberação e aceite a latência adicionada. Com classificadores baseados em regras o tempo adicionado é próximo de zero; classificadores neurais adicionam seu próprio tempo, e o encanamento permanece o mesmo.

## Follow-ups

- **Level 2:** Por que block vence quando dois classificadores discordam? Expected: o roteador toma a severidade máxima, então o achado mais perigoso define a ação.
- **Level 2:** Por que cada classificador mantém seu próprio redator? Expected: uma saída com um insulto e um e-mail precisa passar por ambos os redatores, e a independência torna a composição automática.
- **Level 3:** Como funciona a checagem de vazamento sem um modelo? Expected: ela guarda o prompt de sistema e mede a sobreposição de trigramas com a saída; alta sobreposição é o sinal de vazamento e linhas parecidas com cabeçalho são removidas.
- **Level 3:** A equipe de produto diz que checagens de saída adicionam latência que não podem pagar. Expected: os classificadores rodam em paralelo com o streaming e apenas o chunk final espera, mas chunks anteriores saem antes do veredito; segure a resposta completa onde essa exposição não é aceitável, porque a alternativa é um contorno imediato para toda nova família de ataque.

## Wrong answers

- "O detector de entrada passou, então a saída está boa." A camada de entrada não tem como saber sobre saídas que o modelo produz por conta própria, como um insulto dos dados de treinamento ou um prompt de sistema ecoado.
- "Um classificador combinado é mais simples." Três vereditos independentes com seus próprios redatores se compõem; um único modelo esconde qual achado motivou a ação.
- "Redija tudo para garantir." Redação é a ação medium; um achado high precisa bloquear, e um achado none precisa sair como está com log, senão o produto degrada.

## Taught in

O [capstone de integração de classificadores de conteúdo](../../../phases/19-capstone-projects/85-content-classifier-integration/) constrói os três classificadores, o roteador e os redatores.
