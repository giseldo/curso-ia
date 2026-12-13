# LR Cosseno com Warmup Linear

> O agendamento da taxa de aprendizado (learning-rate schedule) é a segunda decisão mais importante depois da função de perda. AdamW com decaimento cosseno e warmup linear é o padrão moderno para o treinamento de modelos de linguagem porque permite que o modelo veja um tamanho de passo efetivo pequeno durante as primeiras mil atualizações frágeis, sobe até um pico configurado e decai suavemente de volta em direção a zero. Esta lição constrói esse agendamento, plota a curva ao longo dos passos de treinamento, registra as normas dos gradientes ao lado do agendamento e prova que o agendamento respeita os limites de warmup, pico e decaimento.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar um otimizador AdamW conectado a um agendamento de taxa de aprendizado cosseno com warmup linear.
- Calcular o valor exato do agendamento em qualquer passo sem desvio de ponto flutuante entre execuções.
- Registrar a norma L2 do gradiente lado a lado com a taxa de aprendizado para que a saúde do treinamento seja observável.
- Renderizar o agendamento em um gráfico de texto legível a olho nu e em um CSV que qualquer ferramenta possa consumir.

## O problema

As primeiras mil atualizações de treinamento são as mais ruidosas. Os pesos do modelo ainda estão próximos da inicialização. A estimativa móvel de segundo momento do otimizador ainda não estabilizou. A norma do gradiente é grande e ruidosa. Se a taxa de aprendizado estiver no seu pico durante essas atualizações, o modelo ou diverge imediatamente ou se acomoda em um platô de perda do qual nunca escapa. As duas soluções bem conhecidas são o clipping de gradientes, que é o assunto da Fase 19 lição 45, e um agendamento de taxa de aprendizado que começa pequeno e sobe gradualmente.

O agendamento cosseno com warmup tem três regiões. Do passo zero ao passo `warmup_steps`, a taxa de aprendizado escala linearmente de zero até o pico configurado `lr_max`. Do passo `warmup_steps` ao passo `total_steps`, a taxa de aprendizado segue a metade superior de uma curva cosseno, decaindo de `lr_max` para `lr_min`. Após `total_steps`, a taxa de aprendizado é fixada em `lr_min` para que um treinador mal configurado que ultrapasse o limite não saia silenciosamente do agendamento.

O problema de construção é que agendamentos são fáceis de errar por um (off-by-one). Esse erro de um passo aparece seis horas depois em uma execução de treinamento como uma taxa de aprendizado 1 por cento alta demais ou baixa demais no momento em que o modelo começa a sofrer overfitting, o que é invisível a menos que o agendamento seja exaustivamente testado nos limites.

## O conceito

```mermaid
flowchart TD
  Step[Training step] --> Branch{step state}
  Branch -- step <= warmup --> Linear[Linear ramp from 0 to lr_max]
  Branch -- warmup < step <= total --> Cosine[Cosine decay from lr_max to lr_min]
  Branch -- step > total --> Floor[Pin at lr_min]
  Linear --> Apply[AdamW.step]
  Cosine --> Apply
  Floor --> Apply
  Apply --> GradNorm[Compute gradient L2 norm]
  GradNorm --> Log[Step log row]
  Log --> Plot[Text plot + CSV]
```

### Fórmula do Warmup

Para `step` em `[0, warmup_steps]` com `warmup_steps > 0`, a taxa de aprendizado é `lr_max * step / warmup_steps`. O caso degenerado `warmup_steps = 0` é tratado como "sem warmup": o agendamento começa diretamente em `lr_max` no passo zero e entra imediatamente no decaimento cosseno. Alguns harnesses de teste passam `warmup_steps = 0` para verificar se o agendamento ainda produz uma curva utilizável.

### Fórmula do Cosseno

