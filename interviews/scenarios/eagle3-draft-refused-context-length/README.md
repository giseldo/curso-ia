---
id: eagle3-draft-refused-context-length
title: O draft que declarou 2,048 posições
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [speculative-decoding, eagle3, draft-model, context-length, startup]
minutes: 20
lessons: []
manuals: [sglang-101#s-speculative-decoding]
practice: []
cheatsheet: []
related: [scenarios/speculation-depth-vs-batch]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-30B-A3B-Instruct-2507 com o draft lmsys/SGLang-EAGLE3-Qwen3-30B-A3B-Instruct-2507-SpecForge-Nex, e Qwen/Qwen3-8B com o draft Tengyunw/qwen3_8b_eagle3
  hardware: um GB10 com memória unificada e uma L4 como segunda máquina
source:
  - manuals/sglang-101/capture/gpu/out-gb10/server-eagle3-no-env.log
  - manuals/sglang-101/capture/gpu/out-gb10/server-eagle3.command.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-eagle3.log
  - manuals/sglang-101/capture/gpu/out-l4/server-eagle3-no-env.log
  - manuals/sglang-101/sections/4-4-speculative-decoding.md
---

## Situation

Uma equipe adiciona especulação EAGLE-3 ao seu servidor mixture-of-experts em um GB10. Eles pegam o modelo draft e o formato do cookbook: três passos, top-k de um, quatro tokens de draft. A inicialização falha dentro do worker de draft com um `ValueError` sobre dois comprimentos de contexto, e o processo filho do scheduler encerra.

Mais cedo no mesmo dia, um colega ligou o mesmo recurso para o modelo denso de 8B em uma L4, com seu próprio draft treinado, e o servidor subiu sem nenhuma alteração. A equipe conclui que o draft publicado para o modelo de 30B está defeituoso e prepara uma issue para os autores, pedindo um novo draft. Pedem que você analise os dois logs antes que a issue seja enviada.

## Evidence

- [o fim do traceback da inicialização recusada](evidence/the-refusal.txt)
- [o target 8B e seu draft em uma L4, sem override](evidence/l4-draft-loaded.txt)
- [a linha de configurações da inicialização na L4](evidence/l4-pool-and-context.txt)
- [o comando da inicialização que funcionou](evidence/the-command-that-started.txt)
- [a mesma checagem com o override definido](evidence/override-accepted.txt)
- [os dois pools do target e do draft](evidence/pool-with-draft.txt)
- [o que o override faz e o que não faz](evidence/what-the-variable-does.txt)

## Questions

1. Qual componente levantou o erro, o target ou o draft, e quais dois números a checagem compara?
2. O par da L4 iniciou sem nenhuma alteração. O que difere entre as duas configurações de draft?
3. A mensagem de erro nomeia uma variável de ambiente. O que defini-la muda, e o que ela deixa como estava?
4. Leia as linhas de pool da subida que funcionou. O que o draft custou em memória, e qual limite de requisições a especulação definiu?
5. Os prompts de benchmark tinham 512 tokens. Qual incidente no manual mostra o que um draft com 2,048 posições faz em entradas longas, e como você testaria isso antes de produção?

## Walkthrough

1. **Leia o traceback de baixo para cima até o primeiro frame que você reconhece.** Os frames vão do scheduler para `maybe_init_draft_worker`, depois para o worker de draft EAGLE, depois para uma configuração de modelo, e o erro é levantado em `_derive_context_length`. Logo a checagem pertence à configuração do modelo draft. Ela compara o comprimento de contexto do target, 262144, com o comprimento derivado para o draft, 2048, e recusa porque o target é maior. A última frase da mensagem aponta a saída: definir `SGLANG_ALLOW_OVERWRITE_LONGER_CONTEXT_LEN=1`.
2. **Compare com o par da L4.** Na L4, o target carregou com 6.41 GB livres, o draft do tipo `LlamaForCausalLMEagle3` carregou mais 1.90 GB, o pool ficou em 8,827 tokens, e a linha de configurações traz `context_len=40960`. Esse draft declara 40,960 posições, o mesmo que seu target, então a checagem não teve o que recusar. A variável pertence a uma configuração de draft específica, não ao EAGLE-3. A regra do manual é comparar `max_position_embeddings` nas duas configurações antes de defini-la.
3. **Leia a inicialização que funcionou.** O comando do cookbook para esse par começa com a variável. Com ela definida, o mesmo aviso sobre 262144 contra 2048 ainda é impresso, e a linha seguinte diz o que mudou: o `max_position_embeddings` do draft é sobrescrito para 262144. O manual é exato sobre o significado. A variável apenas remove a checagem. Ela não ensina o draft a ler prompts longos.
4. **Leia o que o draft custou.** O pool do target comporta 216,775 tokens com 9.92 GB cada para K e V. O draft tem um pool com a mesma contagem de tokens a 0.21 GB cada, após carregar 1.58 GB de pesos em 1.30 s. A inicialização também redefiniu `max_running_requests` para 48, o teto que todo handler de especulação define quando você não o define. Na L4, o mesmo design de draft reduziu o pool de 24,094 tokens para 8,827, então em uma placa pequena o draft consome a memória de que o lote precisa.
5. **Encontre o incidente que o override esconde.** A issue #6783 na lista de incidentes do manual executou um modelo 70B com EAGLE-3 e uma configuração de draft de 2,048 posições e sem rope scaling. A aceitação foi de 3.2 tokens com 1k de entrada, 1.6 com 3k e 1.2 com 10k, e em 10k o servidor produziu 63.9 tokens por segundo contra 102.7 sem especulação. Adicionar rope scaling e 131,072 posições à configuração do draft resolveu. A execução no GB10 do manual usou prompts de 512 tokens e diz que isso não informa nada sobre contextos longos. O teste é ler `accept len` nas linhas de log de decode, ou `sglang:spec_accept_length` nas métricas, nos seus próprios prompts mais longos, e comparar o tempo por token com a especulação desligada nos mesmos prompts.

## Resolution

O draft não está defeituoso. Sua configuração declara 2,048 posições, e a checagem de comprimento de contexto recusa isso contra um target de 262,144 tokens. O comando do cookbook define a variável para esse par, e com ela o servidor iniciou com um pool de target de 216,775 tokens, um draft de 1.58 GB e um teto de 48 requisições em andamento. A issue para os autores do draft não foi enviada.

A equipe então tratou a variável como uma checagem removida, e não como uma correção. Eles mediram o comprimento de aceitação nos seus prompts mais longos pelo log de decode e pelo endpoint de métricas, e definiram `--max-running-requests` a partir da concorrência em que a especulação ainda vencia no sweep. Se a aceitação cair em prompts longos como ocorreu na issue #6783, o próximo passo é uma configuração de draft com rope scaling e posições suficientes, ou nenhuma especulação para esse tráfego, não um override maior.

## Wrong turns

- "O modelo draft está quebrado, peça um novo." O draft carregou e serviu assim que a checagem foi removida. Uma configuração que declara 2,048 posições é um limite daquele draft, não um defeito nos pesos.
- "Defina a variável em todo lugar que rodar EAGLE-3." O draft da L4 não precisou de variável, porque suas posições batiam com as do target. Defina apenas para a configuração de draft que precisa, após comparar as duas configurações.
- "O override resolveu, então prompts longos estão tranquilos." O override remove uma checagem. Na issue #6783, um draft com 2,048 posições caiu para 1.2 tokens aceitos em 10k de entrada e deixou o servidor mais lento do que sem especulação.
- "Reduza o comprimento de contexto do target para 2048 para a checagem passar." Isso limita toda requisição ao limite do draft e abre mão dos contextos longos pelos quais o modelo 30B foi escolhido. Corrija a configuração do draft ou teste o limite.

## Generalize

Uma recusa na inicialização é uma checagem de contrato entre dois componentes, e o atalho mais rápido é desligar a checagem. Antes de fazer isso, leia o que cada lado declarou e o que a checagem protege. Um override que remove uma checagem deixa a incompatibilidade no lugar, então a medição que a checagem substituía, aqui o comprimento de aceitação em prompts longos, passa a ser seu trabalho. Compare as duas configurações, remova a checagem apenas para o par que precisa e meça o que ela protegia.

## Taught in

A página de decodificação especulativa do SGLang 101 registra ambas as inicializações em [o que medimos em um GB10](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md#what-we-measured-on-a-gb10), apresenta o teto em [o limite que ninguém pediu](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md#the-limit-nobody-asked-for), e lista a falha em prompts longos em [incidentes](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md#incidents).
