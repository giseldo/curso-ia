---
id: lr-peak-sweep
title: Varra o pico de learning rate e marque divergência
card: coding
kind: take-home
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, take-home]
tags: [learning-rate, sweep, divergence, schedule]
minutes: 25
lessons: [phases/19-capstone-projects/44-cosine-lr-warmup]
manuals: []
practice: [lab-learning-rate-sweep]
cheatsheet: [optimizers-schedules]
related: [coding/adamw-decoupled-decay]
updated: 2026-11-03
---

Antes de uma execução longa de treino você precisa escolher o pico de learning rate para um schedule de warmup e cosseno. Escreva a varredura que treina um modelo pequeno com seed em cada taxa candidata, decide quais execuções divergiram, escolhe a melhor taxa estável e reporta a menor taxa que divergiu. Declare o que "divergiu" significa em código.

## Short answer

Execute o mesmo loop de treino com seed uma vez por taxa candidata e registre a perda final e o histórico de perda. Uma execução divergiu quando sua perda final não é finita ou quando a perda cresceu ao longo da execução, não apenas quando virou NaN. A melhor taxa é a de menor perda final entre as execuções estáveis, ficando com a menor taxa em empate, e a menor taxa divergente é reportada como teto, porque limita o quão alto o pico pode ir.

## Full answer

### Por que o pico primeiro

O conselho da lição de schedule é varrer o pico antes de qualquer outra coisa, porque o pico é o parâmetro mais sensível e seu ótimo escala pouco com o tamanho do modelo. Uma varredura em um modelo pequeno é um forte ponto de partida para a execução grande. A fração de warmup e o piso importam menos e vêm depois.

### A varredura

```python
def is_diverged(losses):
    final = losses[-1]
    return not np.isfinite(final) or final > losses[0]


def run_sweep(rates, train_fn, seed):
    results = {}
    for lr in rates:
        losses = train_fn(lr, seed)
        results[lr] = (losses[-1], is_diverged(losses))
    return results


def best_lr(results):
    stable = [(loss, lr) for lr, (loss, div) in results.items() if not div]
    return min(stable)[1] if stable else None


def smallest_diverging_lr(results):
    div = [lr for lr, (_, d) in results.items() if d]
    return min(div) if div else None
```

Toda execução usa a mesma seed para que a única diferença entre execuções seja a taxa. Os resultados são indexados por taxa, e o filtro de divergência roda antes de qualquer argmin, porque uma perda final NaN não compara nem maior nem menor e acabaria selecionada. Quando toda execução divergiu, `best_lr` retorna `None` e a grade precisa descer.

### O que divergiu significa

Uma perda que termina finita mas acima de onde começou também é divergência. Uma execução pode subir durante a varredura inteira e ainda retornar um número. Testar apenas valores não finitos marca essa execução como estável e a varredura então recomenda uma taxa que vai explodir a execução longa após o fim do warmup.

### Lendo o resultado

O schedule atinge o pico no fim do warmup e decai até o piso. Um pico logo abaixo da menor taxa divergente é agressivo; um pico com margem abaixo dela sobrevive às normas ruidosas de gradiente dos primeiros passos. Registre a magnitude dos gradientes junto à taxa na execução escolhida: um warmup bem ajustado mostra a norma subindo com a taxa e estabilizando, e um pico alto demais mostra uma norma que segue alta após o warmup.

## Follow-ups

- **Level 3:** Duas taxas dão a mesma perda final. Qual você escolhe? Expected: a menor; ela tem mais margem até o teto de divergência.
- **Level 3:** Por que a prática compara a primeira taxa divergente com dois sobre a maior curvatura da perda? Expected: para uma perda quadrática, o gradiente descendente só é estável abaixo desse limite, então o teto medido deve cair perto dele e uma discrepância aponta para um bug na varredura.
- **Level 4:** O warmup é definido como contagem absoluta de passos. Por que a varredura em uma execução curta engana a longa? Expected: a mesma contagem é uma fração muito menor de uma execução longa, então a execução longa chega ao pico quase de imediato; defina o warmup como fração dos passos totais.

## Wrong answers

- "Escolha a taxa com menor perda entre todas as execuções." Uma execução NaN ou em subida precisa ser filtrada primeiro; caso contrário, o argmin pode retornar uma taxa divergente.
- "Uma execução divergiu apenas se a perda for NaN ou infinita." Uma perda finita que cresceu ao longo da execução é uma divergência que a execução longa também mostrará.
- "Varra a duração do warmup primeiro já que ele protege o início." O pico é o parâmetro mais sensível; a fração de warmup é ajustada depois dele.

## Taught in

A [lição de schedule cosseno](../../../phases/19-capstone-projects/44-cosine-lr-warmup/) orienta varrer o pico primeiro e registrar a norma do gradiente ao lado da taxa, e o [laboratório de varredura de learning rate](../../../practice/lab-learning-rate-sweep/) implementa a varredura com sua regra de divergência.
