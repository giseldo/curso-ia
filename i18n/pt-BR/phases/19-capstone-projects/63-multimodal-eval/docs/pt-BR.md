# Avaliação Multimodal

> Treinamento é metade do loop. A outra metade é medição. Esta lição constrói três superfícies de avaliação a partir de primitivas: recuperação imagem-legenda reportada como R@1, R@5, R@10; resposta a perguntas visuais (VQA) reportada como acurácia por correspondência exata; e legendagem de imagem reportada como BLEU-4. Cada métrica é uma função sobre as saídas do modelo e uma suíte de avaliação sintética que executa em segundos.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 58-62 (fundamentos da Trilha E: codificador, transformer, projeção, fusão por atenção cruzada, pré-treinamento)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Calcular Recall@K a partir de uma matriz de similaridade entre embeddings de imagem e legenda.
- Calcular acurácia exata (exact-match) de VQA a partir de um modelo que mapeia pares `(imagem, pergunta)` para um vocabulário fixo de respostas.
- Calcular BLEU-4 a partir de sequências de tokens geradas e de referência sem nenhuma biblioteca externa.
- Executar todas as três avaliações contra uma suíte sintética construída em cima do modelo treinado da lição 62.

## O problema

A tentação é declarar um modelo multimodal concluído quando a perda de treinamento estagna. A perda de treinamento mede o ajuste na distribuição de treinamento; ela não mede se o modelo consegue ranquear pares em um lote retido (held-out), responder a uma pergunta ou escrever uma legenda que um humano aceitaria. Três superfícies de avaliação são padrão:

- **Recuperação (R@1, R@5, R@10).** Construa o embedding conjunto para uma legenda de consulta; ranqueie cada imagem no conjunto de avaliação por cosseno; reporte se a imagem correspondente cai no top 1, top 5, top 10. A forma simétrica (imagem-para-texto) funciona da mesma maneira.
- **Resposta a perguntas visuais (correspondência exata).** Dados `(imagem, pergunta)`, o modelo produz um token de resposta. Correspondência exata é um bit por amostra: a resposta prevista foi igual à resposta de referência? Faça a média sobre o conjunto de avaliação.
- **Legendagem (BLEU-4).** Gere uma legenda. Calcule a média geométrica das precisões de 1-grama até 4-grama contra legendas de referência, com uma penalidade de brevidade. Múltiplas referências é a forma padrão (uma imagem, várias legendas de referência).

Cada métrica é uma função enxuta. A lição constrói todas elas em código para que a matemática seja concreta e a superfície permaneça sob seu controle. Suítes de benchmark reais (MS-COCO, VQA v2, GQA, OK-VQA) se encaixam nos mesmos formatos de função.

## O conceito

```mermaid
flowchart TB
  Model[modelo multimodal treinado] --> Embed[embeddings conjuntos no conjunto de avaliação]
  Embed --> Sim[matriz de similaridade]
  Sim --> R1[R em 1]
  Sim --> R5[R em 5]
  Sim --> R10[R em 10]
  Model --> VQA[prever token de resposta por pergunta]
  VQA --> EM[acurácia de correspondência exata]
  Model --> Caps[legendas geradas]
  Caps --> BLEU[BLEU-4 vs referências]
```

### Recall@K a partir de uma matriz de similaridade

Construa a matriz de similaridade de cosseno `(N, N)` entre embeddings de imagem e legenda. Para cada linha, ordene as colunas por similaridade decrescente. Recall@K é a fração de linhas onde o índice da coluna diagonal está entre as K primeiras posições. Recall@K simétrico (legenda-para-imagem) é calculado na matriz transposta. Ambos os números são reportados. Para uma avaliação N=100, R@1 = 0.6 significa que 60 das 100 legendas recuperaram sua imagem correta como a primeira correspondência.

### Correspondência exata de VQA

Para cada `(imagem, pergunta, resposta)`, codifique a imagem, faça o embedding da pergunta, funda via decodificador e leia o próximo token. O id do token previsto é comparado ao id de referência; correto se igual. Faça a média sobre o conjunto de avaliação. Datasets reais de VQA vêm com múltiplas respostas anotadas por humanos por pergunta e usam uma fórmula de acurácia suave (1.0 se pelo menos 3 de 10 anotadores concordarem, escalonado abaixo); a lição usa correspondência exata de resposta única para maior clareza.

### BLEU-4

```math
\text{BLEU-4} = \text{BP} \cdot \exp\big(\text{mean}(\log p_1, \log p_2, \log p_3, \log p_4)\big)
```

Onde `p_n` é a precisão de n-grama modificada (contagem limitada de n-gramas gerados que aparecem em qualquer referência, dividida pelo total de n-gramas gerados), e `BP` é a penalidade de brevidade:

```math
\text{BP} = \begin{cases} 1 & \text{if generated length} > \text{reference length} \\ \exp(1 - r/g) & \text{otherwise, where } r \text{ is reference length and } g \text{ is generated} \end{cases}
```

Suavização é necessária para amostras pequenas onde algum `p_n` é zero. A implementação usa o "método 1" de Chen e Cherry (adicionar 1 ao numerador e ao denominador para qualquer contagem zero), que é o padrão mais seguro para regimes de baixa contagem.

### Suíte de avaliação sintética

Uma suíte de avaliação de 50 amostras é construída em memória a partir do mesmo padrão de corpus simulado usado na lição 62, com uma semente retida (held-out). Três listas compõem a suíte:

- `pairs`: 50 pares `(imagem, caption_ids)` para recuperação.
- `vqa`: 50 triplas `(imagem, question_ids, answer_id)`.
- `caps`: 50 entradas `(imagem, [reference_caption_ids, ...])` com até 3 referências por imagem.

A suíte é determinística a partir da semente e separada do corpus de treinamento, portanto as métricas são calculadas em dados que o modelo nunca viu. Persistir a suíte para JSON fica como exercício (veja abaixo).

| Métrica | Intervalo | Linha de base aleatória (N=50) |
|---------|-----------|--------------------------------|
| R@1 | 0 a 1 | 0.02 (1 / N) |
| R@5 | 0 a 1 | 0.10 |
| R@10 | 0 a 1 | 0.20 |
| VQA EM | 0 a 1 | 1 / vocab |
| BLEU-4 | 0 a 1 | pequeno mas não nulo |

Para uma execução de treinamento de 50 passos em dados sintéticos, não se espera que as métricas sejam altas; espera-se que estejam acima da linha de base aleatória, que é o que a demonstração verifica.

```figure
ch-recall-window
```

## Construa na prática

`code/main.py` implementa:

- `recall_at_k(sim_matrix, k)`, retornando um float em `[0, 1]` para ambas as direções.
- `vqa_exact_match(predictions, references)`, retornando a média sobre a igualdade `int`.
- `bleu4(generated, references, smoothing=True)`, com suporte a múltiplas referências.
- `build_eval_suite(seed, n_samples, vocab_size, max_len)`, retornando três listas determinísticas de avaliação.
- `evaluate(model, suite)`, que executa todas as três métricas e retorna um `dict` de números.
- Uma demonstração que carrega um modelo multimodal recém-inicializado da lição 62, avalia-o, depois o treina por 50 passos e avalia novamente, imprimindo as métricas antes e depois.

Execute:

```bash
python3 code/main.py
```

Saída: a tabela de métricas antes/depois mostra a recuperação melhorando de perto do aleatório em direção ao sinal aprendido pelo modelo, VQA melhorando acima do aleatório e BLEU-4 melhorando (a estrutura sintética é suficiente para um ganho de precisão de 4-gramas).

## Use na prática

Cada métrica mapeia diretamente para um benchmark de produção:

- **Recuperação.** MS-COCO 5K val e Flickr30K são problemas de R@K na mesma matriz de similaridade. O ImageNet zero-shot também usa essa matriz, com um embedding de prompt por classe, mas reporta acurácia de classificação top-1, que é R@1 sobre prompts de classe. Substitua a avaliação sintética pelos arquivos reais e a assinatura da função permanece inalterada.
- **VQA.** VQA v2, GQA, OK-VQA usam o mesmo formato de correspondência exata (com soft-acc em vez de EM de resposta única para VQA v2).
- **BLEU-4.** Legendagem no MS-COCO, NoCaps, Flickr30K usam todos BLEU-4 mais CIDEr e METEOR. Adicionar CIDEr é apenas mais uma função.

Para benchmarks reais, troque `build_eval_suite` por um carregador real e mantenha os corpos das funções. A matemática é agnóstica ao benchmark.

## Testes

`code/test_main.py` cobre:

- recall@k retorna 1.0 em uma matriz de similaridade identidade perfeita e 0.0 em uma invertida para k < N
- recall@k respeita o limite superior `k <= N`
- bleu4 retorna 1.0 quando o texto gerado é exatamente igual a uma das referências
- bleu4 retorna 0.0 em vocabulário disjunto
- a correspondência exata de VQA equivale à fração de pares iguais
- build_eval_suite retorna o número esperado de pares, itens de vqa e entradas de legenda

Execute-os:

```bash
python3 -m unittest code/test_main.py
```

## Exercícios

1. Adicione CIDEr às métricas de legendagem. O CIDEr usa ponderação TF-IDF em n-gramas, o que recompensa tokens informativos.

2. Implemente VQA de acurácia suave: múltiplas respostas humanas por pergunta, a acurácia é `min(human_count / 3, 1)` se alguma corresponder. Replica o VQA v2.

3. Adicione uma variante segura contra NaN de `bleu4` que lida com sequências geradas vazias sem travar.

4. Calcule o mean reciprocal rank (MRR) junto com R@K. O MRR é sensível a onde o item correto cai além do top K; o R@K é sensível a se ele cai no top K.

5. Execute a avaliação no modelo em seis checkpoints durante o treinamento (passo 0, 10, 20, 30, 40, 50) e trace a curva de aprendizado. Confirme que as trajetórias das métricas acompanham a trajetória da perda.

## Termos-chave

| Termo | O que significa |
|-------|-----------------|
| R@K | Fração de consultas em que a correspondência correta cai nos K primeiros resultados |
| Correspondência exata | A pontuação de VQA mais simples: a resposta prevista é igual à referência |
| BLEU-4 | Média geométrica das precisões de 1- a 4-grama, com penalidade de brevidade |
| Múltiplas referências | Uma métrica de legendagem aceita várias legendas de referência por imagem |
| Held-out | O conjunto de avaliação é amostrado de uma semente disjunta do corpus de treinamento |

## Leitura complementar

- Artigo do VQA v2 para a fórmula de acurácia suave e estatísticas do dataset.
- Artigo do CIDEr para legendagem de n-gramas ponderada por TF-IDF.
- BLEU original (Papineni et al., 2002) para as variantes de suavização.
- Scripts de avaliação de legendagem do MS-COCO para a implementação de referência canônica.
