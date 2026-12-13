# Proximal Policy Optimization (PPO)

> O A2C descarta cada rollout após uma única atualização. O PPO envolve o gradiente de política em uma razão de importância recortada para que você possa fazer mais de 10 épocas nos mesmos dados sem que a política exploda. Schulman et al. (2017). Ainda o algoritmo padrão de gradiente de política em 2026.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 06 (REINFORCE), Fase 9 · 07 (Actor-Critic)
**Tempo:** ~75 minutos

## O problema

O A2C (Lição 07) é on-policy: o gradiente $\mathbb E_{\pi_\theta}[A \cdot \nabla \log \pi_\theta]$ exige dados amostrados da política $\pi_\theta$ *atual*. Dê uma atualização e $\pi_\theta$ muda; os dados que você usou agora são off-policy. Reutilize-os e seu gradiente fica enviesado.

Rollouts são caros. No Atari, um rollout em 8 ambientes × 128 passos = 1024 transições e uma dúzia de segundos de tempo de ambiente. Jogar tudo isso fora após um único passo de gradiente é desperdício.

Trust Region Policy Optimization (TRPO, Schulman 2015) foi a primeira solução: restringir cada atualização para que a divergência KL entre a política antiga e a nova permaneça abaixo de $\delta$. Teoricamente limpo, mas exige resolver um sistema via gradiente conjugado a cada atualização. Ninguém roda TRPO em 2026.

O PPO (Schulman et al. 2017) substitui a restrição rígida de região de confiança por um objetivo recortado simples. Uma linha extra de código. Dez épocas por rollout. Sem gradientes conjugados. Boas garantias teóricas o suficiente. Nove anos depois, continua sendo o algoritmo padrão de gradiente de política para tudo, de MuJoCo a RLHF.

## O conceito

![Objetivo substituto recortado do PPO: recorte da razão em 1 ± ε](../assets/ppo.svg)

**A razão de importância.**

```math
r_t(\theta) = \frac{\pi_\theta(a_t \mid s_t)}{\pi_{\theta_{\text{old}}}(a_t \mid s_t)}
```

Essa é a razão de verossimilhança da nova política em relação à política que coletou os dados. $r_t = 1$ significa nenhuma mudança. $r_t = 2$ significa que a nova política tem o dobro de probabilidade de tomar $a_t$ em comparação com a antiga.

**O objetivo substituto recortado (*clipped surrogate*).**

```math
L^{\text{CLIP}}(\theta) = \mathbb{E}_t \left[ \min\left( r_t(\theta) A_t, \mathop{\mathrm{clip}}(r_t(\theta), 1-\epsilon, 1+\epsilon) A_t \right) \right]
```

Dois termos:

- Se a vantagem $A_t > 0$ e a razão tentar crescer além de $1 + \epsilon$, o recorte achata o gradiente — não empurre uma ação boa mais do que $+\epsilon$ acima da probabilidade antiga.
- Se a vantagem $A_t < 0$ e a razão tentar cair abaixo de $1 - \epsilon$ (o que significa que tornaríamos uma ação ruim muito menos provável do que a política antiga fazia), o recorte achata o gradiente: não empurre uma ação ruim mais do que $-\epsilon$ abaixo da probabilidade antiga.

O `min` cuida da outra direção: se a razão se moveu na direção *benéfica*, você ainda recebe o gradiente (sem recorte no lado que prejudicaria você).

$\epsilon = 0.2$ é o valor típico. Plote o objetivo em função de $r_t$: uma função linear por partes com um teto plano no "lado bom" e um piso plano no "lado ruim".

**A perda completa do PPO.**

```math
L(\theta, \phi) = L^{\text{CLIP}}(\theta) - c_v \cdot (V_\phi(s_t) - V_t^{\text{target}})^2 + c_e \cdot H(\pi_\theta(\cdot \mid s_t))
```

Mesma estrutura actor-critic do A2C. Três coeficientes, normalmente $c_v = 0.5$, $c_e = 0.01$, $\epsilon = 0.2$.

**O loop de treinamento.**

1. Colete $N \times T$ transições em $N$ ambientes paralelos por $T$ passos cada.
2. Calcule as vantagens (GAE) e congele-as como constantes.
3. Congele $\pi_{\theta_{\text{old}}}$ como um snapshot da $\pi_\theta$ atual.
4. Por $K$ épocas, para cada minibatch de `(s, a, A, V_target, log π_old(a|s))`:
   - Calcule $r_t(\theta) = \exp(\log \pi_\theta(a \mid s) - \log \pi_{\text{old}}(a \mid s))$.
   - Aplique $L^{\text{CLIP}}$ + perda de valor + entropia.
   - Dê um passo de gradiente.
5. Descarte o rollout. Volte ao passo 1.

$K = 10$ e minibatches de 64 formam um conjunto padrão de hiperparâmetros. O PPO é robusto: os números exatos raramente importam dentro de ±50%.

