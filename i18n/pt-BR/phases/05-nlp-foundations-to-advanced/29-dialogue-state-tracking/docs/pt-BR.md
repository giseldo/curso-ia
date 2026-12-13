# Rastreamento de Estado de Diálogo

> "Quero um restaurante barato no norte... na verdade deixe moderado... e adicione italiano." Três turnos, três atualizações de estado. O DST mantém o dicionário slot-valor sincronizado para que a reserva funcione.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 17 (Chatbots), Fase 5 · 20 (Saídas Estruturadas)
**Tempo:** ~75 minutos

## O problema

Em um sistema de diálogo orientado a tarefas, o objetivo do usuário é codificado como um conjunto de pares slot-valor: `{cuisine: italian, area: north, price: moderate}`. Cada turno do usuário pode adicionar, alterar ou remover um slot. O sistema precisa ler toda a conversa e emitir o estado atual corretamente.

Erre um único slot e o sistema reserva o restaurante errado, agenda o voo errado ou cobra o cartão errado. O DST (Dialogue State Tracking) é a dobradiça entre o que o usuário disse e o que o backend executa.

Por que ainda importa em 2026 apesar dos LLMs:

- Domínios sensíveis à conformidade (bancos, saúde, reserva de voos) exigem valores de slot determinísticos, não geração em formato livre.
- Agentes com uso de ferramentas ainda precisam de resolução de slots antes de chamar APIs.
- A correção multi-turno é mais difícil do que parece: "na verdade não, mude para quinta-feira".

O pipeline moderno: conceitos clássicos de DST + extratores LLM + guardrails de saída estruturada.

## O conceito

![DST: histórico do diálogo → estado slot-valor](../assets/dst.svg)

**Estrutura da tarefa.** Um schema define domínios (restaurante, hotel, táxi) e seus slots (culinária, área, preço, pessoas). Cada slot pode estar vazio, preenchido com um valor de um conjunto fechado (preço: {barato, moderado, caro}) ou um valor em formato livre (nome: "The Copper Kettle").

**Duas formulações de DST.**

- **Classificação.** Para cada par (slot, valor_candidato), preveja sim/não. Funciona para slots de vocabulário fechado. Padrão pré-2020.
- **Geração.** Dado o diálogo, gere valores de slot como texto livre. Funciona para slots de vocabulário aberto. O padrão moderno.

**Métrica.** Joint Goal Accuracy (JGA) — a fração de turnos em que *todo* slot está correto. Tudo ou nada. O ranking MultiWOZ 2.4 chega ao topo em torno de 83% em 2026.

**Arquiteturas.**

1. **Baseada em regras (regex de slot + palavra-chave).** Baseline forte para domínios estreitos. Depurável.
2. **TripPy / BERT-DST.** Geração baseada em cópia com codificação BERT. Padrão pré-LLM.
3. **LDST (LLaMA + LoRA).** LLM ajustado para instruções com prompting de domínio-slot. Atinge qualidade nível ChatGPT no MultiWOZ 2.4.
4. **Livre de ontologia (2024–26).** Pule o schema; gere nomes e valores de slots diretamente. Lida com domínios abertos.
5. **Prompt + saída estruturada (2024–26).** LLM com schema Pydantic + decodificação restrita. 5 linhas de código, pronto para produção.

### Os modos de falha clássicos

- **Correferência entre turnos.** "Vamos ficar com a primeira opção." Precisa resolver qual opção.
- **Sobrescrever vs anexar.** O usuário diz "adicione italiano". Você substitui a culinária ou anexa?
- **Confirmações implícitas.** "OK legal" — isso aceitou a reserva oferecida?
- **Correção.** "Na verdade mude para 19h." Deve atualizar o horário sem limpar os outros slots.
- **Correferência ao enunciado anterior do sistema.** "Sim, aquele." Qual "aquele"?

```figure
n5-slot-tracker
```

## Construa na prática

### Passo 1: extrator de slots baseado em regras

