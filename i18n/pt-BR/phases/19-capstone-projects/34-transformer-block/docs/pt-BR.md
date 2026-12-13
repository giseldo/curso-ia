# Bloco Transformer do zero

> Um bloco é a unidade de todo LLM decoder moderno. Layer norm, atenção multi-head, residual, MLP, residual. A variante pre-LN treina de forma estável sem warmup. A variante post-LN é a que o artigo original publicou. Esta lição constrói ambas, lado a lado, e mostra qual sobrevive a uma pilha de 12 camadas em taxas de aprendizado comuns.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 30 a 33 da Fase 19 (tokenizer, embeddings, matemática da atenção, data loader em batch)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um bloco transformer em PyTorch a partir de quatro peças móveis: LayerNorm, atenção causal multi-head, conexões residuais e MLP posição a posição.
- Posicionar as LayerNorms em duas configurações (pre-LN e post-LN) e explicar por que uma treina de forma estável sem warmup.
- Implementar a máscara causal dentro da atenção multi-head, de modo que o token `i` não veja os tokens `j > i`.
- Acompanhar o fluxo de gradientes nas duas variantes em uma pilha de 12 camadas e ler o resultado sem enrolação.
- Reutilizar o bloco como unidade plug-and-play quando a próxima lição montar um GPT de 124 milhões de parâmetros.

## O problema

Um transformer é um bloco repetido. Erre o bloco uma vez, repita-o doze vezes e você entrega um modelo que diverge na primeira época ou que precisa de gambiarras de warmup o resto do caminho. Os dois modos de falha que você verá nesta lição não são exóticos. Aparecem na primeira vez que um aprendiz empilha blocos de forma ingênua. Um é a camada de atenção atendendo ao futuro. O outro é a LayerNorm colocada onde não consegue domar o sinal residual em profundidade.

A correção é mecânica quando você a enxerga. O bloco tem exatamente dois caminhos residuais e exatamente duas posições de normalização. Escolha as posições corretamente e o resto da pilha é só contabilidade.

## O conceito

Todo bloco transformer decoder-only é uma função que recebe um tensor de formato `(batch, sequência, embedding)` e retorna um tensor do mesmo formato. Por dentro, duas subcamadas fazem o trabalho.

```mermaid
flowchart TB
  X[Input embedding<br/>shape B, T, D] --> N1[LayerNorm 1]
  N1 --> MHA[Multi head causal attention]
  MHA --> R1[Add residual]
  X --> R1
  R1 --> N2[LayerNorm 2]
  N2 --> MLP[Position wise MLP<br/>D to 4D to D]
  MLP --> R2[Add residual]
  R1 --> R2
  R2 --> Y[Output, same shape]
```

Esta é a variante pre-LN. A LayerNorm fica dentro do ramo residual, antes da subcamada. A conexão residual carrega o sinal não normalizado adiante.

A variante post-LN move a LayerNorm para depois da soma residual.

```mermaid
flowchart TB
  X[Input] --> MHA[Multi head causal attention]
  MHA --> R1[Add residual]
  X --> R1
  R1 --> N1[LayerNorm 1]
  N1 --> MLP[Position wise MLP]
  MLP --> R2[Add residual]
  N1 --> R2
  R2 --> N2[LayerNorm 2]
  N2 --> Y[Output]
```

O formato é idêntico. O comportamento de treinamento não é. Com post-LN, o gradiente que flui de volta pelo caminho residual precisa passar pela LayerNorm. Na profundidade doze e com taxa de aprendizado `3e-4`, esse gradiente encolhe rápido o bastante para exigir um schedule de warmup. A pre-LN deixa o caminho residual sem normalização, então os gradientes se propagam limpos até a camada de embedding. A pre-LN é a configuração com que o GPT-2 em diante é distribuído, por esse motivo.

### Atenção causal multi-head

A subcamada de atenção projeta a entrada de três maneiras em tensores de query, key e value. Cada um é remodelado de `(B, T, D)` para `(B, H, T, D/H)`, onde `H` é o número de cabeças. A atenção por produto escalar escalonado calcula `softmax(Q K^T / sqrt(d_k))` por cabeça, mascara o triângulo superior com menos infinito, aplica a máscara via softmax e então multiplica por `V`. As cabeças são concatenadas de volta em um único tensor `(B, T, D)` e projetadas mais uma vez. A máscara é a única peça que torna o modelo causal. Esqueça a máscara e você treina um modelo que trapaceia.

### O MLP

O MLP posição a posição aplica a mesma rede de duas camadas a cada token de forma independente. A largura oculta é quatro vezes a largura do embedding, a ativação é GELU e um dropout vem depois da segunda linear. Nenhum token conversa com outro dentro do MLP. Toda a mistura entre tokens acontece na atenção.

### Conexões residuais fazem duas coisas

Elas tornam o caminho do gradiente aditivo ao longo da profundidade, o que mantém a norma do gradiente em escala por doze camadas. Também deixam cada bloco aprender uma atualização aditiva da representação corrente, em vez de uma substituição completa. Ambos os efeitos são o motivo pelo qual o bloco escala.

