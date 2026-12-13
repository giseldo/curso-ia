# Leis de Escala

> O artigo de Kaplan de 2020 dizia: modelo maior, perda menor. O artigo de Hoffmann de 2022 dizia: vocês estavam subtreinando. A computação vai para dois baldes — parâmetros e tokens — e a divisão não é óbvia.

**Tipo:** Aprender
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 05 (Transformer Completo), Fase 7 · 07 (GPT)
**Tempo:** ~45 minutos

## O problema

Quando você tem C FLOPs de computação de treinamento e quer o melhor modelo, você enfrenta dois botões:

1. **Quantos parâmetros (N)?** Modelo maior, maior capacidade.
2. **Quantos tokens de treinamento (D)?** Mais dados, melhor uso da capacidade.

Os FLOPs escalam aproximadamente como `6 × N × D`. Você pode empurrar N para cima e D para baixo, ou D para cima e N para baixo. Qual é melhor?

Antes de 2022, a resposta era "empurre N com força". O GPT-3 (2020) tinha 175B de parâmetros treinados em ~300B de tokens. Uma razão de cerca de 1,7 token por parâmetro. As leis de escala de Kaplan respaldavam isso.

Hoffmann et al. (2022), treinando uma pequena família de modelos chamada Chinchilla, descobriram algo diferente: a razão ótima está mais próxima de **20 tokens por parâmetro**. O GPT-3 foi subtreinado em 10×. O Chinchilla (70B parâmetros, 1,4T de tokens) superou o GPT-3 (175B, 300B tokens) em todos os benchmarks com 2,5× menos custo de inferência.

2026 é o mundo do Chinchilla — com uma reviravolta importante. O Llama 3 8B foi treinado em 15 trilhões de tokens, uma razão de 1.875 tokens por parâmetro. Noventa e quatro vezes além do ótimo de Chinchilla. O custo de inferência importa mais do que o custo de treinamento para modelos que serão usados em escala, portanto o supertreinamento (além de Chinchilla) para uma pegada menor na implantação é o padrão de 2026.

## O conceito

![Curvas Chinchilla: perda vs computação em várias razões N/D](../assets/scaling-laws.svg)

### A lei de Hoffmann

Pelo artigo do Chinchilla, a perda segue:

```math
L(N, D) = \frac{A}{N^\alpha} + \frac{B}{D^\beta} + E
```

- $N$ = parâmetros (não-embedding).
- $D$ = tokens de treinamento.
- $\alpha \approx 0.34$, $\beta \approx 0.28$ (aproximadamente simétricos).
- $E \approx 1.69$, o piso de perda irredutível.
- $A \approx 406$, $B \approx 411$.

Dois termos disputam entre si conforme você escala. Tire a derivada em relação a $N$ com computação fixa ($C = 6ND$) e resolva. Com o $\alpha$ e o $\beta$ acima, os expoentes saem em cerca de 0,45 para $N$ e 0,55 para $D$, de modo que a razão ótima exata varia lentamente com o orçamento; `code/main.py` a encontra por busca em grade. As duas primeiras abordagens de ajuste do artigo, que medem o ótimo diretamente, colocam ambos os expoentes em cerca de 0,5. Isso gera a regra empírica de uma razão fixa. Defina $D = 20N$ em $C = 6ND$ e a regra prática fica:

```math
\begin{aligned}
N_{\text{opt}} &\approx 0.22 \times (C/6)^{0.5} \\
D_{\text{opt}} &\approx 4.5 \times (C/6)^{0.5} \\
D_{\text{opt}} / N_{\text{opt}} &\approx 20
\end{aligned}
```

Ótimo de computação: 20 tokens por parâmetro.

### Por que supertreinar mesmo assim

O ótimo de Chinchilla minimiza a perda de treinamento por FLOP de treinamento. Mas você paga o custo de treinamento uma vez; o custo de inferência, para sempre.

