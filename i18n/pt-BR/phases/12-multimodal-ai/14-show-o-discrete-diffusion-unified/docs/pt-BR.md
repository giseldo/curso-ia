# Show-o e Modelos Unificados de Difusão Discreta

> O Transfusion mistura representações contínuas e discretas. O Show-o (Xie et al., agosto de 2024) segue o caminho oposto: tokens de texto usam previsão causal do próximo token, enquanto tokens de imagem usam difusão discreta mascarada no espírito do MaskGIT. Ambos convivem dentro de um único transformer com uma máscara de atenção híbrida. O resultado unifica VQA, texto-para-imagem, inpainting e geração multimodal mista em um único backbone, um tokenizer por modalidade e uma única formulação de perda (next-token estendido para previsão mascarada). Esta lição percorre o design do Show-o — por que a difusão discreta mascarada é um gerador de imagens paralelo e de poucos passos — e o contrasta com o Transfusion e o Emu3.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, amostrador de difusão discreta mascarada)
**Pré-requisitos:** Phase 12 · 13 (Transfusion)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Explicar a difusão discreta mascarada: o cronograma que mascara tokens uniformemente e depois pede ao transformer para recuperá-los.
- Comparar a decodificação paralela de imagens (Show-o, MaskGIT) à decodificação autorregressiva de imagens (Chameleon, Emu3) em velocidade e qualidade.
- Nomear as quatro tarefas que o Show-o executa em um único checkpoint: geração de texto, VQA, T2I e inpainting de imagens.
- Escolher um cronograma de mascaramento (cosseno, linear, truncado) e raciocinar sobre seu efeito na qualidade da amostra.

## O problema

O treinamento com duas perdas do Transfusion funciona, mas tem uma dinâmica mais complicada — a perda de difusão contínua vive em uma escala numérica diferente da perda discreta de NTP. Balancear os pesos das perdas vira uma busca de hiperparâmetros. A arquitetura é eficaz, porém complexa.

A resposta do Show-o: manter ambas as modalidades discretas (como o Chameleon), mas gerar imagens em paralelo via difusão discreta mascarada em vez de sequencialmente. O objetivo de treinamento passa a ser uma única previsão de token mascarado que generaliza naturalmente a previsão do próximo token.

## O conceito

### Difusão discreta mascarada (MaskGIT)

O truque original do MaskGIT (Chang et al., 2022) é elegante. Comece com uma imagem totalmente mascarada (todo token tem o ID especial `<MASK>`). A cada passo, preveja todos os tokens mascarados em paralelo, mantenha as previsões top-K mais confiantes e remascare o restante. Após ~8–16 iterações, todos os tokens estão preenchidos. O cronograma de quantos tokens desmascarar por passo é ajustado — cronogramas de cosseno funcionam bem.

O treinamento é simples: sorteie uma razão de mascaramento uniformemente em [0, 1], aplique-a aos tokens VQ da imagem e treine o transformer para recuperar os tokens mascarados. Exatamente o que o BERT fez para texto, escalado para geração de imagens.

### Show-o: um transformer, máscara híbrida

O Show-o coloca o MaskGIT dentro de um transformer de modelo de linguagem causal. A máscara de atenção é:

- Tokens de texto: causal (LLM padrão).
- Tokens de imagem: bidirecional completa dentro do bloco de imagem (para que os tokens mascarados possam enxergar todos os outros tokens da imagem durante a previsão).
- Texto-para-imagem: o texto atende às imagens anteriores; a imagem atende ao texto anterior.

O treinamento alterna entre:
1. NTP padrão em sequências de texto.
2. Amostras T2I: texto → imagem com tokens de imagem mascarados, perda de previsão de token mascarado.
3. Amostras VQA: imagem → texto com tokens de texto mascarados (na prática, apenas NTP).

A perda unificada é a entropia cruzada nos tokens `<MASK>`, o que cobre tanto o NTP de texto (apenas o último token está "mascarado") quanto a difusão mascarada de imagem (um subconjunto aleatório está mascarado).

### Amostragem paralela

O Show-o gera uma imagem em ~16 passos em vez de ~1000 (autorregressivo por token) ou ~20 (difusão). A cada passo, prevê todos os tokens mascarados em paralelo; consolida os top-K confiantes; repete.

Compare:
- Chameleon / Emu3 (autorregressivo sobre tokens): N_tokens passagens forward, tipicamente 1024–4096 por imagem.
- Transfusion (difusão contínua): ~20 passos, cada um uma passagem completa pelo transformer.
- Show-o (difusão discreta mascarada): ~16 passos, cada um uma passagem completa pelo transformer.

O Show-o é mais rápido que o Chameleon em modelos de escala semelhante e empata aproximadamente na contagem de passos com o Transfusion, com menor custo por passo (logits de vocabulário discreto vs perda MSE contínua).

### Tarefas em um único checkpoint

O Show-o suporta quatro tarefas na inferência, selecionadas pelo formato do prompt:

- Geração de texto: saída de texto autorregressiva padrão.
- VQA: imagem na entrada, texto na saída.
- T2I: texto na entrada, imagem na saída via difusão discreta mascarada.
- Inpainting: imagem com alguns tokens mascarados, preencher o restante.

