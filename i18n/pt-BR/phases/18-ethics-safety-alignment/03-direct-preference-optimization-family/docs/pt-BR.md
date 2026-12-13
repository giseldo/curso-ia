# A Família Direct Preference Optimization

> Rafailov et al. (2023) mostraram que o ótimo do RLHF tem uma forma fechada em termos dos dados de preferência, então você pode pular o modelo de recompensa explícito e otimizar a política diretamente. Esse insight gerou uma família — IPO, KTO, SimPO, ORPO, BPO — cada um corrigindo um modo de falha do DPO. Em 2026, algoritmos de alinhamento direto entregam mais execuções de pós-treinamento de fronteira do que o PPO. Mas a curva de sobre-otimização da Lição 2 ainda se aplica: DAAs não escapam de Goodhart, eles apenas mudam onde ela morde.

**Tipo:** Aprendizado (Learn)
**Linguagens:** Python (stdlib, comparador de seis variantes de perda de preferência), TypeScript
**Pré-requisitos:** Fase 18 · 01 (InstructGPT), Fase 18 · 02 (Reward hacking), Fase 10 · 08 (Fundamentos de DPO)
**Tempo:** ~75 minutos

## Objetivos de Aprendizagem

- Derivar a forma fechada do DPO a partir do ótimo de RLHF-com-KL.
- Declarar o modo de falha que cada um de IPO, KTO, SimPO, ORPO e BPO corrige no DPO.
- Distinguir "lacuna de recompensa implícita" de "força de preferência" e explicar por que o mapeamento identidade do IPO importa.
- Explicar por que Rafailov et al. (NeurIPS 2024) provam que DAAs sobre-otimizam apesar de não terem RM explícito.

## O Problema

O objetivo do RLHF (Lição 1):

```math
\max_{\pi} \; \mathbb{E}_{x, y \sim \pi} \big[ r(x, y) \big] - \beta \, \mathrm{KL}(\pi \,\|\, \pi_{\text{ref}})
```

tem um ótimo conhecido:

```math
\pi^*(y \mid x) = \frac{1}{Z(x)} \, \pi_{\text{ref}}(y \mid x) \exp\!\left(\frac{r(x, y)}{\beta}\right)
```

Logo, a recompensa é implicitamente definida pela razão entre a política ótima e a referência:

```math
r(x, y) = \beta \log \frac{\pi^*(y \mid x)}{\pi_{\text{ref}}(y \mid x)} + \beta \log Z(x)
```

Substitua isso na verossimilhança de preferência de Bradley-Terry e a função de partição `Z(x)` se cancela porque depende apenas de `x`. O que resta é uma perda apenas nos parâmetros da política — nenhum modelo de recompensa é necessário. Isso é o DPO.

O detalhe: a derivação assume que o ótimo é alcançável, que os dados de preferência estão dentro da distribuição (*in-distribution*) e que a política de referência é a verdadeira âncora de modo. Nenhuma dessas condições vale exatamente. Cada membro da família corrige uma suposição violada diferente.

## O Conceito

### DPO (Rafailov et al., 2023)

```math
L_{\text{DPO}} = -\log \sigma\!\left(
  \beta \log \frac{\pi(y_w \mid x)}{\pi_{\text{ref}}(y_w \mid x)}
  - \beta \log \frac{\pi(y_l \mid x)}{\pi_{\text{ref}}(y_l \mid x)}
\right)
```

O que pode dar errado:

- A lacuna de recompensa implícita `beta * (log(pi/pi_ref)_w - log(pi/pi_ref)_l)` é ilimitada. Uma preferência minúscula pode produzir uma lacuna arbitrariamente grande.
- A perda empurra as log-probabilidades escolhidas e rejeitadas em direções opostas. Ela pode empurrar a log-probabilidade absoluta da escolhida para baixo, desde que a rejeitada caia mais rápido. Esse é o fenômeno de Resposta Escolhida Degradada (*Degraded Chosen Response*).
- Preferências fora da distribuição (pares onde ambas as respostas são raras sob a política de referência) produzem recompensas implícitas arbitrárias.

### IPO (Azar et al., 2024)

A Identity Preference Optimization substitui o log-sigmoide por um mapeamento identidade na probabilidade de preferência. A perda se torna um erro quadrático em um alvo limitado:

```math
L_{\text{IPO}} = \left( \log \frac{\pi(y_w \mid x)}{\pi_{\text{ref}}(y_w \mid x)} - \log \frac{\pi(y_l \mid x)}{\pi_{\text{ref}}(y_l \mid x)} - \frac{1}{2\beta} \right)^2
```

A margem é limitada por `1/(2 beta)`. Força de preferência e lacuna de recompensa implícita são proporcionais. Sem explosão.

### KTO (Ethayarajh et al., 2024)

A Kahneman-Tversky Optimization abandona completamente a estrutura por pares. Dada uma única saída rotulada e um sinal binário "desejável" ou "indesejável", ela mapeia para uma utilidade da teoria da perspectiva:

```math
v(x, y) = \sigma\!\left(\beta \log \frac{\pi(y \mid x)}{\pi_{\text{ref}}(y \mid x)} - z_{\text{ref}}\right)
```

com pesos diferentes para ganhos e perdas (aversão à perda). Benefício: você pode usar dados não pareados, que são muito mais abundantes.

### SimPO (Meng et al., 2024)

A Simple Preference Optimization alinha o sinal de treinamento com a geração. Remova a política de referência completamente e normalize a log-verossimilhança pelo comprimento:

```math
L_{\text{SimPO}} = -\log \sigma\!\left(
  \frac{\beta}{|y_w|} \log \pi(y_w \mid x)
  - \frac{\beta}{|y_l|} \log \pi(y_l \mid x)
  - \gamma
\right)
```

com uma margem `gamma` para estabilizar. A normalização por comprimento remove o incentivo para explorar o modo de falha de viés de comprimento do DPO (`y_w` mais longo gera uma lacuna de log-prob maior por construção).

### ORPO (Hong et al., 2024)

A Odds-Ratio Preference Optimization adiciona um termo de preferência à log-verossimilhança negativa padrão do SFT:

```math
\begin{aligned}
L_{\text{ORPO}} &= L_{\text{NLL}}(y_w) + \lambda L_{\text{OR}} \\
L_{\text{OR}} &= -\log \sigma\!\left(\log \frac{\text{odds}(y_w)}{\text{odds}(y_l)}\right)
\end{aligned}
```

Sem política de referência — o termo SFT é o regularizador. Treine em um único estágio do modelo base até o modelo alinhado. Sem checkpoint SFT separado.

### BPO (submissão ICLR 2026, OpenReview id=b97EwMUWu7)

Identifica o problema de Respostas Escolhidas Degradadas: o DPO preserva a classificação `y_w > y_l`, mas a log-probabilidade absoluta de `y_w` pode cair. O BPO adiciona uma correção de uma linha que penaliza movimentos para baixo na resposta escolhida. Relatou +10,1% de acurácia no Llama-3.1-8B-Instruct em raciocínio matemático sobre o DPO.

### O resultado universal: DAAs ainda sobre-otimizam

Rafailov et al. "Scaling Laws for Reward Model Overoptimization in Direct Alignment Algorithms" (NeurIPS 2024) treinaram políticas com DPO, IPO, SLiC em múltiplos conjuntos de dados através de orçamentos KL. As curvas recompensa-ouro-vs-KL têm o mesmo formato de pico e colapso de Gao et al. A recompensa implícita consulta amostras fora da distribuição durante o treinamento; a regularização KL não estabiliza isso.

DAAs não escapam de Goodhart. Eles mudam a superfície onde ela morde de "modelo de recompensa sobre-otimizado" para "razão da política de referência sobre-otimizada". A correção universal — dados melhores, ensembles, parada antecipada — aplica-se a ambos.

### Escolhendo entre eles (2026)

- Se você tem grandes dados de preferência pareados: DPO com beta conservador, SimPO se o viés de comprimento for evidente.
- Se você tem feedback binário não pareado: KTO.
- Se você quer um pipeline de estágio único a partir de um modelo base: ORPO.
- Se você vê log-probabilidades escolhidas degradadas nos logs do DPO: BPO.
- Se as forças de preferência variam amplamente e o DPO está saturando: IPO.

Todo laboratório executa todos os cinco em uma bateria e escolhe o vencedor por tarefa. Não há razão para que o ótimo seja o mesmo para raciocínio matemático e segurança.

