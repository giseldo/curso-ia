# Modelos Omni: Qwen2.5-Omni e a Divisão Thinker-Talker

> A demonstração de produto do GPT-4o em maio de 2024 foi disruptiva não pelo modelo subjacente, mas pelo formato do produto — uma interface de voz onde você fala, o modelo vê o que a câmera vê e responde falando em menos de 250ms. O ecossistema aberto passou o restante de 2024 e 2025 correndo para alcançar essa superfície de produto. O Qwen2.5-Omni (março de 2025) é o design aberto de referência: um Thinker (grande transformer gerador de texto) somado a um Talker (transformer paralelo gerador de fala), ligados por tokens de fala em streaming. O Mini-Omni simplificou, o Moshi empatou sua latência e o GLM-4-Voice estendeu para o chinês. Esta lição percorre a arquitetura Thinker-Talker e o orçamento de latência que faz o diálogo em tempo real funcionar.

**Tipo:** Construir
**Linguagens:** Python (stdlib, simulador de latência de pipeline em streaming + loop de VAD), TypeScript
**Pré-requisitos:** Phase 12 · 19 (áudio-LLMs), Phase 12 · 16 (any-to-any)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Dividir o pipeline de inferência em Thinker (raciocínio textual) e Talker (síntese de fala) e explicar por que o streaming paralelo funciona.
- Calcular o orçamento de time-to-first-audio-byte (TTFAB) para uma interação conversacional, componente por componente.
- Descrever a codificação posicional alinhada ao tempo do TMRoPE entre visão, áudio e texto dentro do Thinker.
- Nomear os dois padrões conversacionais em tempo real, half-duplex e full-duplex, e explicar como a tomada de turno via VAD conduz a passagem de turno no half-duplex.

## O problema

Um assistente de voz em tempo real precisa fazer muita coisa, rápido:

1. Ouvir o usuário. Tokenização de fala em tempo real, detecção de atividade de voz (VAD) para saber quando ele terminou de falar.
2. Opcionalmente ver. Entrada de câmera a 2–4 FPS, transmitida em streaming para o Thinker junto com o áudio.
3. Pensar. Compor uma resposta condicionada no histórico da conversa.
4. Falar. Sintetizar tokens de áudio, decodificar para forma de onda e transmitir em streaming para os alto-falantes do usuário.

Cada passo adiciona latência. A sensação conversacional exige ida e volta total < 500ms — abaixo disso, o usuário deixa de notar o atraso. O GPT-4o afirma ~250ms. O Moshi ~160ms. O Qwen2.5-Omni ~350–500ms.

Cada componente precisa operar em streaming. Nada pode ser "agrupar tudo em lote e só depois decodificar".

## O conceito

### Thinker e Talker

A decomposição do Qwen2.5-Omni:

- Thinker: um transformer gerador de texto de 7B–80B. Consome tokens intercalados de texto + imagem + áudio. Emite tokens de texto representando o que dizer.
- Talker: um transformer gerador de fala menor (200M–1B). Consome os tokens de saída de texto do Thinker mais tokens recentes de contexto de fala. Emite tokens discretos de fala (índices residual-VQ).
- Decoder de fala: um decoder de forma de onda em streaming (família SNAC, MoVQGAN) que transforma tokens de fala em amostras de áudio em tempo real.

A separação importa. O Thinker precisa ser grande para ter bom raciocínio. O Talker pode ser pequeno porque seu trabalho é local — converter texto em tokens de fala. Um Talker maior não é mais expressivo; ele é mais lento.

Executando ambos em paralelo:

1. O Thinker emite o token de texto $t_i$.
2. O Talker consome $t_i$ (via streaming) e emite tokens de fala $s_i, s_{i+1}, \ldots, s_{i+k}$.
3. O decoder de fala consome os tokens de fala conforme chegam e emite amostras de áudio.
4. Quando o Thinker chega ao token de texto $t_{i+3}$, o Talker já transmitiu áudio para $t_0, \ldots, t_{i+2}$.

### TMRoPE — posições multimodais alinhadas ao tempo

O Thinker precisa integrar quadros de imagem (chegando a, digamos, 4 FPS), quadros de áudio (chegando a 50 quadros/segundo) e texto do histórico da conversa. Uma ordem sequencial ingênua (todas as imagens, depois todo o áudio, depois o texto) perde o alinhamento temporal.

O TMRoPE atribui timestamps absolutos a cada token. Token de visão em t=2,3s. Token de áudio em t=2,32s. Token de texto do usuário "pare" em t=2,35s. O RoPE rotaciona a atenção pelo timestamp; o modelo os enxerga como temporalmente simultâneos.

Essa é a infraestrutura para que "ele acenou enquanto dizia olá" funcione — o modelo enxerga o quadro de vídeo e o áudio no mesmo instante conceitual.

### Síntese de fala em streaming

Tokens de fala precisam operar em streaming. O Mini-Omni (Xie & Wu, 2024) introduziu "modelos de linguagem podem ouvir e falar enquanto pensam em streaming": tokens de saída do Thinker e tokens de saída do Talker se intercalam na mesma sequência. O Talker dispara assim que o Thinker consolida o próximo token de texto. Sem fronteiras de lote.

