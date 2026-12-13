# GPT — Causal Language Modeling

> O BERT enxerga os dois lados. O GPT enxerga apenas o passado. A máscara triangular é a linha de código isolada mais consequente da IA moderna.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 02 (Autoatenção), Fase 7 · 05 (Transformer Completo), Fase 7 · 06 (BERT)
**Tempo:** ~75 minutos

## O problema

Um modelo de linguagem responde a uma única pergunta: dados os primeiros `t-1` tokens, qual é a distribuição de probabilidade sobre o token `t`? Treine nesse sinal — predição do próximo token — e você obtém um modelo capaz de gerar texto arbitrário um token por vez.

Para treiná-lo de ponta a ponta em uma sequência inteira em paralelo, você precisa que a predição de cada posição dependa apenas das posições anteriores. Caso contrário, o modelo trapaceia trivialmente olhando para a resposta.

A máscara causal faz isso. É uma única matriz triangular superior de valores `-inf` somada às pontuações de atenção antes do softmax. Depois do softmax, essas posições viram 0. Cada posição pode atender apenas a si mesma e às posições anteriores. E como você aplica isso uma vez à sequência inteira, você obtém N predições paralelas do próximo token em um único forward pass.

GPT-1 (2018), GPT-2 (2019), GPT-3 (2020), GPT-4 (2023), GPT-5 (2025), Claude, Llama, Qwen, Mistral, DeepSeek, Kimi — todos são transformers causais decoder-only com o mesmo laço central. O que os separa é qualidade dos dados, escala e refinamentos arquiteturais, e pós-treinamento (SFT, RLHF, DPO e seus sucessores).

## O conceito

![Máscara causal cria uma matriz de atenção triangular](../assets/causal-attention.svg)

### A máscara

Dada uma sequência de comprimento $N$, construa uma matriz $N \times N$:

```math
M_{ij} = \begin{cases} 0 & \text{if } j \le i \\ -\infty & \text{if } j > i \end{cases}
```

Some `M` às pontuações brutas de atenção antes do softmax. $\exp(-\infty) = 0$, então posições mascaradas contribuem com peso zero. Cada linha da matriz de atenção é uma distribuição de probabilidade apenas sobre posições anteriores.

Custo de implementação: uma chamada `torch.tril()`. Tempo de cálculo: nanossegundos. Impacto no campo: tudo.

### De onde vem o triângulo

A máscara geralmente é apresentada como um remendo acoplado à atenção. Faça a derivação na direção inversa e ela deixa de ser misteriosa: a atenção é o terceiro refinamento de uma média de prefixo, e o triângulo são os limites do laço dessa média, escritos como matriz.

**Estágio 1 — média de prefixo.** O resumo causal mais simples de uma sequência: a posição $i$ se torna a média das posições $0 \ldots i$. Como laço, isso é `out[i] = X[:i+1].mean(0)`. A mesma computação é uma única multiplicação de matrizes. Pegue uma matriz triangular inferior de uns, divida cada linha pela sua contagem, multiplique:

```python
import numpy as np

A = np.tril(np.ones((n, n)))
A = A / A.sum(axis=1, keepdims=True)
out = A @ X
```

A linha $i$ de $A$ é $[1/(i+1), \ldots, 1/(i+1), 0, \ldots, 0]$. Os zeros acima da diagonal são a causalidade. Nada sobre o futuro foi mascarado; o futuro nunca esteve na soma.

**Estágio 2 — pesos aprendidos.** Uma média uniforme trata todo token passado como igualmente relevante. Substitua os uns por uma matriz de pontuações aprendida `S`. Agora as linhas não somam mais um por construção, então normalize cada linha com softmax em vez de dividir pela contagem. O softmax nunca gera um zero exato, o que quebra a causalidade — a menos que as pontuações futuras entrem como `-inf`, porque `exp(-inf) = 0`:

```python
def softmax(x, axis):
    e = np.exp(x - np.max(x, axis=axis, keepdims=True))
    return e / e.sum(axis=axis, keepdims=True)

S = S + np.triu(np.full((n, n), -np.inf), k=1)
A = softmax(S, axis=1)
out = A @ X
```

Mesmo triângulo, mesma matriz estocástica por linha, mesma única multiplicação de matrizes. A máscara `-inf` não é maquinário novo. São as entradas zero do estágio 1, traduzidas para o domínio de entrada do softmax.

