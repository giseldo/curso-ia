# Receitas de VLMs de Pesos Abertos: O Que Realmente Importa

> A literatura de VLMs de pesos abertos de 2024–2026 é uma floresta de tabelas de ablação. O MM1 da Apple testou 13 combinações de codificador de imagem, conector e mistura de dados. O Molmo da Allen AI provou que legendas humanas detalhadas superam a destilação do GPT-4V. O Cambrian-1 executou mais de 20 comparações de codificadores. O Idefics2 formalizou o espaço de design em cinco eixos. O Prismatic VLMs comparou 27 receitas de treinamento em um benchmark controlado. De todo esse ruído, um pequeno conjunto de resultados se mantém entre artigos: o codificador de imagem importa mais do que a arquitetura do conector, a mistura de dados importa mais do que ambos, e legendas humanas detalhadas superam dados sintéticos destilados. Esta lição lê essas tabelas para que você não precise lê-las.

**Tipo:** Aprender + laboratório
**Linguagens:** Python, TypeScript (stdlib, analisador de tabelas de ablação + seletor de receitas)
**Pré-requisitos:** Fase 12 · 05 (baseline LLaVA)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Nomear o espaço de design em cinco eixos de um VLM: codificador de imagem, conector, LLM, mistura de dados, cronograma de resolução.
- Ler uma tabela de ablação do MM1 / Idefics2 / Cambrian-1 e prever qual controle move um determinado benchmark.
- Escolher uma receita (codificador, conector, dados, resolução) para um novo VLM dado um orçamento de computação e uma mistura de tarefas.
- Explicar por que legendas humanas detalhadas superam a destilação do GPT-4V com a mesma contagem de tokens.

## O problema

Existem centenas de VLMs de pesos abertos. A maior parte da lacuna entre "bom" e "estado da arte" não é arquitetura. É dados, cronograma de resolução e escolha de codificador. Saber qual botão girar primeiro quando seu modelo tem desempenho abaixo do esperado economiza um erro de 5 milhões de horas de GPU.

A onda de 2023 (LLaVA-1.5, InstructBLIP, MiniGPT-4) rodava em pré-treinamento de pares de legendas + LLaVA-Instruct-150k. Bom baseline. Bateu o teto por volta de 35% no MMMU.

A onda de 2024 (MM1, Idefics2, Molmo, Cambrian-1, Prismatic VLMs) executou ablações exaustivas. Os resultados foram surpreendentes e práticos.

## O conceito

### O espaço de design em cinco eixos

O Idefics2 (Laurençon et al., 2024) nomeou os eixos:

1. Codificador de imagem. CLIP ViT-L/14, SigLIP SO400m/14, DINOv2 ViT-g/14, InternViT-6B. Codificadores diferem em tamanho de patch, resolução e objetivo de pré-treinamento.
2. Conector. MLP (2–4 camadas), Q-Former (32 queries + cross-attn), Perceiver Resampler (64 queries), C-Abstractor (convolucional + pooling bilinear).
3. Modelo de linguagem. Llama-3 8B / 70B, Mistral 7B, Phi-3, Gemma-2, Qwen2.5. O tamanho do LLM é o custo dominante de parâmetros.
4. Dados de treinamento. Pares de legendas (CC3M, LAION), intercalados (OBELICS, MMC4), instrução (LLaVA-Instruct, ShareGPT4V, PixMo, Cauldron).
5. Cronograma de resolução. Fixo 224/336/448, AnyRes, dinâmico nativo. Aumentado gradualmente durante o treinamento ou constante.

Todo VLM de produção faz uma escolha em cada eixo. A maior parte da variância nas pontuações do MMMU é explicada pelos eixos 1, 4 e 5 — não por qual conector você escolheu.

### Eixo 1: codificador > conector

A Seção 3.2 do MM1 mostrou: trocar de CLIP ViT-L/14 para SigLIP SO400m/14 adicionou 3+ pontos no MMMU. Trocar o conector de MLP para Perceiver Resampler adicionou menos de 1 ponto. O Idefics2 replicou: SigLIP > CLIP, Q-Former ≈ MLP ≈ Perceiver na mesma contagem de tokens.

O "Cambrian Vision Encoders Match-Up" do Cambrian-1 (Tong et al., 2024) testou mais de 20 codificadores em um benchmark centrado em visão (CV-Bench). O topo da tabela é uma mistura de DINOv2 e SigLIP; o CLIP fica no meio do pelotão; ImageBind e ViT-MAE ficam mais abaixo. A diferença do CLIP ViT-L para o DINOv2 ViT-g/14 é de ~5–7 pontos no CV-Bench.

O codificador padrão de 2026 para VLMs abertos é o SigLIP 2 SO400m/14 para características semânticas + densas, às vezes concatenado com características do DINOv2 ViT-g/14 (o "Spatial Vision Aggregator" do Cambrian faz isso).

