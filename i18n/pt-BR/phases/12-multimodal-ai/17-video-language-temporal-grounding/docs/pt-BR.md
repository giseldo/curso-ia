# Modelos Vídeo-Linguagem: Tokens Temporais e Aterramento

> Vídeo não é uma pilha de fotos. Um clipe de 5 segundos tem ordenação causal, verbos de ação e temporização de eventos que um modelo de imagem não consegue representar. O Video-LLaMA (Zhang et al., junho de 2023) lançou o primeiro video-LLM aberto com aterramento audiovisual. VideoChat e Video-LLaVA escalaram o padrão. Em 2025, o M-RoPE alinhado ao tempo do Qwen2.5-VL fechou a lacuna com modelos proprietários de fronteira. Cada sistema resolveu os tokens temporais de forma diferente — Q-former por clipe, concat-pool por quadro, M-RoPE alinhado ao tempo por token. Esta lição percorre os padrões, constrói um amostrador de quadros uniforme vs dinâmico e avalia em tarefas de aterramento temporal.

**Tipo:** Construir
**Linguagens:** Python (stdlib, amostrador de quadros + avaliador de aterramento temporal), TypeScript
**Pré-requisitos:** Phase 12 · 08 (LLaVA-OneVision)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Explicar por que a codificação posicional temporal altera o desempenho de um VLM de vídeo independentemente do encoder de visão.
- Comparar amostragem de quadros uniforme, dynamic-FPS e orientada a eventos em tokens por segundo vs acurácia de aterramento.
- Descrever os designs Q-former por clipe (Video-LLaMA) vs pooled por quadro (Video-LLaVA) vs M-RoPE alinhado ao tempo por token (Qwen2.5-VL).
- Nomear os quatro benchmarks de vídeo: VideoMME, TempCompass, EgoSchema, Video-MMMU.

## O problema

Um vídeo de 1 minuto a 30 FPS tem 1800 quadros. A 196 tokens visuais por quadro (ViT-B em 224), isso dá 352k tokens — maior que qualquer contexto de LLM da era de 2024.

Existem três estratégias de redução:

1. Subamostrar quadros (1–8 FPS dependendo do conteúdo).
2. Fazer pooling agressivo dos tokens de patch de cada quadro (pooling bilinear 3x3 ou 4x4).
3. Comprimir via um Q-former que recebe um clipe de 16 quadros e produz 64 tokens.

Cada trade-off é diferente. Subamostrar perde detalhe temporal. Pooling perde detalhe espacial. Q-former perde um pouco de ambos, mas economiza tokens.

A codificação posicional temporal é o outro eixo: como o modelo sabe que o quadro 5 veio antes do quadro 6? As opções incluem RoPE temporal 1D simples (Video-LLaMA), embeddings temporais aprendidos (Video-LLaVA) e M-RoPE alinhado ao tempo (Qwen2.5-VL, 3D completo).

## O conceito

### Video-LLaMA: Q-former por clipe + ramo de áudio

O Video-LLaMA (2023) foi o primeiro video-LLM aberto. Arquitetura:

- Clipes de 16 quadros a 2 FPS (ou seja, 8 segundos).
- Características ViT por quadro -> Video Q-former que faz atenção cruzada sobre todos os 16 quadros -> 32 queries aprendidas -> LLM.
- Ramo paralelo de áudio: forma de onda -> encoder de áudio ImageBind -> Audio Q-former -> 32 queries -> LLM.

Ponto forte: raciocínio conjunto audiovisual. Ponto fraco: duração fixa de clipe, sem aterramento temporal arbitrário.

### VideoChat e Video-LLaVA

O VideoChat manteve a ideia do Video-LLaMA, mas removeu o áudio e simplificou. O Video-LLaVA (Lin et al., 2023) treinou um único encoder visual tanto em imagens quanto em quadros de vídeo ("alinhamento antes da projeção"), gerando uma representação unificada. Ambos são encoder CLIP congelado + MLP + LLM.

Nenhum dos dois lida com vídeo longo. Ambos são sistemas de 8–16 quadros.

### Qwen2.5-VL e M-RoPE alinhado ao tempo

O Qwen2.5-VL mantém o M-RoPE (Multimodal Rotary Position Embedding) do Qwen2-VL e alinha seu eixo temporal ao tempo absoluto. Cada token de patch carrega uma posição (t, h, w) onde t segue o timestamp real (não o índice do quadro). O Qwen2.5-Omni (Lição 12.20) posteriormente batizou sua versão de áudio e vídeo da mesma ideia de TMRoPE, Time-aligned Multimodal RoPE.

Diferenças principais em relação ao embedding temporal simples:

- Tempo absoluto, não índice. O modelo enxerga "em 4,2 segundos" e não "no quadro 15".
- Rotação por token, não por clipe. Cada token visual rotaciona independentemente pelo seu timestamp.
- Compatível com FPS dinâmico. Se você amostrar a 2 FPS aqui e 4 FPS ali, o M-RoPE alinhado ao tempo lida nativamente com o espaçamento irregular.

O M-RoPE alinhado ao tempo habilita perguntas do tipo "em que segundo o gato pula?". O modelo consegue responder "em 4,2 segundos". O Video-LLaMA só conseguia dizer "no início do clipe".

### Estratégias de amostragem de quadros

Uniforme: amostra N quadros igualmente ao longo da duração. Simples, perde picos de movimento.

Dynamic FPS: amostra de forma adaptativa com base na intensidade de movimento. Fluxo óptico ou diferenciação de quadros selecionam segmentos de alto movimento para amostragem mais densa. O Qwen2.5-VL treina com isso.

Orientada a eventos: roda um detector leve e amostra mais onde a ação acontece. Usada pelo VideoAgent.

