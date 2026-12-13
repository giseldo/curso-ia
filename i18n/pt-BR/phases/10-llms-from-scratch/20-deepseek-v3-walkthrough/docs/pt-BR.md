# Guia de Arquitetura do DeepSeek-V3

> A Fase 10 · Lição 14 nomeou os seis botões arquiteturais que todo modelo aberto gira. O DeepSeek-V3 (dezembro de 2024, 671B de parâmetros totais, 37B ativos) gira todos os seis e adiciona mais quatro: Multi-Head Latent Attention, balanceamento de carga sem perda auxiliar, Multi-Token Prediction e treinamento com DualPipe. Esta lição lê a arquitetura do DeepSeek-V3 de cima a baixo e deriva cada contagem de parâmetros a partir da configuração publicada. Ao final você saberá explicar por que a razão 671B/37B é a aposta certa e por que MLA + MoE juntos superam qualquer um deles isoladamente na fronteira.

**Tipo:** Learn
**Linguagens:** Python (stdlib, calculadora de parâmetros), Rust
**Pré-requisitos:** Fase 10 · 14 (guias de modelos abertos), Fase 10 · 17 (NSA), Fase 10 · 18 (MTP), Fase 10 · 19 (DualPipe)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Ler a configuração do DeepSeek-V3 de cima a baixo e explicar cada campo em termos dos seis botões do GPT-2 mais quatro adições específicas da DeepSeek.
- Derivar a contagem total de parâmetros (671B), a contagem de parâmetros ativos (37B) e os componentes que contribuem para cada uma.
- Calcular a pegada de KV cache do MLA em contexto de 128k e comparar com o que um modelo denso de mesmos parâmetros ativos com GQA pagaria.
- Enunciar as quatro inovações específicas da DeepSeek (MLA, MTP, roteamento sem perda auxiliar, DualPipe) e nomear qual parte da arquitetura ou stack de treinamento cada uma visa.

## O problema

O DeepSeek-V3 é o primeiro modelo aberto de fronteira cuja arquitetura é significativamente diferente da família Llama. O Llama 3 405B é "GPT-2 com seis botões girados". O DeepSeek-V3 é GPT-2 com todos os seis botões mais quatro. Ler a configuração do Llama 3 é um aquecimento para ler a configuração do DeepSeek, mas a estrutura profunda — o formato do bloco de atenção, a lógica de roteamento, o objetivo em tempo de treinamento — é diferente o suficiente para que você precise de um guia separado.

O retorno de aprendê-la: o lançamento de pesos abertos do DeepSeek-V3 mudou o que significa "capacidade de fronteira" em modelos abertos. A arquitetura é o modelo (blueprint) que muitas execuções de treinamento de 2026 estão copiando. Entendê-la é requisito básico para qualquer função que toque treinamento ou inferência de LLMs de fronteira.

## O conceito

### O núcleo invariante, novamente

O DeepSeek-V3 continua sendo autorregressivo. Ele continua empilhando blocos decodificadores. Cada bloco ainda tem atenção mais MLP mais dois RMSNorms. Ele ainda usa SwiGLU no MLP. Ele ainda usa RoPE. Pre-norm. Embeddings com pesos compartilhados. Mesma linha de base de qualquer Llama ou Mistral.

### A reviravolta: MLA em vez de GQA

Da Fase 10 · 14 você sabe que o GQA encolhe o KV cache compartilhando K e V entre grupos de cabeças Q. A Multi-Head Latent Attention (MLA) vai além: K e V são comprimidos em uma representação latente compartilhada de baixo posto (o `kv_lora_rank`) e depois descomprimidos por cabeça na hora (on the fly). O KV cache armazena apenas o latente — tipicamente 512 floats por token por camada, não 8 x 128 = 1024 floats.

Em contexto de 128k, o DeepSeek-V3 com MLA (um latente compartilhado `c^{KV}` por token por camada; K e V são ambos derivados desse latente por meio de up-projections que podem ser absorvidas na multiplicação de matrizes subsequente):

```
kv_cache = num_layers * kv_lora_rank * max_seq_len * bytes_per_element
         = 61 * 512 * 131072 * 2
         = 7.6 GB
```

Uma linha de base hipotética com GQA (formato Llama 3 70B, 8 cabeças KV, dimensão da cabeça 128) pagaria:

