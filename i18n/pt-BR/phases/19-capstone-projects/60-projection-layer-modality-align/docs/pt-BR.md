# Camada de Projeção para Alinhamento de Modalidades

> Um codificador de visão produz tokens de imagem. Um decodificador de texto consome tokens de texto. Os dois vivem em espaços vetoriais diferentes. Um pequeno MLP de duas camadas projeta os tokens de imagem para o espaço de embedding de texto, e uma perda de alinhamento por cosseno contra uma legenda pareada coloca os dois espaços em concordância. Essa projeção é a menor peça de um modelo visão-linguagem e a que mais importa para transferência.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37 (fundamentos da Trilha B)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir uma projeção MLP de duas camadas que mapeia características de imagem para o espaço de embedding de texto.
- Construir uma tabela de embedding de texto simulada (sem tokenizador pré-treinado, sem corpus real).
- Calcular uma perda de alinhamento por cosseno entre tokens de imagem projetados e um embedding de legenda pareada.
- Treinar apenas a projeção com um codificador de visão congelado e uma tabela de texto congelada.

## O problema

Você tem um codificador de visão (lições 58-59) produzindo tokens de dimensão `vision_hidden = 768`. Você tem um decodificador de texto que deseja acoplar em cima com dimensão de embedding `text_hidden = 512` (qualquer outro número é igualmente plausível). O decodificador espera tokens em formato de texto. Os tokens de imagem não estão em formato de texto: eles vivem em uma base que o codificador aprendeu durante o pré-treinamento apenas de visão, sem relação com os vetores de palavras do decodificador.

A projeção MLP de duas camadas (linear, GELU, linear) preenche essa lacuna. Ela é pequena o suficiente (cerca de `768 * 1024 + 1024 * 512 = 1.3M` parâmetros) para treinar em minutos em uma única GPU, e é a única peça que precisa aprender durante a fase de alinhamento. O codificador de visão permanece congelado. A tabela de embedding de texto permanece congelada. Apenas a projeção se move. Essa é a receita que o LLaVA lançou em 2023, que o BLIP-2 reformulou como um Q-Former e que todo VLM de pesos abertos desde então adotou de alguma forma.

## O conceito

```mermaid
flowchart LR
  Image[fixture de imagem] --> Enc[codificador ViT congelado]
  Enc --> Tok[tokens de imagem B x N x 768]
  Tok --> Pool[pooling CLS]
  Pool --> Proj[projeção MLP de 2 camadas]
  Proj --> Img[embedding de imagem B x 512]
  Caption[ids da legenda pareada] --> Tab[tabela de texto congelada]
  Tab --> Txt[embedding de texto B x 512]
  Img --> Loss[perda de alinhamento por cosseno]
  Txt --> Loss
```

### Pooling antes da projeção

O codificador de visão emite 197 tokens. O lado do texto tem um único embedding no nível da legenda. Para alinhá-los, você precisa de um vetor no nível da imagem por amostra. O pooling CLS é o mais simples: pegue o primeiro token do codificador e projete-o. O pooling médio sobre todos os 197 tokens é outra opção e é o que o SigLIP usa. Ambos reduzem 197 vetores a um.

### Por que duas camadas e não uma

Uma única projeção linear pode rotacionar e reescalar, mas não consegue corrigir a base se os dois espaços tiverem incompatibilidades de curvatura. GELU entre duas camadas lineares dá à projeção uma dobra não linear, o que é empiricamente suficiente para alinhar características estilo CLIP a embeddings de modelos de linguagem. Projeções mais profundas (LLaVA-NeXT usou GLU; Qwen-VL usou uma pilha de camadas de atenção) são extensões; o MLP de duas camadas é a linha de base canônica e é o que acompanha a cabeça de projeção do Q-Former do BLIP-2 por baixo dos panos.

| Camada | Formato | Parâmetros |
|--------|---------|------------|
| fc1 | `(vision_hidden, projection_hidden)` | `768 * 1024 + 1024` |
| ativação | GELU | 0 |
| fc2 | `(projection_hidden, text_hidden)` | `1024 * 512 + 512` |

Cerca de 1,3M de parâmetros para uma cabeça `768 -> 1024 -> 512`.

### Perda de alinhamento por cosseno

Alinhar não significa `image_emb == text_emb`. Alinhar significa que `image_emb` aponta na mesma direção que `text_emb` no espaço conjunto. A perda de cosseno é `1 - cos_sim(image, text)`, variando de 0 (perfeitamente alinhado) a 2 (oposto). O treinamento leva isso em direção a zero por par. A lição 62 generaliza para um lote contrastivo (InfoNCE) onde cada imagem deve estar mais próxima de sua própria legenda do que de qualquer outra legenda no lote; esta lição usa a versão por par para que a dinâmica fique visível.

### O codificador congelado é o truque

