# Carregando Pesos Pré-treinados

> Treinar um modelo de 124 milhões de parâmetros do zero é uma decisão de orçamento; carregar um checkpoint publicado é uma terça-feira qualquer. Esta lição carrega pesos pré-treinados no estilo GPT-2 a partir de um arquivo safetensors na arquitetura exata da lição 35, percorre o mapeamento de nomes de parâmetros parte por parte e gera uma continuação de sanidade para provar que o carregamento funcionou. Sem rede, sem carregadores de terceiros, sem mágica opaca.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30 a 36
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Ler um arquivo safetensors com a biblioteca Python `safetensors` e inspecionar os nomes e formatos (shapes) dos tensores.
- Mapear cada nome de parâmetro pré-treinado para um parâmetro dentro do modelo GPT da lição 35.
- Lidar com as duas convenções de nomenclatura que diferem entre os pesos publicados do GPT-2 e o modelo desta trilha: `wte/wpe/h.N.attn.c_attn/c_proj` e `mlp.c_fc/c_proj` versus os nomes locais `tok_embed/pos_embed/blocks.N.attn.qkv/out_proj` e `mlp.fc1/fc2`.
- Detectar e recusar uma incompatibilidade de formato (shape mismatch) com um erro claro antes que qualquer atribuição de peso ocorra.
- Gerar uma continuação curta com os pesos carregados e confirmar que os tokens vêm da distribuição carregada, e não da distribuição inicializada aleatoriamente.

## O problema

Pesos publicados não vêm empacotados para a sua arquitetura. Eles carregam os nomes que a implementação original usou. O arquivo pré-treinado tem `transformer.h.0.attn.c_attn.weight` com formato `(2304, 768)`; seu modelo espera `blocks.0.attn.qkv.weight` com formato `(2304, 768)` (que é a mesma matriz em uma convenção de layout diferente) ou seu modelo usa `nn.Linear`, que armazena a matriz transposta. O mesmo parâmetro aparece com três identidades sutilmente diferentes (nome, formato, layout de bytes) e o carregador precisa reconciliar todas as três.

Um carregador que copia cegamente coloca o tensor certo no lugar errado e você obtém um modelo que gera texto sem sentido. Um carregador que se recusa a copiar quando o formato difere, mas não registra nada em log, deixa você tentando adivinhar qual tensor falhou ao carregar. O carregador desta lição é explícito: toda atribuição é registrada, todo formato é verificado e um `LoadReport` resume acertos, ausências e incompatibilidades de formato para que você possa ler exatamente o que aconteceu.

## O conceito

```mermaid
flowchart LR
  SF[safetensors file<br/>gpt2-stub.safetensors] --> R[Reader<br/>safe_open]
  R --> N[Parameter name iterator]
  N --> M[Name mapper<br/>pretrained -> local]
  M --> S[Shape check]
  S -- match --> A[Assign tensor<br/>under torch.no_grad]
  S -- mismatch --> E[Log mismatch<br/>do not assign]
  A --> RP[LoadReport]
  E --> RP
  RP --> G[generate<br/>sanity sample]
```

O mapeador de nomes é apenas uma função de string para string. A verificação de formato é um único `if`. A atribuição acontece dentro de `torch.no_grad()` para que o autograd não rastreie o carregamento. O relatório guarda o resultado de cada nome.

### A convenção de nomenclatura do GPT-2

Pesos publicados do GPT-2 ficam sob nomes como:

| Nome pré-treinado | Formato | Significado |
|-------------------|---------|-------------|
| `wte.weight` | (50257, 768) | Embedding de tokens |
| `wpe.weight` | (1024, 768) | Embedding de posição |
| `h.N.ln_1.weight` | (768,) | Escala da LayerNorm 1 no bloco N |
| `h.N.ln_1.bias` | (768,) | Deslocamento (shift) da LayerNorm 1 no bloco N |
| `h.N.attn.c_attn.weight` | (768, 2304) | Peso linear QKV fundido |
| `h.N.attn.c_attn.bias` | (2304,) | Viés (bias) linear QKV fundido |
| `h.N.attn.c_proj.weight` | (768, 768) | Projeção de saída da atenção |
| `h.N.attn.c_proj.bias` | (768,) | Viés da projeção de saída da atenção |
| `h.N.ln_2.weight` | (768,) | Escala da LayerNorm 2 |
| `h.N.ln_2.bias` | (768,) | Deslocamento da LayerNorm 2 |
| `h.N.mlp.c_fc.weight` | (768, 3072) | Peso fc1 do MLP |
| `h.N.mlp.c_fc.bias` | (3072,) | Viés fc1 do MLP |
| `h.N.mlp.c_proj.weight` | (3072, 768) | Peso fc2 do MLP |
| `h.N.mlp.c_proj.bias` | (768,) | Viés fc2 do MLP |
| `ln_f.weight` | (768,) | Escala da LayerNorm final |
| `ln_f.bias` | (768,) | Deslocamento da LayerNorm final |

