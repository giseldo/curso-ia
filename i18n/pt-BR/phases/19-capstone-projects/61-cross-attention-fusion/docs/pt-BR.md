# Fusão por Atenção Cruzada

> A camada de projeção alinha um vetor de imagem com um vetor de legenda. Um decodificador visão-linguagem real precisa que cada token de texto preste atenção a cada token de patch, para que o modelo possa ancorar cada palavra em uma região. A atenção cruzada é como essa ancoragem acontece. O texto consulta; as chaves e valores de visão respondem. Esta lição constrói o bloco de atenção cruzada, a autoatenção causal de texto e os formatos de máscara que mantêm ambos válidos.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37 (fundamentos da Trilha B)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar atenção cruzada multi-cabeça onde o fluxo de consulta (query) é texto e o fluxo de chave/valor (key/value) é visão.
- Compor um bloco decodificador: autoatenção causal + atenção cruzada + feed-forward.
- Acertar os formatos de máscara: máscara causal para autoatenção, nenhuma máscara para atenção cruzada.
- Executar uma passagem forward com tokens de texto em lote e um conjunto fixo de tokens de imagem.

## O problema

Concatenar tokens de imagem e tokens de texto em uma única sequência é uma opção de fusão (fusão precoce, o caminho que Chameleon e Emu3 seguem). A atenção cruzada é a outra (fusão tardia, o caminho que o Flamingo introduziu e que todo decodificador no formato Flamingo copiou desde então). Na fusão tardia, o decodificador de texto executa apenas em tokens de texto e alcança o fluxo de imagem por meio da atenção cruzada em cada camada.

A fusão tardia tem duas vantagens. Primeiro, o fluxo de texto permanece limpo e o modelo preserva capacidades exclusivas de texto. Segundo, o fluxo de imagem é computado uma vez por imagem e reutilizado a cada passo de decodificação, de modo que a geração é barata mesmo para legendas longas. O custo é uma subcamada de atenção extra por bloco.

## O conceito

```mermaid
flowchart TB
  Image[tokens de imagem B x Nv x D] --> Vis[codificador de visão congelado]
  Vis --> Mem[tokens de memória B x Nv x D]
  Text[ids de tokens de texto] --> Emb[embedding de texto]
  Emb --> Self[autoatenção mascarada]
  Self --> Cross[atenção cruzada queries=texto keys/values=memória]
  Cross --> FFN[feed-forward]
  FFN --> Out[logits do próximo token]
  Mem --> Cross
```

```mermaid
flowchart LR
  Q[texto Q B x H x Nt x d] --> Scores[Q K^T / sqrt d]
  K[imagem K B x H x Nv x d] --> Scores
  Scores --> Soft[softmax sobre Nv]
  V[imagem V B x H x Nv x d] --> Out
  Soft --> Out[saída B x H x Nt x d]
```

### Formatos de máscara

As duas atenções dentro de um bloco decodificador precisam de máscaras diferentes:

| Atenção | Comprimento da Query | Comprimento da Key | Máscara | Por quê |
|---------|----------------------|--------------------|---------|---------|
| Autoatenção | `Nt` (texto) | `Nt` (texto) | Causal: triangular inferior `(Nt, Nt)` | Tokens de texto não podem olhar à frente durante a autorregressão |
| Atenção cruzada | `Nt` (texto) | `Nv` (visão) | Sem máscara | A imagem inteira é visível para cada posição de texto |

A lição inclui uma função de validação de formato para que o erro de misturá-las apareça como um `ValueError` em vez de uma curva de perda silenciosamente quebrada.

### Por que sem máscara na atenção cruzada

A imagem é totalmente observada antes que qualquer texto seja gerado. O token `t` da legenda pode prestar atenção a qualquer patch da imagem; não há ordem temporal nos patches de imagem. Algumas variantes do Flamingo adicionam um padrão de mascaramento por amostra ao intercalar múltiplas imagens e segmentos de texto, mas para uma única imagem mais uma legenda, a atenção cruzada enxerga tudo.

### Cache de chaves/valores

As chaves e valores da imagem são computados uma vez no início da decodificação e mantidos em um cache. Cada novo token de texto usa o cache sem recomputação. É isso que torna a geração de legendas rápida na inferência: o ViT pesado executa uma vez; a atenção cruzada reutiliza suas chaves e valores para cada passo. A lição expõe o cache e testa o caminho de acerto de cache (cache-hit).

### Composição do bloco

Um bloco decodificador executa: pre-LN -> autoatenção -> residual -> pre-LN -> atenção cruzada -> residual -> pre-LN -> feed-forward -> residual. Três subcamadas, cada uma com seu próprio LayerNorm. O artigo do Flamingo adicionou um portão tanh aprendido na atenção cruzada, inicializado em zero, para que o modelo de linguagem congelado comece inalterado e o treinamento permaneça estável; a linha de base canônica (usada aqui) não tem portão.

