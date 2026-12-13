# MIO e Modelos Multimodais Any-to-Any em Streaming

> O GPT-4o entrega um produto que a maioria dos modelos abertos não consegue replicar: um agente que ouve voz, vê vídeo e responde falando em tempo real. A resposta do ecossistema aberto no final de 2024 foi o MIO (Wang et al., setembro de 2024). O MIO tokeniza texto, imagem, fala e música, treina um único transformer causal sobre as sequências intercaladas e gera qualquer modalidade a partir de qualquer modalidade. O AnyGPT (Zhan et al., fevereiro de 2024) foi a prova de conceito; o MIO é o escalonamento; o Unified-IO 2 (Allen AI, dezembro de 2023) é o primo com visão + aterramento em ações. Esta lição percorre o padrão any-to-any — quatro tokenizers, um transformer, decodificação amigável a streaming.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, alocador de tokens para quatro modalidades + loop de decodificação em streaming)
**Pré-requisitos:** Phase 12 · 11 (Chameleon), Phase 6 (Speech and Audio)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Projetar um vocabulário compartilhado que hospede tokens de texto, imagem, fala e música sem colisões.
- Comparar o SEED-Tokenizer (imagens) e o residual-VQ do SpeechTokenizer (fala) nos trade-offs de compressão + reconstrução.
- Explicar o currículo de quatro estágios que constrói a geração any-to-any.
- Nomear as três receitas abertas de any-to-any e seus principais trade-offs: MIO, AnyGPT, Unified-IO 2.

## O problema

Um modelo multimodal unificado é fácil de prometer e difícil de construir em escala. A maioria dos sistemas "any-to-any" até 2024 era baseada em pipelines: modelo de visão → representação em texto → modelo de fala → áudio. Cada salto perde informação, adiciona latência e complica o treinamento. O vídeo de demonstração do GPT-4o mostrou uma alternativa em modelo único com resposta abaixo de um segundo; os sistemas abertos ficaram meses atrás.

Os desafios de engenharia:

- Devem existir tokenizers para cada modalidade, comprimindo com perdas suficientemente baixas para reconstrução e produzindo tokens em taxas que o transformer consiga consumir.
- Um único vocabulário precisa alocar espaço para texto (32k+), imagem (8k+), fala (4k+), música (8k+). No mínimo cinquenta mil entradas.
- Os dados de treinamento devem cobrir todo par entrada-saída (texto→imagem, imagem→fala, fala→imagem, etc.) ou o modelo precisa compor.
- A inferência deve transmitir tokens de saída em streaming rápido o suficiente para latência conversacional (<500ms de tempo até o primeiro byte de áudio).

## O conceito

### Quatro tokenizers para quatro modalidades

A pilha de tokenizers do MIO:

- Texto: BPE padrão, vocabulário ~32000.
- Imagem: SEED-Tokenizer (2023), um tokenizer discreto de imagem com codebook de 8192 entradas que emite 32 tokens por imagem.
- Fala: SpeechTokenizer residual-VQ (2023), que codifica uma forma de onda de 16kHz em 8 codebooks hierárquicos; o primeiro nível é conteúdo grosso e os níveis posteriores adicionam prosódia e identidade do falante. O MIO mantém o nível de conteúdo mais os três primeiros níveis de timbre, 1024 códigos cada, totalizando 4096 IDs de fala.
- Música: residual-VQ semelhante (família MusicGen / Encodec da Meta), 4–8 codebooks. O próprio MIO não traz um tokenizer de música (sua quarta modalidade é vídeo, como quadros pelo tokenizer de imagem); o exemplo desta lição adiciona música para mostrar como uma nova modalidade reivindica uma faixa de IDs.

Cada modalidade produz tokens inteiros. Os tokens recebem faixas disjuntas de IDs no vocabulário compartilhado:

```
text:   0..31999
image:  32000..40191  (8192 image tokens)
speech: 40192..44287  (4 codebooks x 1024 speech tokens)
music:  44288..52479  (8192 music tokens, the toy's extension)
sep:    52480..52485  (<image>, <speech>, <music>, </...>)
```