O Moshi (Défossez et al., outubro de 2024) é a implementação aberta mais rápida. 160ms de TTFAB em uma única A100. Arquitetura: um único transformer de 7B que emite tokens de texto e de fala em posições alternadas, com um "monólogo interno" que separa o fluxo de pensamento do fluxo de fala. Isso é efetivamente Thinker + Talker fundidos em um único modelo com treinamento cuidadoso.

### VAD e tomada de turno

A detecção de atividade de voz roda no lado da entrada. Dois padrões:

- Half-duplex: usuário fala, modelo escuta. Modelo fala, usuário escuta. Passagem de turno clara via detecção de silêncio por VAD (~200ms).
- Full-duplex: ambos podem falar simultaneamente. O modelo pode dar feedback curto ("uhum") ou interromper. Muito mais difícil. O Moshi suporta isso.

O Qwen2.5-Omni suporta half-duplex por padrão, com tomada de turno via limiar de silêncio. Full-duplex exige tratamento na camada de aplicação.

### Qwen3-Omni (novembro de 2025)

O sucessor. Thinker Qwen3-80B, Talker maior, TMRoPE-v2 aprimorado. Latência próxima aos 250ms do GPT-4o. Pesos abertos. Benchmarks no OmniBench competitivos com o Gemini 2.0 Live.

### Orçamento de latência em produção

Para uma interação típica em streaming:

- Microfone -> tokens de áudio: 40–80ms.
- Prefill (prompt + histórico): 100–200ms em 7B, muito mais em 70B.
- Primeiro token de texto do Thinker: 40ms.
- Talker processa o primeiro token de texto: 20ms.
- Primeiros tokens de fala consolidados: 40ms.
- Decodificação residual-VQ: 30ms.
- Decodificação da forma de onda de fala: 50–80ms.

TTFAB total: 320–490ms em 7B, 600–900ms em 70B. Qualidade de fronteira geralmente significa 70B+; daí a lacuna de latência na fronteira.

### Matemática da taxa de tokens

Em fala de 16kHz com tokens base de fala a 50 Hz, você precisa de 50 tokens de fala por segundo de saída. O Talker precisa emitir ≥50 tok/s para acompanhar. A uma taxa típica de LLM de 30–80 tok/s em uma H100, um Talker pequeno (200–300M) é rápido o suficiente; um Talker de 7B ficaria para trás.

É por isso que existem modelos Talker pequenos dedicados em vez de "simplesmente usar o modelo principal".

```figure
l5-thinker-talker
```

## Use na prática

`code/main.py`:

- Simula um pipeline Thinker-Talker com taxas simuladas de emissão de tokens.
- Calcula o TTFAB para tamanhos configuráveis de modelo e taxas de amostragem do microfone.
- Demonstra tomada de turno half-duplex com limiar de silêncio VAD.

## Entregue

Esta lição produz `outputs/skill-omni-streaming-budget.md`. Dado o TTFAB-alvo de um produto de voz em tempo real e seu conjunto de recursos (entrada de visão, bilíngue, full-duplex), escolhe Qwen2.5-Omni, Qwen3-Omni, Moshi ou Mini-Omni e dimensiona o Thinker/Talker.

## Exercícios

1. Seu TTFAB-alvo é 300ms. Em um Thinker de 7B e um Talker de 300M, detalhe a latência de cada componente.

2. O Qwen2.5-Omni usa TMRoPE. Descreva o que o modelo enxerga para um prompt em que o usuário começa a falar em t=1s e a câmera captura um gesto em t=1,2s.

3. O suporte full-duplex exige que o modelo emita áudio enquanto escuta. Proponha um formato de dados de treinamento que ensine isso.

4. Leia a Seção 4 do artigo do Moshi. Descreva a separação de "monólogo interno" e por que ela evita a divisão Thinker-Talker.

5. Calcule o orçamento de throughput: quão rápido um Talker precisa emitir tokens para acompanhar fala de 16kHz a 50 tokens/seg na camada base?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Thinker | "Cérebro de raciocínio" | Grande transformer gerador de texto que produz o que dizer |
| Talker | "Boca geradora de fala" | Transformer pequeno que produz tokens discretos de fala a partir do texto do Thinker |
| TTFAB | "Orçamento de latência" | Time-to-first-audio-byte: do fim da fala do usuário até a primeira amostra de áudio na saída |
| TMRoPE | "RoPE alinhado ao tempo" | Codificação posicional usando timestamps absolutos entre visão, áudio e texto |
| Half-duplex | "Tomada de turno" | Usuário e modelo se alternam; o silêncio do VAD detecta quando o usuário terminou |
| Full-duplex | "Simultâneo" | O modelo pode falar e ouvir ao mesmo tempo; capaz de dar feedback curto (backchannel) |
| Monólogo interno | "Separação do Moshi" | Design de modelo único onde fluxo de pensamento e fluxo de fala se intercalam |

## Leitura complementar

- [Xu et al. — Qwen2.5-Omni (arXiv:2503.20215)](https://arxiv.org/abs/2503.20215)
- [Qwen Team — Qwen3-Omni (arXiv:2509.17765)](https://arxiv.org/html/2509.17765v1)
- [Xie & Wu — Mini-Omni (arXiv:2408.16725)](https://arxiv.org/abs/2408.16725)
- [Défossez et al. — Moshi (arXiv:2410.00037)](https://arxiv.org/abs/2410.00037)
- [Zeng et al. — GLM-4-Voice (arXiv:2412.02612)](https://arxiv.org/abs/2412.02612)
