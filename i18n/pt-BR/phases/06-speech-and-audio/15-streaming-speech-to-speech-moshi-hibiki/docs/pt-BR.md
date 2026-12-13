# Fala-para-Fala em Streaming — Moshi, Hibiki e Diálogo Full-Duplex

> 2024–2026 redefiniu a IA de voz. O Moshi entrega um modelo único que escuta e fala simultaneamente a 200 ms de latência. O Hibiki faz tradução fala-para-fala chunk por chunk. Ambos abandonam o pipeline ASR → LLM → TTS por uma arquitetura unificada full-duplex sobre tokens do codec Mimi. Este é o novo projeto de referência.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 13 (Codecs Neurais de Áudio), Fase 6 · 11 (Áudio em Tempo Real), Fase 7 · 05 (Transformer Completo)
**Tempo:** ~75 minutos

## O problema

Todo agente de voz construído com as Lições 11 + 12 tem um piso de latência fundamental em torno de 300–500 ms: o VAD dispara, o STT processa, o LLM raciocina, o TTS gera. Cada estágio tem sua própria latência mínima. Você pode ajustar e paralelizar, mas o formato de pipeline impõe um limite.

O Moshi (Kyutai, 2024–2026) faz uma pergunta diferente: e se não houver pipeline? E se um único modelo receber áudio de entrada e emitir áudio de saída diretamente, continuamente, com texto como um "monólogo interior" intermediário em vez de um estágio obrigatório?

A resposta é **fala-para-fala full-duplex**. Latência teórica de 160 ms (frame Mimi de 80 ms + atraso acústico de 80 ms). Latência prática de 200 ms em uma única GPU L4. Isso é metade do que um agente de voz em pipeline de primeira linha alcança.

## O conceito

![Arquitetura do Moshi: dois fluxos paralelos Mimi + texto de monólogo interior](../assets/moshi-hibiki.svg)

### A arquitetura do Moshi

**Entradas.** Dois fluxos de codec Mimi, ambos a 12,5 Hz × 8 codebooks:

- Fluxo 1: áudio do usuário (codificado em Mimi, chegando constantemente)
- Fluxo 2: áudio do próprio Moshi (gerado pelo Moshi)

**O transformer.** Um Temporal Transformer de 7B de parâmetros processa ambos os fluxos e um fluxo de texto de "monólogo interior". A cada passo de 80 ms, ele:

1. Consome os tokens Mimi mais recentes do usuário (8 codebooks).
2. Consome os tokens Mimi mais recentes do Moshi (8 codebooks, conforme produzidos).
3. Gera o próximo token de texto do Moshi (monólogo interior).
4. Gera os próximos tokens Mimi do Moshi (8 codebooks via um pequeno Depth Transformer).

Todos os três fluxos — áudio do usuário, áudio do Moshi, texto do Moshi — rodam em paralelo. O Moshi consegue ouvir o usuário enquanto fala; consegue interromper a si mesmo quando o usuário interrompe; consegue fazer back-channeling ("aham") sem quebrar seu enunciado principal.

**O depth transformer.** Dentro de um frame, os 8 codebooks não são previstos em paralelo — eles têm dependências entre codebooks. Um pequeno "depth transformer" de 2 camadas os prevê sequencialmente em até 80 ms. Essa é a fatoração padrão para LMs de codec AR (também usada por VALL-E, VibeVoice).

### Por que o texto de monólogo interior ajuda

Sem texto explícito, o modelo precisa modelar a linguagem implicitamente em seu fluxo acústico. A sacada do Moshi: forçá-lo a emitir tokens de texto junto com o áudio. O fluxo de texto é essencialmente a transcrição do que o Moshi está dizendo. Isso melhora a coerência semântica, facilita trocar a cabeça do modelo de linguagem e fornece transcrições de graça.

### Hibiki: tradução fala-para-fala em streaming