Total: ~52k de vocabulário. O embedding de entrada e a projeção de saída abrangem tudo isso.

### Decodificação em streaming

A geração de fala usa residual-VQ. O transformer prevê os tokens base (camada 0) de fala; um quantizador residual decodificado em paralelo prevê as camadas subsequentes. Cada token da camada 0 corresponde a cerca de 50ms de áudio a 16kHz.

O padrão de streaming:

1. O usuário fala no microfone; o tokenizer de áudio em tempo real emite tokens de fala a cada 50ms.
2. O MIO consome os tokens conforme chegam (prefill do prompt + forward incremental).
3. Os tokens de saída saem em streaming à medida que são gerados; um decoder de fala paralelo converte-os em amostras de áudio com ~50–150ms de latência.
4. Tempo até o primeiro byte de áudio: o artigo do MIO não reporta um número de latência. O orçamento abaixo coloca esse design em torno de 300ms na melhor hipótese, contra ~250ms do GPT-4o.

Mini-Omni (arXiv:2408.16725), GLM-4-Voice (arXiv:2412.02612) e Moshi (arXiv:2410.00037) são designs complementares de speech-LLM em streaming. O Moshi em particular alcança 160ms de ida e volta em uma única GPU.

### Currículo em quatro estágios

O currículo de treinamento do MIO:

1. Estágio 1 — alinhamento. Corpora em larga escala de pares de modalidades: texto-imagem, texto-fala, texto-música. Cada par usa seu próprio segmento de vocabulário de tokens. Treina o vocabulário compartilhado.
2. Estágio 2 — intercalado. Documentos multimodais intercalados (blogs com imagens + vídeo, podcasts com transcrições, etc.). Treina o contexto entre modalidades.
3. Estágio 3 — aprimorado em fala. Dados extras de áudio para elevar a qualidade da fala sem perder capacidade de texto.
4. Estágio 4 — SFT. Ajuste por instrução entre modalidades: VQA, legendagem, narração, diálogo fala-para-fala.

Pular um estágio degrada capacidades específicas: pule o estágio 2 e o modelo perde contexto entre modalidades; pule o estágio 3 e a fala fica ruim.

### Cadeia de pensamento visual

O MIO introduz a cadeia de pensamento visual (chain-of-visual-thought): o modelo emite tokens intermediários de imagem como um passo de raciocínio. Para "o gato está subindo em uma árvore?" o modelo:

1. Emite tokens `<image>` renderizando a cena (a partir da imagem de entrada ou de um esboço).
2. Emite texto analisando o esboço.
3. Emite a resposta final.

A imagem intermediária renderizada serve como rascunho. Os benchmarks melhoram em tarefas de raciocínio espacial. A ideia espelha o chain-of-thought para raciocínio textual.

### Concorrentes em any-to-any

- AnyGPT (arXiv:2402.12226): 4 modalidades (texto, imagem, fala, música), design semelhante.
- Unified-IO 2 (arXiv:2312.17172): adiciona saídas de ação visual, profundidade, normais. Maior diversidade de tarefas, escala menor.
- NExT-GPT (arXiv:2309.05519): LLM + decoders de difusão específicos por modalidade. Não é uma abordagem de modelo único.
- CoDi (arXiv:2305.11846): difusão composicional; any-to-any via latente compartilhado.

O MIO é o que mais se aproxima de any-to-any puramente em tokens. O AnyGPT é seu ancestral conceitual.

### Orçamento de latência

Para um produto conversacional, a latência de cada componente importa:

- Microfone para tokens de áudio: ~50ms.
- Prefill (tokens de áudio + histórico): ~100ms em um modelo de 8B.
- Primeiro token de saída: ~50ms.
- Residual-VQ paralelo + decoder de fala: ~100–150ms.

