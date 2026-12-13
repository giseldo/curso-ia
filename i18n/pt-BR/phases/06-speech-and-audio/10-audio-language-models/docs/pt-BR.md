# Modelos de Áudio-Linguagem — Qwen2.5-Omni, Audio Flamingo, GPT-4o Audio

> Modelos de áudio-linguagem de 2026 raciocinam sobre fala + som ambiental + música. O Qwen2.5-Omni-7B empata com o GPT-4o Audio no MMAU-Pro. O Audio Flamingo Next supera o Gemini 2.5 Pro no LongAudioBench. A lacuna entre aberto e fechado está praticamente fechada — exceto em tarefas multi-áudio, onde todos ficam perto do aleatório.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 04 (ASR), Fase 12 · 03 (Modelos Visão-Linguagem), Fase 7 · 10 (Transformers de Áudio)
**Tempo:** ~45 minutos

## O problema

Você tem 5 segundos de áudio: cachorro late, alguém grita "para!", depois silêncio. Perguntas úteis abrangem múltiplos eixos:

- **Transcrição.** "O que foi dito?" — território de ASR.
- **Raciocínio semântico.** "A pessoa está em perigo?" — requer entendimento conjunto do latido + grito + silêncio.
- **Raciocínio musical.** "Quais instrumentos tocam a melodia?"
- **Recuperação em áudio longo.** "Em que ponto desta palestra de 90 minutos o instrutor explicou gradiente descendente?"

Um único modelo que responde a tudo isso com um prompt é um **modelo de áudio-linguagem** (LALM / ALM). Diferente de ASR puro: LALMs produzem respostas livres em linguagem natural, não apenas transcrições.

## O conceito

![Modelo de áudio-linguagem: encoder de áudio + projetor + decoder LLM](../assets/alm-architecture.svg)

### O modelo de três componentes

Todo LALM de 2026 tem o mesmo esqueleto:

1. **Encoder de áudio.** Encoder do Whisper · BEATs · CLAP · WavLM · ou um encoder personalizado por modelo.
2. **Projetor.** Linear ou MLP conectando as características do encoder de áudio ao espaço de embeddings de tokens do LLM.
3. **LLM.** Decoder baseado em Llama / Qwen / Gemma. Recebe tokens intercalados de texto + áudio; gera texto.

Treinamento:

- **Estágio 1.** Congele encoder + LLM; treine apenas o projetor em dados de ASR / legendagem.
- **Estágio 2.** Fine-tuning completo / LoRA em tarefas de áudio seguindo instruções (QA, raciocínio, compreensão musical).
- **Estágio 3 (opcional).** Entrada de voz / saída de voz adiciona um decoder de fala. Qwen2.5-Omni e AF3-Chat fazem isso.

### O mapa de modelos de 2026

| Modelo | Backbone | Encoder de áudio | Modalidade de saída | Acesso |
|--------|----------|------------------|---------------------|--------|
| Qwen2.5-Omni-7B | Qwen2.5-7B | Personalizado + Whisper | texto + fala | Apache-2.0 |
| Qwen3-Omni | Qwen3 | Personalizado | texto + fala | Apache-2.0 |
| Audio Flamingo 3 | Qwen2 | AF-CLAP | texto | NVIDIA não comercial |
| Audio Flamingo Next | Qwen2 | AF-CLAP v2 | texto | NVIDIA não comercial |
| SALMONN | Vicuna | Whisper + BEATs | texto | Apache-2.0 |
| LTU / LTU-AS | Llama | CAV-MAE | texto | Apache-2.0 |
| GAMA | Llama | AST + Q-Former | texto | Apache-2.0 |
| Gemini 2.5 Flash/Pro (fechado) | Gemini | proprietário | texto + fala | API |
| GPT-4o Audio (fechado) | GPT-4o | proprietário | texto + fala | API |

### Choque de realidade nos benchmarks (2026)

**MMAU-Pro.** 1800 pares de QA cobrindo fala / som / música / misto. Subconjunto multi-áudio incluído.

