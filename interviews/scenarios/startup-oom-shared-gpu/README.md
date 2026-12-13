---
id: startup-oom-shared-gpu
title: Falta de memória na inicialização em GPU compartilhada
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, screen]
tags: [oom, startup, gpu-memory-utilization, max-model-len, shared-gpu, kv-pool]
minutes: 15
lessons: []
manuals: [vllm-101#s-fix-out-of-memory-at-startup, vllm-101#s-count-the-memory-before-you-pick-a-gpu, vllm-101#s-check-that-the-server-is-healthy, sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: [serving-engines-compared]
related: [inference-serving/kv-pool-users-fit]
updated: 2026-11-03
system:
  version: vLLM 0.31.0
  model: Qwen/Qwen3-8B
  hardware: a segunda L4 compartilhada de um nó com duas GPUs, com processos de outro time nela
source:
  - manuals/vllm-101/capture/gpu/out-l4/livecheck-2026-10-22.txt
  - manuals/vllm-101/capture/gpu/incidents/l4-gpu1-vllm-maxlen-oom.txt
  - manuals/vllm-101/sections/2-2-fix-out-of-memory-at-startup.md
---

## Situation

Uma pessoa de plantão implanta `Qwen/Qwen3-8B` com vLLM na segunda L4 de um nó. Outro time executa seus pods nessa GPU e retém parte da memória dela. O servidor para antes de imprimir a linha de tamanho do KV cache, e o log termina com um `ValueError` que nomeia um máximo de 40,960 tokens.

Um colega já viu o erro antes e define duas flags: `--gpu-memory-utilization 0.83`, para ficar abaixo da memória que o outro time usa, e `--max-model-len 2928`, que bate com o pool de 2,928 tokens desejado para um teste. O servidor falha novamente, com quase a mesma mensagem. A pessoa agora quer subir a fração de memória para 0.95 e tentar mais uma vez.

## Evidence

- [a primeira inicialização, com o comprimento máximo padrão do modelo](evidence/default-length-fails.txt)
- [a segunda inicialização, com o comprimento máximo definido igual ao tamanho do pool](evidence/tight-length-fails.txt)
- [uma inicialização na mesma GPU compartilhada que alcançou a linha do pool](evidence/a-start-that-works.txt)
- [as três falhas de inicialização e a flag para cada uma](evidence/three-cases.txt)

## Questions

1. O erro nomeia 40,960 tokens. De onde vem esse número, e por que uma requisição nesse comprimento decide se o servidor inicia?
2. A segunda tentativa definiu o comprimento máximo igual ao tamanho do pool e errou por 16 tokens. Explique a aritmética que a linha de erro mostra.
3. Em uma GPU compartilhada, o que a fração de memória descreve, e por que aumentá-la é a primeira jogada errada?
4. Qual linha de inicialização prova que uma correção funcionou, e com o que você a compara?
5. Coloque as três flags na ordem em que você as alteraria, e nomeie o texto do log que aponta para cada uma.

## Walkthrough

Leia o primeiro erro pelo final. O vLLM precisa conseguir atender pelo menos uma requisição no comprimento máximo de sequência do modelo. Para esse modelo esse comprimento é 40,960 tokens, tirado da config do modelo quando ninguém define `--max-model-len`. Uma requisição desse comprimento precisa de 5.62 GiB de KV cache, e após os pesos e o perfil de inicialização apenas 1.01 GiB estava livre nessa placa compartilhada. A mensagem até calcula a resposta: o comprimento máximo estimado do modelo é 7,360 tokens. O servidor não falhou porque a GPU é pequena demais para o modelo. Ele falhou porque o comprimento padrão é muito maior que qualquer requisição que o serviço enviará.

O segundo erro é a mesma verificação com uma margem diferente. A linha de configurações mostra `max_model_len` em 2,928, a fração em 0.83 e uma substituição de blocos de 183 blocos de 16 tokens, que dá 2,928 tokens. A verificação compara uma requisição do comprimento máximo com a memória de KV cache que o perfil deixou, e essa memória comporta apenas 2,912 tokens. Ambos os lados imprimem como 0.4 GiB, então a verificação falhou por um triz. Um comprimento igual ao pool desejado não ajuda quando o perfil deixa menos memória que esse pool.

A terceira listagem é como o sucesso se parece na mesma placa. Um modelo menor iniciou com fração de 0.5, carregou 1.12 GiB de pesos e imprimiu as duas linhas que importam: `Available KV cache memory: 9.02 GiB` e `GPU KV cache size: 84,480 tokens`, com a concorrência máxima para o comprimento padrão em 2.06 vezes. Essas duas linhas são a prova de que uma inicialização alcançou o pool. A última listagem mapeia os três erros para três flags. Um erro sobre o comprimento máximo de sequência aponta para `--max-model-len`. Um erro dizendo que a memória livre está abaixo da utilização desejada aponta para `--gpu-memory-utilization`, ou para o outro processo. Um CUDA out of memory durante o perfil ou a captura de grafos aponta para os limites de lote ou para o tamanho de captura de grafos.

## Resolution

A correção foi uma flag, lida do erro. Definimos `--max-model-len 2048`, que cobre nossas requisições de 640 tokens, e o servidor iniciou. Depois aumentamos para 2,304 tokens para que testes com prefixos de 2,048 tokens coubessem. Quando a GPU é compartilhada, a fração e o comprimento máximo trabalham juntos, e o comprimento máximo é o primeiro a baixar, até a requisição mais longa que o serviço realmente envia.

Subir a fração para 0.95 teria sido errado duplamente. A fração é um limite para uma instância vLLM sobre toda a memória da GPU, não uma parcela do que está livre quando o servidor inicia, então uma fração maior em uma placa compartilhada reivindica memória que outro inquilino já retém. E o primeiro erro pediu 5.62 GiB para um comprimento de que nenhuma requisição precisa. Quando duas instâncias precisam compartilhar uma GPU com um pool conhecido cada, defina o cache em bytes com `--kv-cache-memory-bytes` em vez disso. Após cada alteração, inicie o servidor com `tee` no log e faça grep por `GPU KV cache size`, depois compare o pool com a contagem da página de memória.

## Wrong turns

- "Aumente a fração de memória até iniciar." A fração é uma parcela da GPU inteira, não da memória livre. Em uma placa compartilhada uma fração maior reivindica memória que outro processo segura, e a inicialização pode falhar depois no perfil ou o job do outro time pode falhar em vez disso.
- "A GPU é pequena demais para um modelo 8B." Os pesos carregaram. A verificação que falhou foi para uma requisição de 40,960 tokens, e a mensagem disse que 7,360 tokens caberiam.
- "Defina o comprimento máximo igual ao pool." A segunda inicialização fez isso e errou por 16 tokens. O pool é contado em blocos de 16, e a verificação de comprimento precisa de uma pequena margem.
- "Use a substituição de blocos em produção para forçar o pool." A substituição não verifica se a memória existe. É uma flag de teste, e em uma placa compartilhada falha na primeira requisição que precisa da memória.

## Generalize

Uma verificação de inicialização que falha em um limite é uma pergunta sobre o seu tráfego, não sobre o seu hardware. Leia o número no erro, pergunte qual configuração o colocou ali e do que as requisições reais precisam, e mude essa configuração primeiro. Em qualquer máquina compartilhada, uma fração da memória total é uma promessa que os outros inquilinos não fizeram, então prefira limites que nomeiam os bytes exatos que você deseja.

## Taught in

O manual do vLLM associa cada erro de inicialização a uma flag na [página de out of memory na inicialização](../../../manuals/vllm-101/sections/2-2-fix-out-of-memory-at-startup.md), conta o pool na [página de memória](../../../manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md) e lê as linhas de inicialização na [página de health](../../../manuals/vllm-101/sections/1-2-check-that-the-server-is-healthy.md), e o manual do SGLang mostra o mesmo dimensionamento de inicialização na [sua página de fração de memória](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md).