```
kv_cache = 2 * 61 * 8 * 128 * 131072 * 2
         = 30.5 GB
```

O MLA é 4x menor que um cache GQA no estilo Llama-3-70B em contexto de 128k.

O compromisso: o MLA adiciona um passo de descompressão por computação de atenção (por cabeça). A computação extra é pequena comparada à largura de banda economizada. Ganho líquido para inferência de contexto longo.

### O roteamento: balanceamento de carga sem perda auxiliar

Roteadores MoE decidem quais top-k especialistas processam cada token. Um roteador ingênuo concentra trabalho demais em poucos especialistas, deixando outros ociosos. Correção padrão: adicionar um termo de perda auxiliar que penaliza o desbalanceamento de carga. Isso funciona, mas degrada ligeiramente o desempenho na tarefa principal.

O DeepSeek-V3 introduz um esquema sem perda auxiliar. Termos de viés (bias) por especialista são adicionados aos logits do roteador, ajustados durante o treinamento por uma regra simples: se o especialista `e` está sobrecarregado, diminua `bias_e`; se está subutilizado, aumente-o. Sem termo de perda extra. O treinamento permanece limpo. A carga dos especialistas permanece balanceada.

Efeito na perda principal: nenhum mensurável. Efeito na arquitetura MoE: mais limpa, sem hiperparâmetro de perda auxiliar para ajustar.

### O MTP: treinamento mais denso + rascunho gratuito

Da Fase 10 · 18 você sabe que o DeepSeek-V3 adiciona D=1 módulo MTP que prevê o token duas posições à frente. Na inferência, o módulo treinado é reaproveitado como um rascunho de decodificação especulativa com mais de 80% de aceitação. No treinamento, cada estado oculto é supervisionado em D+1 = 2 alvos, fornecendo um sinal mais denso.

Parâmetros: 14B em cima dos 671B principais. Sobrecarga: 2,1%.

### O treinamento: DualPipe

Da Fase 10 · 19 você sabe que o DualPipe é um pipeline bidirecional que sobrepõe chunks forward e backward com comunicações all-to-all entre nós. Na escala de 2.048 H800 do DeepSeek-V3, ele recupera cerca de 245 mil horas de GPU que o 1F1B teria perdido para bolhas de pipeline.

### A configuração, campo por campo

Aqui está a configuração do DeepSeek-V3 (simplificada):

```
hidden_size: 7168
intermediate_size: 18432   (tamanho oculto do MLP denso, usado nas primeiras camadas)
moe_intermediate_size: 2048 (tamanho oculto do MLP dos especialistas)
num_hidden_layers: 61
first_k_dense_layers: 3    (primeiras 3 camadas usam MLP denso)
num_attention_heads: 128
num_key_value_heads: 128   (formalmente igual a num_heads no MLA, mas
                           a compressão real está em kv_lora_rank)
kv_lora_rank: 512          (dimensão latente do MLA)
num_experts: 256            (contagem de especialistas MoE por bloco)
num_experts_per_tok: 8      (roteamento top-8)
shared_experts: 1           (especialista compartilhado sempre ativo por bloco)
max_position_embeddings: 163840
rope_theta: 10000.0
vocab_size: 129280
mtp_module: 1               (1 módulo MTP na profundidade 1)
```

Analise-a:

- `hidden_size=7168`: dimensão do embedding.
- `num_hidden_layers=61`: profundidade total de blocos.
- `first_k_dense_layers=3`: os primeiros 3 blocos usam um MLP denso de tamanho 18432. Os 58 restantes usam MoE.
- `num_attention_heads=128`: 128 cabeças de query.
- `kv_lora_rank=512`: K e V são comprimidos para esta dimensão latente e descomprimidos por cabeça.
- `num_experts=256, num_experts_per_tok=8`: cada bloco MoE tem 256 especialistas, roteia top-8.
- `shared_experts=1`: além dos 256 especialistas roteados, 1 especialista sempre ativo contribui para cada token. Pense nele como um "piso denso" que garante que todo token receba algo confiável.
- `moe_intermediate_size=2048`: tamanho oculto do MLP de cada especialista. Menor que o MLP denso porque existem 256 deles.

### Contabilidade de parâmetros

O cálculo completo está em `code/main.py`. O resumo:

