# Por que Transformers — Os problemas das RNNs

> RNNs processam tokens um de cada vez. Transformers processam todos os tokens de uma só vez. Essa única aposta arquitetural mudou todas as curvas de escala em deep learning depois de 2017.

**Tipo:** Aprender
**Linguagens:** Python
**Pré-requisitos:** Fase 3 (Núcleo de Deep Learning), Fase 5 · 09 (Sequence-to-Sequence), Fase 5 · 10 (Mecanismo de Atenção)
**Tempo:** ~45 minutos

## O problema

Antes de 2017, todo modelo de sequência estado da arte no planeta — linguagem, tradução, fala — era uma rede neural recorrente. LSTMs e GRUs venceram benchmarks de tradução equivalentes ao ImageNet por meia década. Eram a única ferramenta que existia.

Elas tinham três fraquezas fatais. A computação sequencial significava que não era possível paralelizar ao longo do eixo do tempo: o token `t+1` precisa do estado oculto do token `t`. Uma sequência de 1.024 tokens significava 1.024 passos em série em uma GPU capaz de executar 1.000.000 de operações de ponto flutuante por ciclo. O tempo de treinamento crescia linearmente com o comprimento da sequência em um hardware projetado para paralelismo.

O desvanecimento de gradientes (vanishing gradients) fazia com que a informação de 50 tokens atrás já chegasse comprimida por 50 não linearidades. Unidades recorrentes com portas (LSTM, GRU) suavizaram essa compressão, mas nunca a eliminaram. Dependências de longo alcance — "o livro que li no verão passado em um avião para Kyoto era…" — falhavam rotineiramente.

Estados ocultos de largura fixa significavam que o encoder comprimia toda a sequência de origem em um único vetor antes que o decoder visse qualquer coisa. Não importa se a origem tem 5 ou 500 tokens; o gargalo tem exatamente a mesma forma.

O artigo de 2017 "Attention Is All You Need" propôs algo radical: abandonar a recorrência por completo. Deixar cada posição atender a todas as outras posições em paralelo. Treinar em uma grande multiplicação de matrizes em vez de 1.024 multiplicações sequenciais.

O resultado domina todas as modalidades em 2026. Linguagem (GPT-5, Claude 4, Llama 4), visão (ViT, DINOv2, SAM 3), áudio (Whisper), biologia (AlphaFold 3), robótica (RT-2). O mesmo bloco, entradas diferentes.

## O conceito

![Computação sequencial de RNN vs atenção paralela de Transformer](../assets/rnn-vs-transformer.svg)

**Recorrência como gargalo.** Uma RNN calcula $h_t = f(h_{t-1}, x_t)$. Cada passo depende do anterior. Você não consegue calcular $h_5$ antes de $h_4$. Em GPUs modernas com mais de 10.000 núcleos paralelos, isso desperdiça 99% do silício em uma sequência longa.

**Atenção como broadcast.** A autoatenção calcula `output_i = sum_j(a_ij * v_j)` para cada par $(i, j)$ simultaneamente. Toda a matriz de atenção N×N é preenchida em uma única multiplicação de matrizes em lote (batched matmul). Nenhum passo depende do outro. As GPUs adoram isso.

**O ganho de velocidade não é uma constante.** É a diferença entre profundidade serial $O(N)$ e profundidade serial $O(1)$. Na prática, transformers treinam de 5 a 10× mais rápido por época no mesmo hardware em N=512, e a diferença aumenta com o comprimento da sequência até você atingir a barreira de memória $O(N^2)$ da atenção (que o Flash Attention resolveu depois — veja a Lição 12).

**O custo dos transformers.** A memória da atenção escala como $O(N^2)$. Para contexto de 2K, tudo bem. Para contexto de 128K, você precisa de janelas deslizantes (sliding windows), extrapolação de RoPE, tiling do Flash Attention ou variantes de atenção linear. A recorrência era $O(N)$ tanto em tempo quanto em memória; os transformers trocam tempo por memória e depois recuperam o tempo por meio do paralelismo.

**A mudança de viés indutivo (inductive bias).** RNNs assumem localidade e recência. Transformers não assumem nada — cada par é candidato à atenção. É por isso que transformers precisam de mais dados para treinar bem, mas escalam muito mais quando os têm. Chinchilla (2022) formalizou isso: dados tokens suficientes, um transformer sempre supera uma RNN com a mesma contagem de parâmetros.

```figure
rnn-vs-parallel
```

## Construa na prática

Nenhuma rede neural aqui — simulamos o gargalo central numericamente para que você sinta a diferença no seu notebook.

### Passo 1: medir a profundidade serial

Veja `code/main.py`. Construímos duas funções. Uma codifica uma sequência como uma cadeia de adições (serial, como uma RNN). Outra codifica como uma redução paralela (broadcast, como a atenção). Mesma matemática, grafo de dependências diferente.

```python
def rnn_style(xs):
    h = 0.0
    for x in xs:
        h = 0.9 * h + x   # não paraleliza: h depende do h anterior
    return h

def attention_style(xs):
    return sum(xs) / len(xs)  # cada x é independente
```

