# Compreensão de Vídeos Longos em Contexto de Milhões de Tokens

> Um vídeo 4K de 1 hora a 24 FPS, dividido em patches e convertido em embeddings, produz cerca de 60 milhões de tokens. Um episódio de podcast de 2 horas transcrito tem 30.000 tokens. Um longa-metragem completo em Blu-ray, mesmo comprimido com pooling agressivo, tem centenas de milhares de tokens. O Gemini 1.5 do Google (março de 2024) abriu essa era com um contexto de 10 milhões de tokens, fazendo recuperação confiável de agulha no palheiro em vídeos de uma hora. O LWM (Liu et al., fevereiro de 2024) mostrou o caminho de escalonamento da ring attention. O LongVILA e o Video-XL escalaram ainda mais a ingestão. O VideoAgent trocou o contexto bruto por recuperação agêntica. Cada abordagem traz um trade-off diferente entre computação, recall e complexidade de engenharia. Esta lição coloca todas lado a lado.

**Tipo:** Construir
**Linguagens:** Python (stdlib, simulador needle-in-haystack + roteador de recuperação agêntica), TypeScript
**Pré-requisitos:** Phase 12 · 17 (tokens temporais de vídeo)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Calcular a contagem total de tokens visuais para vídeos longos variando FPS e pooling.
- Explicar os quatro caminhos de escalonamento: contexto bruto (Gemini 1.5), ring attention (LWM), compressão de tokens (LongVILA / Video-XL) e recuperação agêntica (VideoAgent).
- Comparar VLMs de vídeo com contexto bruto vs VLMs de vídeo com recuperação agêntica (VideoAgent) em acurácia e latência.
- Projetar um teste needle-in-a-haystack para um vídeo de 30 minutos e medir o recall em um minuto específico.

## O problema

Um único quadro com patches do tamanho do Qwen2.5-VL na resolução nativa 384 tem ~729 tokens. Com pooling 3x3, são 81 tokens por quadro. Um clipe de 30 minutos a 1 FPS = 1800 quadros = 145.800 tokens. Viável para VLMs abertos de 2025, mas apertado. A 2 FPS, são 291.600 tokens — apenas os maiores contextos comportam.

Um filme de 2 horas a 1 FPS tem 583k tokens. Além da maioria dos modelos abertos de 2026; exige Gemini 2.5 Pro ou pooling mais agressivo.

Quatro caminhos de escalonamento surgiram.

## O conceito

### Caminho 1: Contexto bruto (Gemini 1.5, Claude Opus)

Jogue hardware no problema. Escale o contexto para milhões de tokens e processe tudo em uma única passagem forward.

O Gemini 1.5 Pro foi lançado com 1M de tokens; o Gemini 1.5 Ultra chegou a 10M; o Gemini 2.5 Pro em 2026 processa horas de vídeo com confiabilidade. O artigo (arXiv:2403.05530) documenta recall de 99,7% em needle-in-a-haystack até ~9,5M de tokens.

Engenharia: uma implementação customizada de atenção com hierarquia de memória (local + global + esparsa) somada a roteamento de especialistas MoE para eficiência em contexto longo. Não publicada em todos os detalhes. Não é open-source.

### Caminho 2: Ring attention (LWM, LongVILA)

A ring attention distribui sequências longas entre dispositivos em um "anel" onde cada dispositivo guarda um bloco (chunk). A atenção ao longo de toda a sequência ocorre com cada dispositivo enviando seu bloco para o próximo em um padrão de anel, computando atenção parcial e agregando.

O LWM (Liu et al., 2024) treinou um modelo de contexto de 1M de tokens dessa forma. A memória por dispositivo escala com o bloco que cada dispositivo armazena, então adicionar dispositivos estende o contexto de forma aproximadamente linear. A computação total de atenção continua quadrática no contexto; o anel divide esse trabalho entre dispositivos e sobrepõe a passagem de chaves/valores com a computação.

O LongVILA (arXiv:2408.10188) adaptou o padrão para VLMs. Vídeos de 1400 quadros a 192 tokens por quadro = 268k de contexto, treinados com ring attention em paralelismo de 8 vias.

### Caminho 3: Compressão de tokens (Video-XL, LongVA)

Mais barato que contexto bruto: comprima agressivamente antes que o LLM veja a sequência.

O Video-XL (arXiv:2409.14485) usa um token visual de resumo: cada clipe de N quadros produz um único token de "resumo" que atende sobre os N quadros. Na inferência, o LLM vê um token de resumo por clipe, encolhendo drasticamente o contexto.

O LongVA estende o contexto do LLM de 200k para 2M com uma técnica de "transferência de contexto longo". Treina em texto de contexto longo e transfere para vídeo de contexto longo via representação compartilhada.

A compressão de tokens troca recall em timestamps específicos por escalabilidade. O modelo sabe em linhas gerais o que aconteceu, mas às vezes perde quadros exatos.

### Caminho 4: Recuperação agêntica (VideoAgent)

Não forneça o vídeo inteiro ao LLM. Em vez disso, trate o vídeo como um banco de dados e use um LLM para consultá-lo.

VideoAgent (arXiv:2403.10517):

