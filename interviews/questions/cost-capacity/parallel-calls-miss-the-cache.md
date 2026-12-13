---
id: parallel-calls-miss-the-cache
title: Dez chamadas paralelas, dez gravações e zero leituras
card: cost-capacity
kind: debug
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [debugging, ml-breadth]
tags: [prompt-caching, agents, fan-out, cost]
minutes: 8
lessons: [phases/17-infrastructure-and-production/14-prompt-semantic-caching, phases/11-llm-engineering/15-prompt-caching]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/cache-break-even, cost-capacity/two-cache-layers]
updated: 2026-11-03
---

Um agente dispara dez chamadas de ferramentas em paralelo para cada pergunta de usuário. Todas as dez compartilham o mesmo system prompt longo, e o prompt caching está ligado. A fatura está várias vezes acima do que o cache deveria permitir, e os campos de uso mostram gravações de cache em quase todas as chamadas e quase nenhuma leitura. O que está acontecendo?

## Short answer

Todas as dez requisições chegam ao provedor antes que a primeira tenha terminado de gravar o prefixo no cache. Cada uma enxerga um miss, cada uma paga o adicional de gravação e nenhuma delas lê. A correção é sequencial primeiro: envie uma requisição sozinha, deixe a gravação no cache concluir e só então dispare as outras nove em paralelo. Isso adiciona cerca de uma latência de gravação à primeira chamada de ferramenta e elimina a inflação.

## Full answer

### O mecanismo

Gravações no cache acontecem por requisição. A lição coloca a primeira gravação em cerca de 300 ms após o provedor ver o prompt. Requisições que chegam dentro dessa janela não encontram nada para ler, então cada uma delas grava. São dez escritas e nenhuma leitura, em toda pergunta de usuário que encontra o prefixo frio. Uma pergunta que chega enquanto uma gravação anterior ainda está dentro da vida útil do cache a lê, então a armadilha aparece quando as perguntas chegam mais espaçadas do que essa vida útil. A lição relata uma fatura de 5 a 10 vezes o custo esperado com cache só por causa desse padrão.

### Leia os campos de uso

Cada resposta informa os tokens gravados no cache e os tokens lidos dele. Neste incidente, a contagem gravada é alta em toda requisição e a contagem lida fica perto de zero. Essa é a assinatura. Uma requisição sequencial posterior com o mesmo prefixo lê normalmente, o que separa esse caso de um prefixo que nunca casa.

### A correção

Envie a primeira requisição sozinha e espere retornar. A gravação dela já terá concluído até lá. Dispare as nove restantes em paralelo, e cada uma delas lê. O custo é cerca de 300 ms na primeira chamada de ferramenta. O exercício da lição pede a mesma correção sem adicionar latência ponta a ponta: aqueça o prefixo com uma chamada no início da sessão, antes do primeiro fan-out, para que a primeira chamada de ferramenta já leia.

### Descarte a outra causa

Um prefixo que carrega texto dinâmico parece igual nos campos de uso: gravações em toda requisição, nenhuma leitura nunca. O exemplo da lição tem a hora até o minuto, um id de usuário e uma ordem embaralhada de exemplos dentro do system prompt. Um relato de campo subiu a taxa de acerto de 7 para 74 por cento ao mover esse texto para baixo da fronteira do cache. Verifique o template do prompt antes de culpar o fan-out.

## Follow-ups

- **Level 2:** Como diferenciar a armadilha de fan-out de texto dinâmico no prefixo? Expected: ambos mostram gravações e nenhuma leitura. Após a armadilha de fan-out, uma requisição sequencial posterior com o mesmo prefixo lê. Com texto dinâmico, nada nunca lê.
- **Level 3:** Como resolver o fan-out sem aumentar a espera do usuário? Expected: aqueça o prefixo com uma chamada quando a sessão começar, para que o primeiro fan-out já leia.
- **Level 3:** Um prefix cache auto-hospedado tem a mesma armadilha? Expected: a lição diz que os caches auto-hospedados seguem o mesmo padrão de prefixo no seu próprio compute, então meça os tokens em cache em um fan-out antes de assumir que são compartilhados.

## Wrong answers

- "O caching está ligado, então o provedor deveria deduplicar." Gravações são por requisição, e o cache só pode ser lido depois que a primeira gravação concluiu.
- "Encurtar o system prompt." Isso reduz um pouco cada fatura e mantém dez escritas sem nenhuma leitura no lugar.
- "Desligar o caching, ele custa mais." Ele custa mais apenas pelo padrão de chegada. Sequencial primeiro transforma dez gravações em uma gravação e nove leituras.

## Taught in

A [lição de economia de caching](../../../phases/17-infrastructure-and-production/14-prompt-semantic-caching/) nomeia o antipadrão de paralelização e sua correção, e a [lição de prompt caching](../../../phases/11-llm-engineering/15-prompt-caching/) mostra os campos de uso a observar.