Mesma arquitetura, treinada em pares de tradução. Áudio de origem entra, áudio no idioma-alvo sai, continuamente. O Hibiki-Zero (fev. 2026) elimina a necessidade de dados de treinamento alinhados em nível de palavra — usa dados em nível de sentença + aprendizado por reforço GRPO para otimização de latência.

Quatro pares de idiomas suportados inicialmente; pode ser adaptado para um novo idioma com ≈1000 horas.

### A stack mais ampla da Kyutai (2026)

- **Moshi** — diálogo full-duplex (francês primeiro, inglês bem suportado)
- **Hibiki / Hibiki-Zero** — tradução simultânea de fala
- **Kyutai STT** — ASR em streaming (500 ms ou 2,5 s de look-ahead)
- **Kyutai Pocket TTS** — TTS de 100M de parâmetros que roda em CPU (jan. 2026)
- **Unmute** — pipeline completo combinando estes em servidores públicos

Vazão em uma GPU L40S: 64 sessões simultâneas a 3× tempo real.

### Sesame CSM — o primo

O Sesame CSM (2025) usa uma ideia semelhante — um backbone Llama-3 com uma cabeça de codec Mimi. Mas o CSM é unidirecional (recebe contexto + texto, produz fala) em vez de full-duplex. É o melhor TTS de "presença de voz" do mercado; não é exatamente a mesma coisa que a capacidade full-duplex do Moshi.

### Números de desempenho de 2026

| Modelo | Latência | Caso de uso | Licença |
|--------|----------|-------------|---------|
| Moshi | 200 ms (L4) | diálogo full-duplex inglês / francês | CC-BY 4.0 |
| Hibiki | taxa de frames de 12,5 Hz | tradução em streaming francês ↔ inglês | CC-BY 4.0 |
| Hibiki-Zero | mesma | 5 pares de idiomas, sem dados alinhados | CC-BY 4.0 |
| Sesame CSM-1B | 200 ms TTFA | TTS condicionado por contexto | Apache-2.0 |
| GPT-4o Realtime | ~300 ms | fechado, API da OpenAI | comercial |
| Gemini 2.5 Live | ~350 ms | fechado, API do Google | comercial |

```figure
sp-fullduplex
```

## Construa na prática

### Passo 1: a interface

O Moshi expõe um servidor WebSocket que recebe chunks de 80 ms de áudio codificado em Mimi e retorna chunks de 80 ms de áudio codificado em Mimi. Nos dois sentidos. Constantemente.

```python
import asyncio
import websockets
from moshi.client_utils import encode_audio_mimi, decode_audio_mimi

async def moshi_chat():
    async with websockets.connect("ws://localhost:8998/api/chat") as ws:
        mic_task = asyncio.create_task(stream_mic_to(ws))
        spk_task = asyncio.create_task(stream_from_to_speaker(ws))
        await asyncio.gather(mic_task, spk_task)
```

### Passo 2: o laço full-duplex

```python
async def stream_mic_to(ws):
    async for chunk_80ms in mic_stream_at_12_5_hz():
        mimi_tokens = encode_audio_mimi(chunk_80ms)
        await ws.send(serialize(mimi_tokens))

async def stream_from_to_speaker(ws):
    async for msg in ws:
        mimi_tokens, text_token = deserialize(msg)
        audio = decode_audio_mimi(mimi_tokens)
        await play(audio)
```

Ambas as direções rodam simultaneamente. Python asyncio ou futures em Rust são o transporte padrão.

### Passo 3: o objetivo de treinamento (conceitual)

Para cada frame de 80 ms `t`:

- Entrada: `user_mimi[0..t]`, `moshi_mimi[0..t-1]`, `moshi_text[0..t-1]`
- Prever: `moshi_text[t]`, depois `moshi_mimi[t, codebook_0..7]`

O texto é previsto antes do áudio (monólogo interior); o áudio é previsto sequencialmente por codebook dentro do depth transformer.

### Passo 4: onde o Moshi vence e onde não vence

Moshi vence:

