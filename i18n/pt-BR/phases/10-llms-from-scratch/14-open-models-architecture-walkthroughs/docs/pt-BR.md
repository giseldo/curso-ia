# Modelos Abertos: Guias de Arquitetura

> Você construiu um GPT-2 Small do zero na Lição 04. Os modelos abertos de fronteira em 2026 pertencem à mesma família com cinco ou seis mudanças concretas. RMSNorm em vez de LayerNorm. SwiGLU em vez de GELU. RoPE em vez de posições aprendidas. GQA ou MLA em vez de MHA completo. Mixture-of-Experts em escala. A matemática que você já conhece cobre 95% deles. Esta lição compara Llama 3, DeepSeek-V3, Mixtral, Qwen e Gemma lado a lado e aponta a linha exata onde cada arquitetura diverge.

**Tipo:** Learn
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Fase 10, Lições 04, 05, 12 (Pré-treinamento, Escalonamento, Inferência)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Ler o `config.json` de Llama 3, Mistral, Mixtral, Gemma 2, Qwen 2.5 e DeepSeek-V3 e explicar cada campo
- Nomear a mudança arquitetural específica que cada modelo fez em relação ao GPT-2 Small e justificá-la a partir dos primeiros princípios
- Calcular a contagem de parâmetros, o tamanho do KV cache e a memória de ativação para qualquer modelo aberto apenas a partir de sua configuração
- Escolher o modelo aberto certo para um alvo de implantação dadas restrições de latência, memória e capacidade

## O problema

Na Lição 04 você escreveu 350 linhas de numpy e obteve um modelo no formato GPT-2. O Llama 3 405B tem um relatório técnico de 200 páginas. Seu instinto diz que são feras diferentes. Não são. As 200 páginas descrevem o mesmo objeto com cinco ou seis modificações bem motivadas, mais mil detalhes de implementação sobre escalonamento. O esqueleto -- embedding, blocos transformer, atenção, MLP, norm, head -- permanece inalterado.

Esta lição é um diff. Para cada grande família de modelos abertos, listamos exatamente o que mudou em relação ao GPT-2, por quê e quanto custou. Quando terminar, você conseguirá ler um cartão de modelo novo e traduzi-lo mentalmente de volta para a linha de base do GPT-2.

O retorno prático é que, quando a Meta lançar o Llama 5 ou a DeepSeek lançar o V4, você não precisará de um novo modelo mental. Você olhará para a configuração, verá quais dos botões conhecidos se moveram e saberá quais são as implicações posteriores. As arquiteturas de 2026 são uma caixa de ferramentas finita. Cada novo modelo escolhe um subconjunto diferente.

## O conceito

### O Núcleo Invariante

Todos os modelos abertos autorregressivos compartilham:

- Matriz de embedding de tokens (`vocab_size x hidden_dim`).
- Pilha de N blocos decodificadores: norm, autoatenção, residual, norm, MLP, residual.
- Norm final e head linear projetando para `vocab_size` (frequentemente com pesos compartilhados com os embeddings).
- Máscara causal, função de perda de entropia cruzada do próximo token.

Esse é o formato. O resto são botões de ajuste.

### Os Seis Botões que Realmente se Movem

Em todos os modelos abertos de fronteira de 2024-2026, as mesmas seis decisões de design são escolhidas repetidamente:

1. **Normalização.** LayerNorm -> RMSNorm.
2. **Codificação posicional.** Absoluta aprendida -> RoPE (mais variantes: YaRN, NTK).
3. **Ativação.** GELU -> SwiGLU (ou GeGLU).
4. **Compartilhamento de cabeças de atenção.** MHA -> GQA -> MQA -> MLA.
5. **MLP denso vs esparso.** Denso -> Mixture-of-Experts.
6. **Posicionamento de pre-norm.** Pre-norm permanece. Post-norm se foi.

Todo o resto (agendamento de taxa de aprendizado, mistura de dados, tamanho de batch, comprimento de contexto) vive na configuração de treinamento, não na arquitetura. Seis botões.

### Botão 1: RMSNorm

O LayerNorm subtrai a média, divide pelo desvio padrão, escala e desloca. O RMSNorm mantém apenas a escala:

```math
\mathop{\mathrm{RMSNorm}}(x) = \frac{x}{\sqrt{\mathop{\mathrm{mean}}(x^2) + \epsilon}} \cdot \gamma
```

Sem subtração de média. Sem viés (bias). Uma multiplicação de matriz a menos por token. Zhang e Sennrich (2019) argumentaram que ele igualava o LayerNorm em tradução automática sendo 10% mais rápido. Todo modelo aberto moderno o utiliza.

Custo: nenhum. Benefício: pequeno ganho de vazão, código mais simples.

### Botão 2: RoPE

Embeddings posicionais aprendidos eram uma tabela de consulta de 1024 posições no GPT-2. O contexto 1025 fica fora do fim da tabela. Os modelos não conseguem extrapolar além do comprimento de treinamento.

O Rotary Position Embedding (RoPE, Su et al. 2021) injeta posição rotacionando cada vetor Q e K em pares antes do produto escalar da atenção. O ângulo de rotação é uma função determinística da posição, então não há nada aprendido e nada que possa se esgotar. Com truques de escalonamento (interpolação consciente de NTK, YaRN), um modelo treinado em contexto de 8k pode esticar para 128k na inferência com perda modesta de acurácia.

```
q_rotated = rotate(q, angle(pos))
k_rotated = rotate(k, angle(pos))
score = q_rotated . k_rotated
```

Todo Llama, Mistral, Qwen, DeepSeek e Gemma usa RoPE. O Gemma 2 usa um híbrido (RoPE na maioria das camadas, atenção local por janela deslizante em outras).

### Botão 3: SwiGLU

O MLP do GPT-2 é `x -> gelu(xW1 + b1) -> (...)W2 + b2`. O SwiGLU (Shazeer 2020) substitui a ativação por um produto com porta (gated):

```math
\mathop{\mathrm{SwiGLU}}(x) = (xW_1) \cdot \mathop{\mathrm{sigmoid}}(xW_1) \cdot xV
```

Duas projeções em paralelo em vez de uma, controladas pela ativação Swish. Empiricamente mais forte em perplexidade por parâmetro. O Llama 2 adotou, todos seguiram. O tamanho oculto do MLP geralmente é definido para que a contagem total de parâmetros corresponda ao MLP denso original: se o GPT-2 usava `ff_dim = 4 * hidden`, o SwiGLU usa `ff_dim = (2/3) * 4 * hidden = 8/3 * hidden`.

### Botão 4: Compartilhamento de Cabeças de Atenção

O GPT-2 usava **Multi-Head Attention (MHA)**: cada cabeça tem sua própria projeção Q, K e V.

**Multi-Query Attention (MQA, Shazeer 2019)** compartilha um único K e um único V entre todas as cabeças. Reduz o KV cache por `num_heads`, o que representa uma redução de 12x a 32x em um modelo típico. A acurácia cai ligeiramente em benchmarks difíceis.

**Grouped-Query Attention (GQA, Ainslie et al. 2023)** é o meio-termo: $G$ grupos de cabeças Q compartilham um K e um V. O Llama 3 8B usa GQA com 32 cabeças Q e 8 cabeças KV ($G=8$), então o KV cache encolhe 4x em relação ao MHA completo.

**Multi-Head Latent Attention (MLA, DeepSeek 2024)** comprime K e V em um latente compartilhado de baixo posto, projetando-os de volta para cima por cabeça. Reduz ainda mais o KV cache enquanto preserva a expressividade por cabeça. DeepSeek-V2 e V3 dependem disso para seu desempenho em contexto longo.

| Esquema | Cabeças KV | KV Cache | Acurácia |
|---------|------------|----------|----------|
| MHA     | num_heads | completo | melhor |
| GQA     | num_groups (G < num_heads) | redução de num_heads / G | próxima do MHA |
| MQA     | 1 | redução de num_heads | pequena perda |
| MLA     | latente, descompressão por cabeça | menor que MQA | próxima do MHA |

Para qualquer modelo acima de ~13B de parâmetros, GQA ou MLA é efetivamente obrigatório. MHA completo em escala é um desastre de KV cache.

### Botão 5: Mixture of Experts

Um MLP denso ativa todos os seus parâmetros para cada token. Um MLP MoE tem K especialistas por bloco e um roteador (router) que escolhe os top-k especialistas por token (tipicamente top-2). Apenas os pesos desses especialistas passam por um forward pass para aquele token.