```python
class DecoderBlock:
  def forward(self, text_tokens, image_tokens, text_mask, cross_mask):
      text_tokens = text_tokens + self.self_attn(self.ln1(text_tokens),
                                                 mask=text_mask)
      text_tokens = text_tokens + self.cross_attn(self.ln2(text_tokens),
                                                  image_tokens,
                                                  mask=cross_mask)
      text_tokens = text_tokens + self.ffn(self.ln3(text_tokens))
      return text_tokens
```

```figure
ch-crossattn-fan
```

## Construa na prática

`code/main.py` implementa:

- `CrossAttention(hidden, heads)`, atenção cruzada multi-cabeça com projeções separadas para `q` e `kv`.
- `CausalSelfAttention(hidden, heads)`, a autoatenção mascarada de um decodificador padrão.
- `DecoderBlock`, compondo as três subcamadas com residuais pre-LN.
- `VisionLanguageDecoder`, decodificador de quatro camadas alimentado pela saída de um codificador de visão simulado e uma pequena tabela de embedding de texto.
- `causal_mask(length)` retornando um tensor booleano triangular inferior `(length, length)`.
- Uma demonstração que alimenta um lote de duas sequências de texto de comprimento 10 com memória de imagem de comprimento 197 e imprime o formato de saída, o formato da máscara de autoatenção e a norma de saída da atenção cruzada por posição.

Execute:

```bash
python3 code/main.py
```

Saída: o decodificador produz um tensor de logits `(2, 10, text_vocab)`. O formato da máscara é `(10, 10)`. A verificação de reutilização de KV-cache confirma logits idênticos entre os caminhos com cache e sem cache.

## Use na prática

A atenção cruzada aparece em duas famílias de produção:

- **Flamingo e IDEFICS.** Inserir uma subcamada de atenção cruzada a cada K blocos de modelo de linguagem, com um LM congelado. O adaptador visão-linguagem é o bloco de atenção cruzada mais seu portão.
- **BLIP-2.** O Q-Former usa atenção cruzada de um conjunto fixo de 32 tokens de consulta para as características da imagem e depois projeta as consultas para o espaço de embedding do LM.

O formato do bloco nesta lição mapeia diretamente para ambos. A disciplina de máscara (causal na autoatenção, nenhuma na atenção cruzada) é a mesma.

## Testes

`code/test_main.py` cobre:

- a máscara causal é triangular inferior e corresponde ao formato booleano esperado
- o formato de saída da atenção cruzada é `(B, Nt, hidden)` independentemente do comprimento da chave
- o caminho com KV-cache corresponde ao caminho sem cache dentro da tolerância de ponto flutuante
- incompatibilidade de formato entre os fluxos de texto e imagem levanta um `ValueError` claro
- uma passagem forward completa do decodificador produz o formato correto de batch e sequência

Execute-os:

```bash
python3 -m unittest code/test_main.py
```

## Exercícios

1. Adicione um portão tanh aprendido ao residual da atenção cruzada (o truque do Flamingo) e verifique se o treinamento converge a partir de um portão inicial próximo de zero. O portão começa em 0; o modelo recupera o comportamento exclusivo de texto antes de misturar o fluxo de imagem.

2. Implemente atenção intercalada onde o mesmo decodificador consome múltiplas imagens mais múltiplos segmentos de texto. Construa a máscara de atenção cruzada por amostra que impede o segmento de texto 2 de prestar atenção à imagem 1.

3. Faça o profile da atenção cruzada vs a camada de autoatenção em `Nt=64, Nv=576` (uma grade 24x24 em resolução mais alta). O custo da atenção cruzada é `Nt * Nv` e domina em alta resolução de imagem.

4. Adicione um dropout no lado da consulta no mapa de atenção cruzada e meça a diversidade de legendas na demonstração (a variância da amostra de legendas aumenta com o dropout no mapa cruzado).

5. Troque a camada de atenção cruzada por um bloco de atenção no estilo Q-Former, onde um conjunto fixo de 32 tokens de consulta presta atenção às características da imagem uma vez por camada.

## Termos-chave

| Termo | O que significa |
|-------|-----------------|
| Fusão tardia | Texto e visão permanecem em fluxos separados; a atenção cruzada os conecta em cada bloco |
| Atenção cruzada | Q vem de um fluxo, K e V de outro |
| Máscara causal | Máscara booleana triangular inferior que impede olhar à frente durante a autorregressão |
| KV cache | Chaves e valores de imagem armazenados uma vez e reutilizados a cada passo de decodificação |
| Tokens de memória | Os tokens de imagem congelados que o decodificador consulta |

## Leitura complementar

- Flamingo (2022) para o design canônico de fusão tardia com atenção cruzada com portão.
- BLIP-2 (2023) para o Q-Former, que é um bloco de atenção cruzada disfarçado de conjunto de consultas aprendidas.
- IDEFICS (2023) para uma reprodução de pesos abertos da receita do Flamingo.
