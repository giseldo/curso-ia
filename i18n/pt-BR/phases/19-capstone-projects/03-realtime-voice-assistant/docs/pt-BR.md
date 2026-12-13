# Capstone 03 — Assistente de Voz em Tempo Real (ASR para LLM para TTS)

> Um agente de voz que soa natural tem latência ponta a ponta abaixo de 800ms, sabe quando você terminou de falar, lida com interrupções (barge-in) e consegue chamar uma ferramenta sem travar. Retell, Vapi, LiveKit Agents e Pipecat atingem esse padrão em 2026. Todos seguem o mesmo formato: um ASR em streaming, um detector de turno, um LLM em streaming e um TTS em streaming, conectados via WebRTC com orçamentos de latência agressivos em cada salto. Construa um, meça WER, MOS e taxa de corte falso, e execute-o sob perda de pacotes.

**Tipo:** Capstone
**Linguagens:** Python (agente + pipeline), TypeScript (cliente web, estrutura do agendador)
**Pré-requisitos:** Fase 6 (fala e áudio), Fase 7 (transformers), Fase 11 (engenharia de LLMs), Fase 13 (ferramentas), Fase 14 (agentes), Fase 17 (infraestrutura)
**Fases exercitadas:** P6 · P7 · P11 · P13 · P14 · P17
**Tempo:** 30 horas

## O problema

Voz tem sido a categoria de UX em IA que mais rápido evoluiu em 2025-2026. O teto técnico caiu a cada trimestre. OpenAI Realtime API, Gemini 2.5 Live, Cartesia Sonic-2, ElevenLabs Flash v3, LiveKit Agents 1.0 e Pipecat 0.0.70 colocaram o primeiro áudio de saída abaixo de 800ms ao alcance. A barra não é apenas latência. É a sensação de interação: não interromper o usuário, não ser interrompido, recuperar-se de uma interrupção no meio da frase, chamar uma ferramenta no meio da conversa sem travar o áudio e sobreviver a redes móveis instáveis.

Você não chega lá costurando três chamadas REST. A arquitetura é streaming em pipeline de ponta a ponta. Construa-a e os modos de falha ficam visíveis: um VAD calibrado para áudio telefônico disparando com a TV de fundo, um detector de turno esperando uma pontuação que nunca vem, um TTS fazendo buffer de 400ms antes de emitir. O capstone consiste em corrigir esses pontos um por um sob carga e publicar um relatório de latência e qualidade.

## O conceito

O pipeline tem cinco estágios em streaming: **entrada de áudio** (WebRTC do navegador ou PSTN), **ASR** (transcrições parciais em streaming do Deepgram Nova-3 ou faster-whisper), **detecção de turno** (VAD mais um pequeno modelo detector de turno que lê transcrições parciais em busca de sinais de conclusão), **LLM** (streaming de tokens assim que o turno é julgado completo), **TTS** (áudio em streaming saindo em até ~200ms após o primeiro token do LLM).

Três preocupações transversais. **Barge-in (interrupção)**: quando o usuário começa a falar enquanto o agente está falando, o TTS cancela e o ASR retoma imediatamente. **Uso de ferramentas**: chamadas de função no meio da conversa (clima, calendário) devem rodar em um canal paralelo sem travar o áudio; o agente pré-preenche um token de reconhecimento ("um segundo...") se a latência passar de 300ms. **Contrapressão (backpressure)**: sob perda de pacotes, transcrições parciais são retidas, o VAD eleva o limiar do portão de fala e o agente evita falar por cima de uma mensagem não confirmada.

A barra de medição é quantitativa. WER abaixo de 8% no benchmark Hamming VAD a 15 dB SNR. Primeiro áudio de saída p50 abaixo de 800ms em 100 chamadas medidas. Taxa de corte falso abaixo de 3%. MOS acima de 4,2 no TTS. 50 chamadas simultâneas em uma única g5.xlarge. Esses números são o entregável.

## Arquitetura

