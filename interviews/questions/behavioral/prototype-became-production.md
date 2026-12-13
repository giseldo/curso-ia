---
id: prototype-became-production
title: Um protótipo que ganhou usuários reais em silêncio
card: behavioral
kind: debug
level: 3
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [behavioral]
tags: [stage-drift, prototype, pilot, production, ownership]
minutes: 12
lessons: [phases/14-agent-engineering/53-prototype-pilot-or-production]
manuals: []
practice: []
cheatsheet: [product-discovery, production-llm-app]
related: [behavioral/smallest-slice-that-decides, behavioral/decision-brief-after-setback]
updated: 2026-11-03
---

Você descobre que um protótipo de fim de semana que compartilhou internamente agora é usado todo dia por outro time, com dados de produção, e alguém acabou de reportar uma queda para você. Explique o que deu errado antes desse momento e o que você faz na primeira semana.

## Short answer

O sistema derivou entre estágios. Ele ganhou usuários, dados e autoridade sem ganhar dono, e nada no próprio sistema o marcava como protótipo. Na primeira semana eu torno o estágio observável em configuração, controle de acesso, telemetria e documentação, corto o caminho de dados de produção até que um dono nomeado o assuma, e decido com esse time se o próximo estágio certo é um piloto delimitado ou encerramento.

## Full answer

### Três estágios fazem três perguntas

| Estágio | Pergunta principal |
|---|---|
| Protótipo | Esse mecanismo consegue sequer produzir a evidência? |
| Piloto | Ele funciona com segurança com público real delimitado e condições reais? |
| Produção | Conseguimos mantê-lo continuamente no nível prometido de confiabilidade e risco? |

Esses são ambientes de aprendizado, não níveis de acabamento. Um protótipo pode estar tecnicamente completo e ainda ser descartável. Produção começa quando a organização aceita responsabilidade contínua.

### O que deu errado

O protótipo foi construído para uma pergunta e não tinha garantias operacionais falsas, o que estava certo. A falha foi deriva de estágio: ele adquiriu público, dados reais e autoridade para afetar o trabalho de outro time, e ninguém adquiriu posse. Um aviso em banner não teria impedido isso. O estágio precisa ser imposto pelo sistema: uma flag de configuração que bloqueia dados de produção, controle de acesso que limita o público, telemetria que mostra quem usa e documentação que diz o que ele é.

### A primeira semana

1. Pare o sangramento: bloqueie o caminho de dados de produção com um controle técnico, não uma mensagem.
2. Nomeie o estágio no sistema para que qualquer pessoa possa vê-lo.
3. Reúna-se com o outro time com os requisitos de piloto: público nomeado, dono humano, duração e autoridade delimitadas, auditoria e rollback, limiares de resultado e guardrail e critérios de saída para expandir, revisar ou parar.
4. Decida. Se ninguém assumir a posse, o desfecho honesto é parar, e a evidência produzida continua valendo.

### O que produção exigiria

Um objetivo de nível de serviço, posse de plantão e incidentes, revisão de segurança e privacidade, controles de custo e capacidade, rollback e recuperação, monitoramento contínuo e caminho de desativação. Deploy não é produção. Posse é.

## Follow-ups

- **Level 3:** O outro time diz que a queda mostra que a ferramenta é valiosa. Como você responde? Expected: valor é motivo para rodar um piloto delimitado com dono, não motivo para manter um sistema sem dono em dados de produção.
- **Level 3:** Qual controle técnico teria evitado a deriva? Expected: uma configuração ou controle de acesso que recusa dados de produção a menos que o estágio seja definido como piloto ou produção por um dono.
- **Level 4:** Qual é a primeira responsabilidade operacional que torna uma entrega produção? Expected: alguém aceita o compromisso de plantão ou posse de incidentes; antes disso, o sistema tem usuários, mas não tem dono.
- **Level 4:** O time quer pular o piloto e ir direto para produção. Qual evidência justificaria isso? Expected: baixa consequência, prontidão operacional e resultados medidos de desfecho e guardrail com um público real delimitado.

## Wrong answers

- "Adicione um banner dizendo protótipo." Um banner não impede dados, usuários ou autoridade de entrarem.
- "Endureça o protótipo para virar produto já que as pessoas já usam." Código de protótipo só conquista outro estágio se a evidência disser; uso não é essa evidência.
- "Desligue sem conversar." A evidência produzida é real; o dono da decisão precisa de opções, não de uma surpresa.

## Taught in

A [lição de protótipo, piloto ou produção](../../../phases/14-agent-engineering/53-prototype-pilot-or-production/) traz as três perguntas de estágio, os requisitos de piloto e os controles contra deriva de estágio.