Para um chatbot que serve um trilhão de tokens por mês, a inferência domina o custo total. A abordagem do Llama: treinar menor, por mais tempo. 8B com 15T de tokens é profundamente otimizado para inferência:

- Cabe em GPUs de consumo.
- A latência é uma fração de um 70B ótimo de Chinchilla.
- A qualidade é próxima o suficiente para a maioria das tarefas.

O artigo da DeepMind de 2024 ("Over-training is the new optimal") formalizou isso. Para cargas dominadas por inferência, a razão certa está mais próxima de 100–500 tokens por parâmetro dependendo do volume servido.

### Emergência vs suavidade

Afirmação: certas habilidades (aritmética, raciocínio em múltiplos passos, seguir cadeia de pensamento) "emergem" repentinamente em alguma escala.

Schaeffer et al. (2023) argumentaram que isso é um artefato de medição: métricas emergentes usam pontuação descontínua (correspondência exata, acurácia com limiar) que esconde uma melhoria suave nos logits subjacentes. Métricas contínuas (entropia cruzada) mostram curvas suaves.

Em 2026 o consenso é: predições via perda contínua são confiáveis. Saltos em benchmarks são frequentemente artefatos do avaliador. Planeje orçamentos com base em métricas contínuas.

### O panorama de 2026

As leis de escala ainda funcionam, mas:

| Fator | Como mudou |
|-------|------------|
| Qualidade dos dados | Curar tokens "bons" (estilo Phi) desloca as curvas em >2× de computação efetiva |
| MoE | Parâmetros totais se desacoplam dos FLOPs ativos; leis de escala por FLOP ativo |
| Pós-treinamento | Algumas capacidades (seguir instruções, código) mudam mais com SFT+RLHF do que no pré-treinamento |
| Multimodalidade | Tokens de imagem + texto escalam juntos; curvas separadas por modalidade |
| Dados sintéticos | Modelos geram dados de treinamento; a computação efetiva pode se compor |

O otimizador Muon (Kimi Moonlight, 2024) mostrou um ganho de ~2× em computação efetiva sobre o AdamW com os mesmos dados. Alguns treinamentos de 2026 usam Muon por padrão. Muda a constante absoluta na lei de escala, não o seu formato.

```figure
scaling-laws
```

## Construa na prática

Veja `code/main.py`. Implementamos a equação de perda do Chinchilla e resolvemos para o par $(N, D)$ ótimo em computação em cada um de vários orçamentos de computação.

### Passo 1: perda do Chinchilla

```python
def chinchilla_loss(N, D, A=406.4, B=410.7, alpha=0.34, beta=0.28, E=1.69):
    return A / N ** alpha + B / D ** beta + E
```

Plote $L$ como um contorno sobre $(N, D)$ com $C = 6ND$ fixo. Encontre o mínimo.

### Passo 2: fronteira ótima de computação

Para orçamentos de computação de `1e17` a `1e25` FLOPs, encontre $(N, D)$ que minimizam a perda sujeito a $6ND = C$. Verifique a razão $D/N \approx 20$.

### Passo 3: custo do supertreinamento

Calcule a perda extra que você paga para treinar um modelo 10× menor (1/10 do N ótimo, 10× o D ótimo). Relate a economia de FLOPs na inferência (proporcional a N) em troca.

### Passo 4: comparar com modelos reais

Insira pares `(N, D)` conhecidos para GPT-3, Chinchilla, Llama 3 8B, DeepSeek-V3 (parâmetros ativos) e compare a perda prevista contra a relatada.

## Use na prática

É improvável que você treine um modelo de fronteira por conta própria. Mas as leis de escala dizem:

1. **Se o seu fine-tuning tem dados suficientes.** Se os seus dados específicos de tarefa estiverem abaixo de 20 tokens por parâmetro do modelo base, espere saturação em algum piso de perda.
2. **Se vale escolher um modelo base maior.** Se você vai gastar todo o seu orçamento em inferência, prefira um modelo menor treinado por mais tempo.
3. **Onde os retornos diminuem.** Além de 1000× o ótimo de Chinchilla, mudanças no log da perda viram ruído.

**A trajetória da pesquisa em 2026:**

- **Regime limitado por dados.** A web tem um número finito de tokens de alta qualidade (~5–10 trilhões em inglês após filtragem). O pré-treinamento de fronteira está se aproximando desse teto. Dados sintéticos, multilíngues, multimodais e fine-tuning escalado com RLHF são as próximas alavancas.
- **Truques multiplicadores de computação.** Otimizador Muon, MoE, melhor curadoria de dados — cada um desloca as constantes absolutas, não a assíntota.
- **Leis de escala para RL.** Questão em aberto. Evidências iniciais sugerem lei de potência em amostras de RL, mas com expoentes muito diferentes dos do pré-treinamento.

## Entregue

Veja `outputs/skill-training-budget-estimator.md`. A skill escolhe `(N, D, hours, GPU)` para um novo treinamento dados o orçamento de computação, restrições de implantação e perda alvo.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Imprima o par $(N, D)$ ótimo de Chinchilla para os orçamentos de computação `1e20`, `1e22`, `1e24`. Compare com a tabela de modelos reais.
2. **Médio.** Implemente a curva de perda como função da computação de Hoffmann. Plote perda vs `log10(C)` para a fronteira ótima de computação. Identifique quando a lei prevê que precisaríamos de $>10^{28}$ FLOPs para a próxima redução de 0,1 na entropia cruzada.
3. **Difícil.** Ajuste sua própria lei de escala em 5 modelos minúsculos (100K a 10M parâmetros) treinados no mesmo dataset. Estime $\alpha$ e $E$. Quão bem seus expoentes batem com os publicados?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Parâmetros (N) | "Tamanho do modelo" | Contagem de pesos não-embedding; determina capacidade. |
| Tokens (D) | "Dados de treinamento" | Número de tokens de treinamento vistos; determina quão bem os parâmetros são aproveitados. |
| Computação (C) | "FLOPs gastos" | Aproximadamente `6 × N × D` para um transformer padrão. |
| Ótimo de Chinchilla | "D/N ≈ 20" | Razão que minimiza a perda por FLOP de pré-treinamento. |
| Supertreinamento (Over-training) | "Além de Chinchilla" | Gastar FLOPs extras no treinamento para economizar FLOPs na inferência; D/N >> 20. |
| Perda irredutível | "O piso" | O termo $E$ na lei de escala; a entropia dos próprios dados. |
| Capacidade emergente | "Saltos repentinos em escala" | Muitas vezes um artefato do avaliador; a perda contínua é suave. |
| Computação efetiva | "Multiplicador de eficiência de treinamento" | Dados melhores / otimizador / arquitetura multiplicam o quanto um FLOP rende. |

## Leitura complementar

- [Kaplan et al. (2020). Scaling Laws for Neural Language Models](https://arxiv.org/abs/2001.08361) — o primeiro artigo de lei de escala; subtreinado.
- [Hoffmann et al. (2022). Training Compute-Optimal Large Language Models](https://arxiv.org/abs/2203.15556) — Chinchilla.
- [Schaeffer et al. (2023). Are Emergent Abilities of Large Language Models a Mirage?](https://arxiv.org/abs/2304.15004) — emergência como artefato de medição.
- [Sardana, Frankle (2024). Beyond Chinchilla-Optimal: Accounting for Inference in Language Model Scaling Laws](https://arxiv.org/abs/2401.00448) — por que o supertreinamento do Llama é certo para sua carga de trabalho.
- [Jordan et al. (2024). Muon: An optimizer for hidden layers in neural networks](https://kellerjordan.github.io/posts/muon/) — multiplicador de computação de 2×.
