---
id: multi-lora-serving-cost
title: O que muitos adaptadores LoRA custam a um servidor
card: inference-serving
kind: design
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [system-design, screen]
tags: [lora, adapters, max-loras, prefix-cache, cuda-graphs]
minutes: 8
lessons: [phases/17-infrastructure-and-production/09-production-quantization]
manuals: [vllm-101#s-serve-many-fine-tunes-with-multi-lora, sglang-101#s-prefix-friendly-prompts]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você tem vinte fine-tunes de um mesmo modelo base, cada um sendo um adaptador LoRA, e quer servi-los em um único servidor vLLM. O que você configura, o que define o custo e o que mais no servidor muda quando LoRA está ligado?

## Short answer

Você ativa o LoRA na inicialização com `--enable-lora`, nomeie os adaptadores com `--lora-modules` e deixe cada requisição escolher um no campo `model`. Três limites definem o custo: `--max-loras`, que tem padrão 1 e limita os adaptadores que rodam em um batch, `--max-lora-rank`, que tem padrão 16 e reserva memória para o maior posto (rank), e `--max-cpu-loras` para adaptadores mantidos na memória de CPU prontos para carregar. LoRA também muda o prefix cache, porque o adaptador faz parte da chave de cada bloco, então dois adaptadores nunca compartilham blocos em cache, e adiciona grafos CUDA por adaptador, então a inicialização demora mais e usa mais memória.

## Full answer

### Inicie

```bash
vllm serve Qwen/Qwen3-8B \
  --enable-lora \
  --lora-modules support=/adapters/support legal=/adapters/legal \
  --max-loras 4 --max-lora-rank 64
```

Cada caminho é uma pasta no formato PEFT que a maioria das bibliotecas de treinamento escreve: `adapter_config.json` e os pesos em `adapter_model.safetensors`, ou `adapter_model.bin`. Uma requisição escolhe um adaptador pelo nome no campo `model`, e `/v1/models` lista o modelo base e cada adaptador. Requisições para adaptadores diferentes podem rodar no mesmo batch. O manual rodou isso com Qwen3-0.6B e dois adaptadores públicos de rank 8 e rank 64, e uma requisição de chat para cada adaptador retornou HTTP 200.

### Dimensione os três limites

| Flag | Padrão | O que limita |
|---|---|---|
| `--max-loras` | 1 | adaptadores que podem rodar em um batch na GPU |
| `--max-lora-rank` | 16 | o maior rank de adaptador que o servidor aceita |
| `--max-cpu-loras` | não definido | adaptadores mantidos na memória de CPU, prontos para carregar |

O padrão de um adaptador por batch é baixo para um servidor com muitos adaptadores. Requisições para um segundo adaptador esperam até que o batch do primeiro adaptador termine. Aumente `--max-loras` para o número de adaptadores ocupados ao mesmo tempo. Defina `--max-lora-rank` como o maior rank dos seus adaptadores e não maior: o servidor reserva memória para o maior rank que aceita, e a documentação desaconselha um padrão grande como 256. Adaptadores na memória de CPU carregam rápido quando uma requisição os nomeia, então dimensione `--max-cpu-loras` para os adaptadores que ficam aquecidos.

### Carregue adaptadores com o servidor rodando

Com `VLLM_ALLOW_RUNTIME_LORA_UPDATING=True` você pode enviar um POST para `/v1/load_lora_adapter` com um nome e um caminho, e para `/v1/unload_lora_adapter` para removê-lo. Ligue isso apenas quando confiar em todo chamador do servidor, porque a rota carrega arquivos de um caminho que o chamador informa.

### O que muda em outros lugares

- **O prefix cache.** O adaptador faz parte de cada chave de bloco no vLLM e da chave da árvore no SGLang. Dois adaptadores nunca compartilham blocos em cache, mesmo para o mesmo prompt. Um system prompt compartilhado é cacheado uma vez por adaptador, não uma vez.
- **Grafos CUDA.** O vLLM captura grafos separados para batches com um adaptador. Mais adaptadores e mais tamanhos de grafo somam tempo de inicialização e memória.
- **Nomes.** Desde a 0.31 um adaptador não pode ter o nome de um modelo servido.

O manual não mediu o custo da contagem de adaptadores ou do rank em seu hardware.

### Escolha o formato base pensando em LoRA

O guia de escolha da lição diz que uma base GPTQ de 4 bits suporta adaptadores LoRA no vLLM, com os kernels rápidos Marlin, enquanto os formatos microscaling de 4 bits não suportavam LoRA no início de 2026. Para um modelo base mais muitas variantes ajustadas, GPTQ é o caminho de 4 bits; AWQ é a escolha quando não há LoRA, e FP8 quando a qualidade não pode se mover.

## Follow-ups

- **Level 2:** Dois locatários enviam o mesmo system prompt longo por dois adaptadores diferentes. A segunda requisição acerta o cache? Expected: não; o adaptador faz parte da chave de bloco no vLLM e da chave da árvore no SGLang, então dois adaptadores nunca compartilham blocos mesmo para tokens idênticos.
- **Level 3:** Chamadas para o outro adaptador ficam na fila mesmo com GPU ociosa. Por quê? Expected: o limite de adaptadores tem padrão 1, então apenas um adaptador roda em um batch e requisições para outro adaptador esperam até esse batch terminar; aumente-o para o número de adaptadores ocupados ao mesmo tempo.
- **Level 3:** Por que não definir o limite de rank em 256 por segurança? Expected: o servidor reserva memória para o maior rank que aceita, então um limite alto toma memória do pool de KV para adaptadores que você não tem; defina-o para o seu maior rank.
- **Level 4:** Você também quer pesos de 4 bits para o modelo base. Qual formato e o que ele descarta? Expected: uma base GPTQ de 4 bits, porque ela suporta adaptadores LoRA no vLLM com os kernels Marlin; os formatos microscaling de 4 bits não suportavam LoRA no início de 2026, então ficam fora até suportarem.

## Wrong answers

- "Um servidor por adaptador é mais simples." Cada servidor manteria sua própria cópia do modelo base e seu próprio pool; uma base com adaptadores por requisição compartilha ambos, e requisições para adaptadores diferentes podem rodar no mesmo batch.
- "Os limites padrão estão bons." Um adaptador por batch faz requisições para um segundo adaptador esperarem, e um limite de rank de 16 rejeita um adaptador rank 64; defina ambos a partir dos adaptadores que você serve.
- "Habilite carregamento de adaptador em runtime para que operadores adicionem adaptadores sem reiniciar." A rota de carga lê arquivos de um caminho que o chamador informa, então ligue-a apenas quando confiar em todo chamador do servidor.
- "LoRA é de graça para o prefix cache porque o modelo base é o mesmo." O adaptador muda as keys e values, então faz parte da chave de bloco, e dois adaptadores nunca compartilham blocos em cache.

## Taught in

[Sirva muitos fine-tunes com multi-LoRA](../../../manuals/vllm-101/sections/3-7-serve-many-fine-tunes-with-multi-lora.md) traz as flags e limites, [Prompts amigáveis a prefixo](../../../manuals/sglang-101/sections/3-4-prefix-friendly-prompts.md) nota a chave da árvore, e [a lição de quantização em produção](../../../phases/17-infrastructure-and-production/09-production-quantization/docs/en.md) combina uma base de 4 bits com adaptadores.
