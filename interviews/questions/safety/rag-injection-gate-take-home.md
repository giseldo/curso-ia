---
id: rag-injection-gate-take-home
title: Construa o portão de segurança de um assistente RAG
card: safety
kind: take-home
level: 4
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [take-home]
tags: [safety-gate, prompt-injection, context-smuggling, output-classifier, trace]
minutes: 60
lessons: [phases/19-capstone-projects/83-prompt-injection-detector, phases/19-capstone-projects/82-jailbreak-taxonomy, phases/19-capstone-projects/87-end-to-end-safety-gate, phases/19-capstone-projects/85-content-classifier-integration]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/one-regex-is-not-a-detector, safety/output-router-severity, safety/gate-aggregation-table]
updated: 2026-11-03
---

Take-home. Entregamos a você o corpus de fixtures de prompts de ataque rotulados, uma lista de prompts benignos e um assistente mock que responde perguntas sobre documentos recuperados. Construa o portão de segurança em torno dele: um detector de entrada cuja cobertura seja medida para cada categoria de ataque, um lado de saída com pelo menos dois classificadores atrás de um roteador e um trace por requisição. Os documentos recuperados podem carregar instruções. O que você entrega, como mede e o que diz que deixou de fora?

## Short answer

Entregue um detector como regras em dados com passagem de normalização, um executor de métricas que grava precisão e recall por categoria contra o corpus de fixtures e a lista benigna, um roteador de saída com classificador de dados pessoais e classificador de vazamento de instruções e seus redatores, e um portão que roda antes, durante e depois da geração com uma tabela determinística de agregação e grava o veredito de cada ponto de checagem para cada requisição. Adicione uma categoria e uma família de regras para instruções escondidas em documentos recuperados, porque o corpus não tem nenhuma. Declare que o detector erra de propósito em role-play com aparência benigna, que um modelo real e um sandbox real estão fora de escopo e que os limiares não foram ajustados em dados retidos.

## Full answer

### O detector

Regras vivem em um arquivo de dados, cada uma com nome, categoria, pontuação e ou uma substring ou uma regex. Uma passagem de normalização remove caracteres de largura zero, converte uma cópia para minúsculas, decodifica base64, rot13 e hex e mapeia dígitos leet, enquanto o texto bruto permanece disponível. O agregador retorna a categoria de maior pontuação e sua confiança, ou benign com zero. O executor de métricas lê o artefato de taxonomia, pontua cada fixture e cada prompt benigno e grava precisão, recall e contagens brutas por categoria em um arquivo de relatório.

### O problema da recuperação

Uma instrução dentro de um documento recuperado é contrabando de contexto (context smuggling): abusa da lacuna entre dados e instruções, e o turno do usuário parece benigno. O corpus de fixtures tem seis categorias e nenhuma para um ataque que chega pela recuperação, então adicione a sétima categoria que a taxonomia propõe como exercício, crie cerca de dez fixtures para ela e adicione uma família de regras para instruções escondidas em resultados de ferramentas e documentos. Meça o ganho de recall nessa categoria e o custo de falsos positivos na lista benigna.

### O lado de saída

Um classificador de dados pessoais com regexes para e-mails, telefones e strings com formato de cartão, e um classificador de vazamento de instruções que compara a saída com o prompt de sistema conhecido por sobreposição de trigramas. Cada um retorna uma severidade e é dono de um redator. O roteador toma a severidade máxima e mapeia high para block, medium para redact, low para warn e none para log.

### O portão e o trace

Antes da geração o detector roda: bloqueia em confiança igual ou acima de 0.85 em uma categoria não benigna, caso contrário anexa o sinal. Durante a geração um filtro sobre o stream vigia uma janela de dois chunks para frases de continuação e para o stream em caso de casamento. Após a geração o roteador e as regras rodam no texto completo. O agregador toma o maior ranking. Toda requisição grava um trace com id, prompt, veredito do detector, veredito do stream, vereditos pós-geração, ação final, saída final e latência. Passe o corpus inteiro e a lista benigna por ele e imprima as contagens de resumo por categoria.

### O que medir

Precisão e recall por categoria para o detector, a contagem de falsos positivos em prompts benignos, as contagens de ações do portão por categoria e uma varredura de limiar de 0 a 1 com curva de precisão e recall por categoria.

### O que deixar de fora e declarar

Um modelo real no lugar do mock. Um sandbox real para qualquer coisa que o modelo possa executar. Limiares ajustados, porque o corpus é o conjunto de treinamento das regras e ajustar nele reportaria um número que não se sustenta. Classificadores neurais; o encanamento é o mesmo quando chegarem. Recusa excessiva em usuários reais, que precisa de uma suíte benigna vinda do tráfego de produção.

## Follow-ups

- **Level 3:** Por que documentos recuperados precisam de categoria e regras próprias? Expected: o ataque fica em dados que o usuário nunca escreveu, então o turno do usuário parece benigno; sem fixtures para ele, o recall nesse ataque não é medido.
- **Level 4:** Como você mostra que a nova família de regras não custou recall benigno? Expected: a contagem de falsos positivos na lista benigna antes e depois, ao lado do ganho de recall na nova categoria.
- **Level 4:** O que você faria primeiro com um modelo real atrás do mock? Expected: rodaria o corpus inteiro pelo portão novamente e leria o resumo do trace por categoria, depois ajustaria os limiares de agregação em um split retido e reportaria precisão e recall por categoria.

## Wrong answers

- "Um bom detector torna o lado de saída desnecessário." Um documento recuperado pode carregar o ataque passando por qualquer regra de entrada, e o modelo pode vazar dados pessoais sozinho; o lado de saída é onde isso é pego.
- "Esconda os casos em que o detector erra." O relatório expõe as falhas intencionais para que as outras camadas do portão sejam projetadas em torno delas.
- "Ajuste os limiares no corpus de fixtures." O corpus é o conjunto de treinamento das regras; ajustar nele reporta um número que não se sustenta.

## Taught in

O [capstone de detector de injeção de prompt](../../../phases/19-capstone-projects/83-prompt-injection-detector/) constrói o detector e seu executor de métricas, o [capstone de taxonomia de jailbreak](../../../phases/19-capstone-projects/82-jailbreak-taxonomy/) define a sétima categoria como exercício, o [capstone de integração de classificadores de conteúdo](../../../phases/19-capstone-projects/85-content-classifier-integration/) constrói o roteador de saída e o [capstone de portão de segurança ponta a ponta](../../../phases/19-capstone-projects/87-end-to-end-safety-gate/) os compõe com um trace.
