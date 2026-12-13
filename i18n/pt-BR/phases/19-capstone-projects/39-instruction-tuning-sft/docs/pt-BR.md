# Lição Capstone 39: Ajuste de Instruções por Fine-Tuning Supervisionado

> Um modelo base pré-treinado consegue estender uma sequência, mas não consegue seguir uma instrução. O fine-tuning supervisionado (SFT) é a menor mudança que resolve isso: alimente o modelo com exemplos pareados de uma instrução e uma resposta desejada e treine o corpo para prever os tokens da resposta. O truque é que você quer que a função de perda conte apenas a resposta, não a instrução. Esta lição constrói um loop SFT no estilo Alpaca com uma função `collate` personalizada que mascara os tokens de instrução com `ignore_index=-100`, treina em 200 pares de instrução-resposta e avalia em uma divisão de teste usando correspondência exata (exact-match).

**Tipo:** Build
**Linguagens:** Python (torch, numpy)
**Pré-requisitos:** Fase 19 lições 30-37 (Trilha NLP LLM: tokenizer, tabela de embeddings, bloco de atenção, corpo do transformer, loop de pré-treinamento, checkpointing, geração, perplexidade)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Formatar dados pareados de instrução-resposta em uma única sequência causal com tokens explícitos de fronteira.
- Construir uma função `collate` que mascara tokens de instrução para que a entropia cruzada (cross-entropy) conte apenas tokens da resposta.
- Treinar um pequeno corpo de transformer sob o objetivo SFT e observar a métrica de avaliação evoluir.
- Implementar geração gulosa (greedy) e com amostragem por temperatura que respeite a fronteira de início de resposta.
- Calcular exact-match no conjunto de teste sobre as conclusões geradas.

## O problema

Um modelo base treinado na predição do próximo token não faz ideia do que é uma instrução. Mostre a ele a string `"What is the capital of France?"` e ele continuará a pergunta ou inventará uma nova frase. O modelo tem a linguagem, mas não o contrato de formato.

O contrato SFT é um template de string. Cada exemplo de treinamento se torna uma única sequência com três regiões:

```text
<INST> What is the capital of France? <RESP> The capital of France is Paris.
```

Os tokens de fronteira são tokens especiais reservados no momento do treinamento. O modelo aprende que tudo depois de `<RESP>` é a resposta e que a resposta é o que será avaliado. O objetivo de próximo token do modelo base ainda se aplica; ele apenas é treinado em um corpus onde cada exemplo tem esse formato.

Mas há um porém. Se você alimentar a sequência inteira em uma perda de entropia cruzada comum, estará treinando o modelo para prever também os tokens da instrução. A instrução já foi dada. Você quer gradiente zero nessas posições. A solução é a máscara.

## O conceito

```mermaid
flowchart LR
  Pair[instruction + response] --> Tmpl[apply template<br/>INST + RESP tokens]
  Tmpl --> Tokens[token ids]
  Tokens --> Mask[loss mask<br/>-100 on instruction]
  Mask --> Model[transformer body + LM head]
  Model --> CE[cross-entropy<br/>ignore_index=-100]
  CE --> Step[backward + optimiser step]
```

`ignore_index` é um recurso de `torch.nn.functional.cross_entropy`. Qualquer posição alvo igual a `ignore_index` contribui com perda zero e gradiente zero. A convenção no PyTorch é `-100`. A função `collate` constrói dois tensores por exemplo: `input_ids` (a sequência completa) e `labels` (uma cópia de `input_ids` com as posições da instrução sobrescritas por `-100`).

O modelo enxerga toda a sequência durante o forward pass; a atenção pode atender à instrução. A perda conta apenas os tokens da resposta. Isso é exatamente o que você quer: condicionar na instrução, prever a resposta.

## Os dados

Duzentos pares de instrução-resposta são gerados deterministicamente em `main.py`. Eles cobrem seis tipos de tarefas:

- factual single-shot (capital de X)
- aritmética
- extração de lista
- resumo em uma frase
- código (print, sort)
- definição

Cada tarefa tem uma instrução em template e uma resposta determinística. Isso é propositalmente simples. O exact-match é frágil, e a lição usa uma fixture em que a resposta certa é uma string específica. Datasets SFT reais precisam de métricas difusas (fuzzy); o princípio é idêntico.

As divisões são 160 para treino e 40 para teste. O conjunto de teste cobre todos os seis tipos de tarefa para que o exact-match por categoria possa ser reportado.

## Tokenização e Padding

O tokenizer é em nível de byte com três tokens especiais reservados:

- `INST_ID = 256`: marca o início da região de instrução.
- `RESP_ID = 257`: marca a fronteira entre instrução e resposta.
- `PAD_ID = 258`: padding para batches de comprimento variável.

A sequência é `[INST] inst_bytes [RESP] resp_bytes [PAD]*`. A função `collate`:

1. Tokeniza cada exemplo.
2. Aplica padding em cada exemplo do batch até a sequência mais longa do batch.
3. Constrói `labels` = `input_ids` deslocado em um (alvo causal de LM), com:
   - A região da instrução substituída por `-100`.
   - A região de padding substituída por `-100`.
   - A própria posição de fronteira `RESP_ID` substituída por `-100` (você não treina o modelo para prever o token de fronteira; ele prevê o que vem depois).

