# Agentes de Voz: Pipecat e LiveKit

> Agentes de voz são uma categoria de produção de primeira classe em 2026. O Pipecat oferece um pipeline Python baseado em frames (VAD → STT → LLM → TTS → transporte). O LiveKit Agents conecta modelos de IA a usuários via WebRTC. As metas de latência em produção ficam em 450–600ms ponta a ponta para stacks premium.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (O Loop do Agente), Fase 14 · 12 (Padrões de Workflow)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever o pipeline baseado em frames do Pipecat: `DOWNSTREAM` (origem→destino) e `UPSTREAM` (controle).
- Nomear os estágios canônicos de um pipeline de voz e quais transportes o Pipecat suporta.
- Explicar as duas classes de agentes de voz do LiveKit Agents (`MultimodalAgent`, `VoicePipelineAgent`) e quando cada uma se aplica.
- Resumir as expectativas de latência em produção em 2026 e como elas guiam escolhas arquiteturais.

## O problema

Agentes de voz não são um loop de texto com TTS acoplado. Os orçamentos de latência são brutais (~600ms), áudio parcial é o padrão, detecção de turno é um modelo e os transportes vão de telefonia SIP a WebRTC. Ou você constrói um pipeline baseado em frames (Pipecat) ou se apoia em uma plataforma (LiveKit).

## O conceito

### Pipecat (pipecat-ai/pipecat)

- Framework de pipeline Python baseado em frames.
- Cadeia `Frame` → `FrameProcessor`.
- Duas direções de fluxo:
  - **DOWNSTREAM** — origem → destino (áudio entrando, TTS saindo).
  - **UPSTREAM** — feedback e controle (cancelamento, métricas, barge-in).
- `PipelineTask` gerencia o ciclo de vida com eventos (`on_pipeline_started`, `on_pipeline_finished`, `on_idle_timeout`) e observadores para métricas/tracing/RTVI.

Pipeline típico:

```
VAD (Silero) → STT → LLM (contexto alterna usuário/assistente) → TTS → transporte
```

Transportes: Daily, LiveKit, SmallWebRTCTransport, FastAPI WebSocket, WhatsApp.

O Pipecat Flows adiciona conversas estruturadas (máquinas de estado). O Pipecat Cloud é o runtime gerenciado.

### LiveKit Agents (livekit/agents)

- Conecta modelos de IA a usuários via WebRTC.
- Conceitos-chave: `Agent`, `AgentSession`, `entrypoint`, `AgentServer`.
- Duas classes de agentes de voz:
  - **MultimodalAgent** — áudio direto via OpenAI Realtime ou equivalente.
  - **VoicePipelineAgent** — cascata STT → LLM → TTS; oferece controle em nível de texto.
- Detecção semântica de turno via um modelo transformer.
- Integração nativa com MCP.
- Telefonia via SIP.
- Mais de 50 modelos sem chaves de API via LiveKit Inference; mais de 200 via plugins.

### Plataformas comerciais

Vapi (~450–600ms em uma stack premium otimizada) e Retell (~600ms ponta a ponta em 180 chamadas de teste) constroem sobre essas bases. Escolha uma plataforma quando quiser uma stack de voz gerenciada sem uma equipe de WebRTC.

### Onde esse padrão dá errado

- **Sem tratamento de barge-in.** O usuário interrompe; o agente continua falando. Exige frames de cancelamento `UPSTREAM` no Pipecat, ou equivalente no LiveKit.
- **Confiança do STT ignorada.** Transcrições com baixa confiança são enviadas ao LLM como verdade absoluta. Filtre por confiança ou peça confirmação.
- **Corte do TTS no meio da frase.** Quando o pipeline cancela no meio de uma fala, o TTS precisa saber ou cortar o áudio.
- **Orçamento de latência ignorado.** Cada componente adiciona 50–200ms. Some sua cadeia antes de colocar em produção.

### Latências típicas em 2026

- VAD: 20–60ms
- STT parcial: 100–250ms
- Primeiro token do LLM: 150–400ms
- Primeiro áudio do TTS: 100–200ms
- RTT do transporte: 30–80ms

450–600ms ponta a ponta é premium. 800–1200ms é comum. Qualquer coisa > 1500ms parece quebrada.

```figure
voice-pipeline
```

## Construa na prática

`code/main.py` é um pipeline simplificado baseado em frames com:

- Tipos de `Frame` (áudio, transcrição, texto, tts_audio, controle).
- Interface `Processor` com `process(frame)`.
- Um pipeline de cinco estágios (VAD → STT → LLM → TTS → transporte) como processadores scriptados.
- Um frame de cancelamento `UPSTREAM` para demonstrar barge-in.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O trace mostra o fluxo normal e um cancelamento por barge-in que interrompe o TTS no meio da fala.

## Use na prática

- **Pipecat** para controle total — processadores customizados, foco em Python, provedores plugáveis.
- **LiveKit Agents** para implantações focadas em WebRTC e telefonia.
- **Vapi / Retell** para agentes de voz hospedados sem uma equipe de WebRTC.
- **OpenAI Realtime / Gemini Live** para áudio-entrada/áudio-saída direto (`MultimodalAgent`).

## Entregue

`outputs/skill-voice-pipeline.md` cria a estrutura de um pipeline de voz no formato Pipecat com VAD + STT + LLM + TTS + transporte e tratamento de barge-in.

## Exercícios

1. Adicione um observador de métricas ao seu pipeline simplificado: conte frames por estágio por segundo. Onde a latência se acumula?
2. Implemente STT com limiar de confiança: abaixo do limite, peça "poderia repetir?".
3. Adicione detecção semântica de turno: regra simples — se a transcrição terminar com "?", fim de turno.
4. Leia a documentação de transportes do Pipecat. Troque o transporte stdlib pela configuração do `SmallWebRTCTransport` (stub).
5. Meça uma cascata OpenAI Realtime vs STT+LLM+TTS na mesma consulta. Qual custo de latência o controle em nível de texto traz?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Frame | "Evento" | Unidade tipada de dados no pipeline (áudio, transcrição, texto, controle) |
| Processor | "Estágio do pipeline" | Handler com `process(frame)` |
| DOWNSTREAM | "Fluxo direto" | Origem para destino: áudio entra, fala sai |
| UPSTREAM | "Fluxo de retorno" | Controle: cancelamento, métricas, barge-in |
| VAD | "Detecção de atividade de voz" | Detecta quando o usuário está falando |
| Detecção semântica de turno | "Fim de turno inteligente" | Decisão baseada em modelo de que o usuário terminou |
| MultimodalAgent | "Agente de áudio direto" | Áudio entra, áudio sai; sem texto no meio |
| VoicePipelineAgent | "Agente em cascata" | STT + LLM + TTS; controle em nível de texto |

## Leitura complementar

- [Pipecat docs](https://docs.pipecat.ai/getting-started/introduction) — pipeline baseado em frames, processadores, transportes
- [LiveKit Agents docs](https://docs.livekit.io/agents/) — WebRTC + primitivas de voz
- [Vapi](https://vapi.ai/) — plataforma de voz gerenciada
- [Retell AI](https://www.retellai.com/) — voz gerenciada, com benchmarks de latência
