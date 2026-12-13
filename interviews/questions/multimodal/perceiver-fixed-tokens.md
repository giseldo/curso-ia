---
id: perceiver-fixed-tokens
title: Qualquer número de imagens, contagem fixa de tokens
card: multimodal
kind: concept
level: 2
roles: [applied-ai-engineer]
rounds: [ml-depth]
tags: [perceiver-resampler, gated-cross-attention, interleaved, few-shot]
minutes: 12
lessons: [phases/12-multimodal-ai/04-flamingo-gated-cross-attention, phases/12-multimodal-ai/03-blip2-qformer-bridge]
manuals: []
practice: []
cheatsheet: [vlm-architectures]
related: [multimodal/image-tokens-per-image]
updated: 2026-11-03
---

Um modelo precisa aceitar um prompt com qualquer quantidade de imagens, algumas pequenas e outras grandes, intercaladas com texto, e então legendar a última imagem a partir de alguns exemplos no contexto. Explique o módulo que torna gerenciáveis a quantidade e o tamanho das imagens, e como um token de texto sabe para qual imagem olhar.

## Short answer

Um resampler com um conjunto fixo de vetores latentes aprendidos transforma os tokens de patch de cada imagem em um número fixo de tokens visuais. No design de referência, 64 latentes atendem sobre quantos patches o codificador tiver produzido, 196 para uma imagem pequena ou 900 para uma grande, através de seis blocos de atenção cruzada e autoatenção, e cada imagem sai como 64 tokens de uma mesma largura. Tokens de texto então leem esses tokens por meio de camadas de atenção cruzada com gate inseridas entre os blocos congelados do modelo de linguagem, e uma máscara permite que cada token de texto atenda apenas aos latentes da imagem mais recente antes dele na sequência.

## Full answer

### O resampler

Cada bloco faz duas coisas. Os K latentes fazem atenção cruzada com os N tokens de patch, com queries vindas dos latentes e keys e values dos patches; em seguida, os latentes executam autoatenção e uma camada feed-forward entre si. Após seis blocos, a saída é de K tokens de largura 1024, qualquer que fosse N. Para vídeo o resampler roda em cada quadro, com uma codificação de posição temporal, então a contagem de quadros vezes 64 é a contagem de tokens do clipe.

### Por que contagem fixa importa

Prompts intercalados têm zero, uma ou muitas imagens. Com uma contagem fixa por imagem, o que qualquer token de texto enxerga na atenção cruzada tem o mesmo formato, seja qual for o prompt. O total cresce com a quantidade de imagens, mas cada token de texto lê os latentes de uma imagem.

### A ponte com gate

Entre cada quarto bloco do modelo de linguagem congelado fica uma nova camada de atenção cruzada com um gate residual: a saída é igual à saída do bloco mais a tangente hiperbólica de um escalar aprendido vezes a atenção cruzada. O escalar começa em zero, então na inicialização as novas camadas não fazem nada, e o modelo é exatamente o modelo de texto pré-treinado.

### A máscara

Em uma sequência como imagem A, legenda A, imagem B, legenda B, imagem C, pergunta, um token de texto atende apenas aos tokens do resampler da imagem mais recente antes dele; as outras imagens são mascaradas. Atender a todas as imagens anteriores é uma alternativa válida; o design de referência escolheu a mais recente.

### Few-shot no contexto

Três pares de imagem e legenda seguidos por uma nova imagem formam um prompt que o modelo de linguagem congelado já sabe completar. As camadas com gate entregam a ele o conteúdo da imagem, e seu aprendizado em contexto continua funcionando sem um passo de gradiente. Esse é o objetivo de manter o modelo de linguagem congelado e o gate em zero.

### Contra a ponte de entrada única

A ponte baseada em queries da lição anterior também usa queries aprendidas, mas uma única vez, na camada de entrada, com 32 queries. O resampler mais atenção cruzada com gate lê os latentes a cada poucas camadas, o que custa mais parâmetros e computação e compra intercalação e comportamento few-shot.

## Follow-ups

- **Level 2:** Por que o lado latente fornece os vetores de query e o lado dos patches o restante, e não o contrário? Expected: a saída tem uma linha por query, então queries vindas dos latentes dão um número fixo de linhas; o inverso daria uma linha por patch novamente.
- **Level 2:** O que a codificação temporal faz para vídeo? Expected: cada quadro gera os mesmos 64 latentes, então sem um sinal de tempo o modelo não distingue o primeiro quadro do último; a codificação marca o índice do quadro.
- **Level 3:** Por que mascarar para a imagem mais recente em vez de todo o histórico visual anterior? Expected: mantém constante o formato que cada token de texto vê e acompanha a ordem de leitura intercalada, onde uma legenda descreve a imagem anterior; ver todas as imagens é a alternativa com outra troca.
- **Level 3:** Um fine-tuning de um modelo assim perdeu qualidade apenas em texto. Onde você olha? Expected: no gate; se ele abriu demais rápido demais, ruído visual sobrescreveu o fluxo residual do texto, então compare os valores dos gates por camada com a base.

## Wrong answers

- "Faça padding de toda imagem para o mesmo número de patches." Padding desperdiça computação em imagens grandes e perde detalhe nas pequenas; o resampler dá uma contagem fixa sem nenhum dos dois.
- "Deixe os tokens de texto atenderem diretamente a todos os patches da imagem." A contagem então varia por imagem e por prompt, e um prompt com muitas imagens inunda a atenção; os latentes mantêm a contagem fixa.
- "Inicialize o gate aberto para que o modelo aprenda mais rápido." Um gate aberto no passo zero destrói o comportamento textual do modelo de linguagem congelado; começar em zero é o que o preserva.

## Taught in

A [lição de Flamingo](../../../phases/12-multimodal-ai/04-flamingo-gated-cross-attention/) percorre o resampler, as camadas com gate e a máscara intercalada, e a [lição de BLIP-2](../../../phases/12-multimodal-ai/03-blip2-qformer-bridge/) apresenta a ponte de queries com a qual ele é comparado.