```
router_logits = xW_r
indices, weights = top_k(router_logits, k=2)
output = sum_i weights[i] * expert[indices[i]](x)
```

O apelo: você pode ter 64 especialistas de tamanho 7B cada (então a contagem total de parâmetros é enorme) enquanto executa apenas 2 deles por token (então a computação por token equivale a um modelo denso de 7B). O Mixtral 8x7B tem 47B de parâmetros totais, mas ativa apenas 13B por token. O DeepSeek-V3 tem 671B de parâmetros totais, mas ativa apenas 37B por token.

```mermaid
graph LR
    I["Estado oculto do token"] --> R["Roteador\n(linear -> softmax)"]
    R --> T["Seleção top-k"]
    T --> E1["Especialista 1\n(MLP)"]
    T --> E2["Especialista 2\n(MLP)"]
    T --> EN["Especialista 64\n(MLP, não usado)"]
    E1 --> S["Soma ponderada"]
    E2 --> S
    S --> O["Saída"]

    style EN fill:#eeeeee,stroke:#999,color:#999
    style E1 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style E2 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style R fill:#1a1a2e,stroke:#e94560,color:#fff
```

Prós: mesma computação, mais parâmetros, melhor capacidade. Contras: a memória dos especialistas ainda precisa viver em algum lugar (então o serving precisa de mais VRAM do que um equivalente denso), balancear a carga do roteador é difícil e fazer fine-tuning do roteador durante o alinhamento é uma área de pesquisa própria.

### Botão 6: Pre-norm permanece

O transformer original aplicava layer norm após cada subcamada. Todo modelo aberto desde o GPT-2 a coloca *antes* de cada subcamada. Pre-norm é estritamente mais fácil de treinar em profundidade. Nada a discutir.

### Diff Modelo por Modelo

Aqui está a tabela que torna tudo isso concreto.

| Modelo | Ano | Parâmetros Totais | Parâmetros Ativos | Norm | Ativação | Posição | Atenção | MoE | Contexto |
|--------|-----|-------------------|-------------------|------|----------|---------|---------|-----|----------|
| GPT-2 Small | 2019 | 124M | 124M | LayerNorm | GELU | Aprendida | MHA (12 cabeças) | não | 1k |
| Llama 3 8B | 2024 | 8B | 8B | RMSNorm | SwiGLU | RoPE | GQA (32/8) | não | 128k |
| Llama 3 70B | 2024 | 70B | 70B | RMSNorm | SwiGLU | RoPE | GQA (64/8) | não | 128k |
| Llama 3 405B | 2024 | 405B | 405B | RMSNorm | SwiGLU | RoPE | GQA (128/16) | não | 128k |
| Mistral 7B | 2023 | 7.2B | 7.2B | RMSNorm | SwiGLU | RoPE | GQA | não | 32k |
| Mixtral 8x7B | 2023 | 47B | 13B | RMSNorm | SwiGLU | RoPE | GQA | sim (8 especialistas, top-2) | 32k |
| Gemma 2 9B | 2024 | 9B | 9B | RMSNorm (pré+pós) | GeGLU | RoPE + deslizante | GQA | não | 8k |
| Qwen 2.5 72B | 2024 | 72B | 72B | RMSNorm | SwiGLU | RoPE (YaRN) | GQA (64/8) | não | 128k |
| DeepSeek V2 236B | 2024 | 236B | 21B | RMSNorm | SwiGLU | RoPE | MLA | sim (160 especialistas, top-6) | 128k |
| DeepSeek V3 | 2024 | 671B | 37B | RMSNorm | SwiGLU | RoPE | MLA | sim (256 especialistas, top-8) | 128k |
| Spark-X2.5 4B | 2026 | 4.1B | 4.1B | RMSNorm | GeGLU | RoPE + deslizante (3:1) | GQA (16/4), saída com porta | não | 1M |

Percorra as colunas. RMSNorm é universal. SwiGLU ou seu primo GeGLU é universal. RoPE é universal. GQA é universal acima de 7B, exceto quando substituído por MLA. MoE é o diferencial no topo da escala.

### Lendo um config.json

Configuração do Llama 3 8B:

```
{
  "hidden_size": 4096,
  "intermediate_size": 14336,
  "num_hidden_layers": 32,
  "num_attention_heads": 32,
  "num_key_value_heads": 8,
  "max_position_embeddings": 131072,
  "rope_theta": 500000.0,
  "rms_norm_eps": 1e-5,
  "vocab_size": 128256
}
```

Cada campo corresponde a algo que você já implementou.
Configurações mais novas adicionam alguns campos que alteram a aritmética, então a calculadora os lê quando estão presentes:

- `head_dim`: definido explicitamente quando não é `hidden_size / num_attention_heads`. O Gemma 2 9B tem hidden 3584 e 16 cabeças, mas `head_dim` 256, então sua projeção Q é 3584 x 4096, não quadrada.
- `tie_word_embeddings`: se o head de LM reutiliza a matriz de embedding. O Llama 3 8B não compartilha, o que dá 525M de parâmetros que você deixa de contar se contar o embedding apenas uma vez.
- `layer_types` e `sliding_window`: quais camadas atendem ao contexto completo e quais atendem apenas aos últimos W tokens.

- `hidden_size`: dimensão do embedding.
- `intermediate_size`: tamanho oculto do MLP (3.5x hidden -- matemática do SwiGLU).
- `num_hidden_layers`: profundidade da pilha.
- `num_attention_heads`: cabeças Q.
- `num_key_value_heads`: cabeças KV (GQA).
- `max_position_embeddings`: comprimento do contexto de treinamento.
- `rope_theta`: frequência base do RoPE. A Meta escalou do padrão de 10k para 500k para extrapolação de contexto longo.
- `rms_norm_eps`: estabilidade numérica.
- `vocab_size`: tokens.

Apenas a partir disso você calcula parâmetros totais, KV cache e pico de memória de ativação. Veja `code/main.py` para as fórmulas exatas.

### Orçamento de memória de ativação

As ativações dominam a memória de treinamento acima de alguns bilhões de parâmetros. A regra prática para pré-treinamento (com gradient checkpointing):

```
activation_mem ~ batch_size * seq_len * hidden_size * num_layers * bytes_per_element
```

Para Llama 3 8B com batch 1, seq 8192, BF16, 32 camadas, hidden 4096: cerca de 8 GB apenas para ativações com checkpointing, 40 GB sem ele. É por isso que flash-attention e ring-attention importam -- eles reescrevem o cálculo da atenção para que as ativações caibam.

### Orçamento de KV Cache

Para inferência no contexto máximo:

```
kv_cache = 2 * num_layers * num_kv_heads * head_dim * max_seq_len * bytes_per_element
```

Llama 3 8B em contexto de 128k, BF16, head_dim = hidden / num_heads = 128:
`2 * 32 * 8 * 128 * 131072 * 2 = 17.2 GB` por sequência.

Os pesos de 8B ocupam 16 GB em BF16. O KV cache para uma única sequência de 128k é maior que os pesos. Essa é a pressão de memória que impulsiona pesquisas em GQA, MLA e quantização de KV cache.

A fórmula assume que cada camada armazena em cache toda a sequência. Uma camada de janela deslizante só precisa dos últimos W tokens, então para modelos híbridos a soma é feita por camada:

```
kv_cache = 2 * num_kv_heads * head_dim * bytes_per_element
           * (full_layers * max_seq_len + sliding_layers * min(W, max_seq_len))
```

O Spark-X2.5 4B executa três camadas de janela deslizante ($W = 512$) para cada camada de atenção completa: 9 completas e 27 deslizantes de 36. Em seu contexto de 1M de tokens, isso dá cerca de 38,7 GB (36 GiB) por sequência em BF16. Se todas as 36 camadas armazenassem o contexto completo, seriam 154,6 GB (144 GiB). As camadas completas carregam quase todo o custo, razão pela qual a proporção de camadas completas para deslizantes é o primeiro número a ler em um modelo de contexto longo.

### Quando Cada Modelo Vence