Keyframe + contexto: amostra nas fronteiras de corte + alguns quadros adjacentes. Usada para conteúdo cinematográfico.

### Pooling por quadro

A 1 FPS e 576 tokens por quadro, um clipe de 5 minutos tem 172.800 tokens. Isso estoura o contexto de 128k do Qwen2.5-VL-72B, então você precisa reduzir a taxa de quadros ou fazer pooling dos tokens por quadro primeiro.

O pooling bilinear 3x3 reduz para 64 tokens por quadro -> 19.200 tokens para 5 minutos. Ponto ideal para a maioria das tarefas.

Faça pooling mais agressivo (6x6 -> 16 tokens por quadro) para fluxos de agentes onde detalhes espaciais importam menos.

### Os quatro benchmarks de vídeo

- VideoMME: compreensão abrangente de vídeo, curto + médio + longo.
- TempCompass: raciocínio temporal fino, perguntas de "antes" / "depois".
- EgoSchema: vídeo em primeira pessoa de longo horizonte.
- Video-MMMU: perguntas de vídeo multimodais multidisciplinares.

Uma avaliação completa de video-VLM passa pelos quatro. Eles estressam eixos diferentes — o TempCompass foca em ordenação, o EgoSchema foca em raciocínio de 3+ minutos, o VideoMME cobre várias durações.

### Formatos de saída para aterramento

Formatos de saída para aterramento temporal:

- Texto livre: "O gato pula por volta da marca de 4 segundos." Fácil de analisar, mas impreciso.
- JSON estruturado: `{"event": "jump", "start": 4.1, "end": 4.3}`. O Qwen2.5-VL treina isso.
- Baseado em tokens: tokens especiais `<time>4.1</time>` intercalados com a resposta. Alguns modelos de vídeo usam isso; o Qwen2.5-VL em vez disso codifica o tempo em seus IDs de posição M-RoPE e responde em texto ou JSON.

O formato baseado em tokens é o mais preciso para uso a jusante. O formato de saída JSON do Qwen2.5-VL é analisado diretamente.

### Melhor prática de 2026

Para VLMs de vídeo em 2026:

- Encoder: SigLIP 2 ou um ViT de resolução nativa, com M-RoPE alinhado ao tempo no LLM (Qwen2.5-VL).
- Amostragem de quadros: dynamic FPS (1–4 dependendo do movimento) com limite máximo de quadros.
- Pooling por quadro: bilinear 3x3.
- Saída: JSON estruturado com campos de tempo + evento.
- Benchmarks: VideoMME + TempCompass para geral; EgoSchema para longo horizonte.

```figure
video-temporal-patches
```

## Use na prática

`code/main.py` inclui:

- Amostradores de quadros uniforme e dynamic-FPS.
- Um avaliador simples de aterramento temporal: dado um evento de "verdade absoluta" no tempo T e uma saída do modelo, pontua a acurácia com tolerância.
- Uma comparação entre Video-LLaMA (16 quadros, Q-former), Video-LLaVA (8 quadros, MLP) e Qwen2.5-VL (dynamic FPS + M-RoPE alinhado ao tempo).

## Entregue

Esta lição produz `outputs/skill-video-vlm-frame-planner.md`. Dada uma tarefa de vídeo (monitoramento, reconhecimento de ação, aterramento temporal, sumarização), ele escolhe o amostrador de quadros, o fator de pooling, o formato de saída e a faixa de acurácia esperada.

## Exercícios

1. Para uma demonstração de culinária de 3 minutos, escolha entre FPS uniforme vs dinâmico. Justifique com uma contagem de tokens.

2. O que o M-RoPE alinhado ao tempo adiciona especificamente que uma simples tabela de embeddings temporais não consegue fazer?

3. Escreva um schema JSON para aterramento temporal que um VLM possa aprender a emitir. Inclua casos de erro.

4. Leia a Seção 3 do Video-LLaVA sobre "Alignment Before Projection". Por que isso é melhor do que treinar encoders separados de imagem e vídeo?

5. Considerando o ranking do VideoMME, qual é a lacuna entre o melhor modelo aberto e o melhor modelo proprietário em 2026? Quanto dessa lacuna é atribuível à codificação temporal vs escala do LLM base?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Aterramento temporal | "Respostas localizadas no tempo" | O VLM emite um intervalo de timestamps específico para quando um evento acontece |
| M-RoPE alinhado ao tempo | "TMRoPE" | Posição rotativa 3D cujo eixo temporal segue timestamps absolutos; o Qwen2.5-VL usa para vídeo e o Qwen2.5-Omni chama sua forma de áudio e vídeo de TMRoPE |
| Dynamic FPS | "Amostragem sensível ao movimento" | Amostra mais quadros em segmentos de alto movimento e menos nos estáticos |
| Pooling de quadros | "Compressão espacial por quadro" | Reduz patches por quadro com interpolação bilinear antes do LLM |
| Video Q-former | "Compressor de clipe" | Gargalo de atenção cruzada que mapeia N quadros para K queries aprendidas |
| VideoMME | "Benchmark de vídeo" | Benchmark abrangente de vídeos curtos/médios/longos, 2500+ amostras |

## Leitura complementar

- [Zhang et al. — Video-LLaMA (arXiv:2306.02858)](https://arxiv.org/abs/2306.02858)
- [Li et al. — VideoChat (arXiv:2305.06355)](https://arxiv.org/abs/2305.06355)
- [Lin et al. — Video-LLaVA (arXiv:2311.10122)](https://arxiv.org/abs/2311.10122)
- [Qwen Team — Qwen2.5-VL (arXiv:2502.13923)](https://arxiv.org/abs/2502.13923)
- [Lin et al. — VILA-1.5 (arXiv:2312.07533)](https://arxiv.org/abs/2312.07533)