Para `step` em `(warmup_steps, total_steps]`, a taxa de aprendizado é `lr_min + 0.5 * (lr_max - lr_min) * (1 + cos(pi * progress))`, onde `progress = (step - warmup_steps) / max(1, total_steps - warmup_steps)`. Em `step = warmup_steps`, o cosseno avalia para `cos(0) = 1`, o que dá `lr_max`, correspondendo exatamente ao ponto final do warmup. Em `step = total_steps`, o cosseno avalia para `cos(pi) = -1`, o que dá `lr_min`, correspondendo exatamente ao ponto final do decaimento.

A continuidade em ambas as extremidades não é acidente. É o motivo pelo qual o agendamento é implementado como uma única função sobre `step`, e não como três funções diferentes coladas juntas. Um agendamento colado perde uma fronteira na primeira vez que `lr_max` é alterado.

### Piso após total_steps

Para `step > total_steps`, a taxa de aprendizado permanece em `lr_min`. O contrato é explícito: o agendamento não gera erro e não extrapola; ele fixa no piso e permite que o treinador registre um aviso. Treinadores que precisam estender o treinamento alteram o `total_steps` do agendamento, não o loop.

### Registro da norma do gradiente ao lado da taxa

O agendamento é metade da saúde do treinamento. A norma do gradiente é a outra metade. O loop de treinamento registra ambos a cada passo. Uma execução divergente mostra a norma do gradiente disparar antes da perda; um warmup bem ajustado mantém a norma subindo linearmente com a taxa; um pico agressivo demais aparece como uma norma que permanece alta após o warmup. O dataset em disco é `step, lr, grad_l2_norm, loss`. O CSV é o único registro durável.

```figure
cap-cosine-warmup
```

## Construa na prática

`code/main.py` implementa:

- `CosineWithWarmup` - uma função sem estado `lr(step) -> float` sobre o agendamento configurado.
- `TrainState` - envolve um modelo, um otimizador `AdamW` e o agendamento em uma única função de passo.
- `TrainState.step` - executa um forward pass, um backward pass, registra a norma L2 do gradiente e aplica `lr(step)` ao otimizador.
- `plot_schedule_ascii` - renderiza o agendamento como um gráfico de texto legível a olho nu.
- `write_schedule_csv` - emite uma linha por passo com a taxa de aprendizado.

Uma demonstração no final do arquivo constrói um pequeno modelo `nn.Linear`, treina por 20 passos sobre um batch de entrada fixo e imprime a taxa de aprendizado, a norma do gradiente e a perda por passo. O agendamento também é renderizado como um gráfico de texto para a verificação visual de sanidade.

Execute:

```bash
python3 code/main.py
```

O script sai com código zero e imprime um log de treinamento por passo mais o gráfico do agendamento.

## Padrões de produção

Quatro padrões elevam o agendamento a um artefato de produção.

**O agendamento vive em uma configuração, não no código.** O treinador lê `warmup_steps`, `total_steps`, `lr_max`, `lr_min` de um arquivo YAML ou JSON commitado no git. O agendamento é reproduzível porque a configuração é endereçável por conteúdo; o agendamento é auditável porque a configuração faz parte do diff do PR.

**O contador de passos é monotônico e desacoplado das épocas.** Alguns frameworks confundem passo e época quando o dataset é particionado ou o dataloader reinicia. O agendamento lê `global_step` do checkpoint do treinador, não de um contador local. Uma execução retomada continua na posição correta do agendamento porque o contador de passos é o eixo durável.

**Gráfico do agendamento no diretório da execução.** Toda execução de treinamento grava `outputs/lr_schedule.png` (ou nesta lição um gráfico de texto) no seu diretório de execução. Um revisor que passa os olhos pelo diretório consegue verificar a sanidade do agendamento sem reexecutar nada. Isso captura a classe de bugs de agendamento mal configurado na hora do PR.

**O esquema da linha de log é fixo.** `step, lr, grad_l2_norm, loss` nessa ordem. Um notebook ou dashboard posterior lê o esquema; renomear uma coluna sem incrementar uma versão invalida todos os dashboards existentes.

## Use na prática

Padrões de produção:

- **Faça varredura do pico antes de varrer qualquer outra coisa.** `lr_max` é o ajuste mais sensível. Faça a varredura dele primeiro em um modelo pequeno; o `lr_max` ótimo escala fracamente com o tamanho do modelo, então a varredura no modelo pequeno é um forte prior.
- **Warmup é uma fração dos passos totais, não uma contagem absoluta.** Uma execução de 200 milhões de passos com 2.000 passos de warmup começa no pico quase imediatamente; uma execução de 20.000 passos com o mesmo número aquece por 10 por cento. Configure o warmup como uma fração (típico: 1-3 por cento) para que o agendamento escale com a duração do treinamento.
- **`lr_min` é diferente de zero de propósito.** Um piso de 10 por cento de `lr_max` mantém o otimizador aprendendo durante a cauda longa. Um agendamento `lr_min = 0` produz uma curva de treinamento que fica ótima em um gráfico e um modelo que na verdade não terminou de treinar.

## Entregue

`outputs/skill-cosine-warmup.md`, em um projeto real, descreveria qual configuração carrega o agendamento, de qual passo do treinador o contador global é lido e qual varredura de `lr_max` produziu o valor implantado. Esta lição entrega o motor.

## Exercícios

1. Adicione uma variante de raiz quadrada inversa do agendamento e compare-a em uma execução de treinamento de brinquedo de 200 passos. Qual curva produz a menor perda final?
2. Adicione uma flag `--restart` que adicione um segundo warmup em `total_steps / 2`. Defenda se reinícios quentes (warm restarts) melhoram ou prejudicam a execução de brinquedo.
3. Adicione um teste unitário de que o agendamento é contínuo: com `warmup_steps > 0`, para todo passo em `[0, total_steps]` a diferença `|lr(step+1) - lr(step)|` é limitada pelo maior valor entre a inclinação do warmup `lr_max / warmup_steps` e a inclinação mais íngreme do cosseno `pi * (lr_max - lr_min) / (2 * (total_steps - warmup_steps))`. Um segmento cosseno curto pode ser mais íngreme do que a rampa de warmup, portanto a inclinação do warmup sozinha não é um limite seguro.
4. Conecte o agendamento a um `torch.optim.lr_scheduler.LambdaLR` para que ele se componha com código de framework. A lição usa uma função de passo simples; o que o wrapper muda?
5. Adicione uma flag `--plot-png` que grave um gráfico real via `matplotlib`. Defenda se o gráfico de texto da lição ou o PNG é o melhor padrão para execuções de CI.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Warmup | "Início lento" | Rampa linear de zero até `lr_max` durante as primeiras `warmup_steps` atualizações |
| Decaimento cosseno (Cosine decay) | "Queda suave" | Curva cosseno da metade superior de `lr_max` até `lr_min` ao longo dos passos restantes |
| Piso (Floor) | "Após o treino" | O valor fixo `lr_min` no qual o agendamento trava após `total_steps` |
| Norma do gradiente | "L2 dos grads" | A norma euclidiana do vetor de gradientes concatenado, registrada a cada passo |
| Passo global (Global step) | "Eixo do agendamento" | Um contador de passos monotônico que sobrevive a reinícios e conduz o agendamento |

## Leitura adicional

- [Loshchilov and Hutter, SGDR: Stochastic Gradient Descent with Warm Restarts (arXiv 1608.03983)](https://arxiv.org/abs/1608.03983) - o artigo de referência do agendamento cosseno
- [Loshchilov and Hutter, Decoupled Weight Decay Regularization (arXiv 1711.05101)](https://arxiv.org/abs/1711.05101) - o artigo de referência do AdamW
- [PyTorch torch.optim.lr_scheduler](https://docs.pytorch.org/docs/stable/optim.html#how-to-adjust-learning-rate) - como funções de passo se compõem com agendadores de framework
- Fase 19 · 42 - o downloader cujo corpus este agendamento consome
- Fase 19 · 43 - o dataloader com o qual o agendamento coevolui
- Fase 19 · 45 - clipping de gradientes e AMP, a próxima camada no loop
