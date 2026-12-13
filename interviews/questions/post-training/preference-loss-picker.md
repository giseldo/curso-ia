---
id: preference-loss-picker
title: Escolha uma loss de preferência para quatro tipos de dados
card: post-training
kind: design
level: 3
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, ml-depth]
tags: [dpo, kto, simpo, orpo, ipo, preference-data]
minutes: 15
lessons: [phases/18-ethics-safety-alignment/03-direct-preference-optimization-family, phases/10-llms-from-scratch/08-dpo]
manuals: []
practice: [dpo-loss]
cheatsheet: [alignment-training, rlhf-dpo]
related: [post-training/dpo-chosen-logprob-falls]
updated: 2026-11-03
---

Quatro equipes trazem quatro datasets. Uma tem cliques de positivo e negativo em respostas individuais. Uma tem comparações pareadas cujas respostas preferidas têm em sua maioria o dobro do comprimento das rejeitadas. Uma não tem checkpoint SFT e quer um único estágio de treino a partir do modelo base. Uma tem pares onde algumas preferências são quase cara ou coroa e outras são unânimes. Qual loss de preferência você recomenda para cada equipe e por quê?

## Short answer

A equipe dos cliques recebe a loss de teoria da perspectiva que opera em rótulos individuais. A equipe com viés de comprimento recebe a loss sem referência que normaliza pelo comprimento e adiciona uma margem, para que um vencedor mais longo não vença pela contagem de tokens. A equipe sem estágio SFT recebe a loss de razão de chances, que soma um termo de preferência à verossimilhança do SFT e treina a partir da base em uma passada; a equipe com forças de preferência mistas recebe a loss de mapeamento de identidade, cuja margem é limitada. Cada uma repara uma premissa que o DPO simples assume.

## Full answer

### Parta do que o DPO assume

A derivação do DPO assume dados pareados, uma referência SFT que é a âncora verdadeira, pares dentro da distribuição e uma preferência que mapeia para uma razão de chances logarítmica ilimitada. Cada membro da família descarta ou repara uma dessas premissas.

| Data or constraint | Loss | What it changes |
|---|---|---|
| Single answers with good or bad labels | KTO | prospect-theory utility on one label; losses weigh more than gains; no pairs needed |
| Winners much longer than losers | SimPO | average log-probability per token plus a margin; no reference model |
| No SFT checkpoint, one stage | ORPO | SFT negative log-likelihood plus an odds-ratio preference term; the SFT term is the regularizer |
| Preference strength varies widely | IPO | squared error on a target of one over two beta; the gap is bounded |
| Chosen log-probability falls in the DPO logs | BPO | DPO plus a penalty on downward moves of the chosen answer |
| A large clean paired set | DPO | a conservative beta |

### O raciocínio para cada equipe

1. Cliques são abundantes e não pareados. Forçá-los em pares joga fora a maior parte dos dados; a loss não pareada usa cada rótulo.
2. No DPO simples um vencedor longo tem uma log-probabilidade mais negativa por construção, então a lacuna cresce pelo motivo errado e a política aprende comprimento. Normalizar pelo comprimento remove o incentivo. Sem referência, o drift precisa de uma proteção própria.
3. A loss de estágio único treina o modelo base para seguir instruções e preferir a resposta escolhida ao mesmo tempo; o termo de verossimilhança o mantém ancorado onde o DPO usava a referência.
4. No DPO um par quase cara ou coroa e um par unânime empurram ambos para uma lacuna ilimitada. A loss limitada mantém a lacuna proporcional à força da preferência.

### O que toda equipe mantém

Uma avaliação reservada com geração, parada antecipada e uma verificação na log-probabilidade absoluta escolhida. Nenhuma dessas losses escapa da super-otimização; elas mudam onde ela morde.

### Como decidir na prática

Execute as candidatas em uma mesma bateria e escolha por tarefa. O ponto da lição é que a melhor loss para raciocínio matemático não tem motivo para ser a melhor loss para segurança.

## Follow-ups

- **Level 3:** A equipe dos cliques também tem um pequeno conjunto pareado. Combinar os dois? Expected: sim; treine com a loss não pareada nos cliques e valide nos pares, ou pondere as duas losses; os pares são o sinal mais limpo para a avaliação.
- **Level 3:** Por que remover a referência economiza memória, e o que isso custa? Expected: um modelo na memória em vez de dois; o custo é nenhuma âncora, então a política pode sofrer drift, e o termo de margem e a parada antecipada carregam esse trabalho.
- **Level 4:** Uma equipe roda DPO e observa a probabilidade das suas respostas escolhidas cair enquanto a margem cresce. Qual linha se aplica, e por que não é um problema de ajuste? Expected: a variante preservadora da escolhida; o gradiente do DPO simples se importa apenas com a diferença, então nenhum beta corrige a direção.
- **Level 4:** Como você argumenta para alguém cético que essas losses ainda super-otimizam? Expected: as curvas publicadas de recompensa ouro contra KL para métodos diretos mostram o mesmo pico e colapso dos pipelines com modelo de recompensa; a recompensa implícita consulta amostras fora da distribuição, e a regularização KL não estabiliza isso.

## Wrong answers

- "Converta os cliques em pares casando uma resposta boa e uma ruim para o mesmo prompt." Isso mantém apenas prompts com ambos os rótulos e inventa comparações que os avaliadores nunca fizeram; a loss não pareada usa os rótulos como estão.
- "Trunque os vencedores longos para que os pares fiquem balanceados." Isso destrói as respostas que as pessoas preferiram; a correção está na normalização da loss, não nos dados.
- "Use DPO em todo lugar e ajuste beta por equipe." Beta não cria pares, não remove referência, não limita uma lacuna nem fornece um estágio SFT; cada um desses é uma loss diferente.

## Taught in

A [lição da família DPO](../../../phases/18-ethics-safety-alignment/03-direct-preference-optimization-family/) apresenta cada loss e o modo de falha que ela corrige, e a [lição de DPO](../../../phases/10-llms-from-scratch/08-dpo/) tabela os modelos, pares e referência que cada método exige.