O codificador de visão tem 86M de parâmetros. A tabela de texto tem outros milhões. Treinar todos eles a partir de um corpus simulado é inviável. Congelar ambos significa que os 1,3M de parâmetros da projeção são a única coisa mudando, e algumas centenas de passos em pares sintéticos são suficientes para fazer a perda cair. Esse é exatamente o formato operacional de todo VLM baseado em adaptadores: as partes pesadas ficam congeladas, a ponte leve treina.

```figure
ch-projection-bridge
```

## Construa na prática

`code/main.py` implementa:

- `MLPProjector(in_dim, hidden_dim, out_dim)`, MLP linear de duas camadas com ativação GELU.
- `MockTextEmbedding(vocab_size, dim)`, uma tabela de embedding congelada com inicialização determinística a partir de uma semente.
- `make_pair(seed, vocab_size)`, que sintetiza uma amostra pareada (imagem, legenda). Legendas são sequências curtas de ids; o embedding da legenda é obtido por pooling médio sobre os embeddings dos tokens.
- `cosine_alignment_loss(image_emb, text_emb)`, o objetivo por par `1 - cos_sim`.
- Um loop de treinamento que executa a projeção por 200 passos sobre 32 pares sintéticos (ciclados), com o codificador de visão e a tabela de texto congelados, e imprime a perda a cada 25 passos.

Execute:

```bash
python3 code/main.py
```

Saída: o treinamento reporta queda da perda inicial em torno de 1.07 para cerca de 0.80 em 200 passos, demonstrando que a projeção sozinha consegue puxar os tokens de imagem em direção ao espaço de texto. A similaridade de cosseno final por par também é impressa.

## Use na prática

O mesmo padrão aparece em todo VLM de pesos abertos:

- **LLaVA 1.5.** Projeção MLP GELU de duas camadas do estado oculto do CLIP-ViT-L para a dimensão de embedding do LLaMA. Codificador de visão congelado, LLM congelado, treina apenas a projeção (depois descongela o LLM no estágio dois).
- **BLIP-2.** Q-Former passa 32 tokens de consulta aprendidos por atenção cruzada contra tokens de imagem e depois projeta para a dimensão de embedding do LLM. A cabeça de projeção no final do Q-Former é o análogo do MLP desta lição.
- **MiniGPT-4.** Projeção linear única da saída do Q-Former do BLIP-2 para a dimensão de embedding do Vicuna.
- **Qwen-VL.** Adaptador de atenção cruzada com várias camadas, mas a peça final é novamente uma projeção para a dimensão de embedding do LM.

O formato varia, mas o papel é idêntico: fazer pooling dos tokens de imagem, projetar para a dimensão de embedding de texto, treinar isoladamente.

## Testes

`code/test_main.py` cobre:

- o formato de saída do projetor corresponde ao `out_dim` configurado
- a tabela de embedding de texto congelada tem zero parâmetros com `requires_grad`
- a perda de cosseno é zero em vetores idênticos e é 2 em vetores antiparalelos
- o gradiente do projetor flui após uma passagem backward
- o loop de treinamento reduz a perda entre o passo 0 e o passo 200

Execute-os:

```bash
python3 -m unittest code/test_main.py
```

## Exercícios

1. Substitua o pooling CLS pelo pooling médio sobre os 196 tokens de patch e compare a perda final após 200 passos. O pooling médio geralmente treina mais rápido em dados sintéticos; o CLS é mais eficiente em amostras em imagens naturais.

2. Adicione uma temperatura escalar aprendida à perda de cosseno (`cos / tau`) e observe o que acontece quando `tau` é muito pequeno (ruído de gradiente) ou muito grande (a perda estagna em um platô alto).

3. Troque o MLP de duas camadas por uma única camada linear e quantifique a diferença na perda. A não linearidade importa mais em características de imagens naturais e menos em sintéticas.

4. Adicione uma pequena penalidade L2 nos pesos do projetor e observe como ela interage com o alinhamento por cosseno (o cosseno é invariante à escala, então a penalidade encolhe principalmente direções não utilizadas).

5. Persista os pesos do projetor, recarregue-os ao lado do codificador de visão congelado e execute inferência sem passagem backward. Verifique que o projetor é o único novo artefato que você entrega; o codificador ainda executa sua passagem forward no momento da implantação.

## Termos-chave

| Termo | O que significa |
|-------|-----------------|
| Alinhamento de modalidades | O ato de tornar embeddings de imagem e texto comparáveis em um espaço compartilhado |
| Cabeça de projeção | O pequeno módulo que mapeia um espaço para outro, geralmente um MLP de 2 camadas |
| Similaridade de cosseno | Produto escalar dividido pelo produto das normas L2 |
| Codificador congelado | O modelo de visão (ou texto) tem todos os parâmetros com `requires_grad=False` |
| Corpus simulado | Pares sintéticos usados para que o treinamento não dependa de download de dataset |

## Leitura complementar

- Artigo do LLaVA para o treinamento em dois estágios (projetar, depois descongelar o LM).
- Artigo do BLIP-2 para o Q-Former como uma alternativa de projeção aprendível.
- Relatório técnico do Qwen-VL para adaptadores de atenção cruzada como cabeças de projeção mais profundas.
