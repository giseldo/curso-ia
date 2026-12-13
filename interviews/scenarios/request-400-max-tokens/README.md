---
id: request-400-max-tokens
title: Um erro 400 para respostas longas
card: scenarios
kind: incident
level: 1
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [screen, debugging]
tags: [http-400, max-tokens, max-model-len, kv-pool, support]
minutes: 15
lessons: []
manuals: [vllm-101#s-troubleshoot-by-symptom, vllm-101#s-count-the-memory-before-you-pick-a-gpu, vllm-101#s-fix-out-of-memory-at-startup]
practice: []
cheatsheet: []
related: [scenarios/startup-oom-shared-gpu]
updated: 2026-11-03
system:
  version: vLLM 0.31.0
  model: Qwen/Qwen3-0.6B
  hardware: a segunda L4 compartilhada de um nó com duas GPUs, com processos de outro usuário nela
source:
  - manuals/vllm-101/capture/gpu/out-l4/livecheck-2026-10-22.txt
  - manuals/vllm-101/sections/7-1-troubleshoot-by-symptom.md
  - manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md
  - manuals/vllm-101/sections/2-2-fix-out-of-memory-at-startup.md
---

## Situation

Um time de produto executa `Qwen/Qwen3-0.6B` em um servidor vLLM para uma ferramenta interna de escrita. Chega um chamado de suporte: "a API rejeita respostas longas". O cliente define `max_tokens` como 50000 para que o modelo nunca corte uma resposta, e toda requisição assim volta como HTTP 400 imediatamente, antes que qualquer token seja transmitido. Requisições mais curtas funcionam.

O chamado pede ao time de plataforma para "desligar o limite". Você assume o caso com o corpo do erro, o log de inicialização do servidor e o manual.

## Evidence

- [a resposta que o cliente recebeu](evidence/the-error.txt)
- [o pool e o comprimento máximo desse servidor na inicialização](evidence/the-pool-at-startup.txt)
- [uma requisição que o servidor cortou no próprio teto](evidence/a-cut-answer.txt)
- [a entrada de troubleshooting para esse código de status](evidence/the-troubleshooting-entry.txt)
- [as quatro escolhas quando o pool comporta poucos usuários](evidence/four-ways-to-fit-more.txt)

## Questions

1. Leia o corpo do erro. Quais dois números ele compara, e qual parâmetro ele nomeia?
2. De onde o servidor tira o segundo número, e o que isso tem a ver com o pool de KV?
3. O chamado pede para desligar o limite. Quais são as duas correções honestas, e quem faz cada alteração?
4. Um segundo chamado reporta o mesmo código de status, mas a mensagem nomeia o comprimento do prompt. O que é diferente, e qual é a correção?

## Walkthrough

1. **Leia o corpo.** A mensagem diz que `max_tokens=50000` não pode ser maior que `max_model_len=40960`, e o campo `param` nomeia `max_tokens`. O servidor verifica os números da requisição antes de agendar qualquer coisa, então o 400 chega de imediato e nenhum token é gerado. O cliente pediu mais saída do que uma requisição pode comportar.
2. **Leia as linhas de inicialização.** O servidor derivou uma requisição máxima de 40,960 tokens da config do modelo, e dimensionou seu pool em 84,480 tokens a partir de 9.02 GiB de memória de KV cache. A segunda linha diz que 2.06 requisições no comprimento total cabem de uma vez. O comprimento máximo é um orçamento para uma requisição, e o pool é o orçamento para todos. Um pedido de 50,000 tokens de saída excederia o primeiro orçamento em um servidor vazio.
3. **Leia como é uma resposta cortada.** Na mesma sessão de verificação, uma requisição com `max_tokens` de 64 rodou, e o servidor a encerrou com o motivo de término `length`. É assim que um cliente descobre que uma resposta foi cortada: o stream termina com `length` em vez de `stop`. Um `max_tokens` enorme não é a forma de evitar cortes; o motivo de término é a forma de enxergá-los.
4. **Leia os dois formatos do erro.** A entrada de troubleshooting traz ambos. Quando os tokens de prompt mais `max_tokens` excedem o limite, a mensagem aponta o limite máximo de contexto do modelo e dá as contagens. Quando apenas `max_tokens` está acima do limite, a mensagem é a deste chamado. A correção é o mesmo par nos dois casos: um prompt menor ou um `max_tokens` menor no cliente, ou um comprimento máximo maior no servidor se o pool permitir.
5. **Leia a ordem das escolhas do lado do servidor.** O manual lista quatro movimentos quando o pool comporta poucos usuários, em ordem de custo, e o primeiro é baixar o comprimento máximo para o contexto mais longo que os usuários enviam. A direção deste chamado é a oposta: subir o limite deixa uma requisição tomar uma fatia maior do pool. A linha de inicialização já disse que cerca de duas requisições no comprimento total cabem. Um limite maior significa menos usuários no comprimento total, então é uma decisão medida, não um fechamento de chamado.

## Resolution

O limite é um orçamento, não um bug. O cliente pediu 50,000 tokens de saída em um servidor cuja requisição mais longa é de 40,960 tokens, e o servidor recusou antes de qualquer trabalho. A correção no cliente é um `max_tokens` de que o produto precisa, muito abaixo do limite, e uma verificação do motivo de término para que uma resposta cortada seja visível ao usuário. É isso que a verificação de 64 tokens mostra: o servidor reporta `length` quando corta.

A correção no servidor existe, e é condicional. Aumente `--max-model-len` apenas depois de medir o prompt mais resposta mais longo que os usuários enviam, e apenas se uma requisição nesse comprimento ainda couber no pool ao lado dos outros usuários. Em um pool de 84,480 tokens, cada passo para cima no limite reduz a contagem de requisições de comprimento total que cabem, a partir dos 2.06 da linha de inicialização. A checagem de inicialização aplica a mesma regra pelo outro lado: um servidor cuja única requisição de comprimento total não cabe recusa iniciar, como ocorreu ao subir o servidor em GPU compartilhada no manual em 2,928 tokens quando apenas 2,912 cabiam.

## Wrong turns

- "Desligue o limite no servidor." O comprimento máximo é o KV cache que uma requisição pode tomar, e o pool o dimensiona. Sem ele uma requisição pode reivindicar quase todo o pool e deixar todo outro usuário sem espaço.
- "Defina max_tokens exatamente igual ao limite." Então o prompt mais a resposta excede o contexto, e o servidor retorna o outro formato do mesmo 400, aquele que nomeia os tokens do prompt.
- "Suba o comprimento máximo até o chamado parar." Um limite maior significa menos requisições cabendo de uma vez. Meça a requisição real mais longa primeiro, e verifique se ela cabe no pool.
- "Tente a requisição novamente." Um 400 é uma verificação nos números da requisição, e a mesma requisição recebe a mesma resposta.

## Generalize

Um 400 de um servidor de modelo geralmente é um orçamento que a operação definiu de propósito. Leia os dois números na mensagem, descubra qual lado é dono de cada um e mude o lado que está errado: a requisição do cliente ou o limite medido do servidor. Nunca remova um limite para fechar um chamado, e ensine clientes a ler o motivo de término em vez de pedir uma resposta sem teto.

## Taught in

O manual do vLLM lista esse código de status na [página de troubleshooting](../../../manuals/vllm-101/sections/7-1-troubleshoot-by-symptom.md#a-request-returns-http-400-about-the-maximum-context-length), ordena as escolhas do servidor na [página de contagem de memória](../../../manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md#decide-what-to-change) e mostra o mesmo orçamento na inicialização na [página de out-of-memory](../../../manuals/vllm-101/sections/2-2-fix-out-of-memory-at-startup.md#fix-a-shared-gpu).
