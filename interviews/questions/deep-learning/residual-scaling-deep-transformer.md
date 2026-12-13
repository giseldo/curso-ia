---
id: residual-scaling-deep-transformer
title: Por que um stack residual profundo precisa mais que Kaiming
card: deep-learning
kind: concept
level: 3
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, design-review]
tags: [weight-initialization, residual-connections, transformers, variance]
minutes: 12
lessons: [phases/03-deep-learning-core/08-weight-initialization]
manuals: []
practice: []
cheatsheet: [deep-learning-training]
related: [deep-learning/kaiming-factor-of-two, deep-learning/layernorm-not-batchnorm]
updated: 2026-11-03
---

Um transformer com pesos inicializados por Kaiming treina sem problemas com 20 camadas e diverge com 126 camadas usando a mesma receita. Nada mais mudou. Explique por que a profundidade o quebra mesmo com uma inicialização que preserva variância, e o que a correção no estilo GPT-2 faz.

## Short answer

Kaiming mantém a variância constante através de cada subcamada, mas um bloco residual soma a saída da subcamada de volta à sua entrada, e a variância de uma soma de termos independentes se soma. Com N adições residuais a variância do fluxo cresce em proporção a N, portanto uma pilha mais profunda carrega um sinal residual maior, e os logits de atenção e ativações feed-forward construídos a partir dele crescem junto. A correção do GPT-2 escala os pesos das camadas que escrevem no fluxo residual por 1 sobre a raiz quadrada de 2N, para que a variância acumulada permaneça a mesma em qualquer profundidade.

## Full answer

### Dois tipos de preservação de variância

Kaiming responde a uma pergunta: como sortear pesos para que uma multiplicação matricial seguida de ReLU retorne um sinal com a mesma variância que recebeu. Ela não sabe nada sobre o que acontece depois. Em um bloco residual a próxima coisa é uma adição:

```text
x = x + sublayer(x)
```

Se a saída da subcamada tem aproximadamente a mesma variância que x e é aproximadamente independente dele, a soma tem cerca do dobro da variância. Cada bloco soma novamente. Após N adições o fluxo cresceu em proporção a N. A lição afirma isso diretamente: cada adição aumenta a variância, e com N camadas residuais a variância cresce proporcionalmente a N.

### Por que aparece com a profundidade

Em 20 camadas o crescimento é um fator modesto e o otimizador dá conta. Em 126 camadas, a profundidade que a lição cita para um modelo de 405B parâmetros, o fluxo já é grande o suficiente na inicialização para que o softmax dentro da atenção e as ativações nos blocos feed-forward operem longe de seu intervalo pretendido, e as primeiras atualizações saiam exageradas. Sem uma correção, diz a lição, o fluxo residual cresceria sem limite através da pilha.

### A correção

O GPT-2 escala os pesos das projeções residuais, as camadas que escrevem no fluxo, por 1 sobre a raiz quadrada de 2N, onde N é o número de camadas. O 2 conta as duas escritas por camada, uma da atenção e uma do bloco feed-forward. A soma de 2N contribuições cada uma escalada por esse fator tem a mesma variância que uma, portanto o fluxo permanece no intervalo em qualquer profundidade. A lição observa que o modelo de 405B usa um esquema semelhante e que um transformer construído do zero precisa adicionar esse escalonamento por conta própria.

### Como confirmar antes de mudar qualquer coisa

Empurre tokens aleatórios pelo modelo não treinado e registre a magnitude do fluxo residual em cada camada. O crescimento com a profundidade confirma o diagnóstico. Execute novamente com o escalonamento e a curva deve ficar plana. O exercício da lição faz exatamente isso ao longo de 50 camadas.

## Follow-ups

- **Level 3:** Por que Kaiming não leva isso em conta? Expected: ela preserva a variância através de uma multiplicação matricial seguida de ReLU; não sabe nada sobre a adição que vem depois.
- **Level 3:** Por que 2N e não N? Expected: cada camada transformer escreve no fluxo duas vezes, uma pela atenção e uma pelo bloco feed-forward, então N camadas fazem 2N adições.
- **Level 4:** Como você confirmaria o diagnóstico antes de mudar a inicialização? Expected: empurre entrada aleatória pelo modelo não treinado e registre a magnitude do fluxo residual por camada; o crescimento com a profundidade confirma, e a versão escalada deve ficar plana.
- **Level 4:** Um layout Pre-LN remove a necessidade do escalonamento? Expected: ele normaliza o que entra em cada subcamada e ajuda a estabilidade, mas as adições no fluxo ficam fora da normalização, portanto a lição ainda aplica o escalonamento aos escritores.

## Wrong answers

- "Modelos mais profundos só precisam de uma taxa de aprendizado menor." Uma taxa menor desacelera o crescimento dos pesos; não faz nada sobre a variância que se acumula no passo forward na inicialização.
- "Kaiming preserva variância, então profundidade não pode ser o problema." Ela preserva a variância através de cada subcamada, não através da soma de uma subcamada com sua entrada.
- "Divida o fluxo residual por N na saída." A correção precisa agir onde a variância se acumula; escalar os escritores mantém cada camada intermediária no intervalo, não apenas a última.

## Taught in

A [lição de inicialização de pesos](../../../phases/03-deep-learning-core/08-weight-initialization/) explica o crescimento da variância residual e o esquema de escalonamento do GPT-2.
