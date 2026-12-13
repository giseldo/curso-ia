---
id: projector-alignment-take-home
title: Construir e testar projeção entre modelos congelados
card: multimodal
kind: take-home
level: 2
roles: [applied-ai-engineer]
rounds: [take-home, coding]
tags: [projector, cosine-loss, frozen-encoder, take-home]
minutes: 30
lessons: [phases/19-capstone-projects/60-projection-layer-modality-align, phases/19-capstone-projects/61-cross-attention-fusion, phases/12-multimodal-ai/05-llava-visual-instruction-tuning]
manuals: []
practice: [clip-contrastive-loss]
cheatsheet: [vlm-from-scratch]
related: [multimodal/train-only-the-projector]
updated: 2026-11-03
---

Desafio técnico. Você recebe um encoder visual congelado que emite 197 tokens de largura 768 por imagem e uma tabela de embeddings de texto congelada de largura 512. Construa o menor módulo que permite que os dois conversem, treine-o em pares de amostras e entregue testes que provem que funciona. Descreva o design, a loss, como você o treina e os testes.

## Short answer

Faça pooling dos 197 tokens de imagem para um vetor, passe-o por um MLP de duas camadas, 768 para 1024 para 512 com GELU no meio, e compare-o com o embedding médio da legenda por meio de uma loss de alinhamento por cosseno, um menos o cosseno. Treine apenas o MLP, cerca de 1.3M parâmetros, com o codificador e a tabela congelados, por algumas centenas de passos sobre algumas dezenas de pares. Os testes: o formato de saída iguala a largura do texto, as partes congeladas não têm parâmetros treináveis, a loss é zero em vetores idênticos e dois em vetores opostos, um gradiente chega ao projetor após um passo backward, e a loss no último passo é menor que no primeiro.

## Full answer

### Design

```text
tokens de imagem (B, 197, 768) -> pool -> (B, 768)
MLP: Linear(768, 1024) -> GELU -> Linear(1024, 512) -> (B, 512)
ids da legenda -> tabela congelada -> média nos tokens -> (B, 512)
loss = 1 - cos(image_emb, text_emb)
```

Pooling: o primeiro token é a escolha mais simples; uma média sobre os 196 tokens de patch é a alternativa, e o exercício compara os dois. Duas camadas, porque um único mapa linear não consegue dobrar o espaço; a GELU dá a dobra que alinha as duas bases.

### Parâmetros

| Camada | Formato | Parâmetros |
|---|---|---|
| primeira linear | 768 por 1024 | 768 vezes 1024, mais 1024 |
| GELU | | 0 |
| segunda linear | 1024 por 512 | 1024 vezes 512, mais 512 |

Cerca de 1.3M no total, ao lado de um codificador de 86M. Ambas as partes grandes têm `requires_grad=False` em todos os parâmetros.

### Loop de treino

- Construa 32 pares sintéticos a partir de uma semente quando nenhum dataset for permitido, e faça ciclos sobre eles.
- Um otimizador apenas sobre os parâmetros do projetor.
- Rode 200 passos e imprima a loss a cada 25 passos. A execução do capstone cai de cerca de 1.07 para cerca de 0.80.
- Imprima o cosseno final por par.

### Testes

1. O formato de saída do projetor corresponde à largura de saída configurada.
2. A tabela de texto congelada e o codificador de visão congelado têm zero parâmetros que exigem gradiente.
3. A loss de cosseno é 0 em vetores idênticos e 2 em vetores antiparalelos.
4. Um gradiente chega aos pesos do projetor após um passo backward.
5. A loss no passo 200 é menor que no passo 0.

### O que você entrega

Os pesos do projetor são o único artefato novo. Na inferência o codificador ainda roda sua passada forward, depois o projetor, e a saída cai no espaço de texto. O mesmo formato aparece em todo modelo aberto com adaptador: pool, projete, treine sozinho.

### O próximo passo, para a discussão

O cosseno por par alinha direção; uma loss contrastiva em lote também afastaria cada imagem das outras legendas do lote. Para um decodificador que ancora cada palavra, atenção cruzada a partir de queries de texto nos 197 tokens de imagem substitui o vetor em pooling; esse é o capstone seguinte.

## Follow-ups

- **Level 2:** Por que cosseno e não erro quadrático médio? Expected: alinhamento significa a mesma direção no espaço conjunto, não vetores iguais; cosseno é invariante à escala, então o projetor não é punido por uma norma que a tabela de texto por acaso tenha.
- **Level 2:** O que uma temperatura aprendida no cosseno muda? Expected: uma superfície de loss mais íngreme ou mais plana; pequena demais gera gradientes ruidosos e grande demais estagna alto, como o exercício mostra.
- **Level 3:** A execução do capstone para perto de 0.80 após 200 passos. Isso é um piso? Expected: não; é a loss de uma execução em 200 passos. O projetor tem 1024 unidades ocultas para 32 pares, então mais passos ou outra taxa podem empurrar a loss para baixo; em pares naturais, as features do codificador definem até onde o alinhamento consegue ir.
- **Level 3:** Como esse módulo se relaciona com uma ponte baseada em queries? Expected: aquela ponte termina no mesmo tipo de projeção para a largura do texto; a diferença é que ela primeiro comprime os tokens por meio de queries aprendidas em vez de pooling.

## Wrong answers

- "Faça fine-tuning do codificador também; são só 86M parâmetros." O desafio entrega partes congeladas por um motivo: algumas dezenas de pares não ensinam nada ao codificador, e o teste que verifica a tabela congelada falharia.
- "Use uma única camada linear; basta para uma rotação." As duas bases diferem por mais do que uma rotação; a não linearidade é o que permite que uma dobra feche a lacuna.
- "Pule os testes; a loss caiu." A loss pode cair por um bug de shape ou um vazamento para as partes congeladas; os testes fixam o contrato que a loss sozinha não garante.

## Taught in

O [capstone de projeção](../../../phases/19-capstone-projects/60-projection-layer-modality-align/) especifica o módulo, a loss, o loop e os cinco testes, e o [capstone de fusão por atenção cruzada](../../../phases/19-capstone-projects/61-cross-attention-fusion/) é o passo seguinte.
