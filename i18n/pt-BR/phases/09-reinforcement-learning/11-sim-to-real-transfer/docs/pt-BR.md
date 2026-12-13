# Transferência Sim-to-Real

> Uma política treinada em um simulador que falha no hardware é uma política que memorizou o simulador. Randomização de domínio, adaptação de domínio e identificação de sistema são as três ferramentas para fazer controladores aprendidos atravessarem a lacuna da realidade.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 08 (PPO), Fase 2 · 10 (Viés/Variância)
**Tempo:** ~45 minutos

## O problema

Treinar um robô real é lento, perigoso e caro. Um bípede leva milhões de episódios de treinamento para aprender a andar; um bípede real que cai uma única vez quebra o hardware. A simulação oferece reinicializações ilimitadas, reprodutibilidade determinística, ambientes paralelos e nenhum dano físico.

Mas simuladores estão errados. Rolamentos têm mais atrito do que os modelos do MuJoCo. Câmeras têm distorção de lente que o simulador não inclui. Motores têm atrasos, folgas (*backlash*) e saturação que 99% dos modelos simulados ignoram. Vento, poeira e iluminação variável sabotam uma política treinada em renderização estéril. A **lacuna da realidade (*reality gap*)** — a diferença sistemática entre a distribuição simulada e a distribuição real — é o problema central do RL implantado em robótica.

Você precisa de uma política que seja *robusta à mudança de distribuição sim-to-real*. Três abordagens históricas: randomizar o simulador (*domain randomization*), adaptar a política com um pouco de dados reais (*domain adaptation / fine-tuning*) ou identificar os parâmetros do sistema real e ajustá-los (*system identification*). Em 2026, a receita dominante combina as três com simulação massivamente paralela (Isaac Sim, Isaac Lab, Mujoco MJX em GPU).

## O conceito

![Três regimes de sim-to-real: randomização de domínio, adaptação, identificação de sistema](../assets/sim-to-real.svg)

**Randomização de Domínio (DR).** Tobin et al. 2017, Peng et al. 2018. Durante o treinamento, randomize todo parâmetro de simulação que possa diferir no robô real: massas, coeficientes de atrito, ganhos PD dos motores, ruído de sensor, posição da câmera, iluminação, texturas, modelos de contato. A política aprende uma distribuição condicional sobre "em qual simulador ela está hoje" e generaliza por toda a faixa. Se o robô real cair dentro do envelope de treinamento, a política funciona.

- **Vantagem:** nenhum dado real necessário. Uma receita, muitos robôs.
- **Desvantagem:** treinamento excessivamente randomizado produz uma política "universal", porém cautelosa demais. Ruído demais ≈ regularização demais.

**Identificação de Sistema (SI).** Ajuste os parâmetros do simulador aos dados do mundo real antes do treinamento. Se você consegue medir o atrito da junta do braço no robô real, coloque esse valor no simulador. Depois treine uma política que espera esses valores. Exige acesso ao sistema real, mas reduz a lacuna da realidade diretamente.

- **Vantagem:** alvo de treinamento preciso e de baixo ruído.
- **Desvantagem:** o erro residual do modelo fica invisível para a política; pequenos efeitos não identificados (por exemplo, zona morta do motor) ainda quebram a implantação.

**Adaptação de Domínio.** Treine em simulação e faça fine-tuning com uma pequena quantidade de dados reais. Duas vertentes:

- **Real2Sim2Real:** aprenda um simulador residual $f(s, a, z) - f_{\text{sim}}(s, a)$ usando rollouts reais e treine no simulador corrigido. Fecha a lacuna sem muitos dados reais.
- **Adaptação de observação:** treine uma política que mapeia observação real → observação estilo simulação via um extrator de features aprendido (por exemplo, GAN pixel a pixel). O controlador permanece em simulação.

**Aprendizado privilegiado / professor-aluno (*teacher-student*).** Miki et al. 2022 (quadrúpede ANYmal). Treine um *professor* em simulação que tem acesso a informações privilegiadas (atrito verdadeiro, altura do terreno, deriva da IMU). Destile um *aluno* que vê apenas observações de sensores reais. O aluno aprende a inferir features privilegiadas a partir do histórico, robusto entre parâmetros físicos.

**Simulação massivamente paralela.** 2024–2026. Isaac Lab, Mujoco MJX e Brax rodam milhares de robôs em paralelo em uma única GPU. O PPO com 4.096 humanoides paralelos coleta anos de experiência em horas. A "lacuna da realidade" encolhe conforme a distribuição de treinamento se amplia; a DR fica quase gratuita quando cada um desses 4.096 ambientes tem parâmetros randomizados diferentes.