Duas surpresas para se planejar. As camadas lineares `c_attn`, `c_proj` e `c_fc` são armazenadas com a matriz transposta em relação ao que `nn.Linear.weight` espera. O carregador faz a transposição durante a atribuição. A cabeça de LM (LM head) não está no arquivo; o modelo depende de compartilhamento de pesos (weight tying) com `wte`, portanto a cabeça é definida por aliasing assim que `wte` é carregado.

### A convenção de nomenclatura local

O modelo nesta trilha usa nomes descritivos:

| Nome local | Significado |
|------------|-------------|
| `tok_embed.weight` | Embedding de tokens |
| `pos_embed.weight` | Embedding de posição |
| `blocks.N.ln1.scale` | Escala da LayerNorm 1 no bloco N |
| `blocks.N.ln1.shift` | Deslocamento da LayerNorm 1 |
| `blocks.N.attn.qkv.weight` | QKV fundido |
| `blocks.N.attn.qkv.bias` | Viés QKV fundido |
| `blocks.N.attn.out_proj.weight` | Projeção de saída da atenção |
| `blocks.N.attn.out_proj.bias` | Viés da projeção de saída |
| `blocks.N.ln2.scale` | Escala da LayerNorm 2 |
| `blocks.N.ln2.shift` | Deslocamento da LayerNorm 2 |
| `blocks.N.mlp.fc1.weight` | fc1 do MLP |
| `blocks.N.mlp.fc1.bias` | Viés fc1 do MLP |
| `blocks.N.mlp.fc2.weight` | fc2 do MLP |
| `blocks.N.mlp.fc2.bias` | Viés fc2 do MLP |
| `final_ln.scale` | Escala da LayerNorm final |
| `final_ln.shift` | Deslocamento da LayerNorm final |

O mapeamento é uma função fixa. A lição o entrega como um dicionário (`dict`) que o carregador itera.

### A fixture stub

Pesos reais do GPT-2 têm 0,5 GB. A demonstração não os baixa; ela gera uma pequena fixture safetensors na primeira execução, com a convenção exata de nomes do GPT-2 e formatos apropriados para um modelo de 12 blocos com `d_model` 192 em vez de 768. A fixture tem a estrutura certa para exercitar cada caminho de código no carregador. Troque a fixture pelo arquivo real e o carregador funciona sem modificação.

```figure
cc-weight-remap
```

## Construa na prática

`code/main.py` implementa:

- Uma pequena réplica do `GPTModel` da lição 35 para que esta lição seja autocontida.
- `make_pretrained_to_local(num_layers)`, que expande as entradas por camada.
- `load_safetensors(model, path)`, que itera os nomes, mapeia-os, verifica o formato, transpõe os pesos no estilo conv1d e atribui sob `torch.no_grad()`. Retorna um `LoadReport`.
- `make_stub_safetensors(path, cfg)`, que gera um arquivo fixture com a convenção exata de nomes pré-treinados.
- Uma demonstração que cria `outputs/gpt2-stub.safetensors` na primeira execução, constrói um modelo novo, captura uma continuação gerada a partir da inicialização aleatória, carrega o stub, captura outra continuação, imprime ambas e verifica que as duas são diferentes (o carregamento realmente alterou o modelo).

Execute:

```bash
python3 code/main.py
```

Saída: o caminho da fixture, um log de carregamento por nome, um resumo `LoadReport`, uma continuação antes do carregamento, uma continuação depois do carregamento e uma incompatibilidade de formato em um único tensor propositalmente inválido injetado na fixture para que o caminho de falha seja exercitado.

## Stack

- `safetensors` para o formato em disco e um leitor em streaming.
- `torch` para o modelo e a matemática da atribuição.
- Sem `transformers`, sem `huggingface_hub`, sem chamadas de rede.

## Padrões de produção no mundo real