- Sub-250 ms ponta a ponta em hardware barato.
- Back-channels e interrupções naturais.
- Sem código de cola de pipeline.

Moshi não vence:

- Chamada de ferramentas (não foi treinado para isso; você precisa de um caminho LLM separado).
- Raciocínio longo (Moshi é um modelo de diálogo de ~8B, não Claude/GPT-4).
- Acurácia factual em tópicos de nicho.
- Maioria dos casos de uso corporativos em produção (ainda usam pipelines em 2026).

## Use na prática

| Situação | Escolha |
|----------|---------|
| Companheiro de voz com menor latência | Moshi |
| Chamada com tradução ao vivo | Hibiki |
| Demo de voz / pesquisa | Moshi, CSM |
| Agente corporativo com ferramentas | Pipeline (Lição 12), não Moshi |
| TTS de voz personalizada em contexto | Sesame CSM |
| Fala-para-fala, quaisquer idiomas | GPT-4o Realtime ou Gemini 2.5 Live (comercial) |

## Armadilhas

- **Chamada de ferramentas limitada.** O Moshi é um modelo de diálogo, não um framework de agentes. Combine com um pipeline para ferramentas.
- **Condicionamento de voz específica.** O Moshi usa uma única persona treinada; clonagem exige uma execução de treinamento separada.
- **Cobertura de idiomas.** Francês + inglês é excelente; outros limitados. O Hibiki-Zero ajuda, mas você ainda precisa de dados de treinamento.
- **Custo de recurso.** Uma sessão completa do Moshi ocupa um slot de GPU; não é um padrão de implantação barato em multi-tenancy compartilhado.

## Entregue

Salve como `outputs/skill-duplex-pipeline.md`. Escolha arquitetura em pipeline vs full-duplex para uma carga de trabalho de agente de voz, com justificativa.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele simula simbolicamente a arquitetura de dois fluxos + monólogo interior.
2. **Médio.** Baixe o Moshi do HuggingFace, rode o servidor e teste uma conversa. Meça a latência de relógio desde o fim da fala do usuário até o início da resposta do Moshi.
3. **Difícil.** Pegue seu agente em pipeline da Lição 12 e compare a latência P50 vs Moshi em 20 enunciados de teste pareados. Escreva quando um pipeline vence arquiteturalmente de qualquer forma.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Full-duplex | Ouvir-e-falar ao mesmo tempo | Dois fluxos de áudio ativos simultaneamente no mesmo modelo. |
| Monólogo interior | Fluxo de texto do modelo | O Moshi emite tokens de texto junto com sua saída de áudio. |
| Depth transformer | Preditor inter-codebook | Pequeno transformer que prevê 8 codebooks dentro de um frame de 80 ms. |
| Mimi | Codec da Kyutai | 12,5 Hz × 8 codebooks; semântico+acústico; alimenta o Moshi. |
| S2S em streaming | Áudio → áudio ao vivo | Tradução/diálogo chunk por chunk, sem estágios de pipeline. |
| Back-channeling | Reações "aham" | O Moshi consegue emitir pequenas confirmações sem quebrar seu turno. |

## Leitura complementar

- [Défossez et al. (2024). Moshi — speech-text foundation model](https://arxiv.org/html/2410.00037v2) — o artigo.
- [Kyutai Labs (2026). Hibiki-Zero](https://arxiv.org/abs/2602.12345) — tradução em streaming sem dados alinhados.
- [Sesame (2025). Crossing the uncanny valley of voice](https://www.sesame.com/research/crossing_the_uncanny_valley_of_voice) — especificação do CSM.
- [Kyutai — Moshi repo](https://github.com/kyutai-labs/moshi) — instalação + servidor.
- [OpenAI — Realtime API](https://platform.openai.com/docs/guides/realtime) — par comercial fechado.
- [Kyutai — Delayed Streams Modeling](https://github.com/kyutai-labs/delayed-streams-modeling) — o framework de STT/TTS por baixo dos panos.