Cronometramos ambas em sequências de até 100.000 elementos. A versão RNN é $O(N)$ e usa um único pipeline de CPU. Mesmo em Python puro, a redução no estilo de atenção vence a partir de comprimento ≥ 1.000 porque o `sum()` do Python é implementado em C e itera sem sobrecarga do interpretador a cada passo.

### Passo 2: contar operações teóricas

Ambos os algoritmos fazem N adições. A diferença é a *profundidade de dependência* (dependency depth): quantas operações precisam acontecer em sequência antes que a próxima possa começar. Profundidade da RNN = N. Profundidade da atenção = log(N) com uma redução em árvore, ou 1 com um scan paralelo. A profundidade, não a contagem de operações, decide o tempo na GPU.

### Passo 3: escala empírica em sequências longas

Imprimimos uma tabela de tempos que torna visível a diferença $O(N)$. Em um notebook Mac de 2026, sequências abaixo de 1.000 elementos são rápidas demais para medir. Sequências de 100.000 mostram um scan linear limpo. Escale isso para um transformer de 16.384 tokens com um equivalente em LSTM de 12 camadas e você entende por que o tempo de treinamento era um bloqueio em 2016.

## Use na prática

Quando ainda escolher uma RNN em 2026:

| Situação | Escolha |
|----------|---------|
| Inferência em streaming, um token por vez, memória constante | RNN ou modelo de espaço de estados (Mamba, RWKV) |
| Sequências muito longas (>1M de tokens) onde a memória de atenção explode | Atenção linear, Mamba 2, Hyena |
| Dispositivo de borda (edge) sem acelerador de multiplicação de matrizes | RNN separável em profundidade ainda vence em FLOPs/watt |
| Qualquer outra coisa (treinamento, inferência em lote, contexto até 128K) | Transformer |

Modelos de espaço de estados (SSMs) como o Mamba são essencialmente RNNs com parametrização estruturada que lhes dá o melhor dos dois mundos: memória de scan $O(N)$ e treinamento paralelo via scan seletivo. Eles recuperam 90% da qualidade dos transformers com melhor escalabilidade em contexto longo. Em 2026, a maioria dos laboratórios de ponta treina modelos híbridos SSM+transformer (por exemplo, Jamba, Samba) — a recorrência não morreu, ela virou um componente.

## Entregue

Veja `outputs/skill-architecture-picker.md`. A skill escolhe uma arquitetura para um novo problema de sequência considerando comprimento, throughput e restrições de orçamento de treinamento. Ela deve sempre se recusar a recomendar uma RNN pura para treinamentos acima de 1B de tokens sem declarar o trade-off.

## Exercícios

1. **Fácil.** Pegue `rnn_style` de `code/main.py` e substitua o estado oculto escalar por um vetor de estados ocultos de comprimento 64. Meça novamente. Quanto a sobrecarga serial cresce com a dimensão do estado oculto?
2. **Médio.** Implemente uma soma de prefixos paralela (Hillis-Steele scan) em Python puro. Verifique se ela produz a mesma saída numérica que um scan serial no comprimento 1024. Conte a profundidade.
3. **Difícil.** Porte a redução no estilo de atenção para PyTorch na GPU. Cronometre ambas enquanto varia o comprimento da sequência de 64 a 65.536. Plote e explique o formato da curva.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Recorrência | "RNNs são sequenciais" | Computação em que o passo `t` depende do passo `t-1`, forçando execução serial ao longo do eixo do tempo. |
| Profundidade serial | "Quão fundo é o grafo" | Maior cadeia de operações dependentes; limita o tempo de execução mesmo em hardware infinito. |
| Atenção | "Deixa os tokens olharem uns para os outros" | Soma ponderada $\sum_j a_{ij} v_j$ onde $a_{ij}$ vem de uma pontuação de similaridade entre as posições $i$ e $j$. |
| Janela de contexto | "Quanto o modelo vê" | Número de posições que uma camada de atenção recebe como entrada; o custo quadrático de memória escala aqui. |
| Viés indutivo | "Suposições embutidas na arquitetura" | Conhecimento prévio sobre como os dados se parecem; CNNs assumem invariância à translação, RNNs assumem recência. |
| Modelo de espaço de estados | "RNN com álgebra por trás" | Recorrência parametrizada para treinamento paralelo via matrizes estruturadas de espaço de estados. |
| Gargalo quadrático | "Por que o contexto custa tão caro" | Memória da atenção = $O(N^2)$ no comprimento da sequência; Flash Attention esconde as constantes, não a escala. |

## Leitura complementar

- [Vaswani et al. (2017). Attention Is All You Need](https://arxiv.org/abs/1706.03762) — o artigo que acabou com a recorrência no NLP mainstream.
- [Bahdanau, Cho, Bengio (2014). Neural MT by Jointly Learning to Align and Translate](https://arxiv.org/abs/1409.0473) — onde a atenção nasceu, acoplada a uma RNN.
- [Hochreiter, Schmidhuber (1997). Long Short-Term Memory](https://www.bioinf.jku.at/publications/older/2604.pdf) — o artigo original da LSTM, para registro.
- [Gu, Dao (2023). Mamba: Linear-Time Sequence Modeling with Selective State Spaces](https://arxiv.org/abs/2312.00752) — a resposta recorrente moderna aos transformers.