```
browser / Twilio PSTN
        |
        v
   WebRTC / SIP edge
        |
        v
  LiveKit Agents 1.0  (or Pipecat 0.0.70)
        |
   +----+--------------+--------------+-----------------+
   |                   |              |                 |
   v                   v              v                 v
  ASR              VAD v5         turn-detector     side-channel
(Deepgram         (Silero)          (LiveKit)        tools
 Nova-3 /         speech-gate    completion score    (weather,
 Whisper-v3)      per 20ms        on partials        calendar)
   |                   |              |
   +--------+----------+--------------+
            v
        LLM (streaming)
     GPT-4o-realtime / Gemini 2.5 Flash /
     cascaded Claude Haiku 4.5
            |
            v
        TTS streaming
     Cartesia Sonic-2 / ElevenLabs Flash v3
            |
            v
     audio back to caller
            |
            v
   OpenTelemetry voice traces -> Langfuse
```

## Stack

- Transporte: LiveKit Agents 1.0 (WebRTC) mais gateway Twilio PSTN; Pipecat 0.0.70 como framework alternativo
- ASR: Deepgram Nova-3 (streaming, primeiro parcial abaixo de 300ms) ou faster-whisper Whisper-v3-turbo auto-hospedado
- VAD: Silero VAD v5 mais o turn-detector do LiveKit (pequeno transformer que lê transcrições parciais)
- LLM: OpenAI GPT-4o-realtime para integração direta, Gemini 2.5 Flash Live, ou Claude Haiku 4.5 em cascata (completions em streaming, caminho de áudio separado)
- TTS: Cartesia Sonic-2 (menor latência até o primeiro byte), ElevenLabs Flash v3, ou Orpheus open-source para auto-hospedagem
- Ferramentas: FastMCP em canal paralelo para clima/calendário/agendamento; o agente pré-emite preenchimento (filler) se a ferramenta levar >300ms
- Observabilidade: spans de voz OpenTelemetry, traces de voz no Langfuse com replay de áudio
- Implantação: única g5.xlarge (24GB VRAM) para Whisper + Orpheus auto-hospedados; APIs hospedadas para menor latência

```figure
ce-voice-latency
```

## Construa na prática

1. **Sessão WebRTC.** Suba uma sala LiveKit e um cliente web que transmite áudio do microfone. No servidor, conecte um worker de agente que entra na sala.

2. **Streaming de ASR.** Alimente quadros PCM de 20ms no Deepgram Nova-3 (ou faster-whisper na GPU). Assine transcrições parciais e finais. Registre a latência por parcial.

3. **VAD e detector de turno.** Execute Silero VAD v5 no fluxo de quadros. No evento de fim de fala, dispare o turn-detector do LiveKit contra a transcrição parcial mais recente. Só confirme "turno completo" quando o VAD indicar silêncio por 500ms e o turn-detector pontuar conclusão > 0,6.

4. **Stream de LLM.** Ao completar o turno, inicie a chamada ao LLM com a conversa em andamento mais a transcrição final. Faça streaming dos tokens. No primeiro token, repasse ao TTS.

5. **Stream de TTS.** Cartesia Sonic-2 transmite blocos de áudio de volta. O primeiro bloco deve sair do servidor em até 200ms após o primeiro token do LLM. Emita os blocos para a sala LiveKit; o cliente reproduz através do buffer de jitter WebRTC.

6. **Barge-in.** Quando o VAD detectar nova fala do usuário enquanto o TTS estiver reproduzindo, cancele o stream de TTS imediatamente, descarte o restante da saída do LLM e rearme o ASR. Publique um span `tts_canceled`.

7. **Canal paralelo de ferramentas.** Registre clima e calendário como ferramentas de chamada de função. Quando invocadas, dispare a chamada de forma concorrente; se não resolver em 300ms, faça o LLM emitir "um segundo, deixe-me verificar" como preenchimento; retome assim que a ferramenta retornar.

8. **Harness de avaliação.** Grave 100 chamadas. Calcule WER (contra uma transcrição de referência), taxa de corte falso (TTS cancelado enquanto o usuário estava no meio da frase), p50 de primeiro áudio de saída, MOS do TTS (humano ou NISQA) e um teste de perda/jitter (descarte 3% dos pacotes).

9. **Teste de carga.** Simule 50 chamadas simultâneas em uma única g5.xlarge com um chamador sintético. Meça o p95 sustentado de primeiro áudio de saída.

## Use na prática

