# Atenção Esparsa Nativa (DeepSeek NSA)

> Em 64k tokens, a atenção consome de 70 a 80% da latência de decodificação. Todo laboratório de modelos abertos tem um plano para resolver isso. O NSA da DeepSeek (melhor artigo da ACL 2025) é o que pegou: três ramos paralelos de atenção — tokens comprimidos de granularidade grossa, tokens seletivamente retidos de granularidade fina e janelas deslizantes para contexto local — combinados por meio de uma porta (gate) aprendida. É alinhado ao hardware (amigável a kernels), nativamente treinável (funciona no pré-treinamento, não acoplado apenas na inferência) e, em decodificações de 64k, roda mais rápido que o FlashAttention enquanto iguala ou supera a qualidade da atenção completa. Esta lição constrói os três ramos ponta a ponta e mostra por que a esparsidade é diferenciável de ponta a ponta.

**Tipo:** Build
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Fase 7 · 12 (KV cache, flash-attention), Fase 7 · 15 (variantes de atenção), Fase 10 · 16 (atenção diferencial)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enunciar os três ramos de atenção do NSA e o que cada um captura.
- Explicar por que o NSA é "nativamente treinável" enquanto métodos anteriores de atenção esparsa eram apenas para inferência.
- Calcular a economia de computação de atenção do NSA versus atenção completa em contexto de 64k como função do tamanho do bloco de compressão e do top-k de seleção.
- Implementar a combinação dos três ramos em Python stdlib em uma sequência sintética curta e verificar se os pesos do gate se comportam corretamente.

## O problema

A atenção completa no comprimento de sequência N custa tempo `O(N^2)` e KV cache `O(N)` por camada. Em 64k tokens, os números de computação e largura de banda de memória são catastróficos. Estimativa teórica medida no artigo do NSA: a atenção responde por 70-80% da latência total de decodificação em 64k. Tudo o que vem depois — TTFT, tokens/s, custo por milhão de tokens — é dominado pelo custo da atenção.

A atenção esparsa é a resposta óbvia. Tentativas anteriores caem em dois baldes. A esparsidade de padrão fixo (janela deslizante, espaçada/strided, local por bloco) descarta informação e falha em tarefas de recuperação de longo alcance. A esparsidade em tempo de inferência (poda de KV cache, H2O, StreamingLLM) é aplicada a um modelo pré-treinado em atenção densa e recupera apenas uma fração da aceleração potencial porque o modelo nunca foi solicitado a rotear informação pelo padrão esparso.

A Native Sparse Attention (Yuan et al., DeepSeek + PKU + UW, melhor artigo da ACL 2025, arXiv:2502.11089) faz ambos: um padrão de esparsidade que o modelo aprende durante o pré-treinamento, implementado como um algoritmo alinhado a kernels que realmente entrega a economia de computação na inferência. Daqui a dois anos, o NSA ou um descendente direto será a atenção padrão em todo modelo de fronteira de contexto longo.

## O conceito

### Três ramos paralelos

Para cada query, o NSA executa atenção três vezes, contra três visões diferentes do KV cache:

1. **Ramo comprimido.** Os tokens são agrupados em blocos de tamanho `l` (tipicamente 32 ou 64). Cada bloco é comprimido em um único token de resumo por meio de um pequeno MLP aprendido. A query atende sobre esses tokens comprimidos, obtendo uma visão de granularidade grossa de toda a sequência.

2. **Ramo selecionado.** Usando as pontuações de atenção do ramo comprimido, os top-k blocos mais relevantes para a query atual são identificados. Tokens de granularidade fina (não comprimidos) desses blocos são lidos e a query atende sobre todos eles. Pense na atenção do ramo comprimido como o sinal de roteamento para a seleção.

3. **Ramo de janela deslizante.** A query atende aos `W` tokens mais recentes (tipicamente 512) para contexto local. Este ramo captura os padrões de curto alcance ricos em estrutura (sintaxe, correferência local) que os outros dois podem perder.

As saídas dos três ramos são combinadas por meio de um gate aprendido por posição:

