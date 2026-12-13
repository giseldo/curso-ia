---
id: early-or-late-fusion
title: Tokens de adaptador ou um léxico único
card: multimodal
kind: tradeoff
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, ml-breadth]
tags: [early-fusion, late-fusion, vq-vae, image-generation]
minutes: 12
lessons: [phases/12-multimodal-ai/11-chameleon-early-fusion-tokens, phases/19-capstone-projects/61-cross-attention-fusion, phases/12-multimodal-ai/12-emu3-next-token-for-generation]
manuals: []
practice: []
cheatsheet: [unified-multimodal, vlm-architectures]
related: [multimodal/vlm-three-parts]
updated: 2026-11-03
---

Um produto precisa de um modelo que leia capturas de tela e responda perguntas hoje, e pode precisar desenhar diagramas depois. Dois designs estão na mesa: um modelo com adaptador, em que um codificador de visão envia tokens projetados para um decodificador só de texto, e um modelo que transforma imagens em códigos discretos no mesmo vocabulário do texto e treina com objetivo único de próximo token sobre sequências intercaladas. Compare os dois e escolha para esse produto.

## Short answer

O design com adaptador é late fusion: imagens entram como tokens contínuos projetados ou via atenção cruzada, o decodificador reaproveita todo o seu pré-treino de texto e a saída é apenas texto. O design de vocabulário compartilhado é early fusion: um quantizador mapeia a imagem para códigos discretos, o transformer treina uma única loss sobre texto e códigos de imagem, e ele consegue emitir códigos de imagem, logo gera imagens. Para um produto que precisa ler capturas de tela agora, escolha o adaptador: ele reaproveita mais computação pré-treinada, não tem teto de quantizador para compreensão e é mais barato de servir; adicione o modelo early-fusion apenas quando desenhar virar requisito real, porque a qualidade de imagem dele é limitada pelo quantizador e cada imagem gerada custa uma passada do decodificador por mil ou mais códigos.

## Full answer

### Dois caminhos para dentro do modelo

| | Late fusion, adaptador | Early fusion, vocabulário compartilhado |
|---|---|---|
| Entrada de imagem | features do codificador projetadas no espaço de embeddings, ou lidas via atenção cruzada | códigos discretos de um quantizador aprendido, consultados como tokens de texto |
| Loss | loss de modelagem de linguagem no texto | uma única loss de próximo token em texto e códigos de imagem juntos |
| Saída | apenas texto | texto e imagens, intercalados conforme o modelo escolhe |
| Reuso do LLM pré-treinado | total | o modelo treina no fluxo misto desde o início |
| Teto para compreensão | o codificador | a reconstrução do quantizador |
| Custo de servir por resposta | um passo de decodificador por token de texto gerado | um passo de decodificador por token de texto gerado, mais 1024 passos sequenciais de decodificação por imagem gerada, um por código, e depois uma passada de decodificador para os pixels |

### O que o early fusion compra

Uma sequência, uma loss e saída com modalidades mistas. O quantizador do modelo de referência mapeia uma imagem 512 por 512 para 1024 códigos de um codebook de 8192, dentro de um único vocabulário de 65,536 entradas que também guarda os tokens de texto e os separadores. Quando o modelo emite o separador de início de imagem, os próximos 1024 códigos vão para o decodificador gerar pixels.

### O que ele custa

- Um teto de qualidade. O quantizador tem perdas; com esse codebook e essa contagem de códigos, a reconstrução chega a cerca de 26 a 28 dB, abaixo dos 32 ou mais da difusão latente contínua. Um quantizador melhor sobe o teto, mas o teto é o quantizador.
- Estabilidade de treino. O treino early-fusion em escala divergiu sem normalização das queries e keys da atenção, dropout após cada residual e uma normalização extra no último bloco.
- Computação. Toda imagem gerada é uma passada do decodificador sobre seus códigos.

### O que o late fusion compra

Ele se acopla a qualquer decodificador pré-treinado, mantém o fluxo de texto limpo para que a capacidade textual sobreviva, e calcula a imagem uma única vez; com atenção cruzada as keys e values da imagem ficam em cache entre passos de decodificação. Ele não consegue emitir imagens.

### A escolha

Ler capturas de tela é compreensão, e o adaptador é a ferramenta mais simples e forte para isso hoje. Quando surgir a demanda por desenhar, avalie se um modelo de geração separado atrás de uma chamada de ferramenta atende à necessidade antes de migrar toda a pilha para early fusion.

## Follow-ups

- **Level 2:** Por que o modelo com adaptador não consegue gerar uma imagem? Expected: a cabeça de saída dele cobre apenas o vocabulário de texto; imagens entram como embeddings e nunca existem como tokens que ele possa prever.
- **Level 2:** Do que é feito o léxico único? Expected: tokens de texto, códigos de imagem e separadores de modalidade em um único espaço de ids, de modo que uma tabela de embeddings e uma projeção de saída cobrem todos eles.
- **Level 3:** De onde vem o teto de qualidade do modelo early-fusion, e o que o eleva? Expected: da reconstrução do quantizador; um codebook maior e mais códigos por imagem o elevam, como mostrou a geração seguinte de tokenizadores.
- **Level 3:** Um híbrido mantém imagens contínuas e treina uma loss de difusão em patches ao lado da loss de texto. O que ele troca? Expected: sem quantizador e com maior fidelidade de imagem, em troca de duas losses em escalas diferentes para equilibrar e um loop de amostragem de difusão na geração.

## Wrong answers

- "Early fusion é o futuro, então comece por ele." Só para compreensão ele reaproveita menos computação pré-treinada e limita a qualidade ao quantizador; o adaptador é a escolha mais simples e forte até que geração seja necessária.
- "O adaptador consegue desenhar se você adicionar uma cabeça decodificadora." As imagens dele nunca existem como tokens previsíveis; desenhar exige ou códigos de imagem no vocabulário ou um modelo de geração separado.
- "O quantizador é um detalhe; o transformer faz o trabalho." Na família early-fusion o quantizador define o teto de toda imagem que o modelo produz.

## Taught in

A [lição de Chameleon](../../../phases/12-multimodal-ai/11-chameleon-early-fusion-tokens/) apresenta a tese do early fusion e seus custos, o [capstone de fusão por atenção cruzada](../../../phases/19-capstone-projects/61-cross-attention-fusion/) constrói o caminho de late fusion, e a [lição de Emu3](../../../phases/12-multimodal-ai/12-emu3-next-token-for-generation/) mostra o que um quantizador melhor muda.
