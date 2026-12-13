# Loop de treinamento e avaliação

> Um loop que não mede é um loop que mente. Esta lição constrói o loop de treinamento que conduz o modelo GPT: AdamW com weight decay dividido em grupos, um schedule de taxa de aprendizado com warmup mais cosseno, um helper `calc_loss_batch`, uma passagem `evaluate_model` em dados reservados, uma sonda qualitativa `generate_and_print_sample` a cada K passos e um log JSONL de perdas que você pode plotar depois. O mesmo esqueleto treina todo LLM decoder que você vier a construir.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 30 a 35 da Fase 19
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um loop de treinamento que calcula a perda de entropia cruzada com o alinhamento correto entre entrada e alvo para predição do próximo token.
- Configurar o AdamW com weight decay aplicado aos tensores de pesos e não aos tensores de LayerNorm ou de viés.
- Implementar um schedule de taxa de aprendizado com warmup linear e decaimento cosseno, e ler a LR resultante ao longo do tempo.
- Avaliar em uma divisão reservada com `evaluate_model`, de modo que a perda de avaliação seja comparável entre execuções.
- Gerar uma amostra qualitativa a cada K passos com `generate_and_print_sample` para detectar divergência antes que a curva de perda o faça.
- Persistir a perda por passo em JSONL para poder recarregar, plotar e entregar o log de treinamento como um produto.

## O problema

Um script de treinamento que imprime a perda e nada mais falha de três maneiras. Não consegue dizer se a perda está diminuindo pelo motivo certo (o modelo poderia fazer overfitting no conjunto de treinamento e nunca aprender). Não consegue dizer se uma divergência está começando (a perda pode dar um pico em um passo e se recuperar, ou dar um pico e desabar). Não consegue dizer o que o modelo aprendeu (a perda é um escalar; uma amostra gerada é um parágrafo). As três falhas ficam escondidas a menos que o loop meça.

O loop desta lição mede de três formas. Perda no batch de treinamento a cada passo. Perda em um batch reservado a cada K passos. Uma continuação gerada a partir de um prompt fixo a cada K passos. O log de treinamento vai para JSONL, de modo que o artefato é o testemunho do loop.

## O conceito

```mermaid
flowchart TB
  D[(Token tensor<br/>train + val)] --> B[Make batches<br/>input + target shift by one]
  B --> F[Forward<br/>logits]
  F --> L[Cross entropy<br/>flatten over batch and time]
  L --> Bw[Backward]
  Bw --> Cg[Clip grad norm]
  Cg --> Step[AdamW step]
  Step --> Sched[Cosine LR schedule]
  Sched --> JL[Append step record<br/>to losses.jsonl]
  JL --> Probe{Step is a probe step?}
  Probe -- yes --> Eval[evaluate_model on val]
  Probe -- yes --> Sample[generate_and_print_sample]
  Probe -- no --> Next[Next step]
  Eval --> Next
  Sample --> Next
```

As duas peças não óbvias são o alinhamento da perda e a divisão de decay do AdamW.

### Alinhamento da perda

O modelo prevê o próximo token em cada posição. Se o batch de entrada são os tokens `[t0, t1, t2, t3]`, o batch alvo deve ser `[t1, t2, t3, t4]`. A entropia cruzada é calculada no formato achatado `(batch * seq, vocab)` contra o alvo achatado `(batch * seq,)`. Esqueça o deslocamento e você treina o modelo para prever a si mesmo, o que converge para perda zero sem aprender nada útil.

### Divisão de decay do AdamW

O weight decay regulariza tensores de pesos, mas não escalas de normalização nem vieses. Aplicar decay à escala da LayerNorm leva a escala lentamente a zero e quebra a normalização. Aplicar decay a um viés é matematicamente inofensivo, mas desperdiça ciclos. A divisão padrão é: tensores em forma de matriz (pesos lineares, tabelas de embedding) recebem decay; qualquer coisa que se pareça com uma escala ou um deslocamento, não.

### Schedule com warmup mais cosseno

O warmup eleva a taxa de aprendizado de zero até o alvo ao longo de algumas centenas de passos, para que o estado do otimizador tenha tempo de se popular. O decaimento cosseno reduz a taxa de aprendizado de volta a zero nos passos restantes, de modo que a fase final ajusta finamente os pesos com um passo pequeno. A combinação é o schedule mais comum no treinamento de LLMs de pesos abertos, porque elimina a maioria dos momentos frágeis nos primeiros mil e nos últimos mil passos.

### Avaliação em dados reservados

`evaluate_model` executa um número fixo de batches da divisão de validação, acumula a perda, divide pela contagem de batches e retorna. Sem gradiente. Sem dropout. O número é reproduzível entre execuções, dada a mesma seed e a mesma divisão. Reportar a perda reservada ao lado da perda de treinamento é como se detecta overfitting.

### Amostragem qualitativa como sinal precoce

Um modelo cuja perda de treinamento cai bem, mas cujas amostras geradas são todas o mesmo token, está quebrado. Um modelo cuja curva de perda parece plana, mas cujas amostras geradas se afinam em palavras coerentes, está aprendendo. A sonda qualitativa é mais rápida que ler a curva inteira e pega modos que o escalar não vê.

```figure
cap-training-loop
```

## Construa na prática

`code/main.py` implementa:

- `make_batches(token_ids, batch_size, context_length)`, que fatia um longo tensor de tokens em pares de entrada e alvo.
- `calc_loss_batch(model, inputs, targets)`, que faz o forward, achata e retorna a entropia cruzada escalar.
- `evaluate_model(model, val_loader, max_batches)`, que itera um número fixo de batches de validação sem gradiente e retorna a perda média.
- `generate_and_print_sample(model, prompt, max_new_tokens)`, que executa a função de geração da lição 35 em um prompt fixo e imprime o resultado.
- `build_param_groups(model, weight_decay)`, que produz a lista de parâmetros de dois grupos do AdamW.
- `cosine_with_warmup(step, warmup_steps, total_steps, max_lr, min_lr)`, que retorna a LR em um dado passo.
- `train(...)`, que executa o loop, persiste `outputs/losses.jsonl` e imprime a perda de avaliação e uma amostra a cada `eval_every` passos.
- Uma demo que treina um modelo minúsculo em dados sintéticos por poucos passos, escreve um log JSONL e imprime a perda de avaliação e uma amostra nos pontos de sonda. A demo roda em bem menos de um minuto na CPU.

Execute:

```bash
python3 code/main.py
```

Saída: uma linha de perda por passo, perda de avaliação a cada passo de sonda, uma amostra gerada a cada passo de sonda e um `outputs/losses.jsonl` final que você pode carregar com `json.loads` linha a linha.

## Stack

- `torch` para autograd, otimizador e módulos.
- `main.py` reimplementa localmente o `GPTModel` da lição 35 e os módulos de apoio.

## Padrões de produção na prática

Três padrões transformam o loop de livro-texto em algo que você pode deixar rodando durante a noite.

**O clipping da norma do gradiente é inegociável.** Um batch ruim (dados anômalos, um pico de LR, um caso extremo numérico) produz um gradiente enorme que apaga horas de treinamento. `torch.nn.utils.clip_grad_norm_(params, max_norm=1.0)` depois de `backward` e antes de `step` mantém o otimizador em uma faixa segura. O valor de clipping é um parâmetro livre; um é o padrão que sobrevive à maioria das configurações.

**Logging JSONL retomável, não estado serializado com pickle.** Registros de perda por passo como linhas `{"step": int, "train_loss": float, "lr": float}` em JSONL são duráveis: qualquer falha deixa um artefato legível, você pode usar grep, pode plotar com trinta linhas de Python e pode retomar o treinamento lendo o último passo. Estado com pickle prende você ao layout exato do módulo que produziu o arquivo, o que é frágil entre refatorações.

**Batches de avaliação extraídos de uma fatia fixa.** Os tokens de validação são fatiados em batches no início do script, não na hora. A reprodutibilidade depende de os batches de avaliação serem idênticos de uma execução para outra; caso contrário, comparar a perda de avaliação entre duas execuções mede tanto o embaralhamento dos batches quanto o modelo.

## Use na prática

- O loop desta lição é o mesmo esqueleto que treina um modelo de 124M em dados reais. Troque o tensor sintético de tokens por um loader no estilo `datasets` e o loop roda sem alterações.
- O log JSONL é o produto que transforma uma execução de treinamento em evidência. A próxima lição usa um para comparar um checkpoint recém-treinado com um pré-treinado.
- A sonda de amostra qualitativa é o recurso abrangente que a perda escalar não consegue substituir.

## Exercícios

1. Adicione testes unitários de `weight_decay_groups()` que confirmem que parâmetros de escala e de viés caem no grupo sem decay e que pesos lineares e de embedding caem no grupo com decay.
2. Substitua os tokens aleatórios sintéticos por bytes de um pequeno arquivo de texto, para que a demo treine em algo legível. Verifique que a amostra gerada usa caracteres presentes no arquivo.
3. Adicione um piso `min_lr` de 10 por cento de `max_lr` ao schedule cosseno e replote.
4. Salve um checkpoint a cada `eval_every` passos, além do log JSONL. Adicione uma flag `resume_from` que recarrega o estado do modelo e o estado do otimizador.
5. Registre a vazão por passo (tokens por segundo) ao lado da perda e confirme que ela permanece em uma faixa estável.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Alinhamento da perda | "Deslocar em um" | Tokens de entrada nas posições 0..T-1, tokens alvo nas posições 1..T; a entropia cruzada é calculada em formatos achatados |
| Divisão de decay | "Dois grupos" | O AdamW recebe tensores em forma de matriz com weight decay e tensores de escala ou viés sem nenhum |
| Warmup | "Rampa" | A taxa de aprendizado sobe de zero até o alvo ao longo de um número fixo de passos, para que o estado do otimizador possa se popular |
| Batches de avaliação | "Batches reservados" | Uma fatia fixa do tensor de tokens de validação, fatiada uma vez no início do script e usada de forma idêntica em cada sonda |
| Sonda qualitativa | "Impressão de amostra" | Uma geração curta a partir de um prompt fixo, impressa a cada K passos para detectar modos de falha que a perda sozinha esconde |

## Leituras complementares

- Lição 35 da Fase 19, para o modelo que o loop conduz.
- Lição 37 da Fase 19, para carregar pesos pré-treinados no mesmo modelo.
- Lição 04 da Fase 10 (pré-treinamento de um mini GPT), para o procedimento em dados reais.
- Lição 10 da Fase 10 (avaliação), para a superfície de avaliação mais ampla além da perda de entropia cruzada.