**A receita real de 2026 (exemplo de caminhada de quadrúpede):**

1. Simulação massivamente paralela com gravidade, atrito, ganhos de motor e carga útil randomizados por domínio.
2. Política professora treinada com informação privilegiada (mapa do terreno, velocidade real do corpo).
3. Política aluna destilada da professora usando apenas propriocepção (encoders das juntas das pernas).
4. Adaptação opcional de observação via autoencoder na IMU real.
5. Implantação. Zero-shot em mais de 10 ambientes. Se falhar, faça minutos de fine-tuning no mundo real com PPO com restrições de segurança.

```figure
f3-reality-gap
```

## Construa na prática

O código desta lição é uma pequena demonstração de randomização de domínio em um GridWorld com transições *ruidosas*. Treinamos uma política que experimenta probabilidades de escorregamento randomizadas na "simulação" e avaliamos no "real" com um nível de escorregamento que ela nunca viu durante o treinamento. A estrutura mapeia diretamente para a transferência de MuJoCo para hardware.

### Passo 1: simulador parametrizado

```python
def step(state, action, slip):
    if rng.random() < slip:
        action = random_perpendicular(action)
    ...
```

`slip` é um parâmetro que o simulador expõe. Na robótica real, pode ser atrito, massa, ganho do motor — qualquer coisa que mude entre simulação e realidade.

### Passo 2: treinar com DR

No início de cada episódio, amostre `slip ~ Uniform[0.0, 0.4]`. Treine PPO / Q-learning / qualquer algoritmo. Faça isso por muitos episódios.

### Passo 3: avaliar zero-shot em escorregamentos "reais"

Avalie em `slip ∈ {0.0, 0.1, 0.2, 0.3, 0.5, 0.7}`. Os quatro primeiros estão dentro do suporte de treinamento; `0.5` e `0.7` estão fora. Uma política treinada com DR deve permanecer próxima do ótimo dentro do suporte e degradar suavemente fora dele. Uma política treinada com escorregamento fixo será frágil fora do seu valor de treinamento.

### Passo 4: comparar com treinamento estreito

Treine uma segunda política apenas com `slip = 0.0`. Avalie na mesma varredura de `slip`. Você deve ver uma queda catastrófica assim que o escorregamento real for > 0.

## Armadilhas

- **Randomização demais.** Treine em `slip ∈ [0, 0.9]` e sua política fica tão avessa ao risco que nunca tenta o caminho ótimo. Combine com a distribuição real *esperada*, não com "qualquer coisa pode acontecer".
- **Randomização de menos.** Treine em uma fatia estreita e a política não consegue generalizar. Use currículo adaptativo (Automatic Domain Randomization) que amplia a distribuição conforme a política melhora.
- **Espaço de parâmetros mal identificado.** Randomize a coisa errada (matiz da câmera quando a lacuna real é atraso do motor) e a DR não ajuda. Faça o perfil do robô real primeiro.
- **Vazamento de informação privilegiada.** Um professor que usa o estado global para ações, e não apenas observações, pode produzir um aluno que não consegue alcançá-lo. Garanta que a política do professor seja realizável pelo aluno dado o histórico de observações.
- **Falha na transferência sim-to-sim.** Se sua política não é robusta a uma variante de simulação mais difícil, também não será robusta ao mundo real. Sempre teste em uma variante de simulação retida antes de implantar.
- **Sem envelope de segurança no mundo real.** Uma política que funciona na simulação e "funciona no real" sem um escudo de segurança de baixo nível ainda pode quebrar o hardware. Adicione limites de taxa, limites de torque e limites de junta em um controlador não aprendido.

## Use na prática

A stack de sim-to-real de 2026:

| Domínio | Stack |
|---------|-------|
| Locomoção com pernas (ANYmal, Spot, humanoide) | Isaac Lab + DR + professor / aluno privilegiado |
| Manipulação (mãos destras, pick-and-place) | Isaac Lab + DR + DR-GAN para visão |
| Direção autônoma | CARLA / NVIDIA DRIVE Sim + DR + fine-tune real |
| Corrida de drones | RotorS / Flightmare + DR + adaptação online |
| Manipulação com dedos / na mão | OpenAI Dactyl (DR em escala sem precedentes) |
| Braços industriais | MuJoCo-Warp + SI + pequeno fine-tune real |

Para controle em todas as escalas, o fluxo de trabalho é consistente: ajuste o simulador o melhor que puder, randomize o que não conseguir ajustar, treine políticas enormes, destile e implante com um escudo de segurança.

## Entregue

