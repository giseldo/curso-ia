---
id: attention-for-128k-context
title: Projete a atenção para contexto de 128K em uma placa
card: transformers
kind: design
level: 4
roles: [inference-engineer, applied-ai-engineer]
rounds: [system-design, ml-depth]
tags: [long-context, grouped-query-attention, rope, flash-attention, kv-cache, design]
minutes: 15
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention, phases/07-transformers-deep-dive/04-positional-encoding, phases/07-transformers-deep-dive/12-kv-cache-flash-attention]
manuals: []
practice: [grouped-query-attention, rope]
cheatsheet: [attention-variants, positional-encoding, inference-optimization]
related: [transformers/gqa-mla-cache-tradeoff, transformers/extend-context-past-training, transformers/flash-attention-is-exact]
updated: 2026-11-03
---

Projete a pilha de atenção de um novo decoder da classe 70B que precisa atender contextos de 128K tokens em um único acelerador de 80 GB com batch size um. Cubra o layout de cabeças, o esquema posicional, o kernel e a aritmética de memória que conecta tudo.

## Short answer

Comece pela memória, porque ela decide o resto. Com 8 cabeças de key-value, 80 camadas e tamanho de cabeça de 128 em um tipo de 16 bits, as chaves e os valores armazenados custam 4096 bytes por token por camada, cerca de 10 GiB em 32K e 40 GiB em 128K antes de carregar um único peso. Portanto, o layout de cabeças é grouped-query ou latent attention, o tipo armazenado é reduzido para FP8 para cortar esses bytes pela metade, o esquema posicional é rotação com escalonamento de base para o modelo alcançar 128K sem uma tabela de posições, e o kernel é em blocos (tiled) para que os scores N por N nunca toquem a memória principal. Depois faça a conta de novo: em 16 bits, os pesos de um modelo da classe 70B sozinhos já são maiores que a placa de 80 GB, então os pesos também precisam de um tipo de 4 bits antes que o cache e as ativações caibam ao lado deles.

## Full answer

### Layout de cabeças

Atenção multi-head padrão com 64 cabeças de key-value nessa escala ocuparia cerca de 8 vezes mais, cerca de 80 GiB em 32K, o que já é a placa inteira. Grouped-query com 8 cabeças de key-value é o padrão de produção e mantém quase toda a qualidade. Se a memória ainda não fechar, latent attention comprime as chaves e os valores em um vetor de baixo posto (low-rank) e paga FLOPs a cada passo para descomprimir. As cabeças de query permanecem em 64 com tamanho de cabeça de 128 em ambos os casos.

### A tabela de memória

```text
per token per layer = 2 * n_kv_heads * d_head * bytes
                    = 2 * 8 * 128 * 2 = 4096 bytes (4 KiB)
32K context         = about 10 GiB
128K context        = about 40 GiB
```

Corte os bytes por valor pela metade com um cache em FP8 e o número em 128K cai pela metade. Depois some os pesos. Em 16 bits, um modelo da classe 70B precisa de dois bytes por parâmetro, o que é mais do que toda a placa de 80 GB antes de qualquer cache ser armazenado. Em 8 bits, os pesos ainda ocupam a maior parte da placa. Apenas um tipo de peso de 4 bits deixa espaço para o cache em FP8 em 128K e para as ativações. Batch size um é o requisito declarado; cada requisição concorrente adicional soma mais um cache.

### Esquema posicional

Rotação das queries e keys, com uma base escalonada para o comprimento alvo via escalonamento NTK-aware ou YaRN. Isso não adiciona parâmetros, codifica distância relativa, e a família de referência da lição alcançou 128K a partir de 8K dessa forma. Uma tabela aprendida precisaria de 128K linhas e pararia por aí. Linear-bias attention é uma alternativa válida em tempo de treinamento com forte extrapolação, mas a rotação oferece um ajuste mais limpo e acompanha o ecossistema.

### Kernel

A atenção fica limitada por memória (memory-bound) a partir de cerca de 2K tokens, então um kernel em blocos (tiled) não é opcional em 128K. Use a implementação em blocos atual para o hardware, com FP8 onde a geração suportar, e mantenha o kernel de treinamento na versão que possui backward pass.

### O que medir antes de fechar o projeto

1. Perplexidade no comprimento alvo e no comprimento curto original após o fine-tune de contexto longo.
2. Memória de pico em 128K com os pesos quantizados, o cache e as ativações na placa, além da perda de qualidade dos pesos de 4 bits.
3. Tempo por token em 128K contra 8K, para confirmar que o kernel e o cache se comportam linearmente.

## Follow-ups

- **Level 3:** Por que não escolher linear-bias attention pela extrapolação? Expected: é uma escolha justa para um modelo novo, mas a rotação tem o ferramental de contexto longo e uma base para escalonar, e nenhuma das duas pode ser trocada após o treinamento.
- **Level 4:** O produto pede depois batch size 8 em 128K. O que muda? Expected: o cache multiplica por 8, então entra latent attention, um tipo armazenado menor, um comprimento máximo menor ou mais placas; os pesos não mudam.
- **Level 4:** Grouped-query do zero ou converter um checkpoint multi-head? Expected: do zero para um modelo novo; conversão com fine-tune serve para checkpoints existentes e exige verificação de qualidade.
- **Level 4:** Onde o Flash Attention deixa de ajudar? Expected: ele remove o tráfego N por N; ele não encolhe o cache, que continua crescendo linearmente com o contexto, então a matemática do cache domina em 128K.

## Wrong answers

- "Use full multi-head attention pela qualidade; memória é barata." Em 128K o cache completo sozinho já excede a placa.
- "A senoide lida com qualquer comprimento, então o esquema de posição está resolvido." A fórmula se estende, mas o modelo nunca viu aquelas fases; rotação com escalonamento de base foi o que alcançou 128K na prática.
- "Pule o kernel em blocos em um modelo de qualidade porque ele muda a saída." Ele é exato até a reordenação em 16 bits e é o que torna contexto longo viável.

## Taught in

A [lição de multi-head attention](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz as variantes de cabeças, a [lição de codificação posicional](../../../phases/07-transformers-deep-dive/04-positional-encoding/) traz os truques de escalonamento, e a [lição de KV cache e Flash Attention](../../../phases/07-transformers-deep-dive/12-kv-cache-flash-attention/) faz a aritmética de memória.