```figure
cc-transformer-block
```

## Construa na prática

`code/main.py` implementa:

- `class LayerNorm` com escala e deslocamento aprendíveis, eps com viés, aplicada por vetor de token.
- `class MultiHeadAttention` com `num_heads`, `head_dim = d_model // num_heads`, projeção QKV fundida, máscara causal registrada, dropout de atenção e dropout residual.
- `class FeedForward` com duas camadas lineares, ativação GELU e dropout.
- `class TransformerBlock` com uma flag `pre_ln` que alterna entre as duas variantes.
- Uma demo que constrói uma pilha pre-LN de 6 camadas e uma pilha post-LN de 6 camadas com entradas idênticas e imprime (a) o formato da saída, (b) a norma do gradiente no embedding após um backward pass.

Execute:

```bash
python3 code/main.py
```

Saída: verificação de formato nas duas pilhas, normas de gradiente lado a lado. O gradiente do embedding da pilha pre-LN é uma ordem de grandeza maior que o da pilha post-LN na mesma taxa de aprendizado, o que é o sinal empírico de que a pre-LN treina sem warmup.

## Stack

- `torch` para a matemática de tensores, o autograd e a infraestrutura de `nn.Module`.
- Sem `transformers`, sem pesos pré-treinados. O bloco é implementado a partir de primitivas.

## Padrões de produção na prática

Três padrões transformam o bloco de livro-texto em algo que você pode entregar.

**Projeção QKV fundida.** Três camadas lineares separadas custam três lançamentos de kernel e três matmuls. Uma camada linear de largura `3 * d_model` faz o mesmo trabalho em um lançamento, e depois divide a saída no último eixo. O caminho fundido é mais rápido em qualquer acelerador e corresponde ao que as implementações de referência do GPT-2, LLaMA e Mistral entregam.

**Buffer de máscara causal registrado.** A máscara depende apenas do comprimento máximo de contexto. Aloque-a uma vez na construção com `register_buffer`, fatie a janela ativa a cada forward pass e evite a alocação a cada chamada. Esquecer disso transforma a máscara em um ponto crítico do alocador em contextos longos.

**Dropout em dois lugares, não três.** O dropout pertence depois do softmax da atenção (dropout de atenção) e depois da segunda linear do MLP (dropout residual). Um dropout no próprio residual quebra a identidade aditiva que permite ao gradiente fluir em profundidade. Algumas implementações antigas erraram nisso e pagaram com treinamento frágil.

## Use na prática

- O bloco desta lição se encaixa diretamente na montagem do GPT da lição 35, sem modificações.
- A variante pre-LN é a que todo LLM moderno de pesos abertos usa. A variante post-LN é a do artigo original de atenção, de 2017. Conhecer ambas basta para ler qualquer arquitetura decoder que você encontrar.
- Troque a GELU por SiLU e você tem a ativação da família LLaMA. Troque a LayerNorm por RMSNorm e você tem a normalização da família LLaMA. Mesmo esqueleto.

## Exercícios

1. Adicione uma flag `bias=False` a toda linear do bloco. LLMs modernos de pesos abertos são distribuídos sem vieses nas camadas lineares. Meça quantos parâmetros você economiza em um modelo de 12 camadas e dimensão 768.
2. Substitua `nn.LayerNorm` por uma RMSNorm escrita à mão e verifique que o formato da saída não muda.
3. Adicione uma flag que retorna os pesos de atenção da primeira cabeça como um tensor `(B, T, T)`. Plote o triângulo superior para confirmar que ele é zero após o softmax.
4. Construa uma verificação de sanidade que passe um tensor `(2, 16, 384)` com `H=6` pelas duas variantes e afirme que as saídas do forward são diferentes (por exemplo, `not torch.allclose`) quando os pesos são inicializados de forma idêntica e o dropout é zero.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Pre-LN | "Pre norm" | LayerNorm dentro do ramo residual, antes de cada subcamada; o residual carrega o sinal não normalizado |
| Post-LN | "Post norm" | LayerNorm depois da soma residual; o que o artigo de 2017 publicou e o que precisa de warmup |
| Máscara causal | "Máscara triangular" | O triângulo superior dos logits de atenção definido como menos infinito, para que o token i não leia o token j quando j é maior que i |
| QKV fundido | "Projeção combinada" | Uma linear de largura 3D em vez de três lineares de largura D; um kernel, um matmul |
| Fluxo residual | "Skip connection" | O tensor não normalizado que flui de cima a baixo por todos os blocos; aquilo a que cada bloco adiciona |

## Leituras complementares

- Lição 02 da Fase 7 (self-attention do zero) para a matemática da atenção que sustenta este bloco.
- Lição 05 da Fase 7 (transformer completo) para a versão encoder-decoder do mesmo esqueleto.
- Lição 04 da Fase 10 (pré-treinamento de um mini GPT) para o procedimento de treinamento no qual este bloco se encaixa.
- Lição 35 da Fase 19 (esta trilha), que empilha doze desses blocos em um modelo GPT.