**Estágio 3 — pesos dependentes do conteúdo.** No estágio 2, `S` é fixa após o treinamento: a posição 7 sempre pondera a posição 3 da mesma forma, não importa o que os tokens digam. Deixe as pontuações dependerem dos próprios tokens: `S = Q @ K.T / sqrt(d_k)`. Nada mais muda. Máscara, softmax, matmul — idênticos.

Três estágios, um invariante: uma matriz triangular inferior estocástica por linha vezes a sequência. Média uniforme, pesos estáticos aprendidos, pesos dependentes do conteúdo. A máscara nunca foi adicionada à atenção. Ela sobreviveu da média.

```figure
mask-derivation
```

### Treinamento paralelo, inferência serial

Treinamento: passe toda a sequência `(N, d_model)` uma vez no forward pass, calcule N perdas de entropia cruzada (uma por posição), some, faça backprop. Paralelo ao longo da sequência. É por isso que o treinamento do GPT escala — você processa 1M de tokens em um lote em uma passada de GPU.

Inferência: você gera token por token. Passe `[t1, t2, t3]`, obtenha `t4`. Passe `[t1, t2, t3, t4]`, obtenha `t5`. Passe `[t1, t2, t3, t4, t5]`, obtenha `t6`. O KV cache (Lição 12) salva os estados ocultos de `t1…tn` para que você não os recalcule a cada passo. Mas a profundidade serial na inferência = comprimento da saída. Essa é a taxa autorregressiva e o motivo de a decodificação ser o gargalo de latência de todo LLM.

### A perda — deslocada por um (shift-by-one)

Dados os tokens `[t1, t2, t3, t4]`:

- Entrada: `[t1, t2, t3]`
- Alvos: `[t2, t3, t4]`

Para cada posição `i`, calcule `-log P(target_i | inputs[:i+1])`. Some. Essa é a entropia cruzada para toda a sequência.

Todo LM transformer de que você já ouviu falar treina nessa perda. Pré-treinamento, fine-tuning, SFT — mesma perda, dados diferentes.

### Estratégias de decodificação

Após o treinamento, as escolhas de amostragem importam mais do que as pessoas pensam.

| Método | O que faz | Quando usar |
|--------|-----------|-------------|
| Greedy | Argmax a cada passo | Tarefas determinísticas, completamento de código |
| Temperature | Divide logits por T, amostra | Tarefas criativas, T maior = mais diversidade |
| Top-k | Amostra apenas dos top-k tokens | Elimina caudas de baixa probabilidade |
| Top-p (nucleus) | Amostra do menor conjunto com prob acumulada ≥ p | Padrão 2020+; adapta-se ao formato da distribuição |
| Min-p | Mantém tokens com `p > min_p * max_p` | 2024+; melhor em rejeitar caudas longas que top-p |
| Speculative decoding | Modelo rascunho propõe N tokens, modelo grande verifica | Redução de latência de 2–3× com mesma qualidade |

Em 2026, min-p + temperature 0.7 é um padrão razoável para modelos de pesos abertos. Speculative decoding é requisito básico para qualquer stack de inferência em produção.

### O que fez a "receita GPT" funcionar

1. **Decoder-only.** Sem sobrecarga de encoder. Uma passagem de atenção + FFN por camada.
2. **Escala.** 124M → 1,5B → 175B → trilhões. Leis de escala Chinchilla (Lição 13) dizem como gastar computação.
3. **In-context learning.** Emergiu por volta de 6B–13B. O modelo consegue seguir exemplos few-shot sem fine-tuning.
4. **RLHF.** Pós-treinamento em preferências humanas converteu texto bruto pré-treinado em assistentes de chat.
5. **Pre-norm + RoPE + SwiGLU.** Treinamento estável em escala.

A arquitetura central não mudou muito desde o GPT-2. Tudo de interessante aconteceu em dados, escala e pós-treinamento.

```figure
causal-mask
```

## Construa na prática

### Passo 1: a máscara causal

Veja `code/main.py`. Uma linha:

```python
def causal_mask(n):
    return [[0.0 if j <= i else float("-inf") for j in range(n)] for i in range(n)]
```

Some às pontuações de atenção antes do softmax. Esse é o mecanismo inteiro.

### Passo 2: um modelo estilo GPT de 2 camadas

Empilhe dois blocos de decoder (autoatenção mascarada + FFN, sem atenção cruzada). Adicione um embedding de token, uma codificação posicional e um unembedding (compartilhado com a matriz de embedding de tokens — um truque padrão desde o GPT-2).

### Passo 3: predição do próximo token, ponta a ponta