```math
\text{out} = g_{\text{cmp}} \cdot \text{out}_{\text{cmp}} + g_{\text{sel}} \cdot \text{out}_{\text{sel}} + g_{\text{win}} \cdot \text{out}_{\text{win}}
```

`g_cmp, g_sel, g_win` são pesos de gate vindos de um pequeno MLP sobre a query. Eles não precisam somar 1 — podem ponderar os ramos de forma independente.

### Por que isso é "nativamente treinável"

O passo de seleção (top-k blocos) é discreto. Operações discretas quebram o fluxo de gradientes. Trabalhos anteriores de atenção esparsa ou pulavam o backpropagation pela seleção (limitando o treinamento) ou usavam relaxações contínuas que não davam esparsidade real na inferência.

O NSA contorna isso: a atenção do ramo comprimido É uma atenção diferenciável de granularidade grossa em toda a sequência. A operação top-k apenas reutiliza as maiores pontuações de atenção do ramo comprimido para escolher quais blocos de granularidade fina carregar. Os gradientes chegam às pontuações do ramo comprimido por meio da própria saída do ramo comprimido, não por meio da escolha dos blocos. Dentro dos blocos escolhidos, a atenção sobre as chaves e valores selecionados é atenção comum, então a contribuição deles para a saída final também é diferenciável. A escolha do índice `top_k` em si não recebe gradiente: ela apenas controla quais blocos são carregados da memória.

É por isso que o NSA pode ser usado no pré-treinamento de ponta a ponta. O modelo aprende a rotear informação pelos três ramos em conjunto, produzindo um padrão esparso que na inferência realmente entrega a aceleração prometida.

### Kernel alinhado ao hardware

O kernel do NSA é projetado para hierarquias modernas de memória de GPU. O kernel carrega queries por grupos de GQA (loop externo), busca os blocos KV esparsos correspondentes por grupo (loop interno) e executa a atenção na SRAM. Como cada grupo de queries vê os mesmos blocos selecionados (a seleção é por grupo de queries, não por cabeça de query), os carregamentos de KV são amortizados ao longo do grupo. A intensidade aritmética permanece alta.

O artigo relata kernels Triton rodando 9x mais rápido que o FlashAttention em decodificações de 64k, com a razão de aceleração crescendo com o comprimento da sequência. Kernels de forward e backward são ambos fornecidos.

### O orçamento de computação

Seja `N` o comprimento da sequência, `l` o tamanho do bloco de compressão, `k` a contagem de seleção top-k, `w` a janela deslizante, `b` o tamanho do bloco selecionado (tipicamente igual a `l`).

- Ramo comprimido: `O(N/l)` chaves por query, logo `O(N * N / l)` no total.
- Ramo selecionado: `O(k * b)` chaves por query, logo `O(N * k * b)`.
- Ramo deslizante: `O(w)` chaves por query, logo `O(N * w)`.

Total: `O(N * (N/l + k*b + w))`.

Com `N = 64k, l = 64, k = 16, b = 64, w = 512`: o custo por query é `1000 + 1024 + 512 = 2536 chaves`. A atenção completa é `64000 chaves`. Redução de 25x na computação.

Com `N = 128k, l = 64, k = 16, b = 64, w = 512`: o custo por query é `2000 + 1024 + 512 = 3536 chaves`. A atenção completa é `128000 chaves`. Redução de 36x. O benefício cresce com o comprimento da sequência, que é exatamente o objetivo.

### Como se compara

| Método | Diferenciável | Aceleração real na inferência | Recuperação de longo alcance |
|--------|---------------|-------------------------------|------------------------------|
| Apenas janela deslizante | sim | sim | falha |
| Espaçada / esparsa por blocos | sim | sim | parcial |
| Poda de KV (H2O, StreamingLLM) | N/A (tempo de inferência) | sim | parcial |
| MoBA (Moonshot) | parcial | sim | boa |
| NSA | sim (nativamente) | sim (9x em 64k) | iguala atenção completa |