**Variante com penalidade KL.** O artigo original propôs uma alternativa usando uma penalidade KL adaptativa: $L = L^{\text{PG}} - \beta \cdot \mathrm{KL}(\pi_\theta \Vert \pi_{\text{old}})$ com $\beta$ ajustado com base na KL observada. A versão com recorte se tornou dominante; a variante com KL sobrevive no RLHF (onde a KL em relação à política de referência já é uma restrição que você sempre deseja).

```figure
ppo-clip
```

## Construa na prática

### Passo 1: capturar `log π_old(a | s)` no momento do rollout

```python
for step in range(T):
    probs = softmax(logits(theta, state_features(s)))
    a = sample(probs, rng)
    s_next, r, done = env.step(s, a)
    buffer.append({
        "s": s, "a": a, "r": r, "done": done,
        "v_old": value(w, state_features(s)),
        "log_pi_old": log(probs[a] + 1e-12),
    })
    s = s_next
```

O snapshot é tirado uma vez, no momento do rollout. Ele não muda durante as épocas de atualização.

### Passo 2: calcular vantagens GAE (Lição 07)

Igual ao A2C. Normalize ao longo do batch.

### Passo 3: atualização do substituto recortado

```python
for _ in range(K_EPOCHS):
    for mb in minibatches(buffer, size=64):
        for rec in mb:
            x = state_features(rec["s"])
            probs = softmax(logits(theta, x))
            logp = log(probs[rec["a"]] + 1e-12)
            ratio = exp(logp - rec["log_pi_old"])
            adv = rec["advantage"]
            surrogate = min(
                ratio * adv,
                clamp(ratio, 1 - EPS, 1 + EPS) * adv,
            )
            # backprop -surrogate, somar perda de valor, subtrair entropia
            grad_logpi = onehot(rec["a"]) - probs
            if (adv > 0 and ratio >= 1 + EPS) or (adv < 0 and ratio <= 1 - EPS):
                pg_grad = 0.0  # recortado
            else:
                pg_grad = ratio * adv
            for i in range(N_ACTIONS):
                for j in range(N_FEAT):
                    theta[i][j] += LR * pg_grad * grad_logpi[i] * x[j]
```

O padrão "recortado → gradiente zero" é o coração do PPO. Se a nova política já se afastou demais na direção benéfica, a atualização para.

### Passo 4: valor e entropia

Adicione o MSE padrão ao alvo do crítico e um bônus de entropia no ator, igual ao A2C.

### Passo 5: diagnósticos

Três coisas para observar a cada atualização:

- **KL média** $\mathbb{E}[\log \pi_{\text{old}} - \log \pi_\theta]$. Deve permanecer em `[0, 0.02]`. Se passar de `0.1`, reduza `K_EPOCHS` ou `LR`.
- **Fração de recorte (*clip fraction*)** — a fração de amostras cuja razão fica fora de $[1-\epsilon, 1+\epsilon]$. Deve ficar em `~0.1-0.3`. Se `~0`, o recorte nunca dispara → aumente `LR` ou `K_EPOCHS`. Se `~0.5+`, você está sofrendo overfitting no rollout → reduza-os.
- **Variância explicada (*explained variance*)** $1 - \text{Var}(V_{\text{target}} - V_{\text{pred}}) / \text{Var}(V_{\text{target}})$. Métrica de qualidade do crítico. Deve subir em direção a 1 conforme o crítico aprende.

## Armadilhas

- **Coeficiente de recorte mal ajustado.** $\epsilon = 0.2$ é o padrão de fato. Ir para `0.1` torna as atualizações tímidas demais; `0.3+` convida instabilidade.
- **Épocas demais.** $K > 20$ rotineiramente desestabiliza porque a política se afasta muito de $\pi_{\text{old}}$. Limite as épocas, especialmente para redes grandes.
- **Sem normalização de recompensa.** Grandes escalas de recompensa consomem a faixa de recorte. Normalize recompensas (desvio padrão corrente) antes de calcular vantagens.
- **Esquecer a normalização de vantagem.** Normalização por batch para média zero / desvio padrão unitário é padrão. Pulá-la estraga o PPO na maioria dos benchmarks.
- **Taxa de aprendizado sem decaimento.** O PPO se beneficia de decaimento linear da LR até zero. LR constante costuma ser pior.
- **Erros matemáticos na razão de importância.** Sempre use `exp(log_new - log_old)` para estabilidade numérica, não `new / old`.
- **Sinal de gradiente errado.** Maximizar o substituto = *minimizar* $-L^{\text{CLIP}}$. Um sinal invertido é o bug mais comum em PPO.

## Use na prática

O PPO é o algoritmo de RL padrão de 2026 em um número surpreendente de domínios:

| Caso de uso | Variante do PPO |
|-------------|-----------------|
| MuJoCo / controle robótico | PPO com política gaussiana, GAE(0.95) |
| Atari / jogos discretos | PPO com política categórica, rollouts contínuos de 128 passos |
| RLHF para LLMs | PPO com penalidade KL em relação ao modelo de referência, recompensa do RM no fim da resposta |
| Agentes de jogos em larga escala | IMPALA + PPO (AlphaStar, OpenAI Five) |
| LLMs de raciocínio | GRPO (Lição 12) — variante do PPO sem crítico |
| Dados apenas de preferência | DPO — colapso em forma fechada de PPO+KL, sem amostragem online |