Veja `code/main.py`. Regex + dicionários de sinônimos cobrem 70% dos enunciados canônicos em domínios estreitos:

```python
CUISINE_SYNONYMS = {
    "italian": ["italian", "pasta", "pizza", "italy"],
    "chinese": ["chinese", "chow mein", "noodles"],
}


def extract_cuisine(utterance):
    for canonical, synonyms in CUISINE_SYNONYMS.items():
        if any(syn in utterance.lower() for syn in synonyms):
            return canonical
    return None
```

Frágil fora do vocabulário canônico. Funciona para confirmações determinísticas de slots.

### Passo 2: loop de atualização de estado

```python
def update_state(state, utterance):
    new_state = dict(state)
    for slot, extractor in SLOT_EXTRACTORS.items():
        value = extractor(utterance)
        if value is not None:
            new_state[slot] = value
    for slot in NEGATION_CLEARS:
        if is_negated(utterance, slot):
            new_state[slot] = None
    return new_state
```

Três invariantes:

- Nunca redefina um slot que o usuário não tocou.
- Negação explícita ("esquece a culinária") deve limpar.
- Correção do usuário ("na verdade...") deve sobrescrever, não anexar.

### Passo 3: DST conduzido por LLM com saída estruturada

```python
from pydantic import BaseModel
from typing import Literal, Optional
import instructor

class RestaurantState(BaseModel):
    cuisine: Optional[Literal["italian", "chinese", "indian", "thai", "any"]] = None
    area: Optional[Literal["north", "south", "east", "west", "center"]] = None
    price: Optional[Literal["cheap", "moderate", "expensive"]] = None
    people: Optional[int] = None
    day: Optional[str] = None


def llm_dst(history, llm):
    prompt = f"""You track the slot values of a restaurant booking across turns.
Dialogue so far:
{render(history)}

Update the state based on the latest user turn. Output only the JSON state."""
    return llm(prompt, response_model=RestaurantState)
```

Instructor + Pydantic garantem um objeto de estado válido. Sem regex, sem descasamentos de schema, sem slots alucinados.

### Passo 4: avaliação por JGA

```python
def joint_goal_accuracy(predicted_states, gold_states):
    correct = sum(1 for p, g in zip(predicted_states, gold_states) if p == g)
    return correct / len(predicted_states)
```

Calibre: em qual fração de turnos o sistema acerta TODOS os slots? Para MultiWOZ 2.4, os melhores sistemas de 2026 atingem 80-83%. Seu sistema no domínio deve superar isso no seu vocabulário estreito ou a baseline com LLM o vence.

### Passo 5: lidando com correção

```python
CORRECTION_CUES = {"actually", "no wait", "on second thought", "change that to"}


def is_correction(utterance):
    return any(cue in utterance.lower() for cue in CORRECTION_CUES)
```

Ao detectar uma correção, sobrescreva o último slot atualizado em vez de anexar. Difícil de acertar sem ajuda de LLM. O padrão moderno: sempre deixe o LLM regenerar o estado inteiro a partir do histórico em vez de atualizar incrementalmente — isso lida naturalmente com correções.

## Armadilhas

- **Custo de regeneração do histórico completo.** Deixar o LLM regenerar o estado a cada turno custa $O(n^2)$ tokens no total. Limite o histórico ou resuma turnos mais antigos.
- **Deriva de schema.** Adicionar novos slots depois quebra dados de treinamento antigos. Versione seu schema.
- **Sensibilidade a maiúsculas/minúsculas.** "Italian" vs "italian" vs "ITALIAN" — normalize em todo lugar.
- **Herança implícita.** Se o usuário especificou anteriormente "para 4 pessoas", um novo pedido para um horário diferente não deve limpar `people`. Sempre passe o histórico completo.
- **Formato livre vs conjunto fechado.** Nomes, horários e endereços precisam de slots em formato livre; culinárias e áreas são fechadas. Misture ambos no schema.

## Use na prática

A stack de 2026:

| Situação | Abordagem |
|----------|-----------|
| Domínio estreito (uma ou duas intenções) | Baseado em regras + regex |
| Domínio amplo, dados rotulados disponíveis | LDST (LLaMA + LoRA em dados estilo MultiWOZ) |
| Domínio amplo, sem rótulos, pronto para produção | LLM + Instructor + schema Pydantic |
| Falado / voz | ASR + normalizador + LLM-DST |
| Fluxo de reserva multi-domínio | LLM guiado por schema com modelos Pydantic por domínio |
| Sensível à conformidade | Primário baseado em regras, fallback de LLM com fluxo de confirmação |

## Entregue

Salve como `outputs/skill-dst-designer.md`:

```markdown
---
name: dst-designer
description: Design a dialogue state tracker — schema, extractor, update policy, evaluation.
version: 1.0.0
phase: 5
lesson: 29
tags: [nlp, dialogue, task-oriented]
---

Given a use case (domain, languages, vocab openness, compliance needs), output:

1. Schema. Domain list, slots per domain, open vs closed vocabulary per slot.
2. Extractor. Rule-based / seq2seq / LLM-with-Pydantic. Reason.
3. Update policy. Regenerate-whole-state / incremental; correction handling; negation handling.
4. Evaluation. Joint Goal Accuracy on a held-out dialogue set, slot-level precision/recall, confusion on the hardest slot.
5. Confirmation flow. When to explicitly ask the user to confirm (destructive actions, low-confidence extractions).

Refuse LLM-only DST for compliance-sensitive slots without a rule-based secondary check. Refuse any DST that cannot roll back a slot on user correction. Flag schemas without version tags.
```

## Exercícios

1. **Fácil.** Construa o rastreador de estado baseado em regras em `code/main.py` para 3 slots (culinária, área, preço). Teste em 10 diálogos criados à mão. Meça a JGA.
2. **Médio.** Mesmo dataset com Instructor + Pydantic + um LLM pequeno. Compare a JGA. Inspecione os turnos mais difíceis.
3. **Difícil.** Implemente ambos e roteie: primário baseado em regras, fallback de LLM quando o baseado em regras emitir <2 slots com confiança. Meça a JGA combinada e o custo de inferência por turno.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| DST | Rastreamento de estado de diálogo | Manter o dicionário slot-valor ao longo dos turnos do diálogo. |
| Slot | Unidade de intenção do usuário | Parâmetro nomeado de que o backend precisa (culinária, data). |
| Domínio | A área da tarefa | Restaurante, hotel, táxi — conjuntos de slots. |
| JGA | Joint Goal Accuracy | Fração de turnos em que todos os slots estão corretos. Tudo ou nada. |
| MultiWOZ | O benchmark | Dataset WOZ multi-domínio; avaliação padrão de DST. |
| DST livre de ontologia | Sem schema | Gerar nomes e valores de slots diretamente, sem lista fixa. |
| Correção | "Na verdade..." | Turno que sobrescreve um slot preenchido anteriormente. |

## Leitura adicional

- [Budzianowski et al. (2018). MultiWOZ — A Large-Scale Multi-Domain Wizard-of-Oz](https://arxiv.org/abs/1810.00278) — o benchmark canônico.
- [Feng et al. (2023). Towards LLM-driven Dialogue State Tracking (LDST)](https://arxiv.org/abs/2310.14970) — ajuste de instruções LLaMA + LoRA para DST.
- [Heck et al. (2020). TripPy — A Triple Copy Strategy for Value Independent Neural Dialog State Tracking](https://arxiv.org/abs/2005.02877) — o cavalo de batalha de DST baseado em cópia.
- [King, Flanigan (2024). Unsupervised End-to-End Task-Oriented Dialogue with LLMs](https://arxiv.org/abs/2404.10753) — TOD não supervisionado baseado em EM.
- [MultiWOZ leaderboard](https://github.com/budzianowski/multiwoz) — resultados canônicos de DST.