| Modelo | Geral | Fala | Som | Música | Multi-áudio |
|--------|-------|------|-----|--------|-------------|
| Gemini 2.5 Pro | ~60% | 73,4% | 51,9% | 64,9% | ~22% |
| Gemini 2.5 Flash | ~57% | 73,4% | 50,5% | 64,9% | 21,2% |
| GPT-4o Audio | 52,5% | — | — | — | 26,5% |
| Qwen2.5-Omni-7B | 52,2% | 57,4% | 47,6% | 61,5% | ~20% |
| Audio Flamingo 3 | ~54% | — | — | — | — |
| Audio Flamingo Next | SOTA no LongAudioBench | — | — | — | — |

A **coluna multi-áudio é condenatória para todos.** O acaso em múltipla escolha de 4 opções = 25%; a maioria dos modelos pontua por aí. LALMs ainda têm dificuldade para comparar dois clipes.

### Onde LALMs são úteis em 2026

- **Auditoria de conformidade em gravações de call center.** "O atendente mencionou o aviso obrigatório?"
- **Acessibilidade.** Descrever eventos sonoros para usuários surdos (não apenas transcrição).
- **Moderação de conteúdo.** Detectar linguagem violenta + tom ameaçador + contexto de fundo.
- **Capítulos de podcast / reunião.** Resumo semântico, não apenas turnos de locutores.
- **Análise de catálogo musical.** "Encontre todas as faixas com mudança de tonalidade na seção B."

### Onde eles ainda NÃO são úteis

- Teoria musical refinada (abaixo do nível de acordes).
- Raciocínio atribuído a locutores em conversas longas (degrada após 10 minutos).
- Comparação multi-áudio (22–26% mal passa do aleatório).
- Raciocínio em streaming em tempo real (a maioria é inferência em lote offline).

```figure
v4-alm-tokens
```

## Construa na prática

### Passo 1: consultar o Qwen2.5-Omni

```python
from transformers import AutoModelForCausalLM, AutoProcessor

processor = AutoProcessor.from_pretrained("Qwen/Qwen2.5-Omni-7B")
model = AutoModelForCausalLM.from_pretrained("Qwen/Qwen2.5-Omni-7B", torch_dtype="auto")

audio, sr = load_wav("clip.wav", sr=16000)
messages = [{
    "role": "user",
    "content": [
        {"type": "audio", "audio": audio},
        {"type": "text", "text": "What sounds do you hear, and what's happening?"},
    ],
}]
inputs = processor.apply_chat_template(messages, tokenize=True, return_tensors="pt")
output = model.generate(**inputs, max_new_tokens=200)
print(processor.decode(output[0], skip_special_tokens=True))
```

### Passo 2: o padrão do projetor

```python
import torch.nn as nn

class AudioProjector(nn.Module):
    def __init__(self, audio_dim=1280, llm_dim=4096):
        super().__init__()
        self.down = nn.Linear(audio_dim, llm_dim)
        self.act = nn.GELU()
        self.up = nn.Linear(llm_dim, llm_dim)

    def forward(self, audio_features):
        return self.up(self.act(self.down(audio_features)))
```

É isso. O projetor geralmente tem 1–3 camadas lineares. Treiná-lo em pares ASR (áudio → transcrição) é a tarefa de pretexto do Estágio 1.

### Passo 3: avaliando no MMAU / LongAudioBench

```python
from datasets import load_dataset
mmau = load_dataset("gamma-lab-umd/MMAU-Pro", split="test")
mcq = mmau.filter(lambda item: len(item["choices"] or []) > 1)

correct = 0
for item in mcq:
    answer = call_model(item["audio_path"], item["question"], item["choices"])
    if answer == item["answer"]:
        correct += 1
print(f"Accuracy: {correct / len(mcq):.3f}")
```