- **Única GPU de 80GB, sem MoE**: Llama 3 8B, Mistral 7B, Gemma 2 9B. Fáceis de servir, amplo suporte de ferramentas.
- **Nó único (8x80GB), grande capacidade**: Llama 3 70B, Qwen 2.5 72B. Maior capacidade aberta densa.
- **Maior capacidade aberta, aceitando complexidade de MoE**: DeepSeek V3, Mixtral 8x22B. Melhor capacidade por FLOP ativo.
- **Necessidades de contexto longo**: Llama 3 (128k com escalonamento RoPE), DeepSeek (vantagem do MLA).
- **Serving de baixa latência**: Gemma 2 9B (janela deslizante reduz a computação em contexto longo).
- **Contexto longo com orçamento de memória pequeno**: modelos híbridos de janela deslizante como o Spark-X2.5 4B, onde apenas um quarto das camadas paga pelo contexto completo.

```figure
rmsnorm-vs-layernorm
```

## Construa na prática

O código da lição é uma calculadora. Dado qualquer `config.json`, ela imprime a contagem de parâmetros por componente, o KV cache no contexto máximo, a razão do MLP SwiGLU e um veredito curto sobre a arquitetura (denso / GQA / MLA / MoE).

```python
config = {
    "hidden_size": 4096, "intermediate_size": 14336,
    "num_hidden_layers": 32, "num_attention_heads": 32,
    "num_key_value_heads": 8, "vocab_size": 128256,
    "max_position_embeddings": 131072,
}
```

O script percorre a arquitetura campo por campo, calcula contagens de parâmetros para embedding, atenção (com redução GQA e um `head_dim` explícito quando a configuração define um), MLP (com expansão SwiGLU ou GeGLU), layernorms e o head de LM quando não está compartilhado com o embedding. Em seguida, calcula o KV cache no comprimento de contexto declarado, camada por camada para que camadas de janela deslizante fiquem limitadas à sua janela, e imprime um resumo.

Para os modelos densos, os totais correspondem exatamente às contagens de parâmetros publicadas: Llama 3 8B resulta em 8.030.261.248, Gemma 2 9B em 9.241.705.984 e Spark-X2.5 4B em 4.112.079.360. O Qwen 2.5 72B difere por 819.200, o que é o Exercício 1.

Veja `code/main.py` para a implementação.

## Use na prática

Execute a calculadora nas configurações de Llama 3 8B, Mistral 7B, Mixtral 8x7B e DeepSeek V3 incluídas no script. Compare os detalhamentos de parâmetros. Observe que os modelos MoE têm uma contagem total de parâmetros que supera em muito os modelos densos, mas uma contagem de parâmetros ativos que muitas vezes é menor. Observe que o KV cache do DeepSeek V3 é menor que o do Llama 3 405B apesar de ter mais parâmetros totais -- isso é o MLA em ação.

Em seguida, compare o Gemma 2 9B e o Spark-X2.5 4B. Para ambos, o script imprime o KV cache que ele realmente precisa e o KV cache que precisaria se todas as camadas fossem de atenção completa. O Gemma 2 alterna 1:1 em um contexto de 8k, então a economia é modesta. O Spark-X2.5 faz 3:1 com uma janela de 512 tokens em 1M, então a economia é de 4x.

Depois, insira uma configuração de qualquer modelo que você tenha localmente, leia o resumo e decida se ele cabe na sua GPU.

## Entregue

Esta lição produz `outputs/skill-open-model-picker.md`. Dado um alvo de implantação (tipo de GPU, VRAM, comprimento de contexto, orçamento de latência) e um perfil de tarefa (chat, código, raciocínio, contexto longo), ela recomenda um modelo aberto, um esquema de quantização da Lição 11 e uma stack de inferência da Lição 12, com raciocínio explícito sobre os seis botões arquiteturais.

## Exercícios

1. Leia a configuração do Qwen 2.5 72B no HuggingFace. Calcule os parâmetros totais do zero. Compare com o valor reportado pelo HF e identifique de onde vem qualquer delta (arredondamento de head dim, fator de compartilhamento de KV, etc.).

2. O DeepSeek V3 usa 256 especialistas com roteamento top-8. Calcule a proporção de especialistas ativados em relação ao total de especialistas e compare com o top-2 de 8 do Mixtral 8x7B. O que a mudança de esparso (25%) para mais densamente esparso (3%) implica sobre capacidade por FLOP?