A capacidade de inpainting vem de graça com o treinamento por previsão mascarada. Mascarar uma região da grade de tokens VQ, fornecer o restante mais um prompt de texto e prever os tokens mascarados.

### Cronograma de mascaramento

O cronograma de quantos tokens desmascarar por passo molda a qualidade. O Show-o recomenda o cronograma de cosseno:

```math
\text{mask\_ratio}(t) = \cos\left(\frac{\pi t}{2T}\right) \qquad t = 0, \ldots, T
```

No passo 0, todos os tokens estão mascarados (razão 1.0). No passo $T$, nenhum está mascarado. O cosseno concentra massa nas razões intermediárias, onde a previsão é mais informativa. Cronogramas lineares também funcionam, mas estabilizam mais cedo.

### Show-o2

O Show-o2 (sucessor de 2025, arXiv 2506.15564) escala o Show-o: base de LLM maior, tokenizer melhor, cronograma de máscara aprimorado. Mesmo padrão arquitetural.

### Onde o Show-o se posiciona

Na taxonomia de 2026:

- Tokens discretos + NTP: Chameleon, Emu3. Simples, mas inferência lenta.
- Tokens discretos + difusão mascarada: Show-o, MaskGIT, LlamaGen, Muse. Amostragem paralela, ainda com perdas pelo tokenizer.
- Contínuo + difusão: Transfusion, MMDiT, DiT. Maior qualidade, treinamento mais complexo.
- Contínuo + flow matching em um VLM: JanusFlow, InternVL-U. Mais recente.

Escolha pela tarefa: Show-o quando quiser T2I + inpainting + VQA em um único modelo aberto com velocidade razoável; Transfusion quando a qualidade for primordial e você puder arcar com a infraestrutura de duas perdas.

```figure
masked-diffusion-unmask
```

## Use na prática

`code/main.py` simula a amostragem do Show-o:

- Uma grade simples de 16 tokens VQ.
- Um "transformer" simulado que prevê logits com base em um prompt e nos tokens atualmente desmascarados.
- Amostragem mascarada paralela ao longo de 8 passos com cronograma de cosseno.
- Imprime os estados intermediários (evolução do padrão de máscara) e os tokens finais.

Execute e observe a máscara se dissolver passo a passo.

## Entregue

Esta lição produz `outputs/skill-unified-gen-model-picker.md`. Dado um produto que precisa tanto de compreensão (VQA, legendagem) quanto de geração (T2I, inpainting) com restrição de pesos abertos, ele escolhe entre a família Show-o, a família Transfusion/MMDiT e a família Emu3 / Chameleon com trade-offs concretos.

## Exercícios

1. A difusão discreta mascarada amostra em ~16 passos. Por que não 1? O que quebra se você desmascarar tudo no passo 0?

2. O inpainting vem de graça com a difusão mascarada. Proponha um caso de uso de produto (real ou hipotético) em que o inpainting do Show-o supere um modelo especialista.

3. Cronograma de cosseno vs cronograma linear: trace o número de tokens desmascarados por passo para T=8. Qual é mais equilibrado?

4. Uma imagem 512x512 do Show-o tem 1024 tokens. Com vocabulário $K=16384$, o modelo emite $1024 \cdot \log_2(16384) = 14{,}336$ bits (~1,75 KiB) de dados. O Stable Diffusion produz 512*512*24 bits = 6.291.456 bits (~768 KiB) de pixels brutos. Qual é a taxa de compressão e o que essa economia compra em qualidade?

5. Leia o LlamaGen (arXiv:2406.06525). Como o modelo autorregressivo de imagem condicional por classe do LlamaGen difere da abordagem mascarada do Show-o?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Difusão discreta mascarada | "Estilo MaskGIT" | Treinamento para prever tokens mascarados; na inferência, desmascara iterativamente as previsões mais confiantes |
| Cronograma de cosseno | "Cronograma de desmascaramento" | Decaimento da razão de máscara ao longo dos passos de inferência; concentra o ganho de confiança na faixa intermediária |
| Decodificação paralela | "Todos os tokens de uma vez" | Cada passo prevê a sequência completa de tokens mascarados em uma passagem forward e depois consolida os top-K |
| Atenção híbrida | "Causal + bidirecional" | Máscara causal sobre tokens de texto e bidirecional dentro de blocos de imagem |
| Inpainting | "Geração por preenchimento" | Condicionar em uma imagem com alguns tokens mascarados e prever os faltantes; gratuito a partir do objetivo de treinamento |
| Taxa de consolidação | "Top-K por passo" | Quantos tokens são declarados "prontos" por iteração; controla o trade-off entre inferência e qualidade |

## Leitura complementar

- [Xie et al. — Show-o (arXiv:2408.12528)](https://arxiv.org/abs/2408.12528)
- [Show-o2 (arXiv:2506.15564)](https://arxiv.org/abs/2506.15564)
- [Chang et al. — MaskGIT (arXiv:2202.04200)](https://arxiv.org/abs/2202.04200)
- [Sun et al. — LlamaGen (arXiv:2406.06525)](https://arxiv.org/abs/2406.06525)
- [Chang et al. — Muse (arXiv:2301.00704)](https://arxiv.org/abs/2301.00704)
