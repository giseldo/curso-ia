---
id: attention-weights-as-proof
title: Um mapa de calor não é uma explicação
card: transformers
kind: concept
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, inference-engineer]
rounds: [ml-depth, design-review]
tags: [interpretability, attention-weights, ablation, induction-heads, probing]
minutes: 10
lessons: [phases/05-nlp-foundations-to-advanced/10-attention-mechanism, phases/07-transformers-deep-dive/03-multi-head-attention, phases/19-capstone-projects/33-multihead-self-attention]
manuals: []
practice: []
cheatsheet: [transformers-attention]
related: [transformers/heads-are-nearly-free]
updated: 2026-11-03
---

Um rascunho de artigo mostra mapas de calor de atenção como prova de que o modelo "raciocina sobre os tokens certos". Você é o revisor. O que você diz sobre os mapas de calor e o que convenceria você de que uma determinada cabeça faz algo específico?

## Short answer

Pesos de atenção são uma distribuição sobre posições e, por si só, não são uma explicação: em algumas tarefas eles podem ser permutados ou substituídos por alternativas arbitrárias sem alterar a previsão, então um mapa de calor mostra para onde foi a massa, não que isso importou. Peça uma ablação ou um contrafactual, zere ou embaralhe a cabeça e mostre que a previsão se move. Os papéis de cabeças que sobreviveram ao probing são específicos e testáveis: cabeças que atendem ao token anterior, cabeças de cópia e cabeças de indução que encontram uma ocorrência anterior do token atual e copiam o que veio depois dela.

## Full answer

### A ressalva da literatura

Um estudo de 2019 mostrou que em algumas tarefas a distribuição de atenção pode ser permutada, ou trocada por uma alternativa adversarial, enquanto a saída permanece a mesma. A regra da lição decorre disso: nunca reporte pesos de atenção como evidência de raciocínio sem uma ablação ou uma checagem contrafactual. Revisores gostam de mapas de calor porque são fáceis de ler; isso é um motivo para ter cuidado, não um motivo para aceitá-los.

### O que uma cabeça pode mostrar

O hook de inspeção no bloco da lição retorna os pesos por cabeça com shape `(B, H, T, T)`. Em um modelo treinado os padrões diferem por cabeça: algumas atendem ao token logo anterior, algumas ao início da sequência, algumas se espalham quase uniformemente. Isso são descrições. Transformar uma descrição em uma afirmação exige uma intervenção.

### A evidência que convence

1. **Ablação.** Zere a saída da cabeça ou substitua seus pesos por uma linha uniforme e meça a mudança na loss ou na previsão específica. Uma cabeça que importa move o número.
2. **Entrada contrafactual.** Mude o token para o qual o mapa de calor aponta e mostre que a saída muda na direção que a narrativa prevê.
3. **Um teste comportamental para o papel alegado.** Para uma cabeça de indução, forneça uma sequência aleatória de tokens repetida duas vezes e mostre que a cabeça atende de cada token ao token que seguiu sua primeira ocorrência, e que ablatar a cabeça remove a cópia.
4. **Replicação entre seeds e prompts.** Um mapa de calor em um exemplo é uma anedota.

### O que escrever na revisão

Peça aos autores que mantenham os mapas de calor como ilustração e adicionem os resultados de intervenção como evidência. Se a ablação não mover a previsão, o mapa de calor era decoração.

## Follow-ups

- **Level 3:** Uma cabeça atende quase uniformemente entre as posições. O que isso diz? Expected: pouco por si só; ela pode carregar uma média ou nada, e apenas uma ablação diz qual dos dois.
- **Level 3:** Como você testaria uma cabeça de indução em uma frase? Expected: repita uma sequência aleatória de tokens e verifique se a cabeça atende de cada token para o token após sua ocorrência anterior, com a ablação removendo o comportamento de cópia.
- **Level 4:** Por que os pesos podem ser permutados sem alterar a saída? Expected: os valores nas posições atendidas podem carregar informação quase idêntica, outras cabeças podem ser redundantes e camadas posteriores podem compensar.
- **Level 4:** O que substitui o mapa de calor como figura principal? Expected: a mudança na loss ou na probabilidade alvo sob ablação e edições contrafactuais, com uma faixa entre seeds.

## Wrong answers

- "Um peso alto significa que o token causou a saída." O peso mostra para onde a consulta foi; causalidade precisa de uma intervenção.
- "Faça a média das cabeças para obter a atenção do modelo." Cabeças fazem coisas diferentes; a média esconde os papéis e continua não sendo evidência.
- "Se o mapa de calor bate com a intuição humana, o modelo raciocina como um humano." Concordância com a intuição não é teste; o resultado da permutação mostra que mapas intuitivos podem ser irrelevantes para a saída.

## Taught in

A [lição de mecanismo de atenção](../../../phases/05-nlp-foundations-to-advanced/10-attention-mechanism/) enuncia a armadilha da explicação, a [lição de multi-head](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) lista os papéis de cabeças investigados por probing, e o [capstone de atenção](../../../phases/19-capstone-projects/33-multihead-self-attention/) expõe os pesos para inspeção.