Três padrões fazem o carregador sobreviver ao contato com pesos que você não criou.

**Sempre valide o arquivo antes de qualquer atribuição.** Abra o arquivo, liste cada nome de tensor com seu dtype e formato, execute o mapeamento completo com verificações de formato e só então, em caso de sucesso, comece a atribuir. Modelos carregados pela metade são máquinas de falhas silenciosas.

**Registre cada atribuição com o nome de origem e o nome de destino.** Quando algo parece errado, o log diz qual tensor foi parar onde; a alternativa é ler hexdumps. A dataclass `LoadReport` nesta lição rastreia as listas `loaded`, `missing`, `unexpected` e `shape_mismatch` e imprime um resumo no final.

**A cabeça de LM é um alias de compartilhamento de pesos (weight tying), não uma cópia separada.** Definir `model.lm_head.weight = model.tok_embed.weight` após carregar `tok_embed` é o padrão canônico. Copiar a matriz de embeddings para um novo parâmetro `lm_head.weight` quebra o compartilhamento e dobra silenciosamente a contagem de parâmetros.

## Use na prática

- O carregador funciona para qualquer arquivo safetensors que use a convenção de nomenclatura pré-treinada. Arquivos reais do GPT-2 (small / medium / large / xl) funcionam sem alterações de código; apenas a configuração do modelo difere.
- O mesmo padrão se estende aos pesos do LLaMA, Mistral e Qwen depois que você atualiza o mapa de nomes. As verificações de formato e o relatório permanecem idênticos.
- A geração de sanidade após um carregamento é uma validação rápida: se as amostras pós-carregamento parecerem com as amostras pré-carregamento, o carregamento não alterou o modelo, o que significa que o mapeamento perdeu silenciosamente todos os tensores.

## Exercícios

1. Adicione um argumento `dtype` ao carregador que converta cada tensor para um dtype alvo (`bfloat16`, `float16`, `float32`) durante a atribuição. Confirme que um modelo `float32` pode ser convertido para `bfloat16` e ainda gerar texto.
2. Adicione um argumento `expected_layers` que se recuse a carregar um checkpoint cujos índices `h.N` não correspondam ao `num_layers` do modelo.
3. Conecte o carregador à função de geração da lição 35 e produza duas amostras lado a lado: uma da inicialização aleatória e outra da fixture carregada.
4. Adicione um caminho de exportação: grave o estado atual do modelo em um novo arquivo safetensors usando a convenção de nomes pré-treinada. Faça a ida e volta (round trip) no carregador e confirme que o relatório tem zero incompatibilidades de formato.
5. Estenda `NAME_MAP` para lidar com a convenção de nomenclatura do LLaMA (sem vieses, RMSNorm, layout QKV fundido) e execute novamente o carregador em uma fixture stub do LLaMA que você gerar.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Mapa de nomes (Name map) | "Remapeamento de chaves" | A função dos nomes de tensores pré-treinados para os nomes de parâmetros locais; geralmente um dicionário literal com uma entrada por índice de camada expandida em um loop |
| Incompatibilidade de formato (Shape mismatch) | "Formato ruim" | O tensor pré-treinado existe sob o nome mapeado, mas suas dimensões discordam do parâmetro local; o carregador recusa a atribuição e registra o par |
| Transposição no carregamento (Transpose-on-load) | "Layout Conv1d" | O GPT-2 publicado armazena projeções de atenção e MLP na transposta do que `nn.Linear` espera; o carregador transpõe durante a atribuição |
| Alias de compartilhamento de pesos (Weight tying alias) | "Cabeça LM compartilhada" | Definir `model.lm_head.weight = model.tok_embed.weight` para que a cabeça e o embedding compartilhem armazenamento; a cabeça não está no arquivo por causa disso |
| Relatório de carregamento (Load report) | "Resumo de cobertura" | Uma pequena dataclass que rastreia as listas `loaded`, `missing`, `unexpected` e `shape_mismatch`; imprimi-la é como você sabe se o carregamento teve sucesso |

## Leitura adicional

- Fase 19 lição 35 para a arquitetura que recebe os pesos.
- Fase 19 lição 36 para o loop de treinamento que produz um checkpoint com o mesmo formato.
- Fase 10 lição 11 (quantização) para saber o que fazer com os pesos carregados quando a memória está apertada.
- Fase 10 lição 13 (construindo um pipeline de LLM completo) para o ciclo de vida completo em torno do carregamento e da inferência.