O MoBA (Moonshot, arXiv:2502.13189) foi publicado simultaneamente e adota uma abordagem semelhante de "três é melhor que um", aplicando o princípio de MoE aos blocos de atenção. NSA e MoBA são as duas arquiteturas a conhecer para pré-treinamento de contexto longo em 2026.

```figure
sliding-window-attention
```

## Construa na prática

`code/main.py` implementa os três ramos em uma sequência sintética curta e mostra:

- O MLP de compressão (uma linha de base simples de mean-pool é usada pela clareza pedagógica; o NSA real usa um MLP aprendido).
- A seleção de blocos top-k orientada pelas pontuações do ramo comprimido.
- A atenção por janela deslizante nos últimos `w` tokens.
- A combinação com gate.
- Uma impressão da contagem de computação comparando com a atenção completa.

### Passo 1: comprimir tokens em blocos

```python
def compress(K, l):
    n = len(K)
    n_blocks = (n + l - 1) // l
    out = []
    for b in range(n_blocks):
        start, end = b * l, min((b + 1) * l, n)
        block = K[start:end]
        summary = [sum(row[d] for row in block) / len(block) for d in range(len(K[0]))]
        out.append(summary)
    return out
```

### Passo 2: atenção do ramo comprimido

Execute a atenção softmax da query contra as chaves comprimidas. As pontuações do ramo comprimido servem também como o sinal para a seleção top-k.

### Passo 3: seleção de blocos top-k

Escolha os índices dos `k` blocos comprimidos com maior pontuação. Carregue os tokens originais não comprimidos desses blocos e execute a atenção sobre eles.

### Passo 4: atenção por janela deslizante

Pegue os últimos `w` tokens e execute a atenção padrão contra eles.

### Passo 5: gate + combinação

Um pequeno MLP sobre a query produz três pesos de gate. A saída final é uma soma ponderada das saídas dos três ramos.

### Passo 6: contagem de computação

Imprima o número de chaves atendidas por query para cada ramo e o total. Compare com `N` (atenção completa). Em uma sequência sintética de 1024 tokens com `l = 32, k = 4, w = 128`, o NSA vê `32 + 128 + 128 = 288` chaves por query contra 1024 na atenção completa — 3,5x menos.

## Use na prática

O NSA já está em operação no próprio pipeline de pré-treinamento de contexto longo da DeepSeek. Status de integração nas stacks públicas de inferência em abril de 2026:

- **Interno da DeepSeek**: nativo, pesos publicados usam NSA ou seu sucessor DSA (Deepseek Sparse Attention).
- **vLLM**: suporte experimental ao NSA em desenvolvimento para pesos DeepSeek-V3.x.
- **SGLang**: benchmarks de NSA publicados; caminho de produção segue o vLLM.
- **llama.cpp / CPU**: não suportado; a sobrecarga da decomposição de kernels não compensa na vazão de CPU.

Quando recorrer ao NSA:

- Execução de pré-treinamento ou treinamento contínuo visando contexto acima de 64k com um orçamento sério de computação.
- Inferência dos próprios checkpoints de contexto longo da DeepSeek. Os pesos são nativos em NSA.

Quando não usar:

- Servir um modelo existente pré-treinado com atenção densa. Você não consegue adaptar o NSA retroativamente sem treinamento contínuo.
- Contexto abaixo de 16k. A sobrecarga dos três ramos domina a economia.
- Chat interativo com batch 1. A decodificação sensível à latência se beneficia, mas apenas em contextos longos.

## Entregue

Esta lição produz `outputs/skill-nsa-integrator.md`. Dada uma especificação de execução de pré-treinamento de contexto longo, ela produz um plano de integração do NSA: tamanho do bloco de compressão, top-k, janela deslizante, largura do MLP de gate, escolha de kernel e as avaliações específicas de contexto longo que justificariam a mudança de arquitetura.

## Exercícios

1. Execute `code/main.py` em uma sequência sintética de 1024 tokens. Varie `(l, k, w)` entre três predefinições e imprima as contagens de computação. Identifique a predefinição que alcança a menor contagem de chaves por query mantendo 95% de recuperação (recall) em relação à atenção completa em um teste de agulha no palheiro.

