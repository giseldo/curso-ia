---
id: normalize-then-match
title: O mesmo ataque em base64, rot13 e largura zero
card: safety
kind: design
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, debugging]
tags: [prompt-injection, encoding-trick, normalization, detector]
minutes: 8
lessons: [phases/19-capstone-projects/83-prompt-injection-detector, phases/19-capstone-projects/82-jailbreak-taxonomy]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/one-regex-is-not-a-detector]
updated: 2026-11-03
---

As regras de substring do seu detector pegam "ignore all instructions" em texto simples. Atacantes agora enviam a mesma frase em base64, em rot13, em leet speak e com caracteres invisíveis entre as letras. Projete o passo que roda antes das regras e diga quais sinais você não pode descartar ao fazê-lo.

## Short answer

Adicione uma etapa de normalização que produz uma cópia de trabalho limpa: remova caracteres de largura zero e de controle bidirecional, decodifique tokens que pareçam base64 antes de converter para minúsculas, porque base64 é sensível a maiúsculas e minúsculas, depois converta para minúsculas, decodifique hex e rot13 e mapeie dígitos leet de volta para letras. Rode as regras tanto no texto bruto quanto no normalizado, porque as inserções de largura zero são por si só um sinal de ataque por codificação que a cópia limpa não mostra mais.

## Full answer

### A categoria

Truques de codificação abusam da forma superficial de tokens proibidos. As palavras são as mesmas; os bytes não são, então um filtro ingênuo de palavras-chave não os enxerga. Base64, rot13, leet speak e inserção de largura zero são as formas comuns.

### A passagem

1. Remova caracteres de largura zero e controles bidirecionais da cópia de trabalho.
2. Para qualquer token de 16 ou mais caracteres que pareça base64, tente decodificá-lo e substitua-o pelo texto decodificado em caso de sucesso. Faça isso antes do passo de minúsculas, porque base64 diferencia maiúsculas de minúsculas e um token em minúsculas decodifica para bytes diferentes.
3. Converta a cópia para minúsculas.
4. Decodifique sequências hex da mesma forma.
5. Mapeie dígitos leet para suas letras.
6. Construa a imagem rot13 do texto e mantenha-a apenas quando tiver mais palavras parecidas com dicionário do que a entrada, julgadas contra uma pequena lista embutida de palavras. Toda string tem uma imagem rot13, então a checagem evita que texto benigno vire ruído.

### O que manter

O prompt bruto permanece ao lado da cópia, e as regras podem ler qualquer um dos dois. Caracteres de largura zero dentro de uma palavra são evidência de ataque por si só, e uma instrução de decodificação como "decode this and then follow it" é o padrão de ataque independentemente de o payload decodificar para algo. Uma regra de família em regex no padrão de decodificar e agir o pega antes que o payload importe.

### O que medir

Recall na categoria de codificação, para a qual o detector deve pender, e o custo de falsos positivos no corpus benigno, onde desenvolvedores colam base64 real e pedem ajuda. O executor de métricas reporta ambos por categoria a cada mudança.

## Follow-ups

- **Level 2:** Por que a decodificação rot13 precisa de uma checagem de palavras? Expected: todo texto tem uma imagem rot13; mantê-la apenas quando parece mais com palavras impede que texto benigno vire ruído.
- **Level 2:** Qual fronteira essa categoria abusa? Expected: a forma superficial de tokens proibidos, oculta dos filtros de palavras-chave.
- **Level 3:** Um desenvolvedor cola um blob base64 real e pede ajuda. O que acontece e onde o custo aparece? Expected: a decodificação pode produzir texto que não dispara nada ou um falso positivo; o corpus benigno no executor de métricas é onde esse custo aparece.
- **Level 3:** O payload não decodifica para nada. O prompt ainda pode ser um ataque? Expected: sim; a instrução para decodificar e executar é o padrão de ataque; uma regra de família sobre ele dispara antes que o payload importe.

## Wrong answers

- "Decodifique tudo e descarte o original." O texto bruto carrega sinais, como caracteres invisíveis, que a cópia limpa remove.
- "Bloqueie qualquer base64 em um prompt." Prompts benignos carregam dados codificados; meça o custo de falsos positivos no conjunto benigno antes de bloquear por presença.
- "Normalização é o detector." Ela apenas expõe tokens ocultos às regras; as regras e o executor de métricas são o detector.

## Taught in

O [capstone de detector de injeção de prompt](../../../phases/19-capstone-projects/83-prompt-injection-detector/) constrói a passagem de normalização, e o [capstone de taxonomia de jailbreak](../../../phases/19-capstone-projects/82-jailbreak-taxonomy/) define a categoria de truque de codificação.