```figure
dpo-margin
```

## Use na Prática

`code/main.py` compara seis perdas (DPO, IPO, KTO, SimPO, ORPO, BPO) em um conjunto de dados de preferência simplificado onde a força de preferência verdadeira varia por par. Cada perda é otimizada contra a mesma amostra de 500 pares com uma pequena política softmax. Plota a taxa de vitória final, o desvio da log-probabilidade escolhida e a dispersão da recompensa implícita por método.

## Entregue

Esta lição produz `outputs/skill-preference-loss-selector.md`. Dadas as estatísticas do conjunto de dados (pareado vs não pareado, força de preferência variável vs uniforme, distribuição de comprimento) e um alvo (estágio único ou SFT-depois-preferência), recomenda uma perda de preferência e relata o modo de falha contra o qual ela protege.

## Exercícios

1. Execute `code/main.py`. Relate a queda final da log-probabilidade escolhida para DPO e BPO. O BPO deve reter maior probabilidade absoluta escolhida — verifique isso.

2. Modifique os dados de preferência para que todos os pares tenham força igual. Qual dos seis métodos é mais robusto? Qual degrada? Explique a vantagem do IPO aqui.

3. Faça as respostas rejeitadas terem em média 2x o comprimento das escolhidas. Sem mudar mais nada, mostre numericamente a exploração de comprimento do DPO e a correção do SimPO.

4. Rafailov et al. (NeurIPS 2024) afirmam que DAAs sobre-otimizam. Reproduza uma versão de ponto único: plote a divergência KL escolhida-menos-rejeitada e observe a sobre-otimização no DPO em beta grande.

5. Leia o resumo do artigo do BPO (OpenReview b97EwMUWu7). Escreva a correção de uma linha que o BPO adiciona ao DPO. Confirme com a implementação em `code/main.py`.

## Termos-Chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| DPO | "RLHF sem modelo de recompensa" | Perda derivada do ótimo em forma fechada do RLHF; apenas parâmetros da política |
| Recompensa implícita | "a log-razão" | `beta * log(pi(y\|x) / pi_ref(y\|x))` — a recompensa implícita pelo DPO |
| IPO | "DPO limitado" | Substitui log-sigmoide por identidade; lacuna de recompensa implícita limitada por `1/(2 beta)` |
| KTO | "DPO não pareado" | Utilidade da teoria da perspectiva sobre rótulos únicos com aversão à perda |
| SimPO | "DPO sem referência" | Log-verossimilhança normalizada por comprimento + margem; sem política de referência |
| ORPO | "DPO de um estágio" | NLL + termo de preferência odds-ratio; treina do modelo base em uma passada |
| BPO | "DPO que preserva a escolhida" | DPO mais uma penalidade por diminuir a log-probabilidade absoluta da resposta escolhida |
| Escolhida Degradada (*Degraded Chosen*) | "a escolhida cai" | DPO diminui a log-probabilidade escolhida desde que a rejeitada caia mais rápido |
| DAA | "algoritmo de alinhamento direto" | Qualquer método de perda de preferência que pula um RM explícito |

## Leitura Adicional

- [Rafailov et al. — Direct Preference Optimization (NeurIPS 2023, arXiv:2305.18290)](https://arxiv.org/abs/2305.18290)
- [Azar et al. — A General Theoretical Paradigm to Understand Learning from Human Preferences (AISTATS 2024, arXiv:2310.12036)](https://arxiv.org/abs/2310.12036) — IPO
- [Ethayarajh et al. — KTO: Model Alignment as Prospect Theoretic Optimization (arXiv:2402.01306)](https://arxiv.org/abs/2402.01306)
- [Meng, Xia, Chen — SimPO (NeurIPS 2024, arXiv:2405.14734)](https://arxiv.org/abs/2405.14734)
- [Hong, Lee, Thorne — ORPO (EMNLP 2024, arXiv:2403.07691)](https://arxiv.org/abs/2403.07691)
- [BPO — Behavior Preservation Optimization (ICLR 2026 OpenReview b97EwMUWu7)](https://openreview.net/forum?id=b97EwMUWu7)
- [Rafailov et al. — Scaling Laws for RM Overoptimization in DAAs (NeurIPS 2024, arXiv:2406.02900)](https://arxiv.org/abs/2406.02900)