```mermaid
flowchart TD
  Batch[(examples)] --> Tok[encode + insert specials]
  Tok --> Pad[pad to longest]
  Pad --> Shift[shift labels by one]
  Shift --> Mask[set -100 on<br/>inst / pad / boundary]
  Mask --> Out[(input_ids, labels)]
```

O deslocamento (shift) é o truque causal padrão: a posição `i` de `input_ids` prevê a posição `i+1`, então `labels[i] = input_ids[i+1]` (com a posição final removida da entrada e a primeira removida do alvo). A máscara é aplicada após o deslocamento para cair nas posições corretas.

## Treinamento

```mermaid
flowchart LR
  DL[Train loader<br/>200 pairs] --> Fwd[forward]
  Fwd --> Logits[B x T x V]
  Logits --> Loss[CE with -100 mask]
  Loss --> Bwd[backward]
  Bwd --> Opt[Adam optimiser]
  Opt --> Body[(updated body)]
```

O loop é o loop SFT padrão do PyTorch. Adam, taxa de aprendizado em torno de 3e-4 a 1e-3, dez a vinte épocas nesta fixture, sem scheduler. O modelo é pequeno o suficiente (camada oculta 96, 2 blocos, comprimento máximo 64) para treinar até a convergência na CPU em menos de dois minutos.

A cada quinta época, o loop executa uma pequena passagem de avaliação no conjunto de teste e imprime o exact-match. Ver o exact-match ir de 0.0 na época um para algo como 0.85 na época quinze é a recompensa da lição: você consegue ver o modelo aprendendo o formato e as respostas ao mesmo tempo.

## Geração

No momento da avaliação, o modelo recebe o prefixo de instrução `[INST] inst_bytes [RESP]` e gera tokens até que:

- a sequência atinja `max_len`, ou
- o modelo emita uma heurística especial de parada: dois bytes consecutivos de fim de frase (`.`, `!`, `?`).

A lição entrega decodificação gulosa (greedy) mais um amostrador por temperatura opcional. O exact-match usa greedy porque a temperatura tornaria a métrica estocástica. Sistemas reais frequentemente amostram e depois julgam de forma difusa; esse pipeline é a lição 41.

## Avaliação por Exact-Match

O exact-match é a métrica de texto mais rigorosa. A string de resposta prevista é normalizada (letras minúsculas, remoção de espaços nas pontas, colapso de espaços duplos) e comparada à resposta de referência, normalizada da mesma maneira. A métrica é 1 ou 0 por exemplo. O agregado é a média.

Pipelines SFT reais complementam o exact-match com F1 em nível de token (lição 41) e um modelo juiz. O exact-match continua útil porque é inequívoco; se ele diz 0.7, exatamente 70 por cento das instruções de teste produziram a resposta de referência caractere por caractere.

```figure
cc-sft-loss-mask
```

## O que você vai construir

A implementação consiste em um `main.py` mais testes.

1. `InstructionTokenizer`: codificador em nível de byte com especiais reservados. Codifica um prefixo de instrução ou um par completo.
2. `make_dataset`: gera 200 pares em seis tipos de tarefas com uma semente fixa.
3. `SFTDataset`: retorna `(input_ids, labels)` por exemplo, já preparado com máscara.
4. `sft_collate`: padding dinâmico, constrói o tensor do batch, define `-100` nas posições de instrução e padding.
5. `TinyGPT`: corpo do transformer mais cabeça LM compartilhada ou não compartilhada.
6. `train_sft`: o loop SFT, com ganchos de avaliação por época.
7. `generate`: decodificação causal a partir de um prefixo, gulosa ou amostrada, com a heurística de parada.
8. `exact_match`: comparação de string normalizada, retorna float em `[0, 1]`.
9. `run_demo`: constrói os dados, treina por vinte épocas, avalia, imprime um detalhamento por categoria e sai com código zero em caso de sucesso.

## Por que a máscara importa

Sem a máscara, a função de perda trata os tokens da instrução como alvos. O modelo aprende a prever a instrução. Esse é um objetivo diferente e produz um modelo pior de duas maneiras. Primeiro, a capacidade do modelo é desperdiçada reconstruindo entradas que o usuário sempre fornece. Segundo, a perda da resposta fica menor na soma dos gradientes porque os tokens de instrução superam os tokens de resposta na maioria dos batches; a taxa de aprendizado efetiva do otimizador na parte que realmente importa é menor do que você pretendia. A máscara não é um polimento; ela é o objetivo.

## Metas extras

- Adicione um aquecimento (warmup) da taxa de aprendizado seguido por decaimento cosseno. O SFT é mais sensível ao LR do que o pré-treinamento.
- Adicione registro de perda por token e plote a curva de perda ao longo do treinamento. Observe que as primeiras épocas são dominadas por tokens de template (`<RESP>`, prefixos comuns) e as últimas épocas são dominadas pelos tokens reais da resposta.
- Estenda a avaliação para BLEU-1 ou chrF. O exact-match subestima modelos que produzem uma paráfrase com a mesma resposta.
- Adicione um template de chat com formatação multi-turno e treine em uma fixture que inclua perguntas de acompanhamento.

A implementação entrega o contrato de formato, a máscara e o loop. A mudança de objetivo de modelo base para seguidor de instruções é uma única função `collate`.