```
caller: "what is the weather in tokyo tomorrow"
[asr  ] partial @280ms: "what is the"
[asr  ] partial @540ms: "what is the weather"
[turn ] completion score 0.82 at @820ms; commit
[llm  ] tool call emitted @880ms
[tool ] weather.tokyo tomorrow -> 68/52 partly cloudy @940ms
[llm  ] first token @990ms
[tts  ] first audio-out @1040ms: "Tokyo tomorrow will be partly cloudy..."
turn latency: 1040ms user-stop -> audio-out
```

## Entregue

`outputs/skill-voice-agent.md` é o entregável. Dado um domínio (suporte ao cliente, agendamento ou quiosque), ele sobe um agente LiveKit com o pipeline ASR/VAD/LLM/TTS ajustado à barra de medição. Rubrica:

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Latência ponta a ponta | p50 de primeiro áudio de saída abaixo de 800ms em 100 chamadas gravadas |
| 20 | Qualidade de troca de turno | Taxa de corte falso abaixo de 3% no benchmark Hamming VAD |
| 20 | Correção no uso de ferramentas | Chamadas de ferramentas no meio da conversa retornando os dados certos sem travar o áudio |
| 20 | Confiabilidade sob perda de pacotes | WER e estabilidade de troca de turno com 3% de perda de pacotes injetada |
| 15 | Completude do harness de avaliação | Medições reproduzíveis com configuração pública |
| **100** | | |

## Exercícios

1. Troque Deepgram Nova-3 por faster-whisper v3 turbo em uma g5.xlarge. Meça a diferença de latência e WER. Identifique onde decisões de CPU vs GPU importam.

2. Adicione uma política de arbitragem de interrupção: o que o agente faz quando o usuário interrompe durante uma chamada de ferramenta? Compare três políticas (cancelamento rígido, terminar-ferramenta-e-parar, enfileirar próximo turno).

3. Execute um teste adversarial de detector de turno: dê ao usuário pausas longas no meio da frase. Ajuste o limiar de silêncio do VAD e o limiar de pontuação do turn-detector para o menor corte falso sem ultrapassar 900ms.

4. Implante o mesmo agente em PSTN via Twilio. Compare o primeiro áudio de saída em PSTN com WebRTC. Explique as diferenças de jitter-buffer e codec.

5. Adicione detecção de atividade de voz para idiomas além do inglês (japonês, espanhol). Meça a taxa de falso disparo do Silero VAD v5 versus versões ajustadas por idioma.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Turn detection | "Fim de enunciado" | Classificador que, dado o silêncio do VAD e uma transcrição parcial, decide que o usuário terminou de falar |
| Barge-in | "Tratamento de interrupção" | Cancelar o TTS no meio da reprodução quando o VAD detecta nova fala do usuário |
| First-audio-out | "Latência" | Tempo desde que o usuário para de falar até o primeiro pacote de áudio sair do servidor |
| VAD | "Portão de fala" | Modelo que classifica quadros de áudio como fala vs silêncio; Silero VAD v5 é o padrão de 2026 |
| Jitter buffer | "Suavização de áudio" | Buffer do lado do cliente que retém pacotes brevemente para absorver variância da rede |
| Filler | "Token de reconhecimento" | Frase curta que o agente emite para evitar silêncio quando uma ferramenta demora |
| MOS | "Mean opinion score" | Nota perceptual de qualidade de fala; NISQA é o proxy automatizado |

## Leitura adicional

- [LiveKit Agents 1.0](https://github.com/livekit/agents) — framework de referência para agentes WebRTC
- [Pipecat](https://github.com/pipecat-ai/pipecat) — framework alternativo de agentes em streaming focado em Python
- [OpenAI Realtime API](https://platform.openai.com/docs/guides/realtime) — referência para modelos integrados de fala
- [Documentação do Deepgram Nova-3](https://developers.deepgram.com/docs) — referência de ASR em streaming
- [Silero VAD v5](https://github.com/snakers4/silero-vad) — modelo de referência de VAD
- [Cartesia Sonic-2](https://docs.cartesia.ai) — referência de TTS de baixa latência
- [Arquitetura Retell AI](https://docs.retellai.com) — arquitetura de agente de voz em produção
- [Stack de produção da Vapi.ai](https://docs.vapi.ai) — referência alternativa de produção