### Eixo 2: o design do conector dá no mesmo

MM1, Idefics2, Prismatic e MM-Interleaved chegaram todos à mesma conclusão: para uma contagem fixa de tokens visuais, a arquitetura do conector mal importa. Uma MLP de 2 camadas sobre patches com mean-pooling performa dentro de 1 ponto de um Q-Former de 32 queries no mesmo orçamento de tokens.

O que realmente importa é a contagem de tokens. Mais tokens visuais = mais computação do LLM = melhor desempenho até um ponto, depois retornos decrescentes. 64 tokens por imagem é pouco demais para OCR. 576–1024 tokens é o ponto ideal para a maioria dos VLMs abertos. 2048+ ajuda apenas para documentos e gráficos.

Q-Former vs MLP é uma questão de custo, não de qualidade: o Q-Former limita os tokens a 32–64 independentemente da resolução da imagem; a MLP emite todos os patch tokens. Para entradas de alta resolução, o Q-Former economiza contexto do LLM; para baixa resolução, a diferença é ruído.

### Eixo 3: o tamanho do LLM define o teto

Dobrar o LLM de 7B para 13B adiciona de forma confiável 2–4 pontos no MMMU em todo artigo de VLM. Em 70B você satura a maioria dos benchmarks. O teto de raciocínio multimodal do VLM é o teto de raciocínio textual do LLM — o codificador visual só consegue alimentá-lo, não raciocinar por ele.

É por isso que Qwen2.5-VL-72B e Claude Opus 4.7 esmagam o MMMU-Pro e o ScreenSpot-Pro: o cérebro de linguagem é enorme. Um VLM de 7B não substitui um VLM de 70B por meio de um design inteligente de conector.

### Eixo 4: dados — legendas humanas detalhadas superam destilação

Molmo + PixMo (Deitke et al., 2024) é o resultado de 2024 que todo mundo deveria ler. A Allen AI colocou anotadores humanos para descrever imagens em sessões densas de 1–3 minutos de fala-para-texto, rendendo 712 mil imagens densamente legendadas. Nenhuma destilação do GPT-4V em lugar nenhum dos dados de treinamento.

O Molmo-72B superou o Llama-3.2-90B-Vision em 11 de 11 benchmarks. A diferença não é arquitetura — é qualidade das legendas. Legendas humanas detalhadas contêm 5–10x mais informação por imagem do que legendas curtas da web e permanecem factualmente ancoradas onde a destilação do GPT-4V alucina.

ShareGPT4V (Chen et al., 2023) e Cauldron (Idefics2) seguiram o mesmo manual com legendas mistas humanas + GPT-4V. A tendência é clara: para a fronteira de 2026, densidade de legenda > quantidade de legendas > conveniência da destilação.

### Eixo 5: resolução e seu cronograma

As ablações do Idefics2: 384 -> 448 adiciona 1–2 pontos. 448 -> 980 com divisão de imagem (AnyRes) adiciona mais 3–5 em benchmarks de OCR. O treinamento em resolução fixa estagna em acurácia média; a rampa de resolução (começar em 224, terminar em 448 ou nativa) treina mais rápido e termina mais alto.

O Cambrian-1 executou um trade-off de resolução vs tokens: com computação fixa, você pode ter mais tokens em resolução menor ou menos tokens em resolução maior. Resolução maior vence para OCR; menos-resolução-mais-tokens vence para compreensão geral de cena.

A receita de produção de 2026: treinar o Estágio 1 em 384 fixo, o Estágio 2 com resolução dinâmica até 1280 para tarefas pesadas em OCR.

### A comparação controlada do Prismatic

Prismatic VLMs (Karamcheti et al., 2024) é o artigo que controlou todos os eixos. Mesmo LLM de 13B, mesmos dados de instrução, mesma avaliação — apenas um eixo varia por vez. Resultados:

- Contagem de tokens visuais por imagem explica ~60% da variância.
- Escolha do codificador explica ~20%.
- Arquitetura do conector explica ~5%.
- Todo o resto (mistura de dados, escalonador, LR) os ~15% restantes.

Essa é uma decomposição aproximada, mas é a resposta mais limpa para "o que devo ablar primeiro" na literatura.

### Um seletor para 2026

Dadas as evidências, a receita padrão de VLM aberto para um novo projeto em 2026:

