---
id: dpo-or-rlhf
title: DPO ou a pilha completa de RLHF para uma equipe pequena
card: post-training
kind: tradeoff
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [system-design, ml-depth]
tags: [dpo, rlhf, compute-budget, preference-data, alignment]
minutes: 12
lessons: [phases/10-llms-from-scratch/08-dpo, phases/09-reinforcement-learning/09-reward-modeling-rlhf]
manuals: []
practice: []
cheatsheet: [rlhf-dpo]
related: [post-training/dpo-implicit-reward, post-training/kl-penalty-purpose]
updated: 2026-11-03
---

Uma equipe de quatro engenheiros com oito GPUs tem cerca de 20,000 pares de preferência para um assistente de atendimento ao cliente e quer alinhá-lo em três semanas. Um engenheiro quer a pilha completa de RLHF com PPO e reward model. Outro quer DPO. Qual você escolhe e sob quais condições reverteria a escolha?

## Short answer

Escolha DPO. Com dezenas de milhares de pares ele iguala ou supera a pilha completa, treina um modelo contra uma referência congelada em um loop supervisionado, precisa de cerca de um terço da computação e cada experimento leva horas em vez de dias. Reverta a escolha quando o sinal tiver várias dimensões e precisar de uma recompensa aprendida que você possa inspecionar e reutilizar, quando quiser um loop online que avalie amostras frescas ou quando o DPO estagnar na sua avaliação.

## Full answer

### O que o DPO entrega

| Aspect | RLHF with PPO | DPO |
|---|---|---|
| Models trained | three: SFT, reward, policy | one: the policy |
| Models in memory | three or four during PPO | two: policy and reference |
| Hyperparameters | learning rate, KL coefficient, clip ratio, reward model rate, epochs for each stage | learning rate, beta, epochs |
| Stability | sensitive to the settings | close to SFT |

Para um modelo de 70B cada cópia ocupa 140GB em FP16, então um modelo a menos na memória representa outro patamar de hardware.

### Quando o DPO vence

- Datasets pequenos, de 5,000 a 20,000 pares. Um modelo de recompensa precisa de dados suficientes para generalizar e sofre overfitting abaixo disso; o DPO nunca ajusta um.
- Computação limitada. Um loop de treino em vez de três, aproximadamente um terço da pilha completa.
- Iteração rápida. Testar 10 conjuntos de preferência leva dez execuções de horas cada, sem nenhum modelo de recompensa para retreinar em cada uma.

O resultado de referência da lição: um modelo 7B alinhado com DPO em 60K pares pontuou 6.47 em um benchmark de chat contra 6.86 de um modelo de chat 70B treinado com a pilha completa, a menos de seis por cento de um modelo dez vezes maior.

### Quando a pilha completa vence

- Várias dimensões de qualidade ao mesmo tempo, como utilidade, inofensividade e honestidade. Um modelo de recompensa aprende a troca; o DPO vê cada par como um único sinal binário.
- Um loop online: amostrar da política atual, avaliar, retreinar o modelo de recompensa, continuar. O DPO trabalha sobre um conjunto fixo.
- Um modelo de recompensa que você pode reutilizar para amostragem best-of-N ou como juiz no momento da decodificação.
- As maiores escalas, onde um modelo de recompensa separado capturou mais nuances em pipelines publicados.

### O caminho prático

Comece com DPO. Mude para a pilha completa quando a avaliação estagnar. Vários pipelines de produção executam ambos: a pilha completa primeiro para alinhamento amplo, DPO depois para refinamento direcionado.

## Follow-ups

- **Level 3:** Do que a execução de DPO ainda precisa da receita de RLHF? Expected: um checkpoint SFT como referência congelada, uma avaliação reservada e uma escolha de beta que faz o papel do coeficiente KL.
- **Level 3:** Os pares vêm das saídas de um modelo mais antigo. Isso importa para o DPO? Expected: sim; pares que são raros sob a referência produzem recompensas implícitas arbitrárias, então amostre os pares do modelo SFT ou filtre-os pela verossimilhança da referência.
- **Level 4:** Como você transformaria as três semanas em um loop iterativo sem PPO? Expected: rode DPO, gere a partir da nova política, colete preferências nessas amostras, rode DPO novamente; o exercício da lição chama isso de DPO iterativo.
- **Level 4:** Qual modo de falha ambos os métodos compartilham? Expected: super-otimização de um proxy, o modelo de recompensa em um caso e a razão até a referência no outro; ambos precisam de uma avaliação cega e parada antecipada.

## Wrong answers

- "RLHF é o caminho comprovado, então comece por ele." A pilha completa é frágil de ajustar e precisa de três loops de treino; a orientação prática da lição começa com DPO e muda apenas em um platô.
- "DPO não precisa de estágio SFT." Ele precisa de uma política de referência, e essa referência é o checkpoint SFT; os métodos de estágio único são losses diferentes.
- "DPO não tem hiperparâmetros com os quais se preocupar." Beta decide o quão longe a política se move da referência, e a varredura da lição mostra respostas degeneradas em um valor pequeno e nenhum aprendizado em um valor grande.

## Taught in

A [lição de DPO](../../../phases/10-llms-from-scratch/08-dpo/) compara ambos os métodos em dados, computação e memória, e a [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) posiciona cada um na pilha em camadas de alinhamento.
