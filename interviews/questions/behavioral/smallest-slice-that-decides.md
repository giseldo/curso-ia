---
id: smallest-slice-that-decides
title: Defina a primeira fatia para que ela mude a decisão
card: behavioral
kind: design
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, agentic-ai-engineer]
rounds: [behavioral]
tags: [mvp, slicing, stop-rule, product-judgment]
minutes: 10
lessons: [phases/14-agent-engineering/50-choose-the-smallest-testable-slice]
manuals: []
practice: []
cheatsheet: [product-discovery]
related: [behavioral/riskiest-assumption-first, behavioral/prototype-became-production]
updated: 2026-11-03
---

Seu time concorda em lançar uma versão mínima viável de um novo assistente. Três propostas estão na mesa: uma interface polida sobre dados sintéticos, um pipeline de dados funcional sem interface e um replay somente leitura sobre dez incidentes reais. Qual delas você defende, e como justifica a escolha?

## Short answer

Eu defendo o replay sobre incidentes reais. Ser pequeno só é útil quando a fatia prova algo que importa, então primeiro escrevo o conjunto de provas exigido a partir das premissas abertas de maior risco e rejeito qualquer candidato que não o cubra. A página polida sobre dados falsos e o pipeline sem usuários removem exatamente a incerteza que o time precisa testar.

## Full answer

### Vertical significa evidência ponta a ponta

Uma fatia útil atravessa o fluxo mínimo real necessário para observar um resultado. Ela pode ser estreita em usuários, dados, duração e capacidade. Não pode ser estreita cortando fora a incerteza sob teste. O replay em dez incidentes reais testa identificação de serviço e confiança do operador ao mesmo tempo. Uma página polida sobre dados falsos pode testar compreensão, mas não exequibilidade de dados. Um remediador automático em produção testaria tudo de uma vez com consequência inaceitável.

### Prova exigida vem antes da pontuação

Pego as premissas abertas de maior risco e as transformo em um conjunto de provas. Um candidato só é elegível se cobrir esse conjunto. Entre candidatos elegíveis comparo valor de resultado, incerteza reduzida, esforço, consequência e reversibilidade. O gate de elegibilidade importa mais que a aritmética. Um candidato mais barato que prova uma premissa exigida segue inelegível mesmo com pontuação alta.

### Mínimos falsos que nomeio na sala

- O mínimo só de interface remove a incerteza de dados e operação.
- O mínimo só de infraestrutura prova possibilidade sem valor para o usuário.
- O mínimo só de caminho feliz omite a exceção que cria a maior parte do risco.
- O mínimo de demo produz um artefato persuasivo, mas nenhuma medição repetível.
- O mínimo de plataforma constrói maquinário reutilizável antes de um fluxo tê-lo conquistado.

### A regra de parada

Antes de qualquer pessoa construir, escrevo o que acontece se a fatia falhar: abandonar o resultado, mudar o usuário-alvo, testar outro mecanismo, coletar evidência melhor ou estreitar mais a autoridade. Se todo resultado possível leva a "continuar construindo", a fatia não é um experimento.

## Follow-ups

- **Level 2:** O replay falha. Cite dois próximos passos válidos. Expected: mudar o usuário-alvo ou situação, ou testar outro mecanismo; ambos foram escritos na regra de parada antes da construção.
- **Level 2:** Por que um replay vence um piloto em produção aqui? Expected: ele produz evidência reversível sobre confiança e identificação sem expor usuários reais a um sistema que ninguém mediu.
- **Level 3:** Um componente reutilizável aceleraria todas as três propostas. Quando ele é construído? Expected: depois que a fatia produziu evidência decisiva; construir maquinário de plataforma primeiro é o mínimo de plataforma.
- **Level 3:** Como evitar que o replay vire uma demo? Expected: uma medição repetível com limiar decidido de antemão, não uma apresentação persuasiva.

## Wrong answers

- "A menor entrega é a que tem menos funcionalidades." Pequenez é medida pela evidência ganha, não pela contagem de funcionalidades.
- "Construa a interface primeiro para os stakeholders verem progresso." Um artefato persuasivo sem medição é o mínimo de demo.
- "Se a fatia falhar, a gente itera." Sem uma regra de parada escrita, todo resultado leva a mais construção e nada foi testado.

## Taught in

A [lição de menor fatia testável](../../../phases/14-agent-engineering/50-choose-the-smallest-testable-slice/) traz o gate de prova exigida, os mínimos falsos e a regra de parada.
