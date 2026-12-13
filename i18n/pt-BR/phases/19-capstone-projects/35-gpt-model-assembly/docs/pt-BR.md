# Montagem do modelo GPT

> Doze blocos empilhados, um embedding de token, um embedding de posição aprendido, uma LayerNorm final e uma cabeça de modelo de linguagem com pesos compartilhados. Esse é o modelo GPT inteiro de 124 milhões de parâmetros. Esta lição monta essas peças em uma classe funcional, conta os parâmetros para confirmar que o modelo corresponde ao formato de referência de 124M e gera texto com amostragem multinomial, temperatura e top-k.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 30 a 34 da Fase 19
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Montar o bloco transformer da lição 34 em um modelo GPT completo: embedding de token, embedding de posição, N blocos, LayerNorm final e cabeça de modelo de linguagem.
- Reproduzir a configuração de 124 milhões de parâmetros: vocabulário 50257, contexto 1024, embedding 768, doze cabeças, doze camadas.
- Compartilhar os pesos da cabeça do modelo de linguagem com o embedding de token e explicar por que isso economiza ~38 milhões de parâmetros nessa escala.
- Gerar texto a partir de um prompt com amostragem multinomial, escalonamento por temperatura e truncamento top-k, mantendo o comprimento do contexto com uma janela deslizante.
- Medir a contagem de parâmetros e o custo do forward pass em relação ao alvo de 124M.

## O problema

Um bloco transformer não faz nada sozinho. Você precisa transformar ids de tokens em vetores, misturar informação posicional, passá-los pela pilha e projetar de volta para logits do vocabulário. Esqueça qualquer um desses quatro passos e o modelo ou falha no forward, ou perde a informação de posição, ou não consegue falar.

O formato do modelo também importa. O GPT-2 small de referência tem 124 milhões de parâmetros exatamente na configuração acima. Os números não são mágicos. Vocabulário 50257 vezes embedding 768 é a tabela de tokens. Posição 1024 vezes 768 é a tabela de posições. Doze blocos com cerca de 7 milhões de parâmetros cada somam 84 milhões. A cabeça final reutiliza a tabela de tokens por compartilhamento de pesos. Some as peças e você chega a 124 milhões. Construir um modelo cuja contagem de parâmetros não bate com a referência é sinal de que você ligou algo errado.

## O conceito

```mermaid
flowchart TB
  T[Token ids<br/>shape B, T] --> E[Token embedding<br/>50257, 768]
  T --> P[Position lookup<br/>0 to T-1]
  P --> PE[Position embedding<br/>1024, 768]
  E --> A[Add]
  PE --> A
  A --> D[Embedding dropout]
  D --> B1[Block 1]
  B1 --> B2[Block 2]
  B2 --> Bk[...]
  Bk --> B12[Block 12]
  B12 --> L[Final LayerNorm]
  L --> H[LM head<br/>tied to token embedding]
  H --> O[Logits<br/>shape B, T, 50257]
```

Ids de tokens viram vetores de tokens. Ids de posição viram vetores de posição. Os dois são somados e enviados pela pilha. A LayerNorm final é a única peça fora dos blocos que sobrevive a todas as variantes modernas. A cabeça de LM reutiliza a matriz de embedding de token, que é o que significa weight tying.

### Weight tying (compartilhamento de pesos)

O embedding de token tem formato `(vocab, d_model)`. A cabeça do modelo de linguagem precisa projetar de `d_model` de volta para `vocab`. Essas são transpostas uma da outra. Compartilhar as duas significa, literalmente, o mesmo tensor de parâmetros usado duas vezes. Com vocabulário 50257 e d_model 768, a matriz tem 38 milhões de parâmetros. Sem compartilhamento, você paga por ela duas vezes. Com compartilhamento, paga uma vez e ainda obtém um sinal de gradiente um pouco mais limpo, porque o embedding e a cabeça são atualizados juntos.

### O embedding de posição é aprendido, não senoidal

O GPT-2 usa um embedding de posição aprendido. A tabela de posições é um tensor de parâmetros de formato `(1024, 768)`. O modelo consulta as posições de 0 a T-1 a cada forward e soma a consulta ao embedding de token. É o mais simples dos esquemas de posição (RoPE, ALiBi e o viés relativo do T5 são as alternativas) e é o usado na referência de 124M.

### Geração: temperatura, top-k, multinomial

A geração é autorregressiva. A cada passo, o modelo retorna logits sobre o vocabulário inteiro em cada posição. Você pega apenas a última posição, divide pela temperatura, opcionalmente mascara com menos infinito todos os logits exceto os k maiores, aplica softmax para obter probabilidades e amostra um token da distribuição resultante.

```mermaid
flowchart LR
  P[Prompt tokens] --> M[Model forward]
  M --> Last[Take last position logits]
  Last --> T[Divide by temperature]
  T --> K[Mask to top k]
  K --> S[Softmax]
  S --> MN[Multinomial sample]
  MN --> A[Append to context]
  A --> Slide[Slide context if > ctx_len]
  Slide --> M
```

Três botões, três comportamentos diferentes. Temperatura próxima de zero colapsa para greedy. Temperatura um corresponde à distribuição natural do modelo. Top-k igual a um é greedy. Top-k igual a quarenta filtra a cauda longa. As combinações importam; a próxima lição, sobre treinamento, usa a geração como sinal qualitativo de avaliação.

```figure
cc-gpt-assembly
```

## Construa na prática

`code/main.py` implementa:

- `class GPTConfig`, um dataclass com os padrões de 124M: `vocab_size=50257`, `context_length=1024`, `d_model=768`, `num_heads=12`, `num_layers=12`, `mlp_expansion=4`, `dropout=0.1`, `use_bias=True`, `weight_tying=True`.
- `class GPTModel` com embedding de token, embedding de posição, dropout de embedding, doze `TransformerBlock`s, LayerNorm final e um `lm_head` que compartilha pesos com o embedding de token quando a flag está ativada.
- Um helper `count_parameters` que retorna a contagem de parâmetros únicos (de modo que o weight tying seja respeitado na contagem).
- Uma função `generate` que faz temperatura, top-k, multinomial e contexto em janela deslizante.
- Uma demo que constrói o modelo, imprime a contagem de parâmetros ao lado da referência de 124M e gera uma sequência curta a partir de um prompt fixo para mostrar o pipeline de ponta a ponta.

Execute:

```bash
python3 code/main.py
```

Saída: contagem de parâmetros ao lado da referência de 124M, ids de tokens gerados a partir de um prompt fixo e uma confirmação de que a cabeça de LM e o embedding de token compartilham o armazenamento quando o tying está ativado.

Para manter a demo rápida, o script também executa de ponta a ponta uma configuração minúscula (`d_model=64`, `num_layers=2`) e imprime a sequência de tokens gerada diretamente. A configuração de 124M é construída, mas apenas sua contagem de parâmetros e um forward pass são exercitados.

## Stack

- `torch` para a matemática de tensores, o autograd e a infraestrutura de módulos.
- `code/main.py` reimplementa localmente o mesmo padrão de bloco da lição 34.

## Padrões de produção na prática

Três padrões fazem a diferença entre um modelo que roda e um modelo que é entregue.

**Inicialize as projeções residuais pequenas.** A projeção de saída da atenção e a segunda linear do MLP alimentam diretamente uma soma residual. Inicializá-las com o mesmo desvio padrão de toda outra linear produz um fluxo residual que cresce com a profundidade e empurra a LayerNorm final para um regime quente. Escale o desvio padrão por `1 / sqrt(2 * num_layers)` nessas duas projeções; o fluxo residual permanece em uma faixa saudável por doze camadas.

**Faça cache do tensor de ids de posição, não o recalcule.** `torch.arange(T)` aloca memória nova a cada forward. Aloque uma vez em `__init__` para o contexto máximo, fatie as primeiras T entradas a cada chamada e evite a ida ao alocador.

**Compartilhe os pesos no nível do parâmetro, não apenas copiando.** Definir `lm_head.weight = token_embedding.weight` compartilha o tensor; copiar não. O otimizador precisa atualizar um parâmetro e o grafo de autograd precisa de uma acumulação. Se você copiar, a cabeça se afasta do embedding e o weight tying não lhe rende nada.

## Use na prática

- A classe de modelo desta lição tem o mesmo formato da que a próxima lição treina.
- Substituir o embedding de posição aprendido por RoPE leva você à família LLaMA sem tocar no bloco nem na cabeça.
- Substituir a GELU por SiLU e a LayerNorm por RMSNorm leva você ao resto das mudanças da família LLaMA.
- A função de geração funciona com qualquer fonte de logits, não só com este modelo. Você pode extrair logits de um arquivo GPT-2 pré-treinado na lição 37 e reutilizar o mesmo loop de geração.

## Exercícios

1. Desfaça o compartilhamento entre a cabeça de LM e o embedding de token e recontar os parâmetros. Verifique que a diferença é 50257 vezes 768 = 38 milhões.
2. Substitua o embedding de posição aprendido por uma tabela senoidal calculada na construção. Confirme que o modelo ainda faz o forward e que a contagem de parâmetros cai em 786.432.
3. Adicione uma flag `greedy=True` à geração que pula a amostragem e escolhe o argmax. Confirme que a sequência é determinística entre execuções.
4. Adicione um botão `repetition_penalty` que divide o logit de qualquer token presente no prompt ou no histórico gerado por uma constante antes do softmax. Mostre, em um prompt fixo, que valores acima de um reduzem a contagem de repetições na saída.
5. Adicione a amostragem `top_p` (nucleus) ao lado do `top_k`. Faça uma verificação de duas linhas de que a soma das probabilidades dos tokens mantidos excede `top_p`.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Weight tying | "Embeddings compartilhados" | A cabeça de LM e o embedding de token compartilham o mesmo tensor de parâmetros; economiza vocab vezes d_model parâmetros e corresponde à referência do GPT-2 |
| Embedding de posição | "Posições aprendidas" | Uma tabela separada de formato (comprimento do contexto, d_model) somada aos vetores de token; aprendida de ponta a ponta |
| Contexto em janela deslizante | "Limite de contexto" | Quando o prompt mais os tokens gerados excedem o comprimento do contexto, descarta os tokens mais antigos para que a janela ativa caiba |
| Amostragem top-k | "Truncamento em K" | Mantém os K logits de maior valor, mascara o restante com menos infinito, aplica softmax sobre o que sobrou |
| Temperatura | "Temperatura de amostragem" | Divide os logits por T antes do softmax; T menor que 1 acentua, T igual a 1 mantém a distribuição natural, T maior que 1 achata |

## Leituras complementares

- Lição 34 da Fase 19, para o bloco que este modelo empilha.
- Lição 36 da Fase 19, para o loop de treinamento que conduz este modelo com perda de entropia cruzada.
- Lição 37 da Fase 19, para carregar pesos pré-treinados do GPT-2 nesta mesma arquitetura.
- Lição 07 da Fase 7 (GPT, modelagem de linguagem causal) para a matemática da predição do próximo token.
- Lição 04 da Fase 10 (pré-treinamento de um mini GPT) para o procedimento de treinamento original na mesma arquitetura.
