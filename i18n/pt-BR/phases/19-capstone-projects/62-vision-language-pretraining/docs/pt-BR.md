# Pré-treinamento Visão-Linguagem

> O codificador, a projeção e o decodificador estão conectados. Agora treine-os juntos. Dois objetivos conduzem o aprendizado: uma perda contrastiva imagem-texto (InfoNCE) que aproxima pares correspondentes no espaço de embedding conjunto, e uma perda de modelagem de linguagem que pede ao decodificador para legendar cada imagem. Combinados, eles ensinam a rede tanto a encontrar a imagem certa para uma legenda quanto a escrever uma legenda para a imagem.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37 (fundamentos da Trilha B)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar a perda contrastiva InfoNCE em um lote (batch) de pares imagem-legenda.
- Compor a perda contrastiva com a perda autorregressiva de modelagem de linguagem.
- Sintetizar um corpus simulado de 200 pares imagem-legenda sem download de dataset real.
- Executar um loop de treinamento de demonstração de 50 passos e observar ambas as perdas diminuindo.

## O problema

Um modelo visão-linguagem precisa de duas habilidades. Ele deve ranquear: dada uma legenda, encontrar a imagem certa entre muitas. Ele deve gerar: dada uma imagem, escrever uma legenda. Pré-treinar o modelo em apenas uma habilidade entrega metade de um sistema. O CLIP acertou o ranqueamento, mas não consegue legendar. O GPT-4V consegue legendar, mas usa uma cabeça de recuperação separada para ranqueamento. O pré-treinamento multiobjetivo obtém ambos em uma única passagem.

O InfoNCE cuida da metade de ranqueamento. Para um lote de N pares, o modelo trata os N pares correspondentes como positivos e os `N^2 - N` pares não correspondentes como negativos, e então executa uma perda de entropia cruzada na matriz de similaridade `(N, N)` resultante. A perda de LM cuida da metade de geração: predição padrão do próximo token condicionada à imagem. Ambas as perdas são diferenciáveis e compartilham os pesos do codificador e do projetor; o decodificador treina apenas com a perda de LM.

## O conceito

```mermaid
flowchart TB
  Batch[lote de N pares imagem-legenda] --> Enc[codificador de visão]
  Batch --> Tok[tokenizar legendas]
  Enc --> Pool[pooling CLS + projeção]
  Tok --> TxtEnc[codificador de texto pooling médio]
  Pool --> ImgEmb[embeddings de imagem N x D]
  TxtEnc --> TxtEmb[embeddings de texto N x D]
  ImgEmb --> Sim[matriz de similaridade N x N]
  TxtEmb --> Sim
  Sim --> CL[InfoNCE bidirecional]
  Enc --> Dec[decodificador com atenção cruzada]
  Tok --> Dec
  Dec --> LM[entropia cruzada de modelagem de linguagem]
  CL --> Total[contrastiva + LM]
  LM --> Total
```

### InfoNCE em um parágrafo

Empilhe os N embeddings de imagem como linhas e os N embeddings de texto como linhas. Normalize ambos pela norma L2. Calcule a matriz `N x N` `S = I T^T / tau`, onde `tau` é uma temperatura aprendida. As entradas da diagonal são os pares correspondentes; as entradas fora da diagonal são negativas. Aplique entropia cruzada com o alvo `argmax` descendo pela diagonal: a linha `i` deve ter sua maior entrada na coluna `i`. Faça o mesmo simetricamente ao longo das colunas. O total é a média dos dois. Essa é a perda do CLIP em oito linhas.

### A temperatura importa

A temperatura `tau` controla quão pontiagudo é o softmax. Muito pequena (por exemplo, `tau = 0.01`) e o gradiente vem apenas do negativo mais difícil, tornando o treinamento ruidoso. Muito grande e o softmax achata e o gradiente desaparece. O CLIP aprende `tau` como um parâmetro; a demonstração aqui faz o mesmo.

### Perda de modelagem de linguagem

O decodificador consome tokens de memória de imagem via atenção cruzada e prevê o próximo token de texto em cada posição. A perda é a entropia cruzada padrão com o alvo na próxima posição. Posições de preenchimento (padding) são mascaradas fora da perda.

### Combinando as perdas

`total = contrastive + lm_weight * lm` onde `lm_weight` é um escalar (frequentemente 1.0). As duas perdas compartilham gradientes para o codificador e a projeção; o decodificador recebe gradiente apenas da perda de LM. Essa é a receita multitarefa que CoCa e BLIP usam, com várias ponderações. O SigLIP mantém apenas o termo contrastivo e troca softmax por uma perda de par sigmoide.

| Componente | Superfície de perda | Afeta |
|------------|---------------------|-------|
| InfoNCE | Ranqueamento de pares no espaço conjunto | Codificador + projeção + cabeça de texto |
| LM | Predição de tokens condicionada à imagem | Codificador + projeção + decodificador |
| Combinada | Multitarefa | Pilha inteira |