`audio_path` aponta para o `data.zip` do repositório do dataset (cerca de 47 GB), então baixe e descompacte antes de pontuar. Esse laço de correspondência exata é uma checagem de sanidade, não o avaliador do benchmark, portanto seu número não é comparável aos resultados publicados do MMAU-Pro. O avaliador oficial casa respostas de múltipla escolha por similaridade de embedding (NV-Embed-v2), avalia respostas abertas com um juiz LLM e verifica respostas de seguimento de instruções com regras regex: grave as predições em uma coluna `model_output` e execute `evaluate_mmau_pro_comprehensive.py` do [repositório MMAU-Pro](https://github.com/sonalkum/MMAUPro). Reporte cada `category` (speech, sound, music, multi e o restante) separadamente. Números agregados escondem onde o modelo falha.

## Use na prática

| Tarefa | Escolha de 2026 |
|--------|-----------------|
| QA de áudio livre (aberto) | Qwen2.5-Omni-7B |
| Melhor aberto em áudio longo | Audio Flamingo Next |
| Melhor fechado | Gemini 2.5 Pro |
| Agente voz-entrada / voz-saída | Qwen2.5-Omni ou GPT-4o Audio |
| Raciocínio musical | Audio Flamingo 3 ou 2 (AF-CLAP especializado em música) |
| Auditoria de call center | Gemini 2.5 Pro via API, com RAG sobre seus documentos de política |

## Armadilhas

- **Confiança excessiva em multi-áudio.** Se sua tarefa exige "qual clipe tem X", desempenho no nível do acaso é real.
- **Degradação em áudio longo.** Passando de 10 minutos, a atribuição de locutor da maioria dos modelos quebra. Diarize primeiro (Lição 6) e depois resuma.
- **Alucinações no silêncio.** Mesmo problema estilo Whisper herdado por LALMs que usam encoder do Whisper. Aplique VAD.
- **Seleção tendenciosa de benchmarks.** Posts de fornecedores destacam categorias de melhor caso. Execute o subconjunto multi-áudio do MMAU-Pro por conta própria.

## Entregue

Salve como `outputs/skill-alm-picker.md`. Escolha LALM + subconjunto de benchmark + modalidade de saída (texto vs fala) para uma determinada tarefa de compreensão de áudio.

## Exercícios

1. **Fácil.** Execute `code/main.py` para ver um padrão de projetor simples + roteamento simulado de LALM de (embedding de áudio, tokens de texto) → tokens de saída.
2. **Médio.** Pontue o Qwen2.5-Omni-7B em 100 itens de fala do MMAU-Pro. Compare com o número reportado no artigo.
3. **Difícil.** Construa uma linha de base mínima de legendagem de áudio: encoder BEATs + projetor de 2 camadas + Llama-3.2-1B congelado. Faça fine-tuning apenas do projetor no AudioCaps. Compare com o SALMONN no Clotho-AQA.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| LALM | ChatGPT de áudio | Encoder de áudio + projetor + decoder LLM. |
| Projetor | Adaptador | Pequeno MLP mapeando características de áudio para o espaço de embedding do LLM. |
| MMAU | O benchmark | 10k pares de áudio-QA em fala, som e música. |
| MMAU-Pro | MMAU mais difícil | 1800 perguntas multi-áudio / pesadas em raciocínio. |
| LongAudioBench | Avaliação de formato longo | Clipes de vários minutos com consultas semânticas. |
| Voz-entrada / voz-saída | Nativo em fala | Modelo ingere fala e emite fala sem desvio por texto. |

## Leitura complementar

- [Chu et al. (2024). Qwen2-Audio](https://arxiv.org/abs/2407.10759) — arquitetura de referência.
- [Alibaba (2025). Qwen2.5-Omni](https://huggingface.co/Qwen/Qwen2.5-Omni-7B) — fala-entrada-fala-saída.
- [NVIDIA (2025). Audio Flamingo 3](https://arxiv.org/abs/2507.08128) — o líder aberto em áudio longo.
- [NVIDIA (2026). Audio Flamingo Next](https://arxiv.org/abs/2604.10905) — SOTA no LongAudioBench.
- [Tang et al. (2023). SALMONN](https://arxiv.org/abs/2310.13289) — pioneiro de encoder duplo.
- [MMAU-Pro leaderboard](https://sonalkum.github.io/mmau-pro/) — rankings ao vivo de 2026.
