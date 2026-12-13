---
id: low-hit-rate-with-a-stable-template
title: Tokens em cache zerados com um template estável
card: inference-serving
kind: debug
level: 2
roles: [inference-engineer, applied-ai-engineer, agentic-ai-engineer]
rounds: [debugging, screen]
tags: [prefix-cache, radix-cache, request-id, hit-rate, routing]
minutes: 8
lessons: [phases/17-infrastructure-and-production/06-sglang-radixattention]
manuals: [sglang-101#s-prefix-friendly-prompts]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Uma equipe roda sessões longas de agente no SGLang com cache hierárquico ligado. Os dashboards mostram `#cached-token: 0` em requisições que reenviam um histórico longo. Eles já ajustaram as camadas de cache e a política de escrita, e a taxa de acerto mal se move. O template de prompt parece estável para eles. Onde você olha primeiro e o que espera encontrar?

## Short answer

Olhe para os primeiros tokens da requisição como o servidor os vê, não para o template. Um relay ou um chat template frequentemente adiciona algo que muda a cada requisição perto do início, como um ID de requisição, um hash de sessão ou a data, e a árvore faz correspondência a partir do primeiro token e para na primeira diferença. No incidente do manual um hash aleatório no system prompt custou 27.6 pontos de taxa de acerto, e removê-lo elevou a taxa de acerto do motor de 66.8 para 94.4 por cento.

## Full answer

### Reproduza com um identificador em três lugares

O kit de captura do manual envia um system prompt de 2,999 tokens e uma pergunta curta, cinco vezes em cada uma de três formas, com `--enable-cache-report` ligado para que cada resposta informe seus tokens em cache:

| Forma | Tokens em cache | Tokens do prompt | TTFT mediano |
|---|---|---|---|
| system prompt estável | 2,998 | 2,999 | 45.1 ms |
| ID aleatório no início | 5 | 3,034 | 1,255.3 ms |
| o mesmo ID no final | 2,985 | 3,028 | 88.2 ms |

O ID no início deixou o primeiro token 28 vezes mais lento. O ID no final custou 43 ms. Os tokens são quase os mesmos nas três formas; apenas a ordem difere. O ID no início bateu com os 5 tokens anteriores aos dígitos hexadecimais aleatórios e nada depois deles.

### Por que nada após uma mudança pode casar

Os valores de atenção de todo token posterior dependem de todo token anterior. Um cache que reutilizasse os tokens posteriores devolveria respostas erradas. Portanto a árvore é exata, e uma mudança no system prompt invalida tudo atrás dela, enquanto uma mudança na mensagem mais recente invalida apenas essa mensagem.

### O incidente por trás da pergunta

O relator encontrou três causas empilhadas:

1. O relay colocava um hash aleatório por sessão e uma mensagem de sistema rotativa em toda requisição. Removê-los elevou a taxa de acerto do motor de 66.8 para 94.4 por cento.
2. O cliente escrevia seu snapshot da lista de tarefas no final do system prompt. Toda atualização de tarefa alterava o system prompt e invalidava mais de 100,000 tokens de histórico atrás dele.
3. O carregamento de volta (load-back) do cache hierárquico, quando não encontrava espaço, despejava os prefixos de outras sessões. O relator contou 250,000 chamadas de despejo contra 376 carregamentos concluídos.

A primeira correção foi uma edição de prompt. Nenhuma flag de cache teria recuperado os 27.6 pontos que o hash custou. A lição conta a mesma história de outro ambiente, onde mover conteúdo dinâmico para fora do prefixo cacheável elevou a taxa de acerto de 7 para 74 por cento.

### A ordem das checagens

1. Faça o dump da sequência exata de tokens de duas requisições consecutivas e compare desde o primeiro token. Inclua o que o relay e o chat template adicionam.
2. Leia `cached_tokens` no bloco `usage` com `--enable-cache-report`, ou em `meta_info` da rota nativa `/generate`.
3. Leia `#new-token` e `#cached-token` nas linhas `Prefill batch`.
4. Leia `sglang:cache_hit_rate` em `/metrics`.
5. Com vários servidores, verifique o roteamento. Uma requisição que cai em um servidor sem seu prefixo dá miss qualquer que seja o prompt. Um relato subiu de 64.7 para 92.1 por cento roteando cada conversa para o mesmo servidor.

Duas configurações do servidor parecem problemas de prompt. Uma requisição por log-probabilidades do prompt a partir da posição k só consegue reutilizar os primeiros k tokens. Adaptadores LoRA diferentes nunca compartilham nós da árvore, porque o adaptador faz parte da chave da árvore.

## Follow-ups

- **Level 2:** O mesmo ID aleatório vai para depois do texto fixo. Quanto custa agora? Expected: cerca de 45 tokens de prefill em vez de cerca de 3,027; no experimento isso foi 43 ms a mais que o prompt estável em vez de 28 vezes mais tempo.
- **Level 3:** Após a correção do prompt, um servidor acerta bem e a frota ainda dá miss. O que vem a seguir? Expected: roteamento; uma requisição que cai em um servidor sem seu prefixo dá miss, e rotear cada conversa para o mesmo servidor elevou um relato de 64.7 para 92.1 por cento.
- **Level 4:** A camada em host ainda prejudica outras sessões após a correção do prompt. O que o incidente contou e o que isso significa? Expected: 250,000 chamadas de despejo contra 376 carregamentos concluídos; um carregamento que não encontra espaço despeja outras sessões do pool da GPU, então o tamanho do pool e a política de escrita precisam de atenção só depois que o prompt for corrigido.

## Wrong answers

- "Aumente a proporção do cache hierárquico até a taxa de acerto se recuperar." Nenhuma flag de cache recupera um miss que começa no token 5; a primeira correção foi uma edição de prompt, que valeu 27.6 pontos de taxa de acerto.
- "O template é estável, então o prompt é estável." O template não é o que o servidor vê; um relay, um gateway ou o chat template pode inserir um hash, uma data ou um snapshot, então compare as sequências de tokens de duas requisições consecutivas desde o início.
- "Um campo alterado no meio custa apenas os tokens daquele campo." Todo token após a mudança é um ramo diferente da árvore, porque os valores de atenção de tokens posteriores dependem de todo token anterior.

## Taught in

[Prompts amigáveis a prefixo](../../../manuals/sglang-101/sections/3-4-prefix-friendly-prompts.md) traz o experimento das três formas e o incidente, e [a lição de RadixAttention](../../../phases/17-infrastructure-and-production/06-sglang-radixattention/docs/en.md) enuncia a regra de ordenação.
