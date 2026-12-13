# Lição Capstone 41: Pipeline Completo de Avaliação

> Treinamento é a parte que você consegue monitorar com curvas de perda. Avaliação é a parte que você precisa projetar. Esta lição constrói um pipeline unificado de avaliação que recebe qualquer modelo de linguagem treinado, executa quatro avaliações heterogêneas nele, agrega os resultados em um relatório por tarefa e entrega um LLM-as-judge simulado (mock) local para que o loop rode sem rede. As quatro avaliações cobrem as dimensões de que todo modelo em produção precisa: modelagem de linguagem (perplexidade), correção de forma curta (exact-match), similaridade de forma aberta (token F1) e pontuação qualitativa (juiz).

**Tipo:** Build
**Linguagens:** Python (torch, numpy)
**Pré-requisitos:** Fase 19 lições 30-37 (Trilha NLP LLM: tokenizer, tabela de embeddings, bloco de atenção, corpo do transformer, loop de pré-treinamento, checkpointing, geração, perplexidade)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Calcular perplexidade no conjunto de teste com contabilização mascarada de tokens em um pequeno transformer.
- Executar uma avaliação de exact-match em prompts factuais curtos.
- Calcular F1 em nível de token entre strings previstas e de referência com normalização.
- Construir um LLM-as-judge simulado local que pontua saídas do modelo em uma escala de 1 a 5.
- Agregar as quatro avaliações em um único relatório ponderado com detalhamento por tarefa.

## O problema

Uma única métrica nunca descreve um modelo de linguagem. A perplexidade diz quão bem o modelo se ajusta à distribuição da linguagem, mas não diz nada sobre se ele responde a perguntas. O exact-match diz se o modelo produz a string de referência, mas pune paráfrases corretas. O token F1 perdoa paráfrases, mas é enganado por sobreposição lexical com conteúdo errado. O LLM-as-judge captura dimensões qualitativas, mas é caro e estocástico.

O pipeline que você realmente quer tem todos os quatro. Cada avaliação cobre uma dimensão que as outras perdem. Cada uma roda em um subconjunto diferente de dados de teste moldado para aquela métrica. O relatório final mostra os números por tarefa lado a lado e um agregado, para que um revisor possa ver rapidamente quais trade-offs o modelo está fazendo.

Esta lição constrói esse pipeline, de ponta a ponta, em um único arquivo.

## O conceito

```mermaid
flowchart LR
  Model[trained model] --> PPL[perplexity eval<br/>held-out LM]
  Model --> EM[exact-match eval<br/>factual short-form]
  Model --> F1[token F1 eval<br/>open-ended]
  Model --> J[mock judge<br/>1-5 scoring]
  PPL --> R[Report]
  EM --> R
  F1 --> R
  J --> R
  R --> A[(aggregate score)]
```

Cada avaliação é uma função de `(model, dataset) -> EvalResult`. O resultado carrega o valor da métrica, detalhes por exemplo para inspeção e um nome para o agregado. O pipeline os compõe com uma configuração que diz quais avaliações executar e como ponderá-las.

## Perplexidade, contada corretamente

A perplexidade é `exp(mean negative log-likelihood per token)`. A implementação tem duas armadilhas:

- A média deve ser sobre as posições reais de tokens, não sobre batch * sequência. Tokens de padding precisam ser excluídos do denominador ou a perplexidade parecerá melhor do que realmente é.
- O modelo prevê o próximo token, então os logits na posição `i` preveem o token na posição `i+1`. Erros de deslocamento (off-by-one) aqui são silenciosos: a perda ainda treina, mas a métrica perde o sentido.

A avaliação calcula somas por batch de `-log p(token)` sobre posições não-pad e uma contagem de tokens por batch, depois divide no final. Isso é numericamente mais seguro do que tirar a média das perplexidades por batch (o que dá a cada batch peso igual, de modo que cada token em um batch curto conta mais do que um token em um batch longo) e corresponde à definição clássica.

## Exact-match, com normalização

O harness normaliza tanto a previsão quanto a referência antes de comparar:

- Letras minúsculas.
- Remoção de espaços em branco nas pontas.
- Colapso de sequências internas de espaços em branco para um único espaço.
- Remoção de pontuação terminal ao final (`.`, `!`, `?`) se ambos os lados diferirem apenas pela pontuação.

A normalização torna o exact-match útil na prática. Um modelo que diz `"Paris"` está certo; um que diz `"Paris."` também está certo; um que diz `"  paris  "` também está certo. A métrica ainda exige que a resposta seja a mesma string após a normalização.

## Token F1, do jeito certo

Token F1 é a média harmônica de precisão e revocação calculada sobre a sacola de tokens (bag-of-tokens). Passos:

1. Normalize a previsão e a referência (mesmas regras do exact-match).
2. Divida cada uma em uma lista de tokens (tokenização por espaço em branco).
3. Conte a interseção de multiconjuntos.
4. Precisão = `intersection_count / len(pred_tokens)`. Revocação = `intersection_count / len(ref_tokens)`. F1 = média harmônica.

Se tanto a previsão quanto a referência forem vazias, F1 é 1 (correspondência vacua). Se apenas uma for vazia, F1 é 0. Esse padrão corresponde à referência de avaliação SQuAD e produz números estáveis entre paráfrases.

