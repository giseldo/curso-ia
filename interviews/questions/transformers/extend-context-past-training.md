---
id: extend-context-past-training
title: Leve um modelo de 8K para 128K
card: transformers
kind: design
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [system-design, ml-depth]
tags: [long-context, rope, yarn, positional-encoding, fine-tuning]
minutes: 12
lessons: [phases/07-transformers-deep-dive/04-positional-encoding, phases/19-capstone-projects/32-token-positional-embeddings]
manuals: []
practice: [rope]
cheatsheet: [positional-encoding]
related: [transformers/rope-relative-from-absolute, transformers/permutation-blind-attention]
updated: 2026-11-03
---

Um modelo foi treinado com contexto de 8K tokens. O produto agora precisa de 128K. Você tem um orçamento modesto de fine-tuning e nenhum orçamento para pré-treinar novamente. Apresente as opções conforme o modo como o modelo codifica posição e diga qual plano você executaria.

## Short answer

A resposta depende do esquema posicional, então leia a configuração primeiro. Uma tabela absoluta aprendida não tem linhas além do comprimento treinado e não pode ser estendida sem novos parâmetros. Com embeddings rotatórios você escalona a base ou interpola as posições, com escalonamento NTK-aware, YaRN ou LongRoPE, e faz fine-tuning em sequências longas; a referência da lição é uma família de modelos que foi de 8K para 128K dessa forma. Atenção com viés linear (linear-bias) extrapola por construção, mas não dá para converter um modelo já treinado para ela de graça.

## Full answer

### Opção por esquema

| Esquema no checkpoint | Alcança 128K? | Como |
|---|---|---|
| Tabela absoluta aprendida | Não sem novas linhas | Adicione linhas e treine-as, ou retreine |
| Senoide fixa | A fórmula estende, o modelo não | O modelo nunca viu essas fases; espere qualidade baixa |
| Rotatório | Sim | Escalone a base ou interpole posições, depois faça fine-tuning |
| Viés linear | Sim por construção | Já extrapola; é escolha de tempo de treinamento |

### A caixa de ferramentas rotatória

- **Interpolação de posição mais fine-tuning.** Encolha as posições pelo fator de extensão para que os ângulos permaneçam dentro da faixa treinada e depois faça fine-tuning por 1 a 5B tokens. Simples e eficaz.
- **Escalonamento NTK-aware.** Reescalone a base para `base * scale_factor ** (d / (d - 2))` ao ir de 4K para 16K e além, para que os pares de alta frequência não sejam espremidos.
- **YaRN.** Uma mistura por dimensão de interpolação e extrapolação que preserva a entropia da atenção em contextos longos; precisa de um estágio de fine-tuning.
- **LongRoPE.** Uma busca sobre fatores de escala por dimensão; usado para contextos muito longos.

### O plano

1. Confirme o esquema na configuração do modelo e leia o bloco atual de `rope scaling`.
2. Escolha YaRN ou interpolação de posição, defina o fator para 128K e monte um conjunto de fine-tuning de sequências longas.
3. Antes de treinar, meça a perplexidade em sequências maiores que o comprimento treinado com e sem o escalonamento, como faz o exercício da lição nos comprimentos 256 e 1024.
4. Faça o fine-tuning e meça novamente no comprimento alvo e no comprimento original, para que um ganho em entradas longas não esconda uma regressão nas curtas.
5. Orce a memória. O cache de keys e values cresce linearmente com o contexto, e 128K é dezesseis vezes 8K.

### O que dizer ao time de produto

O esquema posicional é o portão de entrada. Um modelo rotatório dá um ajuste limpo e um trabalho curto de fine-tuning. Um modelo com tabela aprendida ou senoide exige retreinamento ou outro modelo.

## Follow-ups

- **Level 3:** Por que um modelo rotatório falha quando você apenas o roda em 128K sem mudanças? Expected: os pares de coordenadas que giram rápido atingem ângulos que o modelo nunca viu, então os scores em longa distância viram ruído.
- **Level 3:** Quais duas medições você exige antes de liberar para produção? Expected: perplexidade ou qualidade na tarefa no novo comprimento, e a mesma métrica no comprimento original para pegar regressões.
- **Level 4:** A equipe propõe migrar o modelo para viés linear na atenção porque ele extrapola bem. Qual é a sua resposta? Expected: essa é uma escolha de tempo de treinamento; um checkpoint treinado com rotação não pode ser trocado para um viés de score sem retreinamento.
- **Level 4:** O que quebra no lado de serving em 128K mesmo se a qualidade estiver boa? Expected: memória para as keys e values de cada token, que cresce com o contexto; a pilha de atenção precisa de grouped-query ou latent attention e um kernel em blocos.

## Wrong answers

- "Aumente a posição máxima na configuração e publique." Uma tabela aprendida não tem linha para as novas posições, e um modelo rotatório precisa da base escalonada e de fine-tuning.
- "A senoide se estende para qualquer comprimento, então o modelo funciona." A fórmula se estende; o modelo nunca foi treinado para ler aquelas fases e sua qualidade cai.
- "Interpolação de posição não precisa de treinamento." A receita da lição é encolher as posições e depois fazer fine-tuning por 1 a 5B tokens.

## Taught in

A [lição de codificação posicional](../../../phases/07-transformers-deep-dive/04-positional-encoding/) lista os truques de escalonamento e a extensão para 128K, e o [capstone de embeddings](../../../phases/19-capstone-projects/32-token-positional-embeddings/) explica por que uma tabela aprendida é limitada.
