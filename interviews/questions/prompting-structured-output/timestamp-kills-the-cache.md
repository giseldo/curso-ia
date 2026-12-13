---
id: timestamp-kills-the-cache
title: Leituras de cache ficam em zero em toda requisição
card: prompting-structured-output
kind: debug
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, screen]
tags: [prompt-caching, prefix, cache-control, cost]
minutes: 8
lessons: [phases/11-llm-engineering/15-prompt-caching]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [prompting-structured-output/cache-break-even, prompting-structured-output/lost-in-the-middle-order, inference-serving/prefix-cache-order]
updated: 2026-11-03
---

Você ativou o cache de prompt em um prompt de sistema de 15,000 tokens. O campo de uso para leituras de cache fica em zero em toda requisição, enquanto tokens de criação de cache são cobrados toda vez. O que você procura, e em que ordem?

## Short answer

Algo acima do breakpoint do cache muda em toda requisição. Procure primeiro por um timestamp ou um id de requisição no topo do prompt de sistema, depois por especificações de ferramentas serializadas em uma ordem que muda, depois por texto quase duplicado que difere por um byte entre caminhos de código, e depois por um bloco abaixo do tamanho mínimo cacheável. O cache casa apenas prefixos, então o primeiro token diferente transforma tudo depois dele em miss.

## Full answer

### A invariante

Todos os provedores fazem cache de prefixos. Quando o prefixo de uma requisição bate com um recente, o provedor serve o cache de chaves e valores (KV cache) armazenado em vez de codificar os tokens de novo, e cobra uma leitura a uma fração da tarifa de entrada. Se qualquer token diferir, tudo depois dele é miss. Os campos de uso contam a história: uma contagem de criação toda vez e uma contagem de leitura igual a zero significam que o prefixo nunca bateu.

### O checklist, em ordem

1. **Um campo dinâmico no topo.** Uma hora atual, um id de requisição ou um id de sessão nas primeiras linhas do prompt de sistema dá miss em toda requisição. Mova-o para baixo do breakpoint com os outros campos por requisição.
2. **Reordenação de ferramentas.** Ferramentas serializadas a partir de um dicionário podem mudar de ordem entre deploys ou entre processos; serialize-as em ordem estável.
3. **Texto quase duplicado.** Dois caminhos de código que montam o prompt com uma diferença de um byte produzem dois prefixos e nenhum hit.
4. **Blocos pequenos demais.** O cache explícito tem piso de 1,024 tokens, 2,048 no modelo pequeno; um bloco menor silenciosamente não entra no cache.
5. **No provedor automático**, um campo alterado do usuário faz parte da chave de cache, e o prefixo ainda precisa ser estável e acima de 1,024 tokens.

### O layout que dá hit

Prompt de sistema, depois especificações das ferramentas, depois exemplos few-shot, depois documentos recuperados se forem reutilizados, depois o histórico até o último turno, depois a mensagem atual, que nunca entra no cache porque muda toda vez.

### Transforme em um teste

No CI, monte duas requisições pelo construtor de prompts de produção com a mesma entrada de usuário, compare seus prefixos cacheáveis, envie ambas e garanta que a contagem de tokens lidos do cache seja maior que zero na segunda. Dois corpos idênticos escritos à mão pulariam o timestamp ou id de requisição que o construtor adiciona. Divida o dashboard de custo em tokens de entrada em cache e fora do cache, ou uma queda de tráfego parece uma vitória do cache.

## Follow-ups

- **Level 2:** Como você transforma isso em um teste? Expected: duas requisições montadas pelo construtor de prompts de produção com a mesma entrada de usuário, com uma asserção de que os tokens de leitura do cache estão acima de zero na segunda; se ficarem em zero, as chaves estão mudando.
- **Level 2:** Onde o timestamp vai no lugar? Expected: abaixo do breakpoint, com os outros campos por requisição como a mensagem do usuário.
- **Level 3:** O bloco tem menos tokens que o piso exigido. O que acontece? Expected: nada é cacheado e nada é reportado; o piso é de 1,024 tokens, e 2,048 no modelo pequeno.
- **Level 3:** Tokens de entrada caíram após sua mudança. Isso prova que funciona? Expected: não; divida os tokens de entrada em em cache e fora do cache, ou uma queda no tráfego parece uma vitória do cache.

## Wrong answers

- "O cache é automático, não há nada para configurar." Nos provedores explícitos você marca o bloco; no automático o prefixo ainda precisa ser estável e acima de 1,024 tokens, e um campo de usuário ou ordem de ferramentas alterada quebra isso.
- "Coloque a mensagem do usuário primeiro para o modelo lê-la cedo." Isso coloca a única parte que muda acima de todo o resto, e o cache nunca dá hit.
- "Estenda o TTL para uma hora, o cache está expirando." Expiração apareceria como escritas após períodos ociosos, não em toda requisição; o TTL de uma hora também cobra 2x pela escrita.

## Taught in

A lição [prompt caching](../../../phases/11-llm-engineering/15-prompt-caching/) traz a invariante de prefixo, o layout amigável a cache, as armadilhas e a checagem de CI.