- Codificador: SigLIP 2 SO400m/14 em resolução nativa com NaFlex, concatenado com DINOv2 ViT-g/14 para características densas se você precisar de segmentação/ancoragem (grounding).
- Conector: MLP de 2 camadas sobre patch tokens. Pule o Q-Former a menos que esteja restrito por tokens.
- LLM: Qwen2.5 / Llama-3.1 / Gemma 2, 7B para custo, 70B para qualidade, escolhido pela latência alvo.
- Dados: PixMo + ShareGPT4V + Cauldron, complementados com dados de instrução específicos da tarefa.
- Resolução: dinâmica (mín 256, máx 1280 pixels no lado maior).
- Cronograma: Estágio 1 alinhamento (apenas projetor), Estágio 2 ajuste fino completo, Estágio 3 ajuste fino específico da tarefa.

Cada um desses padrões remete a uma ablação medida nos artigos citados ao final desta lição.

```figure
l5-vlm-recipe-knobs
```

## Use na prática

`code/main.py` é um analisador de tabelas de ablação e seletor de receitas. Ele codifica as tabelas de ablação do MM1 e do Idefics2 (condensadas) e permite consultar:

- "Dado o orçamento X e a tarefa Y, qual receita vence?"
- "Se eu trocar CLIP por SigLIP em um Llama 7B, qual é o delta esperado no MMMU?"
- "Qual eixo devo ablar primeiro para ter 80% de confiança na resposta?"

A saída é uma lista ranqueada de receitas com deltas esperados nos benchmarks e uma recomendação de "ablar primeiro".

## Entregue

Esta lição produz `outputs/skill-vlm-recipe-picker.md`. Dada uma mistura de tarefas-alvo, um orçamento de computação e um alvo de latência, ela emite uma receita completa (codificador, conector, LLM, mistura de dados, cronograma de resolução) com citações à ablação que justifica cada escolha. Evita que engenheiros reinventem a tabela de ablação do Idefics2 toda vez que um novo projeto de VLM começa.

## Exercícios

1. Leia a Seção 3.2 do MM1. Para um LLM fixo de 2B com orçamento de 50M de imagens, qual codificador vence? A resposta inverteria em um LLM de 13B? Por quê?

2. O Cambrian-1 descobre que concatenar DINOv2 + SigLIP supera qualquer um isoladamente em benchmarks centrados em visão, mas não adiciona sinal no MMMU. Preveja quais benchmarks ganham e quais ficam estáveis.

3. Seu alvo é um agente de UI móvel em um LLM de 2B. Escolha codificador, conector, resolução e mistura de dados. Justifique cada escolha com uma tabela de ablação específica.

4. O Molmo distribui modelos de 4B e 72B. O de 4B é competitivo com VLMs fechados de 7B; o de 72B supera o Llama-3.2-90B-Vision em 11/11 benchmarks. O que isso diz sobre a hipótese de platô do tamanho do LLM?

5. Projete uma tabela de ablação para isolar a qualidade da mistura de dados da qualidade do codificador em um VLM de 7B. Quantas execuções de treinamento no mínimo? Proponha as quatro configurações dos eixos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ablação | "Girar um botão" | Treinar múltiplas execuções que diferem em exatamente um eixo do espaço de design, mantendo todo o resto constante |
| Conector | "Ponte" / "projetor" | Módulo treinável que mapeia a saída do codificador de visão para o espaço de tokens do LLM (MLP, Q-Former, Perceiver) |
| Legenda humana detalhada | "Legenda densa" | Uma descrição de múltiplas frases escrita por humanos (tipicamente 80–300 tokens), mais rica que um texto alternativo da web |
| Destilação | "Legendas do GPT-4V" | Dados de treinamento gerados por um VLM proprietário mais forte; conveniente, mas propenso a herdar alucinações |
| AnyRes / res dinâmica | "Caminho de alta resolução" | Estratégia para alimentar imagens maiores que a resolução nativa do codificador via fatiamento ou M-RoPE |
| Rampa de resolução | "Currículo" | Cronograma de treinamento que começa em baixa resolução e aumenta, acelerando o aprendizado de alinhamento |
| Bench centrado em visão | "CV-Bench / BLINK" | Avaliação que estressa percepção visual fina em vez de raciocínio pesado em linguagem |
| PixMo | "Dados do Molmo" | Conjunto de dados de 712K imagens densamente legendadas da Allen AI; fala humana transcrita em legendas densas |

## Leitura complementar

- [McKinzie et al. — MM1 (arXiv:2403.09611)](https://arxiv.org/abs/2403.09611)
- [Laurençon et al. — Idefics2 / What matters building VLMs (arXiv:2405.02246)](https://arxiv.org/abs/2405.02246)
- [Deitke et al. — Molmo and PixMo (arXiv:2409.17146)](https://arxiv.org/abs/2409.17146)
- [Tong et al. — Cambrian-1 (arXiv:2406.16860)](https://arxiv.org/abs/2406.16860)
- [Karamcheti et al. — Prismatic VLMs (arXiv:2402.07865)](https://arxiv.org/abs/2402.07865)