- Embedding: `vocab * hidden = 129280 * 7168 = ~0.93B`.
- Primeiros 3 blocos densos: atenção com MLA (~84M por bloco na contagem simplificada da calculadora) + MLP SwiGLU denso (`3 * 7168 * 18432 = ~396M` por bloco) + norms. Cerca de 1,4B no total.
- 58 blocos MoE: atenção com MLA (~84M) + 256 especialistas roteados (`3 * 7168 * 2048 = ~44M` cada) + 1 especialista compartilhado (~44M) + roteador + norms. Cerca de 11,4B por bloco, incluindo todos os especialistas. Cerca de 661B para os 58 blocos MoE.
- Módulo MTP: o módulo publicado tem 14B. A calculadora usa um substituto denso de ~0,8B.

Total geral: a calculadora chega a ~664B contra os 671B publicados para o modelo principal. O checkpoint no Hugging Face tem 685B porque soma o módulo MTP de 14B em cima dos 671B. A diferença restante de ~1% vem de simplificações: a calculadora pula as dimensões RoPE desacopladas no MLA, o head de saída não compartilhado e alguns tensores pequenos.

Parâmetros ativos por forward:

- Atenção: 84M por camada * 61 = ~5,1B (todas as camadas disparam).
- MLP ativo: primeiras 3 camadas densas (`3 * 396M = ~1.2B`), 58 camadas MoE cada uma ativa com 8 especialistas roteados + 1 compartilhado (`9 * 44M = ~396M` por camada, ~23B no total). Cerca de 24B ao todo.
- Embedding + norms: ~0,9B.
- Total ativo: ~30B pela calculadora contra os 37B publicados. A maior parte da diferença está na atenção: o MLA completo, com suas dimensões RoPE e cabeças de query e key mais largas, é maior que a contagem simplificada. O módulo MTP não entra na conta dos 37B.

### A razão 671B / 37B

Razão de esparsidade de 18x (parâmetros ativos são 5,5% do total). O DeepSeek-V3 é o modelo MoE de fronteira mais esparso que já lançou pesos abertos. O Mixtral 8x7B na razão 13/47 (28%) é muito mais denso. O Llama 4 Maverick na razão 17B/400B (4,25%) é comparável. A aposta da DeepSeek: na escala de fronteira, mais especialistas com menor razão de ativação produzem melhor qualidade por FLOP ativo.

### Onde o DeepSeek-V3 se situa

| Modelo | Total | Ativos | Razão | Atenção | Ideias novas |
|--------|-------|--------|-------|---------|--------------|
| Llama 3 70B | 70B | 70B | 100% | GQA 64/8 | — |
| Llama 4 Maverick | 400B | 17B | 4.25% | GQA | — |
| Mixtral 8x22B | 141B | 39B | 27% | GQA | — |
| DeepSeek V3 | 671B | 37B | 5.5% | MLA 512 | MLA + MTP + aux-free + DualPipe |
| Qwen 2.5 72B | 72B | 72B | 100% | GQA 64/8 | Extensão YaRN |

### A sequência: R1, V4

O DeepSeek-R1 (2025) é uma execução de treinamento de raciocínio sobre o backbone V3. O R1 usa a mesma arquitetura. O que mudou foi a receita de pós-treinamento (RL em larga escala em tarefas verificáveis), não a arquitetura de pré-treinamento.

Espera-se que o DeepSeek-V4 (se for lançado) mantenha MLA + MoE + MTP e adicione DSA (DeepSeek Sparse Attention), o sucessor do NSA da Fase 10 · 17. A linhagem é estável: inovações em nível de arquitetura se acumulam; cada versão gira botões adicionais.

```figure
moe-routing
```

## Use na prática

`code/main.py` é a calculadora de parâmetros especializada no formato do DeepSeek-V3. Execute-a, compare sua saída com os números do artigo e use-a em variantes hipotéticas (256 especialistas vs 512, top-8 vs top-16, posto MLA 512 vs 1024).

O que observar:

- Contagem total de parâmetros vs 671B publicados.
- Contagem de parâmetros ativos vs 37B publicados.
- KV cache em contexto de 128k — a comparação MLA vs GQA.
- Detalhamento por camada para ver para onde o orçamento de parâmetros realmente vai.

## Entregue

