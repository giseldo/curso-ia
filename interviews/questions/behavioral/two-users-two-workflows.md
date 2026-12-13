---
id: two-users-two-workflows
title: Dois usuários descrevem dois fluxos diferentes
card: behavioral
kind: tradeoff
level: 2
roles: [forward-deployed-ai-engineer, applied-ai-engineer, ai-developer-relations-engineer]
rounds: [behavioral, customer]
tags: [workflow-discovery, variants, requirements]
minutes: 8
lessons: [phases/14-agent-engineering/48-discover-the-real-workflow]
manuals: []
practice: []
cheatsheet: [product-discovery]
related: [behavioral/evidence-ladder-for-workflows]
updated: 2026-11-03
---

Dois analistas seniores do mesmo time mostram como fazem a triagem de uma transação sinalizada. Os passos deles diferem na ordem, nas ferramentas que abrem e a quem perguntam antes de agir. Seu prazo permite um único fluxo na primeira versão. O que você faz com a discordância?

## Short answer

Eu mantenho ambas as variantes separadas até saber por que diferem. A diferença pode vir de papéis diferentes, níveis diferentes de risco, um processo legado ao lado de um atual, diferença de experiência ou uma discordância real de política, e cada um desses leva a um produto diferente. Um fluxo médio pode não descrever ninguém, então a primeira versão mira uma variante de propósito e nomeia a outra como lacuna conhecida.

## Full answer

### Por que não tirar a média

Duas pessoas podem executar fluxos diferentes por bons motivos. Juntar os passos delas em um único caminho produz uma sequência que nenhuma das duas segue. O assistente então falha na primeira passagem de bastão ou exceção, que é onde esses recursos mais falham.

### O que a diferença pode significar

| Causa | O que diz para a construção |
|---|---|
| Papéis diferentes | Dois tipos de usuário, talvez dois enquadramentos de resultado |
| Níveis diferentes de risco | A ramificação é um recurso, não ruído |
| Processo legado e atual | Uma variante pode estar saindo de linha; confirme com o dono |
| Diferença de experiência | O caminho especialista pode ser o alvo e o outro a lacuna de treino |
| Discordância de política | Uma decisão humana é necessária antes de construir |

### Como eu resolvo

1. Registro ambas as variantes como passos ordenados com evidência e o degrau dessa evidência.
2. Encontro onde o ramo começa e qual fronteira de autoridade cada variante cruza.
3. Pergunto ao dono do processo qual causa se aplica; se for discordância de política, essa decisão vai para um humano e a construção espera por ela.
4. Escolho uma variante para a primeira fatia por risco e frequência, e escrevo a outra como não objetivo com o motivo.

### Onde a exceção se esconde

Muitas vezes o passo "extra" de um analista é o caminho de exceção que o outro analista parou de notar. Peço um caso real em que o caminho normal falhou antes de chamar um passo de opcional.

## Follow-ups

- **Level 2:** Um analista pergunta a um supervisor antes de agir e o outro não. O que é esse passo? Expected: uma fronteira de autoridade; a construção precisa respeitá-la, e as duas variantes podem diferir em nível de risco ou papel.
- **Level 2:** Você só pode lançar um caminho. Como você escolhe? Expected: pelo risco e pela frequência de cada variante, com a outra registrada como lacuna nomeada, não tirando a média.
- **Level 3:** O dono diz que os dois estão certos. O que você registra? Expected: que a política permite ambos, com a evidência, para que o assistente não force um único sobre todo mundo.
- **Level 3:** Como evitar que a segunda variante desapareça do plano? Expected: escreva-a como não objetivo com seu motivo e um ponto de revisão, para que fique visível como decisão em vez de omissão.

## Wrong answers

- "Junte os dois em um processo padrão único." O fluxo médio pode não descrever ninguém e quebra na passagem de bastão.
- "Siga a pessoa mais sênior." Senioridade não é evidência; a causa da diferença decide.
- "Trate os passos extras como opcionais e pule-os." O passo extra muitas vezes é o caminho de exceção que carrega a maior parte do risco.

## Taught in

A [lição de descoberta de fluxo](../../../phases/14-agent-engineering/48-discover-the-real-workflow/) explica por que discordâncias não devem ser diluídas na média e lista as causas por trás das variantes.