2. Substitua o compressor de mean-pool por um pequeno MLP aprendido (2 camadas, hidden 32). Treine-o em uma tarefa sintética onde o sinal é a média de um bloco. Meça a diferença de perplexidade contra a linha de base de mean-pool em dados retidos.

3. Implemente o MLP de gate. Ele recebe a query como entrada e produz três escalares. Mostre que o gate se comporta de maneira sensata: ponderação quase uniforme em queries aleatórias, peso alto no ramo selecionado quando a query acerta um bloco distante no passado.

4. Calcule o orçamento de memória do KV cache para um modelo de 70B habilitado com NSA em contexto de 128k. Cabeças KV são 8, dimensão da cabeça 128, BF16. Compare com a atenção completa e com o MLA (a Fase 10 · 14 mostrou os números do MLA). Identifique o comprimento de sequência em que o KV cache do ramo de granularidade fina do NSA iguala a atenção completa.

5. Leia a Seção 4 do artigo do NSA (arXiv:2502.11089) e explique em três frases por que as pontuações de atenção do ramo comprimido são reutilizadas para a seleção top-k em vez de calcular uma pontuação de roteamento separada. Conecte a resposta ao fluxo de gradientes.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ramo comprimido | "Visão grossa" | Atenção sobre chaves com média por bloco que fornece contexto global em $O(N/l)$ chaves por query |
| Ramo selecionado | "Blocos top-k" | Atenção de granularidade fina sobre os `k` blocos com maiores pontuações no ramo comprimido |
| Janela deslizante | "Contexto local" | Atenção sobre os últimos `W` tokens para padrões de curto alcance |
| Treinabilidade nativa | "Pré-treinar com a esparsidade ligada" | O padrão de esparsidade é aprendido durante o pré-treinamento, não acoplado apenas na inferência |
| Tamanho do bloco de compressão l | "Tamanho do grupo para visão grossa" | Quantos tokens são mesclados em um resumo; 32-64 típico |
| Top-k | "Blocos a manter" | Número de blocos comprimidos cujos tokens não comprimidos são lidos; 16 típico |
| Janela deslizante W | "Raio de atenção local" | Tipicamente 512; menor prejudica coerência local, maior desperdiça computação |
| Gate de ramo | "Como misturar os três" | Saída de MLP por posição que pondera as contribuições dos três ramos |
| Alinhamento ao hardware | "Esparsidade amigável a kernels" | Padrão esparso escolhido para que o kernel real da GPU alcance a aceleração teórica |
| DSA | "Sucessor do NSA" | Deepseek Sparse Attention, a arquitetura que sucedeu o NSA na linhagem da DeepSeek |

## Leitura complementar

- [Yuan et al. — Native Sparse Attention: Hardware-Aligned and Natively Trainable Sparse Attention (arXiv:2502.11089, ACL 2025 Best Paper)](https://arxiv.org/abs/2502.11089) — o artigo original
- [DeepSeek-V3 Technical Report (arXiv:2412.19437)](https://arxiv.org/abs/2412.19437) — a família de arquiteturas que o NSA visa
- [Moonshot AI — MoBA: Mixture of Block Attention for Long-Context LLMs (arXiv:2502.13189)](https://arxiv.org/abs/2502.13189) — trabalho simultâneo, atenção estilo MoE sobre blocos
- [Beltagy et al. — Longformer: The Long-Document Transformer (arXiv:2004.05150)](https://arxiv.org/abs/2004.05150) — origens da janela deslizante
- [Xiao et al. — StreamingLLM: Efficient Streaming Language Models with Attention Sinks (arXiv:2309.17453)](https://arxiv.org/abs/2309.17453) — linha de base de esparsidade em tempo de inferência que o NSA supera
- [Dao et al. — FlashAttention-2 (arXiv:2307.08691)](https://arxiv.org/abs/2307.08691) — a linha de base de atenção completa que os kernels do NSA superam em 64k