Esta lição produz `outputs/skill-deepseek-v3-reader.md`. Dado um modelo da família DeepSeek (V3, R1 ou qualquer variante futura), ela produz uma leitura de arquitetura componente por componente que nomeia cada campo da configuração, deriva contagens de parâmetros por componente e identifica quais das quatro inovações específicas da DeepSeek o modelo usa.

## Exercícios

1. Execute `code/main.py`. Compare a estimativa de parâmetros totais da calculadora com os 671B publicados e identifique de onde vem a diferença. A Seção 2 do artigo tem o detalhamento completo.

2. Modifique a configuração para usar posto MLA 256 em vez de 512. Calcule o tamanho resultante do KV cache em contexto de 128k. Qual redução percentual isso compra e a que custo para a expressividade por cabeça?

3. Compare o roteamento (256 especialistas, top-8) do DeepSeek-V3 a uma variante hipotética (512 especialistas, top-8). Os parâmetros totais crescem; os parâmetros ativos permanecem iguais. O que a capacidade extra de especialistas compra em teoria e quanto custa na inferência?

4. Leia a Seção 2.1 do relatório técnico do DeepSeek-V3 (arXiv:2412.19437) sobre o MLA. Explique em três frases por que as matrizes de descompressão de K e V podem ser "absorvidas" na multiplicação de matrizes subsequente para eficiência em tempo de inferência.

5. O DeepSeek-V3 usa treinamento FP8 para a maioria das operações. Calcule a economia de memória do FP8 vs BF16 para armazenar os pesos de 671B. Como isso se cruza com o orçamento de treinamento de 14,8T de tokens?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| MLA | "Multi-Head Latent Attention" | Comprime K e V em um latente compartilhado de baixo posto (`kv_lora_rank`, tipicamente 512), descomprime por cabeça na hora; o KV cache armazena apenas o latente |
| kv_lora_rank | "Dimensão de compressão do MLA" | O tamanho do latente compartilhado para K e V; o DeepSeek-V3 usa 512 |
| First k dense layers | "Camadas iniciais ficam densas" | As primeiras camadas do modelo MoE pulam o roteador MoE e executam um MLP denso para estabilidade |
| num_experts_per_tok | "Roteamento top-k" | Quantos especialistas roteados disparam por token; o DeepSeek-V3 usa 8 |
| Especialistas compartilhados | "Especialistas sempre ligados" | Especialistas que processam todo token independentemente do roteamento; o DeepSeek-V3 usa 1 |
| Roteamento sem perda auxiliar | "Balanceamento de carga ajustado por viés" | Termos de viés por especialista ajustados durante o treinamento para manter a carga dos especialistas balanceada sem adicionar um termo de perda |
| Módulo MTP | "Head de predição extra" | Bloco transformer que prevê $t+2$ a partir de $h^{(1)}$ e $E(t+1)$; treinamento mais denso, rascunho gratuito de decodificação especulativa |
| DualPipe | "Pipeline bidirecional" | Agendamento de treinamento que sobrepõe computação forward/backward com all-to-all entre nós |
| Razão de parâmetros ativos | "Esparsidade" | `active_params / total_params`; o DeepSeek-V3 atinge 5,5% |
| Treinamento FP8 | "Treinamento de 8 bits" | Armazenamento de treinamento e muitas operações de computação em FP8; reduz a memória aproximadamente pela metade vs BF16 a um pequeno custo de qualidade |

## Leitura complementar

- [DeepSeek-AI — DeepSeek-V3 Technical Report (arXiv:2412.19437)](https://arxiv.org/abs/2412.19437) — o documento completo de arquitetura, treinamento e resultados
- [DeepSeek-V3 model card on Hugging Face](https://huggingface.co/deepseek-ai/DeepSeek-V3) — arquivos de configuração e notas de implantação
- [DeepSeek-V2 paper (arXiv:2405.04434)](https://arxiv.org/abs/2405.04434) — o predecessor que introduziu o MLA
- [DeepSeek-R1 paper (arXiv:2501.12948)](https://arxiv.org/abs/2501.12948) — o sucessor de treinamento de raciocínio sobre a arquitetura do V3
- [Native Sparse Attention (arXiv:2502.11089)](https://arxiv.org/abs/2502.11089) — a direção futura para a atenção da família DeepSeek
- [DualPipe repository](https://github.com/deepseek-ai/DualPipe) — a referência de agendamento de treinamento