### Por que 50 passos são suficientes para uma demonstração

O corpus simulado é um conjunto sintético de 200 pares com imagens aleatórias e ids de legenda aleatórios. Após 50 passos de SGD com tamanho de lote 16, ambas as perdas caem visivelmente, mesmo que os valores absolutos permaneçam acima do que um modelo com dados reais alcançaria. O objetivo da demonstração é confirmar que a fiação de gradientes funciona de ponta a ponta e que adicionar a perda de LM não desestabiliza o objetivo contrastivo.

```figure
ch-infonce-diagonal
```

## Construa na prática

`code/main.py` implementa:

- `MultimodalModel`, combinando um pequeno codificador ViT, o projetor MLP, um pequeno codificador do lado do texto (pooling médio sobre ids embutidos) e o decodificador de atenção cruzada da lição 61.
- `info_nce_loss(image_emb, text_emb, temperature)`, a perda contrastiva bidirecional estilo CLIP.
- `lm_loss(logits, target_ids, padding_id)`, entropia cruzada mascarada para o próximo token.
- `make_mock_corpus(seed, n_pairs)`, retornando 200 pares determinísticos `(image, caption_ids)`.
- Um loop de treinamento executando 50 passos com tamanho de lote 16, otimizador Adam e um parâmetro de log-temperatura aprendido. Ambas as perdas são impressas a cada 5 passos.

Execute:

```bash
python3 code/main.py
```

Saída: a perda contrastiva cai de cerca de `ln(16) = 2.77` em direção a 2.4; a perda de LM cai de uma linha de base uniforme aleatória de `ln(512) ≈ 6.24` para cerca de 4.7. Ambas as quedas provam que o gradiente está conectado corretamente. Modelos reais treinam por milhões de passos; a dinâmica é a mesma.

## Use na prática

Esta é a mesma receita de perda entregue em:

- **CLIP (2021).** Apenas contrastiva imagem-texto, com uma sonda de legendagem separada em codificador congelado.
- **CoCa (2022).** Contrastiva imagem-texto mais perda de LM de legendagem de imagem em um único modelo. O padrão exato que esta lição constrói.
- **BLIP (2022) e BLIP-2.** Contrastiva mais LM mais cabeça de correspondência imagem-texto. Três perdas combinadas.
- **SigLIP (2023).** Troca InfoNCE por uma perda de par sigmoide; mesmo papel contrastivo, forma funcional diferente.
- **Família LLaVA.** Treinamento em dois estágios onde o estágio um é alinhamento (cosseno em um LM congelado) e o estágio dois adiciona perda de LM com um LM descongelado. A lição 60 mapeia para o estágio um; esta lição mapeia para o estágio dois.

## Testes

`code/test_main.py` cobre:

- a perda InfoNCE é simétrica entre as linhas de imagem e texto
- a perda InfoNCE retorna 0 quando a matriz de similaridade é uma diagonal perfeita de números positivos grandes
- a perda de LM mascara corretamente as posições de padding
- a passagem forward do modelo produz ambas as perdas sem erros
- o loop de treinamento de 5 passos reduz a perda combinada

Execute-os:

```bash
python3 -m unittest code/test_main.py
```

## Exercícios

1. Substitua o InfoNCE pela perda de par sigmoide estilo SigLIP e compare a convergência no corpus simulado.

2. Adicione um passo de mineração de negativos difíceis (hard-negative mining): a cada dois lotes, selecione o par fora da diagonal mais difícil do lote anterior e anexe-o. Treine e inspecione se a perda contrastiva cai mais rápido.

3. Adicione uma cabeça binária de correspondência imagem-texto em cima do embedding conjunto (verdadeiro/falso: estes correspondem?) para uma terceira perda, replicando a configuração de três cabeças do BLIP.

4. Substitua o corpus simulado por sequências de ids de legenda extraídas de uma cadeia de Markov cuja matriz de transição é condicionada ao hash da imagem. A perda de legendagem deve cair mais porque há sinal real aprendível.

5. Treine o mesmo modelo com `lm_weight = 0` e novamente com `lm_weight = 1`. Compare a perda contrastiva; a perda de LM não deve regredir o objetivo de ranqueamento.

## Termos-chave

| Termo | O que significa |
|-------|-----------------|
| InfoNCE | Estimativa contrastiva de ruído: entropia cruzada em uma matriz de similaridade |
| Temperatura | Escalar que controla quão pontiagudo é o softmax contrastivo |
| Negativo difícil | Um par fora da diagonal que o modelo acha confuso, útil para amostragem |
| Perda de LM | Entropia cruzada padrão de próximo token no lado da legendagem |
| Espaço de embedding conjunto | O espaço compartilhado onde vetores de imagem e texto vivem após a projeção |

## Leitura complementar

- Artigo do CLIP para a receita contrastiva original.
- Artigo do CoCa para contrastiva mais legendagem em um único modelo.
- Artigo do SigLIP para a variante de perda de par sigmoide e por que ela escala melhor.