Em um vocabulário simples de 20 tokens, produza logits em cada posição. Calcule a perda de entropia cruzada contra o alvo deslocado por um. Sem gradiente — esta é uma verificação de sanidade do forward pass.

### Passo 4: amostragem

Implemente greedy, temperature, top-k, top-p, min-p. Execute cada um em um prompt fixo e compare as saídas. Uma função de amostragem tem 10 linhas.

## Use na prática

PyTorch, idioma de 2026:

```python
from transformers import AutoModelForCausalLM, AutoTokenizer
model = AutoModelForCausalLM.from_pretrained("meta-llama/Llama-3.2-3B-Instruct")
tok = AutoTokenizer.from_pretrained("meta-llama/Llama-3.2-3B-Instruct")

prompt = "Attention is all you need because"
inputs = tok(prompt, return_tensors="pt")
out = model.generate(
    **inputs,
    max_new_tokens=64,
    temperature=0.7,
    top_p=0.9,
    do_sample=True,
)
print(tok.decode(out[0]))
```

Por baixo dos panos, `generate()` executa o forward pass, extrai os logits da posição final, amostra o próximo token, anexa e repete. Todo stack de inferência de LLM em produção (vLLM, TensorRT-LLM, llama.cpp, Ollama, MLX) implementa o mesmo laço com otimização pesada — prefill em lote, continuous batching, paginação de KV cache, speculative decoding.

**GPT vs BERT, uma linha cada:** GPT prevê $P(x_t \mid x_{<t})$. BERT prevê $P(x_{\text{masked}} \mid x_{\text{unmasked}})$. A função de perda determina se o modelo consegue gerar.

## Entregue

Veja `outputs/skill-sampling-tuner.md`. A skill escolhe parâmetros de amostragem para uma nova tarefa de geração e sinaliza quando decodificação determinística é necessária.

## Exercícios

1. **Fácil.** Execute `code/main.py` e verifique se a matriz de atenção causal é triangular inferior após o softmax. Verificação pontual: a linha 3 deve ter pesos apenas nas colunas 0–3.
2. **Médio.** Implemente beam search com largura 4. Compare a perplexidade de beam-4 vs greedy em 10 prompts curtos. O beam sempre vence? (Dica: geralmente para tradução, não para chat aberto.)
3. **Difícil.** Implemente speculative decoding: use um modelo minúsculo de 2 camadas como rascunho e um modelo de 6 camadas como verificador. Meça o ganho de velocidade real em 100 completamentos de comprimento 64. Confirme que as saídas batem com o greedy do verificador.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Máscara causal | "O triângulo" | Matriz triangular superior de `-inf` somada às pontuações de atenção para que a posição `i` só veja posições `≤ i`. |
| Predição do próximo token | "A perda" | Entropia cruzada da distribuição do modelo contra o próximo token verdadeiro em cada posição. |
| Autorregressivo | "Gera um por vez" | Alimenta a saída de volta como entrada; paralelismo apenas durante o treinamento, não na geração. |
| Logits | "Pontuações pré-softmax" | Saída bruta da cabeça de LM antes do softmax; a amostragem acontece aqui. |
| Temperature | "Botão de criatividade" | Divide logits por $T$; $T \to 0$ = greedy, $T \to \infty$ = uniforme. |
| Top-p | "Nucleus sampling" | Trunca a distribuição para o menor conjunto que soma $\ge p$; amostra do que resta. |
| Min-p | "Melhor que top-p" | Mantém tokens onde `p ≥ min_p × max_p`; adapta o corte à nitidez da distribuição. |
| Speculative decoding | "Rascunho + verificação" | Modelo barato propõe N tokens; modelo grande verifica em paralelo. |
| Teacher forcing | "Truque de treinamento" | Durante o treinamento, alimenta o token anterior verdadeiro, não a predição do modelo. Padrão para todo LM seq2seq. |

## Leitura complementar

- [Radford et al. (2018). Improving Language Understanding by Generative Pre-Training](https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf) — GPT-1.
- [Radford et al. (2019). Language Models are Unsupervised Multitask Learners](https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf) — GPT-2.
- [Brown et al. (2020). Language Models are Few-Shot Learners](https://arxiv.org/abs/2005.14165) — GPT-3 e in-context learning.
- [Leviathan, Kalman, Matias (2023). Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192) — artigo de spec decoding.
- [HuggingFace `modeling_llama.py`](https://github.com/huggingface/transformers/blob/main/src/transformers/models/llama/modeling_llama.py) — código de referência canônico de LM causal.
