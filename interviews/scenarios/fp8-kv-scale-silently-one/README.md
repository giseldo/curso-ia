---
id: fp8-kv-scale-silently-one
title: Escalas de KV em FP8 silenciosamente em 1.0
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [fp8, kv-cache, quantization, attention-backend, accuracy, scales]
minutes: 20
lessons: []
manuals: [vllm-101#s-fit-more-users-with-an-fp8-kv-cache, vllm-101#s-change-the-attention-backend-only-for-a-reason, vllm-101#s-ref-incident-index, sglang-101#s-quantization]
practice: []
cheatsheet: [quantization]
related: []
updated: 2026-11-03
system:
  version: vLLM 0.31.0
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória
source:
  - manuals/vllm-101/capture/gpu/incidents/l4-vllm-kv-fp8-flashinfer-attention-jit.txt
  - manuals/vllm-101/capture/gpu/out-l4/gsm8k-fp8-accuracy.txt
  - manuals/vllm-101/sections/2-4-fit-more-users-with-an-fp8-kv-cache.md
  - manuals/vllm-101/sections/r-3-incident-index.md
---

## Situation

Uma equipe serve `Qwen/Qwen3-8B` em uma L4. Requisições entram em fila porque o pool de KV está cheio, então adicionam `--kv-cache-dtype fp8` para armazenar cada valor em cache em um byte em vez de dois. A primeira inicialização falha com um erro de compilador de uma biblioteca de kernels. Um colega adiciona uma flag de backend, o servidor sobe, e um benchmark rápido mostra o tempo por token um pouco menor que antes.

Antes do rollout, a equipe roda o GSM8K nas primeiras 500 questões em BF16 e em FP8 e vê a mesma acurácia dentro das barras de erro. Eles colocam no ar. Na revisão, um staff engineer faz uma pergunta: "Qual escala o cache usou?" Ninguém sabe. O modelo de produção não é este, é uma família mais nova cujo checkpoint traz escalas calibradas.

## Evidence

- [a primeira inicialização com um KV cache FP8 na L4](evidence/first-start-fails.txt)
- [o KV cache FP8 com o backend Triton contra o padrão BF16, pool mantido fixo](evidence/speed-at-a-fixed-pool.txt)
- [acurácia no GSM8K das quatro configs em ambos os motores](evidence/accuracy-check.txt)
- [três linhas do índice de incidentes na 0.31.0](evidence/known-loader-bugs.txt)
- [a checagem do manual por escalas no checkpoint e no log de inicialização](evidence/the-check.txt)

## Questions

1. O servidor escolheu outro backend de atenção quando o tipo de dado de KV mudou. Por que o tipo de dado decide o backend, e por que esse backend falhou neste host?
2. Duas coisas mudaram entre as execuções BF16 e FP8 na tabela de velocidade. O que você pode afirmar a partir dela, com qual contagem de usuários, e o que não pode afirmar?
3. O que é uma escala de KV, o que uma escala de 1.0 faz a um valor FP8, e para quais checkpoints 1.0 é a única opção?
4. Todo intervalo na tabela de acurácia se sobrepõe. O que isso prova, e o que 500 questões deixam em aberto?
5. O checkpoint de produção carrega escalas calibradas. Dê as três checagens, em ordem, que provam que o servidor em execução as utiliza.

## Walkthrough

Comece pela inicialização que falhou. A segunda linha mostra a escolha de backend: `FLASHINFER` dentre os dois candidatos `FLASHINFER` e `TRITON_ATTN`. FlashAttention está ausente dessa lista. Em uma L4, o vLLM tenta FlashAttention primeiro, mas na 0.31.0 o FlashAttention lê um KV cache FP8 apenas em GPUs de data center Hopper e Blackwell, e a L4 é uma GPU Ada com SM 8.9. Então o vLLM passou para o próximo backend da lista. O FlashInfer compila seus kernels na primeira inicialização, e a quarta linha mostra essa compilação falhando porque o compilador CUDA e os headers CUDA vieram de versões diferentes. A correção é `--attention-backend TRITON_ATTN`, que lê um KV cache FP8 sem essa compilação, mais `VLLM_USE_FLASHINFER_SAMPLER=0` porque o sampler falha ao compilar da mesma forma.

A tabela de velocidade mantém o pool em 24,096 tokens em ambas as execuções, portanto não mostra o pool maior de forma alguma. Ela mostra a mudança na velocidade. Com um usuário, FP8 foi 2.3 por cento mais rápido por token, 101.8 contra 104.1 ms, no mesmo clock de 210 MHz, e os intervalos das seeds não se sobrepuseram. Com 32 usuários os intervalos das seeds se sobrepuseram e a execução FP8 teve clock mais alto, 480 contra 450 MHz, então nenhuma afirmação se sustenta ali. Duas coisas mudaram juntas, o tipo de dado de KV e o backend, portanto nem mesmo o ganho com um usuário pode ser atribuído apenas ao tipo de dado.

A tabela de acurácia começa com a frase que responde ao staff engineer. Nenhum dos checkpoints carrega escalas de KV, então as execuções FP8 KV usaram escala de 1.0. Um valor FP8 tem poucos bits, e uma escala mapeia a faixa das chaves e valores reais para essa faixa. Sem escala calibrada, o servidor armazena os valores como estão. Para esse modelo o resultado foi 454 de 500 acertos contra 459 em BF16, 90.8 por cento contra 91.8, com intervalos de 87.9 a 93.0 e 89.1 a 93.9. Todo intervalo se sobrepõe a todo outro. Isso significa que a execução não mostrou diferença. Não significa que não exista nenhuma. Com 500 questões o teste não consegue descartar uma perda de alguns pontos, e cobre um modelo e um benchmark.

O índice de incidentes acrescenta a parte que torna a pergunta perigosa. A issue 54623 relata que a família de modelos Qwen3.5 nunca carrega suas escalas de KV do checkpoint, então um KV cache FP8 roda com escala 1.0 mesmo quando o checkpoint tem escalas calibradas. A issue 60333 relata o mesmo para um carregador de draft MTP. Ambas estão abertas na 0.31.0. Logo um checkpoint com escalas não prova que o servidor as utiliza.

A última listagem traz a checagem. Pesquise no índice de pesos por nomes de tensores que terminem em `k_scale` ou `v_scale`. Nenhuma saída significa que o checkpoint não tem escalas. Depois leia o log de inicialização procurando o aviso `Using KV cache scaling factor 1.0`. Se o checkpoint tiver escalas e o aviso ainda estiver lá, o carregador as descartou. Por fim, rode seus próprios prompts com e sem FP8 e compare as respostas.

## Resolution

O incidente é uma pergunta ausente, não um crash. Para `Qwen/Qwen3-8B`, uma escala de 1.0 era a única opção, e a validação de acurácia em 500 questões não conseguiu distinguir as duas configs. Para o modelo de produção, a equipe teve de provar três coisas antes do rollout: que o checkpoint contém tensores `k_scale` e `v_scale`, que o log de inicialização não imprime o aviso de escala 1.0, e que uma amostra dos seus próprios prompts dá as mesmas respostas com e sem FP8.

Eles também tiveram de ler a linha do backend após cada alteração no tipo de dado de KV. Nessa L4, a mudança moveu o servidor de FlashAttention para Triton, e a tabela de velocidade mediu essa mudança tanto quanto o tipo de dado. Registre o backend, a escala e o intervalo de acurácia ao lado do resultado, e mantenha o teste de acurácia na sua própria tarefa, porque um modelo com outro layout de atenção pode perder mais.

## Wrong turns

- "A acurácia bateu, logo FP8 é seguro para todo modelo." A checagem cobriu um modelo sem escalas, um benchmark e 500 questões. Ela não pôde descartar uma perda de alguns pontos, e um modelo diferente pode perder mais.
- "O checkpoint tem escalas, logo o servidor as usa." Na 0.31.0 duas issues abertas relatam carregadores que descartam as escalas e rodam em 1.0. Apenas o log de inicialização prova o que o servidor usou.
- "FP8 deixou cada token 2.3 por cento mais rápido, então o tipo de dado valeu a pena." O backend mudou na mesma execução, e o ganho se manteve apenas com um usuário. A tabela não consegue dizer qual mudança o gerou.
- "Corrija o erro de compilador para o FlashInfer compilar." Isso é um reparo no host, não uma decisão de serving. O backend Triton lê o cache FP8 sem a compilação, e a linha do backend no log diz qual deles roda.

## Generalize

Um armazenamento quantizado precisa de uma escala, e uma escala padrão de 1.0 é uma escolha silenciosa que o servidor faz por você. Sempre que mudar um tipo de dado, leia as três linhas que decorrem disso: qual kernel agora roda, qual escala ele usa e o que a checagem de qualidade consegue e não consegue detectar no seu tamanho de amostra. Um teste que não mostra diferença limita a perda, ele não a remove.

## Taught in

O manual do vLLM liga o KV cache FP8 e verifica as escalas na [página de KV cache FP8](../../../manuals/vllm-101/sections/2-4-fit-more-users-with-an-fp8-kv-cache.md), explica a escolha de backend na [página de backend de atenção](../../../manuals/vllm-101/sections/4-5-change-the-attention-backend-only-for-a-reason.md) e lista as issues abertas de carregador no [índice de incidentes](../../../manuals/vllm-101/sections/r-3-incident-index.md), enquanto o manual do SGLang executa a mesma checagem de acurácia em sua [página de quantização](../../../manuals/sglang-101/sections/4-3-quantization.md).
