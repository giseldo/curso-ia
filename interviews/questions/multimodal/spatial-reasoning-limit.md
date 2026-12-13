---
id: spatial-reasoning-limit
title: Um VLM geral para saber em qual prateleira está o item
card: multimodal
kind: tradeoff
level: 2
roles: [forward-deployed-ai-engineer, applied-ai-engineer]
rounds: [customer, system-design]
tags: [spatial-reasoning, evaluation, vlm-limits, fine-tuning]
minutes: 10
lessons: [phases/04-computer-vision/25-vision-language-models]
manuals: []
practice: []
cheatsheet: [vlm-model-families]
related: [multimodal/vlm-three-parts]
updated: 2026-11-03
---

Uma equipe de armazém quer um modelo visão-linguagem geral para responder "em qual prateleira está o item" e "a caixa está em cima ou embaixo do palete" a partir de quadros de câmera. Eles planejam lançar assim que uma demonstração funcionar em dez imagens. O que você diz a eles?

## Short answer

Relações espaciais são o ponto fraco dos VLMs de propósito geral atuais: em benchmarks de acima e abaixo, esquerda e direita, contagem e distância eles pontuam cerca de 50 a 60 por cento, abaixo do nível humano. Uma demonstração em dez imagens não prova nada sobre essa distribuição. Construa primeiro uma eval rotulada com algumas centenas de quadros e as perguntas exatas, meça o modelo e compare-o com um modelo especializado de detecção ou profundidade cuja geometria de caixas você pós-processa; se o modelo geral permanecer, faça fine-tuning nele para a tarefa e mantenha uma rota de revisão humana para respostas de baixa confiança.

## Full answer

### Por que o modelo geral sofre

O modelo vê tokens de patch projetados e raciocina em linguagem. Ele aprendeu o que há em uma imagem a partir de pares de legendas que raramente dizem exatamente onde. O número da lição para benchmarks de raciocínio espacial é de 50 a 60 por cento, e as alternativas recomendadas para tarefas puramente espaciais são um estimador de pontos-chave ou pose, um modelo de profundidade ou um detector com pós-processamento da geometria das caixas.

### Como é uma eval real

- Algumas centenas de quadros das câmeras do armazém, não fotos de banco de imagens, com os dois tipos de pergunta escritos do jeito que os operadores vão perguntar.
- Rótulos de duas pessoas, com a concordância medida.
- Divisão por iluminação e posição da câmera, porque as imagens da demonstração não cobrem isso.
- Uma matriz de confusão por tipo de pergunta, não um único número de acurácia.

### As alternativas

| Abordagem | Força | Custo |
|---|---|---|
| Detector mais geometria de caixas | acima, embaixo, esquerda e direita exatos no plano da imagem a partir de coordenadas | rótulos para as classes de objetos; sem interface de linguagem |
| Modelo de profundidade mais detector | distância e empilhamento | calibração por câmera |
| VLM geral, zero-shot | qualquer pergunta em linguagem natural | fraco em relações espaciais; risco de alucinação |
| VLM geral, com fine-tuning | interface em linguagem natural com o domínio aprendido | 5,000 a 50,000 exemplos rotulados e horas de GPU |

### Se o VLM permanecer

Faça fine-tuning com adaptadores de baixo posto nas camadas de atenção e do projetor, que a lição dimensiona em posto 16 a 64 em uma GPU de datacenter por 2 a 10 horas. Depois monitore alucinação em produção: uma métrica de erro entre modalidades sinaliza respostas em que a confiança no texto é alta mas a similaridade imagem-texto é baixa, e as encaminha para revisão.

### O que dizer a eles

Entregue um sistema medido, não uma demonstração. Dez imagens é um teste de fumaça. A eval decide entre a rota do detector e o modelo ajustado, e o monitor de alucinação permanece qualquer que seja a rota vencedora.

## Follow-ups

- **Level 2:** Por que um modelo que gera boas legendas falha em dizer qual objeto está em cima? Expected: legendas descrevem conteúdo, não geometria; os pares de treino raramente contêm relações precisas, e a posição fina se perde quando o modelo de linguagem raciocina sobre tokens projetados.
- **Level 2:** O que a rota do detector perde? Expected: a interface em linguagem natural e o vocabulário aberto; ela responde apenas às relações que você calcula a partir de caixas, para as classes que você rotulou.
- **Level 3:** De quantos quadros a eval precisa, e como decidir? Expected: o suficiente para que cada tipo de pergunta e cada condição de câmera tenham dezenas de exemplos; algumas centenas no total é o piso, e você amplia onde a matriz de confusão estiver instável.
- **Level 3:** Como um codificador mais forte muda esse cenário? Expected: codificadores autossupervisionados carregam mais features espaciais densas e lideram benchmarks centrados em visão; trocar o codificador e retreinar o projetor é o exercício difícil da lição para essas tarefas.

## Wrong answers

- "A demonstração funcionou em dez imagens, então funciona." Dez imagens não cobrem as câmeras, a iluminação nem os tipos de relação; o número de benchmark para esse tipo de pergunta fica perto de cara ou coroa para algumas relações.
- "Um VLM maior resolve o raciocínio espacial." Tamanho eleva mais o raciocínio linguístico do que a geometria; a recomendação da lição para tarefas puramente espaciais é um modelo especializado.
- "Faça fine-tuning nas imagens da demonstração." Dezenas de exemplos não ensinam nada e geram overfitting; a rota de fine-tuning precisa de milhares de quadros rotulados e de uma eval separada deles.

## Taught in

A [lição de modelos visão-linguagem](../../../phases/04-computer-vision/25-vision-language-models/) traz o número de raciocínio espacial, o orçamento de fine-tuning e a taxa de erro cross-modal.
