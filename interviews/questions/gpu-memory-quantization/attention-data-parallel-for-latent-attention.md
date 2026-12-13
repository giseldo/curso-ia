---
id: attention-data-parallel-for-latent-attention
title: Oito cópias do mesmo KV cache
card: gpu-memory-quantization
kind: concept
level: 4
roles: [inference-engineer]
rounds: [ml-depth, system-design]
tags: [attention-data-parallel, mla, tensor-parallel, kv-cache, moe]
minutes: 10
lessons: []
manuals: [sglang-101#s-tp-size-dp-size-and-attn-dp-size, sglang-101#s-kv-bytes-per-token-and-the-kv-pool]
practice: []
cheatsheet: []
related: []
updated: 2026-12-05
---

Um colega serve um modelo que usa latent attention (MLA) em oito GPUs com `--tp-size 8` e pergunta por que o servidor comporta tão poucos tokens de KV em 640 GB de memória. Explique como uma divisão tensor-parallel trata esse cache, o que o modo de grupo de atenção muda e o que ele altera sem uma flag própria.

## Short answer

A latent attention armazena um latente comprimido por token e camada, cerca de 68.6 KiB para o modelo de 61 camadas, e o tensor parallelism não consegue dividir uma única cabeça entre GPUs, então cada um dos 8 ranks armazena o cache completo de cada token: oito cópias e nenhum token a mais. O attention data parallelism executa as camadas de atenção em data parallel dentro do grupo de tensor, cada grupo com seu próprio scheduler, requisições e KV cache, enquanto as camadas de especialistas continuam divididas entre todas as GPUs, fazendo a capacidade de KV crescer com o número de grupos; `--attn-dp-size 8` com `--tp-size 8` é o layout para esses modelos. Ele também divide o tamanho de chunked prefill pela contagem de grupos e multiplica o conservadorismo do escalonamento por 0.3, de modo que um chunk ajustado em uma GPU fica menor e a admissão fica mais arrojada.

## Full answer

### Um mundo, muitas formas de dividi-lo

O mundo do modelo é o conjunto de GPUs que mantêm uma cópia do modelo, e o SGLang o constrói a partir de apenas dois números: o tamanho do mundo deve ser igual a `--tp-size` vezes `--pp-size`. Attention data parallelism, expert parallelism e context parallelism não adicionam GPUs. Eles reagrupam as GPUs do grupo de tensor de maneira diferente para camadas diferentes. Cada uma dessas flags tem valor padrão 1.

### Dois significados de data parallel

Data parallelism com `--dp-size` significa várias cópias completas do modelo, cada uma com suas próprias requisições e KV cache, atrás de um controlador que envia cada requisição para uma cópia, em round robin por padrão. Attention data parallelism com `--attn-dp-size` significa que dentro de um grupo de tensor as camadas de atenção rodam em data parallel enquanto as camadas feed-forward ou de especialistas permanecem divididas entre todas as GPUs; `--attn-dp-size 4` com `--tp-size 8` gera quatro grupos de atenção de duas GPUs cada.

Antes da v0.5.22 uma única flag carregava ambos os significados: `--dp-size` contava cópias a menos que `--enable-dp-attention` estivesse ativo, caso em que contava grupos de atenção. A mudança incorporada em 2026-09-30 deu o motivo em uma frase: a flag significava duas coisas diferentes e todo leitor precisava olhar para ambas as flags para saber qual. Na v0.5.22 `--dp-size 8 --enable-dp-attention` foi reescrito para `--attn-dp-size 8 --dp-size 1` com um aviso de depreciação, e `--dp-size 2 --attn-dp-size 4` gerava erro porque cópias combinadas com grupos de atenção não eram suportadas. O SGLang 1.0 removeu `--enable-dp-attention`, então uma inicialização que ainda o passa para no início com um erro que nomeia `--attn-dp-size`. Muitas receitas na web ainda usam a grafia antiga, então reescreva-as antes de executar.

### Por que a atenção ganha seu próprio modo

A latent attention armazena um latente comprimido por token e camada, na prática uma única cabeça KV. O tensor parallelism não consegue dividir uma cabeça entre GPUs, então com `--tp-size 8` cada GPU armazena o cache latente completo para cada token, e oito GPUs mantêm oito cópias. Com attention data parallelism cada grupo mantém apenas suas próprias requisições, então a capacidade de KV cresce com os grupos. A equipe que adicionou o modo relatou até 1.9 vezes mais throughput de decodificação para esses modelos, o que é a alegação deles. Para um modelo denso com grouped-query attention o motivo não se aplica: ele tem várias cabeças KV, e o tensor parallelism divide seu cache sem cópias enquanto o tamanho de tensor for no máximo o número de cabeças KV. Acima dessa contagem, cada cabeça KV é copiada para mais de um rank.

### Dois efeitos colaterais

Ativar o attention data parallelism altera duas outras configurações. O tamanho do chunked prefill é dividido pela contagem de grupos, então um chunk de 8192 ajustado em uma GPU vira 1024 com oito grupos, e o log imprime o valor antigo e o novo; prompts longos então levam mais passos do scheduler. O conservadorismo do escalonamento é multiplicado por 0.3, então o scheduler admite novas requisições com uma reserva menor para seus tokens futuros.

### Pontos de dados de campo

Uma equipe de estudantes ajustando um modelo com latent attention para uma competição obteve cerca de 5.9k tokens por segundo offline com tensor parallelism simples de 16 vias, e 17,417 tokens por segundo com um layout de tensor 4, data 4, pipeline 2 e attention data parallelism em um nó; leia isso como um único ponto de dados, porque o relato deles explica a fração de memória incorretamente. Uma implantação em produção da mesma família de modelos roda decodificação em dois nós com 16 grupos de atenção e expert parallelism de 16 vias. Observe `sglang:dp_attention_token_imbalance_ratio`, os tokens do grupo mais ocupado sobre a média, onde 1.0 significa balanceado.

### A recomendação

Use tensor parallelism para fazer o modelo caber e nada mais. Adicione capacidade com cópias, dentro de um servidor ou atrás de um gateway, com pools iguais. Defina a contagem de grupos de atenção igual ao tamanho de tensor para modelos de especialistas com latent attention, e deixe em 1 para modelos densos com grouped-query.

## Follow-ups

- **Level 3:** Por que o mesmo servidor com um modelo denso grouped-query não precisa dos grupos de atenção? Expected: esse modelo tem várias cabeças KV, então o tensor parallelism divide o cache entre os ranks sem cópias, desde que haja pelo menos tantas cabeças KV quanto ranks; o problema da cópia existe apenas quando a atenção mantém um latente que não pode ser dividido.
- **Level 4:** Uma receita do ano passado passa a antiga flag de cópias junto com a flag de atenção. O que acontece na versão fixada, e o que você escreve no lugar? Expected: na 1.0.0 o servidor para na inicialização com um erro que nomeia a substituta, porque a 1.0 removeu --enable-dp-attention; escreva --attn-dp-size, e saiba que cópias combinadas com grupos de atenção geram erro.
- **Level 4:** Uma equipe ajustou o primeiro token com um chunk de 8192 e depois ativou oito grupos de atenção. Por que prompts longos ficaram mais lentos? Expected: o tamanho do chunk é dividido pela contagem de grupos, então cada grupo agora faz prefill em chunks de 1024 e um prompt longo leva mais passos do scheduler; o log imprime os valores antigo e novo, e a razão de admissão também foi multiplicada por 0.3.

## Wrong answers

- "Oito GPUs dão oito vezes a capacidade de KV." Sob tensor parallelism com latent attention cada rank armazena o cache completo, então oito GPUs mantêm oito cópias e a capacidade de uma; o attention data parallelism é o que a faz crescer com os grupos.
- "--dp-size 8 significa oito grupos de atenção." Na versão fixada --dp-size conta cópias do modelo; grupos de atenção são --attn-dp-size, e na 1.0.0 a grafia antiga com a flag extra para o servidor na inicialização.
- "Attention data parallelism altera apenas as camadas de atenção." Ele também divide o tamanho de chunked prefill pela contagem de grupos e multiplica o conservadorismo do escalonamento por 0.3, então o primeiro token e a admissão mudam ambos.
- "Use em todos os modelos para ter mais capacidade." Para um modelo denso grouped-query o tensor parallelism já divide o cache sem cópias; a recomendação do manual é grupos de atenção iguais ao tamanho de tensor apenas para modelos de especialistas com latent attention.

## Taught in

[A seção de paralelismo do SGLang](../../../manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md) explica ambos os tipos de data parallelism, e [The KV pool and bytes per token](../../../manuals/sglang-101/sections/3-1-kv-bytes-per-token-and-the-kv-pool.md) detalha o tamanho do latente.