O *formato da perda* do PPO — substituto recortado + valor + entropia — é a estrutura base para DPO, GRPO e quase todo pipeline de RLHF.

## Entregue

Salve como `outputs/skill-ppo-trainer.md`:

```markdown
---
name: ppo-trainer
description: Produce a PPO training config and a diagnostic plan for a given environment.
version: 1.0.0
phase: 9
lesson: 8
tags: [rl, ppo, policy-gradient]
---

Given an environment and training budget, output:

1. Rollout size. `N` envs × `T` steps.
2. Update schedule. `K` epochs, minibatch size, LR schedule.
3. Surrogate params. `ε` (clip), `c_v`, `c_e`, advantage normalization on.
4. Advantage. GAE(`λ`) with explicit `γ` and `λ`.
5. Diagnostics plan. KL, clip fraction, explained variance thresholds with alerts.

Refuse `K > 30` or `ε > 0.3` (unsafe trust region). Refuse any PPO run without advantage normalization or KL/clip monitoring. Flag clip fraction sustained above 0.4 as drift.
```

## Exercícios

1. **Fácil.** Execute o PPO no GridWorld 4×4 com $\epsilon=0.2, K=4$. Compare a eficiência amostral com o A2C (uma época por rollout) para o mesmo número de passos no ambiente.
2. **Médio.** Varra $K \in \lbrace 1, 4, 10, 30 \rbrace$. Plote o retorno vs passos no ambiente e acompanhe a KL média por atualização. Em qual $K$ a KL explode nesta tarefa?
3. **Difícil.** Substitua o substituto recortado por uma penalidade KL adaptativa ($\beta$ dobrado se $\mathrm{KL} > 2 \cdot \text{target}$, reduzido pela metade se $\mathrm{KL} < \text{target}/2$). Compare retorno final, estabilidade e ausência de recorte.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Razão de importância | "r_t(θ)" | $\pi_\theta(a \mid s) / \pi_{\text{old}}(a \mid s)$; desvio em relação à política que coletou os dados. |
| Substituto recortado | "O truque principal do PPO" | $\min(r \cdot A, \mathop{\mathrm{clip}}(r, 1-\epsilon, 1+\epsilon) \cdot A)$; gradiente plano após o recorte no lado benéfico. |
| Região de confiança | "Intenção do TRPO / PPO" | Limitar a KL de cada atualização para garantir melhoria monotônica. |
| Penalidade KL | "Região de confiança suave" | PPO alternativo: $L - \beta \cdot \mathrm{KL}(\pi_\theta \Vert \pi_{\text{old}})$. $\beta$ adaptativo. |
| Fração de recorte | "Com que frequência o recorte dispara" | Diagnóstico — deve ficar em 0.1-0.3; fora disso indica mau ajuste. |
| Treinamento em múltiplas épocas | "Reuso de dados" | K épocas em cada rollout; custo de variância trocado por eficiência amostral. |
| Quase on-policy | "Majoritariamente on-policy" | O PPO é nominalmente on-policy, mas K>1 épocas usa dados levemente off-policy com segurança. |
| PPO-KL | "O outro PPO" | Variante com penalidade KL; usada no RLHF onde a KL em relação à referência já é uma restrição. |

## Leitura adicional

- [Schulman et al. (2017). Proximal Policy Optimization Algorithms](https://arxiv.org/abs/1707.06347) — o artigo.
- [Schulman et al. (2015). Trust Region Policy Optimization](https://arxiv.org/abs/1502.05477) — TRPO, o predecessor do PPO.
- [Andrychowicz et al. (2021). What Matters In On-Policy RL? A Large-Scale Empirical Study](https://arxiv.org/abs/2006.05990) — cada hiperparâmetro do PPO submetido a ablação.
- [Ouyang et al. (2022). Training language models to follow instructions with human feedback](https://arxiv.org/abs/2203.02155) — InstructGPT; a receita de PPO em RLHF.
- [OpenAI Spinning Up — PPO](https://spinningup.openai.com/en/latest/algorithms/ppo.html) — exposição moderna e limpa com PyTorch.
- [CleanRL PPO implementation](https://github.com/vwxyzjn/cleanrl) — PPO de referência em arquivo único usado por muitos artigos.
- [Hugging Face TRL — PPOTrainer](https://huggingface.co/docs/trl/main/en/ppo_trainer) — a receita de produção para PPO em modelos de linguagem; leia junto com a Lição 09 (RLHF).
- [Engstrom et al. (2020). Implementation Matters in Deep Policy Gradients](https://arxiv.org/abs/2005.12729) — o artigo das "37 otimizações em nível de código"; quais truques do PPO sustentam o método e quais são folclore.