Tempo total até o primeiro byte de áudio: ~300ms no mínimo. O GPT-4o afirma ~250ms. O Moshi afirma 160ms. Nem o MIO nem o AnyGPT publicam um número medido, portanto trate esse orçamento como uma estimativa, não como um benchmark.

### Por que any-to-any continua difícil

Mesmo em 2026, modelos abertos any-to-any ficam atrás dos fechados em dois eixos:

- Qualidade da fala. O tokenizer residual-VQ tem perdas; a fala conversacional soa robótica em comparação a vozes da classe ElevenLabs.
- Raciocínio entre modalidades. Pedir ao modelo "cante sobre o que você vê" ainda falha com mais frequência do que tarefas puras de visão.

Esses são problemas de pesquisa em aberto. O Qwen3-Omni (Lição 12.20) é a tentativa aberta mais avançada em 2025.

```figure
any-to-any-stream
```

## Use na prática

`code/main.py`:

- Define a alocação de vocabulário para quatro modalidades e a imprime.
- Roteia uma lista de entradas multimodais (texto, imagem, clipe de áudio, música) pelo roteador de tokenizer.
- Simula a decodificação em streaming para uma resposta texto-para-fala com contagem de latência.
- Calcula o tempo esperado até o primeiro byte de áudio dadas as latências de encoder, prefill e decoder.

## Entregue

Esta lição produz `outputs/skill-any-to-any-pipeline-auditor.md`. Dada uma especificação de produto conversacional (modalidades de entrada, modalidades de saída, meta de latência), ele audita as escolhas de design da família MIO e calcula o orçamento de latência.

## Exercícios

1. Seu produto aceita entrada de fala e retorna saída de fala. Qual é a meta de orçamento de latência ponta a ponta? Liste os componentes que consomem tempo.

2. O residual-VQ do SpeechTokenizer usa 8 codebooks. Explique por que a decodificação paralela dos níveis residuais é necessária (vs sequencial) e qual economia de latência ela traz.

3. Seu vocabulário tem 32k texto + 8k imagem + 4k fala. Adicione 8k música e ~10 separadores. Qual é o custo de parâmetros da matriz de embedding com dimensão oculta 4096?

4. A cadeia de pensamento visual emite uma imagem intermediária. Que tipos de perguntas se beneficiam? Que tipos são prejudicados pelos tokens extras?

5. Leia o Moshi (arXiv:2410.00037). Descreva sua técnica de "monólogo interno" e compare-a com a cadeia de pensamento visual do MIO.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Any-to-any | "Entrada/saída multimodal" | Um único modelo que aceita e emite texto, imagem, fala e música em qualquer direção |
| Residual-VQ | "Pilha de tokenizer de fala" | Tokenização multi-codebook em que cada camada adiciona informação; a camada base é conteúdo e as posteriores são prosódia |
| SEED-Tokenizer | "Códigos de imagem" | Tokenizer discreto de imagem com codebook de 8192 entradas e 32 tokens por imagem, usado pelo MIO |
| Cadeia de pensamento visual | "Rascunho visual" | O modelo gera uma imagem intermediária como passo de raciocínio antes da resposta final |
| Time-to-first-audio-byte | "TTFAB" | Latência da voz do usuário até a primeira saída de áudio; <500ms para sensação conversacional |
| Currículo de quatro estágios | "Receita de treinamento" | Alinhamento -> intercalado -> aprimorado em fala -> SFT, nessa ordem |

## Leitura complementar

- [Wang et al. — MIO (arXiv:2409.17692)](https://arxiv.org/abs/2409.17692)
- [Zhan et al. — AnyGPT (arXiv:2402.12226)](https://arxiv.org/abs/2402.12226)
- [Lu et al. — Unified-IO 2 (arXiv:2312.17172)](https://arxiv.org/abs/2312.17172)
- [Wu et al. — NExT-GPT (arXiv:2309.05519)](https://arxiv.org/abs/2309.05519)
- [Tang et al. — CoDi (arXiv:2305.11846)](https://arxiv.org/abs/2305.11846)
