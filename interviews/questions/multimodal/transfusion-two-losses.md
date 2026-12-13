---
id: transfusion-two-losses
title: Duas losses, um transformer, um passo de gradiente
card: multimodal
kind: concept
level: 4
roles: [applied-ai-engineer]
rounds: [ml-depth]
tags: [transfusion, two-loss, flow-matching, attention-mask]
minutes: 15
lessons: [phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion, phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified, phases/12-multimodal-ai/11-chameleon-early-fusion-tokens]
manuals: []
practice: []
cheatsheet: [unified-multimodal, image-generation-compared]
related: [multimodal/vq-tokenizer-ceiling, multimodal/show-o-parallel-decoding]
updated: 2026-11-03
---

Explique como um único transformer pode treinar o objetivo de texto de predição do próximo token junto com uma loss de remoção de ruído em imagens em um único passo de gradiente. Cubra a representação de entrada, a máscara de atenção, como a loss é roteada por posição e o desafio de balanceamento que decorre disso. Depois diga o que uma arquitetura irmã mudou.

## Short answer

Texto entra como tokens discretos pela tabela de embeddings; imagens entram como patches contínuos de 16 por 16 pixels por uma projeção linear, delimitados por tags de início e fim de imagem. Uma única passada forward percorre a sequência mista, e a loss é escolhida por posição: entropia cruzada na cabeça do vocabulário para posições de texto, e uma regressão de flow-matching para patches de imagem, que prevê a velocidade de um patch com ruído em direção ao limpo em um tempo amostrado. A máscara é triangular em blocos, causal sobre texto e bidirecional entre os patches de uma imagem, com texto atendendo a imagens que fecharam antes dele e patches atendendo ao texto anterior. Ambas as losses retropropagam pelos mesmos pesos, então suas magnitudes relativas precisam ser equilibradas à mão; a arquitetura irmã mantém a atenção conjunta, mas dá a texto e imagem seus próprios pesos em cada bloco.

## Full answer

### A entrada

Dois tipos de posições em uma sequência. Uma posição de texto guarda um id de token e passa pela tabela de embeddings. Uma posição de imagem guarda um vetor de patch em valor real, projetado para o tamanho oculto por uma camada linear, do jeito que um vision transformer embute sua entrada. Tags marcam onde uma imagem começa e termina.

### A máscara

```text
M[i, j] = 1 se
  i e j são texto e j <= i                        texto causal
  ou i e j são patches da mesma imagem            bidirecional dentro de uma imagem
  ou i é texto, j é um patch e essa imagem fechou antes de i
  ou i é um patch, j é texto e j precede o início da imagem
```

Teacher forcing no texto exige a parte causal. Uma imagem é um instantâneo único, então seus patches podem todos enxergar uns aos outros.

### A loss por posição

- Texto: a entropia cruzada da cabeça do vocabulário contra o próximo token.
- Imagem: amostre um tempo t, interpole entre o patch limpo e o ruído com peso t, alimente o patch ruidoso e regrida a velocidade, o ruído menos o patch limpo, com erro quadrático médio.

Ambos os termos se somam em uma loss e uma passada backward; o corpo compartilhado recebe ambos os gradientes.

### Geração

Texto decodifica token a token. Quando o modelo emite a tag de início de imagem, a geração alterna para um loop de denoising sobre os patches de imagem, condicionado ao texto até ali, por algumas dezenas de passos, e depois volta para texto.

### O problema de equilíbrio

As duas losses vivem em escalas diferentes. O exercício da lição propõe uma mistura de 70 por cento de posições de texto e 30 por cento de imagem onde a loss de imagem é cerca de dez vezes maior em magnitude que a loss de texto; sem pesos, uma cabeça domina o gradiente compartilhado. Os pesos, e qualquer descasamento de agendamentos entre os dois objetivos, são uma busca própria, que é o preço de evitar um quantizador. A recompensa é qualidade de imagem acima de um modelo discreto do mesmo tamanho, em 3 a 5 pontos na métrica padrão de imagem no artigo.

### A arquitetura irmã

O transformer de difusão multimodal por trás de um conhecido gerador de imagens mantém a atenção conjunta entre modalidades, mas dá a texto e imagem seus próprios pesos de query, key, value e MLP em cada bloco, treina com rectified flow e é entregue em variantes de 2B e 8B parâmetros. Pesos separados removem parte da pressão de equilíbrio ao custo de mais parâmetros.

### Onde ele se posiciona

Designs de códigos discretos trocam esse encanamento por uma loss e um teto de tokenizador; o design discreto mascarado mantém uma loss e decodificação paralela. Este design é a escolha quando fidelidade é prioridade máxima e a receita de duas losses é aceitável.

## Follow-ups

- **Level 3:** Por que patches de imagem podem atender bidirecionalmente quando texto não pode? Expected: texto é gerado da esquerda para a direita sob teacher forcing, então um token não pode enxergar seu alvo; uma imagem é produzida como um instantâneo único, e seus patches não têm ordem.
- **Level 4:** Como você definiria os pesos das losses? Expected: meça a magnitude e a norma do gradiente de cada loss em um lote reservado, escale-as para contribuições comparáveis e ajuste a partir daí contra uma eval de texto e uma eval de imagem juntas, porque uma pode melhorar enquanto a outra regride.
- **Level 4:** O que faz o tempo amostrado t na loss de treino? Expected: ele escolhe quanto ruído o patch carrega, para que o modelo aprenda todo o caminho do ruído ao limpo; na geração cada passo avança ao longo desse caminho.
- **Level 4:** O que o conjunto de pesos por modalidade da arquitetura irmã custa e compra? Expected: mais parâmetros por bloco; ele compra capacidade separada para duas estatísticas de entrada muito diferentes e alivia o equilíbrio, enquanto a atenção conjunta ainda permite que as modalidades se condicionem mutuamente.

## Wrong answers

- "Um transformer só pode ter uma loss." A loss é função das saídas por posição; rotear uma loss diferente para posições diferentes é um único objetivo somado com uma passada backward.
- "Use máscara causal em tudo por simplicidade." Atenção causal dentro de uma imagem esconde parte de cada imagem de seus próprios patches e prejudica a geração; a máscara precisa ser bidirecional dentro de um bloco de imagem.
- "As duas losses se equilibram sozinhas porque compartilham os pesos." Pesos compartilhados são o problema: a loss maior domina o gradiente compartilhado até que você as pondere.

## Taught in

A [lição de Transfusion](../../../phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion/) constrói o treinador de duas losses e a máscara e nomeia seu design irmão, e a [lição de Show-o](../../../phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified/) o posiciona contra os designs discretos.