3. Calcule o KV cache para o Llama 3 405B em contexto de 128k em FP8 e BF16. Em FP8 é metade do número em BF16. Quantas sequências paralelas você consegue servir em um único nó 8xH100 (80GB cada = 640GB total, menos a memória dos pesos)?

4. O Gemma 2 alterna camadas de atenção completa e atenção por janela deslizante. Escreva a matemática para o KV cache quando metade das camadas usa uma janela deslizante de 4096 tokens em vez do contexto completo. Quanta memória isso economiza em um contexto total de 8k?

5. Encontre um modelo aberto de fronteira recente que foi lançado após esta lição ser escrita. Identifique quais dos seis botões ele escolheu e se introduziu um sétimo botão. O currículo parecerá desatualizado no momento em que uma nova arquitetura for lançada -- o objetivo é atualizar sua tabela sem reconstruir seu modelo mental.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| RMSNorm | "LayerNorm sem a média" | Normaliza apenas pela raiz da média quadrática, com uma escala aprendida — mais barato e comparável ao LayerNorm |
| RoPE | "Posições rotativas" | Rotaciona cada vetor Q e K em pares 2D por um ângulo que depende da posição — extrapola além do comprimento de treinamento com truques de escalonamento |
| SwiGLU | "A nova ativação do MLP" | Unidade linear com porta usando Swish: `(xW1) * sigmoid(xW1) * xV` — padrão em todo modelo aberto de 2024+ |
| GQA | "Atenção meio-termo" | Grouped-Query Attention: G grupos de cabeças Q compartilham uma cabeça K e uma V — reduz o KV cache sem a perda de acurácia do MQA |
| MLA | "A atenção da DeepSeek" | Multi-Head Latent Attention: comprime K/V em um latente compartilhado de baixo posto, descomprime por cabeça — menor KV cache para modelos grandes |
| MoE | "Especialistas esparsos" | Mixture of Experts: N MLPs por bloco, roteador escolhe top-k por token — parâmetros totais enormes, parâmetros ativos pequenos |
| Roteamento top-k | "Escolher k especialistas por token" | O roteador calcula uma pontuação por especialista e ativa os k maiores — k típico é 2 (Mixtral) a 8 (DeepSeek) |
| YaRN | "Esticar o RoPE" | Yet another RoPE extension — interpola ângulos rotativos para estender o contexto de 8k para 128k+ em tempo de inferência |
| Atenção por janela deslizante | "Não atender a tudo" | Cada token atende apenas aos últimos $W$ tokens — limita o custo de atenção a $O(W)$ por token, usado no Gemma 2 e nos primeiros Mistral |
| Parâmetros ativos | "O que roda por token" | Para modelos MoE, a contagem de parâmetros que passa por um forward pass por token (muito menor que parâmetros totais) — governa os FLOPs por token |

## Leitura complementar

- [Dubey et al., 2024 -- "The Llama 3 Herd of Models"](https://arxiv.org/abs/2407.21783) -- a referência arquitetural e de treinamento para a família densa Llama 3
- [DeepSeek-AI, 2024 -- "DeepSeek-V3 Technical Report"](https://arxiv.org/abs/2412.19437) -- MLA mais balanceamento de carga sem perda auxiliar mais MoE de 671B
- [Jiang et al., 2024 -- "Mixtral of Experts"](https://arxiv.org/abs/2401.04088) -- o paper canônico de modelo aberto MoE
- [Su et al., 2021 -- "RoFormer: Enhanced Transformer with Rotary Position Embedding"](https://arxiv.org/abs/2104.09864) -- o paper do RoPE
- [Shazeer, 2020 -- "GLU Variants Improve Transformer"](https://arxiv.org/abs/2002.05202) -- SwiGLU, GeGLU e afins
- [Ainslie et al., 2023 -- "GQA: Training Generalized Multi-Query Transformer Models"](https://arxiv.org/abs/2305.13245) -- o paper do GQA
- [Gemma 2 Team, 2024 -- "Gemma 2: Improving Open Language Models at a Practical Size"](https://arxiv.org/abs/2408.00118) -- atenção híbrida completa+deslizante, pré+pós-norm
- [Qwen Team, 2024 -- "Qwen 2.5 Technical Report"](https://arxiv.org/abs/2412.15115) -- extensão de contexto YaRN e receitas de treinamento de contexto longo