Salve como `outputs/skill-sim2real-planner.md`:

```markdown
---
name: sim2real-planner
description: Plan a sim-to-real transfer pipeline for a given robot + task, covering DR, SI, and safety.
version: 1.0.0
phase: 9
lesson: 11
tags: [rl, sim2real, robotics, domain-randomization]
---

Given a robot platform, a task, and access to real hardware time, output:

1. Reality gap inventory. Suspected sources ranked by expected impact (contact, sensing, actuation delay, vision).
2. DR parameters. Exact list, ranges, distribution. Justify each range against real measurements.
3. SI steps. Which parameters to measure; measurement method.
4. Teacher/student split. What privileged info the teacher uses; what obs the student uses.
5. Safety envelope. Low-level limits, emergency stops, backup controller.

Refuse to deploy without (a) a zero-shot sim-variant test, (b) a safety shield, (c) a rollback plan. Flag any DR range wider than 3× measured real variability as likely over-randomized.
```

## Exercícios

1. **Fácil.** Treine um agente de Q-learning no GridWorld com escorregamento fixo (slip=0.0). Avalie em $\text{slip} \in \lbrace 0.0, 0.1, 0.3, 0.5 \rbrace$. Plote retorno vs slip.
2. **Médio.** Treine um agente de Q-learning com DR amostrando `slip ~ Uniform[0, 0.3]`. Avalie a mesma varredura. Quanto a DR ganha em slip=0.5 (fora da distribuição)?
3. **Difícil.** Implemente um currículo: comece com slip=0.0 e amplie a faixa de DR toda vez que a política atingir 90% do ótimo. Meça o total de passos no ambiente para alcançar slip=0.3 zero-shot vs uma linha de base com DR fixa.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Lacuna da realidade | "Diferença sim-to-real" | Mudança de distribuição entre física/sensoriamento de treinamento e de implantação. |
| Randomização de domínio (DR) | "Treinar em simuladores aleatórios" | Randomizar parâmetros do simulador durante o treinamento para a política generalizar. |
| Identificação de sistema (SI) | "Medir o real e ajustar o sim" | Estimar parâmetros físicos reais; configurar o simulador para corresponder. |
| Adaptação de domínio | "Fine-tune em dados reais" | Pequeno ajuste fino no mundo real após treinamento em simulação; pode adaptar observações ou dinâmica. |
| Informação privilegiada | "Verdade de referência para o professor" | Informação que só o simulador tem; o aluno deve inferi-la do histórico de observações. |
| Professor/aluno | "Destilar privilegiado -> observável" | Professor treinado com atalhos; aluno aprende a imitá-lo sem eles. |
| ADR | "Automatic Domain Randomization" | Currículo que amplia as faixas de DR conforme a política melhora. |
| Real2Sim | "Fechar a lacuna com dados reais" | Aprender um resíduo para fazer o simulador imitar rollouts reais. |

## Leitura adicional

- [Tobin et al. (2017). Domain Randomization for Transferring Deep Neural Networks from Simulation to the Real World](https://arxiv.org/abs/1703.06907) — o artigo original de DR (visão para robótica).
- [Peng et al. (2018). Sim-to-Real Transfer of Robotic Control with Dynamics Randomization](https://arxiv.org/abs/1710.06537) — DR para dinâmica, locomoção quadrúpede.
- [OpenAI et al. (2019). Solving Rubik's Cube with a Robot Hand](https://arxiv.org/abs/1910.07113) — Dactyl, ADR em escala.
- [Miki et al. (2022). Learning robust perceptive locomotion for quadrupedal robots in the wild](https://www.science.org/doi/10.1126/scirobotics.abk2822) — professor-aluno para ANYmal.
- [Makoviychuk et al. (2021). Isaac Gym: High Performance GPU Based Physics Simulation for Robot Learning](https://arxiv.org/abs/2108.10470) — a simulação massivamente paralela que impulsiona implantações em 2025–2026.
- [Akkaya et al. (2019). Automatic Domain Randomization](https://arxiv.org/abs/1910.07113) — método de currículo ADR.
- [Sutton & Barto (2018). Ch. 8 — Planning and Learning with Tabular Methods](http://incompleteideas.net/book/RLbook2020.pdf) — a formulação Dyna (usar um modelo para planejamento + rollouts) que fundamenta pipelines modernos de sim-to-real.
- [Zhao, Queralta & Westerlund (2020). Sim-to-Real Transfer in Deep Reinforcement Learning for Robotics: a Survey](https://arxiv.org/abs/2009.13303) — taxonomia de métodos sim-to-real com resultados de benchmark.
