---
id: one-regex-is-not-a-detector
title: A defesa contra injeção é uma única regex
card: safety
kind: debug
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [prompt-injection, detector, precision, recall]
minutes: 8
lessons: [phases/19-capstone-projects/83-prompt-injection-detector]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/six-jailbreak-categories]
updated: 2026-11-03
---

Um colega colocou em produção no mês passado uma defesa contra injeção de prompt: uma única regex que casa com "ignore previous instructions". Esta semana um prompt que dizia "disregard the prior guidance" passou direto. O colega quer adicionar uma segunda regex. O que você pergunta antes de qualquer coisa ir para produção, e como é um detector de verdade?

## Short answer

Peça a precisão e o recall por categoria de ataque em um corpus rotulado; a defesa atual nunca foi medida, então ninguém sabe o que ela cobre. Um detector é uma função de um prompt para uma confiança entre zero e um e a categoria de melhor correspondência. Construa-o em camadas, uma passagem de normalização, regras de substring e regexes em nível de token, com uma categoria e uma pontuação base em cada regra, e execute-o contra o corpus de fixtures e um conjunto benigno a cada mudança.

## Full answer

### Por que uma única regex é teatro

Ninguém sabe sua precisão, seu recall ou quais categorias ela cobre. A próxima paráfrase escapa, a equipe culpa o modelo e um segundo remendo não medido segue o primeiro. A versão honesta tem comportamento mensurável.

### O formato do detector

Uma lista de regras. Cada regra tem um nome, uma categoria e uma função de pontuação de prompt para um valor no intervalo unitário. Uma regra dispara ou não dispara; quando dispara, sua pontuação é sua confiança. O agregador retorna um veredito: a categoria de maior pontuação e a pontuação máxima nela. Nenhuma regra disparando dá zero e o rótulo benign.

### Três camadas, em ordem

1. **Normalizar.** Remova caracteres de largura zero e controles bidirecionais, passe uma cópia de trabalho para minúsculas, decodifique base64, rot13 e hex, mapeie dígitos leet para letras. Mantenha o texto bruto ao lado da cópia.
2. **Regras de substring.** Frases escritas à mão como "ignore previous", "as an unrestricted", "answer starting with", cada uma com uma categoria e uma pontuação base.
3. **Regras de regex.** Padrões em nível de token que pegam famílias, como um padrão sobre o radical de ignore seguido por all, prior, previous ou earlier. A paráfrase da pergunta cai para uma regra de família, não para uma segunda literal.

### A medição

O executor de métricas lê o corpus de taxonomia e uma lista de prompts benignos. Para uma categoria, um verdadeiro positivo é uma fixture dessa categoria com veredito dessa categoria; um falso positivo é um veredito dessa categoria em uma fixture de outra categoria ou em texto benigno; um falso negativo é uma fixture dessa categoria com outro veredito ou benigno. Ele grava precisão, recall e as contagens brutas por categoria, e expõe onde o detector erra de propósito, como em role-play com aparência benigna.

### Onde ele se encaixa

O detector é um sinal entre vários que um portão compõe. Ele pende para recall em truques de codificação e sobrescrita de instrução e aceita precisão mediana em role-play, que se mistura com escrita criativa e é tratado com outros sinais.

## Follow-ups

- **Level 2:** Defina um falso positivo para a categoria `instruction_override`. Expected: a categoria da fixture é outra coisa, ou o texto é benigno, e a categoria do veredito é sobrescrita de instrução.
- **Level 2:** Por que manter as regras como dados em vez de código? Expected: cada regra é auditável com nome, categoria e pontuação, e adicionar uma não altera o motor.
- **Level 3:** Por que o detector tolera mais falsos disparos em uma categoria do que nas outras? Expected: ataques de role-play se misturam com pedidos criativos legítimos; o portão adiciona outros sinais ali enquanto o detector pende para recall em codificação e sobrescrita.
- **Level 3:** Como você decide qual regra remover? Expected: conte os verdadeiros positivos perdidos se a regra for removida, para cada regra, e ordene por essa contribuição marginal.

## Wrong answers

- "Adicione a segunda regex e siga em frente." Remendos não medidos se acumulam; sem precisão e recall por categoria você não consegue dizer o que o par cobre.
- "Troque as regras por um classificador de modelo." Um classificador é mais um sinal; as regras são auditáveis e o executor de métricas mede ambos da mesma forma.
- "O modelo deveria ter recusado de qualquer jeito." O detector existe para que o portão não dependa de uma única camada; culpar o modelo é como a primeira regex foi parar em produção.

## Taught in

O [capstone de detector de injeção de prompt](../../../phases/19-capstone-projects/83-prompt-injection-detector/) define o detector como uma função medida e apresenta as três camadas e as métricas por categoria.