1. O LLM lê a pergunta.
2. O LLM pede a uma ferramenta de recuperação clipes relevantes ("mostre segmentos com um gato").
3. A ferramenta retorna os timestamps dos clipes correspondentes.
4. O LLM lê esses clipes via um VLM.
5. O LLM compõe a resposta ou faz consultas de acompanhamento.

Esse é o padrão LLM-como-agente aplicado a vídeos longos. Inferência mais barata (apenas clipes relevantes são codificados), engenharia mais difícil (a qualidade da recuperação vira o gargalo).

### Benchmarks needle-in-a-haystack

O teste padrão de contexto longo: insira um marcador visual ou textual único em um ponto aleatório do vídeo e depois faça uma consulta que exija recordá-lo.

Métrica: Recall@k ao longo da duração do vídeo e da posição do marcador.

O Gemini 2.5 Pro atinge >99% de recall em vídeos de até 90 minutos. Modelos abertos de 72B (Qwen2.5-VL-72B, InternVL3-78B) atingem ~85–90% em 30 minutos e degradam após 60 minutos.

O VideoAgent pode empatar ou superar modelos de contexto bruto em 2+ horas porque a recuperação acerta a agulha se a ferramenta for boa.

### Qual caminho escolher

Para um clipe de 15 minutos com acurácia de fronteira: um modelo aberto de 72B + contexto nativo geralmente funciona. Escolha Qwen2.5-VL-72B.

Para conteúdo de 30 minutos a 1 hora: LongVILA ou Video-XL no ecossistema aberto; Gemini 2.5 Pro no fechado. A barra de qualidade importa — fronteira vai para fechado.

Para conteúdo de 2+ horas: VideoAgent ou padrões semelhantes de recuperação. Alternativamente, resuma em blocos menores e forneça resumos hierárquicos.

### Padrão de produção de 2026

Na prática, pipelines de vídeo longo em produção são híbridos:

1. Rode amostragem dynamic-FPS + pooling agressivo no vídeo inteiro (obtenha uma representação global de 100k tokens).
2. Passe para um VLM de 72B para um resumo global.
3. Se o usuário fizer perguntas detalhadas, execute recuperação agêntica usando o resumo como índice.

Isso combina contexto bruto para compreensão global e recuperação para detalhe local.

```figure
mm-video-token-budget
```

## Use na prática

`code/main.py`:

- Calcula orçamentos de tokens para vídeos de 1 minuto a 3 horas variando FPS + pooling.
- Simula uma execução needle-in-a-haystack: injeta um marcador em um timestamp aleatório, faz uma pergunta e pontua o recall.
- Inclui um simulador de roteador de recuperação agêntica que escolhe clipes específicos para enviar a um VLM a jusante.

Execute a tabela de orçamentos e sinta a diferença de escala.

## Entregue

Esta lição produz `outputs/skill-long-video-strategy-planner.md`. Dada uma duração de vídeo e complexidade de consulta, ele escolhe entre contexto bruto, compressão e recuperação agêntica, e calcula as expectativas de latência + qualidade.

## Exercícios

1. Uma palestra de 45 minutos a 1 FPS, 81 tokens por quadro. Total de tokens? Cabe no contexto de quais modelos?

2. Projete um teste needle-in-a-haystack: em que minuto você injeta o marcador e qual é o formato exato da consulta?

3. Compare o Qwen2.5-VL-72B com contexto bruto (80k de contexto) ao VideoAgent (Claude 3.5 + recuperação) em um vídeo de 1 hora. Qual vence em recall? Qual vence em latência?

4. A memória por dispositivo da ring attention escala com o comprimento da sequência dividido pela contagem de dispositivos, enquanto a computação total de atenção continua quadrática. Explique por quê e o que falha se você remover a fase de rotação do anel.

5. Leia a Seção 5 do Gemini 1.5 sobre needle-in-a-haystack. O que o artigo descobriu sobre o recall na fronteira de 1M vs 10M de tokens?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Contexto bruto | "Só mais tokens" | Escalar o contexto do LLM para milhões de tokens; processar tudo em uma passagem |
| Ring attention | "Paralelo estilo LWM" | Padrão distribuído de atenção onde cada dispositivo guarda um bloco e rotaciona |
| Compressão de tokens | "Tokens de resumo" | Reduzir tokens por clipe via compressor aprendido antes do LLM |
| Needle-in-haystack | "Teste NIH" | Inserir um marcador único em um ponto aleatório e pedir ao modelo para recordá-lo no teste |
| Recuperação agêntica | "LLM como planejador de consultas" | O LLM pede clipes relevantes a uma ferramenta de recuperação, lê via VLM e compõe a resposta |
| VideoAgent | "Padrão de recuperação para vídeo" | Design canônico de recuperação agêntica: pergunta -> ferramenta -> clipe -> resposta |

## Leitura complementar

- [Gemini Team — Gemini 1.5 (arXiv:2403.05530)](https://arxiv.org/abs/2403.05530)
- [Liu et al. — LWM / RingAttention (arXiv:2402.08268)](https://arxiv.org/abs/2402.08268)
- [Xue et al. — LongVILA (arXiv:2408.10188)](https://arxiv.org/abs/2408.10188)
- [Shu et al. — Video-XL (arXiv:2409.14485)](https://arxiv.org/abs/2409.14485)
- [Wang et al. — VideoAgent (arXiv:2403.10517)](https://arxiv.org/abs/2403.10517)