## LLM-as-Judge Simulado Local

Um juiz real é um modelo de fronteira atrás de uma API. Para esta lição, o juiz precisa rodar offline. O juiz simulado é um pontuador determinístico que recebe uma instrução, a previsão do modelo e a referência, e retorna uma nota em `{1, 2, 3, 4, 5}` mais uma justificativa de uma linha. As regras de pontuação são explícitas:

- 5 se a previsão normalizada for igual à referência normalizada.
- 4 se o token F1 entre previsão e referência for pelo menos 0.8.
- 3 se o token F1 estiver em `[0.5, 0.8)`.
- 2 se o token F1 estiver em `[0.2, 0.5)`.
- 1 caso contrário.

Este não é um juiz real, mas tem a interface certa. Troque por um modelo real mais tarde mudando uma única função. O pipeline não se importa.

```mermaid
flowchart LR
  Inst[instruction] --> Judge[mock judge]
  Pred[prediction] --> Judge
  Ref[reference] --> Judge
  Judge --> Score[1-5 score]
  Judge --> Why[rationale]
```

## Agregação

O agregado é uma média ponderada das pontuações normalizadas das avaliações. Cada avaliação reporta seu próprio número em `[0, 1]`:

- Perplexidade: normalizada como `1 / (1 + log(perplexity))`. Uma perplexidade de 1 mapeia para 1, infinito mapeia para 0.
- Exact-match: já está em `[0, 1]`.
- Token F1: já está em `[0, 1]`.
- Juiz: divide por 5.

Os pesos são configuráveis. A mistura padrão é 0.2 perplexidade, 0.3 exact-match, 0.3 token F1, 0.2 juiz. A escolha dos pesos é uma decisão de produto; a lição expõe o ajuste para que você possa experimentar.

```figure
cg-eval-quadrant
```

## Arquitetura

```mermaid
flowchart TD
  Data[(held-out fixtures<br/>LM / EM / F1 / Judge)] --> Suite[EvalSuite]
  Model[trained model] --> Suite
  Suite --> PE[perplexity_eval]
  Suite --> EE[exact_match_eval]
  Suite --> FE[token_f1_eval]
  Suite --> JE[judge_eval]
  PE --> Agg[Aggregator]
  EE --> Agg
  FE --> Agg
  JE --> Agg
  Agg --> R[FinalReport<br/>per-task + aggregate]
  R --> JSON[(report.json)]
  R --> Pretty[stdout table]
```

A `EvalSuite` é um orquestrador enxuto. Cada avaliação individual é uma função livre que recebe `(model, tokenizer, dataset, config)` e retorna um `EvalResult`. O `Aggregator` coleta os resultados e produz o relatório final. A demonstração imprime a tabela e grava uma cópia JSON que um CI posterior pode consumir.

## O que você vai construir

A implementação consiste em um `main.py` mais testes.

1. `TinyGPT`: a mesma arquitetura apenas decoder usada nas lições 38-40, incluída para que a lição seja independente.
2. `InstructionTokenizer`: tokenizer em bytes com especiais INST / RESP / PAD.
3. Quatro fixtures: um corpus de LM, um conjunto de EM, um conjunto de F1 e um conjunto de juiz. Vinte exemplos cada, determinísticos.
4. `perplexity_eval`: retorna `EvalResult` com o valor de perplexidade e histograma de perda por token.
5. `exact_match_eval`: retorna a média de EM e registros por exemplo.
6. `token_f1_eval`: retorna a média de token F1 e registros por exemplo.
7. `mock_judge` e `judge_eval`: nota e justificativa por exemplo, nota média no conjunto.
8. `Aggregator.normalise`: regra de normalização por avaliação.
9. `Aggregator.aggregate`: média ponderada e o relatório montado.
10. `run_demo`: treina um pequeno modelo brevemente, executa todas as quatro avaliações, imprime a tabela do relatório e grava o JSON, saindo com código zero em caso de sucesso.

## Lendo o relatório

O relatório tem três camadas. O topo é a pontuação agregada. Abaixo dele estão os quatro números por avaliação. Abaixo desses estão os detalhamentos por exemplo para diagnóstico. Uma execução de CI que falhou normalmente quer o agregado, mas um revisor caçando uma regressão quer o detalhamento por exemplo para ver quais entradas o modelo errou.

O dump JSON usa chaves estáveis para que um dashboard de CI possa plotar linhas de tendência entre versões. A tabela formatada é para humanos olhando para o terminal após uma execução de treinamento.

## Metas extras

- Adicione uma avaliação de calibração: as probabilidades softmax do modelo correspondem à sua acurácia? Agrupe as previsões por confiança e reporte a acurácia empírica por grupo.
- Adicione uma avaliação de robustez: marque cada exemplo com uma perturbação (erro de digitação, paráfrase, distrator) e reporte a queda da métrica por perturbação.
- Substitua o juiz simulado por um modelo real atrás de uma chamada HTTP. A assinatura da função não muda.
- Adicione aprendizado de pesos por tarefa: em vez de pesos fixos, ajuste pesos a uma ordem de preferência alvo sobre modelos.

A implementação entrega as quatro avaliações, o agregador e o relatório. Pipelines reais de avaliação empilham muitas outras dimensões por cima; o padrão permanece o mesmo: uma função por avaliação, um agregador, um relatório.
