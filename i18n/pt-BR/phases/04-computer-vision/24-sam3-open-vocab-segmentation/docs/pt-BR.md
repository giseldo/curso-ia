# SAM 3 e Segmentação de Vocabulário Aberto

> Dê a um modelo um prompt de texto e uma imagem e receba máscaras para todo objeto correspondente. O SAM 3 transformou isso em um único passo forward.

**Tipo:** Usar + Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 07 (U-Net), Fase 4 Lição 08 (Mask R-CNN), Fase 4 Lição 18 (CLIP)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir SAM (apenas prompts visuais), Grounded SAM / SAM 2 (detector + SAM) e SAM 3 (prompts de texto nativos via Promptable Concept Segmentation)
- Explicar a arquitetura do SAM 3: backbone compartilhado + detector de imagem + rastreador de vídeo baseado em memória + cabeça de presença + design desacoplado detector-rastreador
- Usar a integração do SAM 3 no `transformers` da Hugging Face para detecção, segmentação e rastreamento de vídeo guiados por texto
- Escolher entre SAM 3, Grounded SAM 2, YOLO-World e SAM-MI com base em latência, complexidade de conceito e alvo de implantação

## O problema

O SAM de 2023 era um modelo apenas de prompt visual: você clica em um ponto ou desenha uma caixa e ele retorna uma máscara. Para "me dê todas as laranjas nesta foto", você precisava de um detector (Grounding DINO) para produzir caixas e depois do SAM para segmentar cada uma. O Grounded SAM transformou isso em um pipeline, mas era uma cascata de dois modelos congelados com acúmulo inevitável de erros.

O SAM 3 (Meta, nov de 2025, ICLR 2026) colapsou a cascata. Ele aceita um sintagma nominal curto ou uma imagem exemplar como prompt e retorna todas as máscaras correspondentes e IDs de instância em um único passo forward. Isso é **Promptable Concept Segmentation (PCS)**. Combinado com a atualização Object Multiplex de março de 2026 (SAM 3.1), ele rastreia múltiplas instâncias do mesmo conceito através do vídeo com eficiência.

Esta lição trata da mudança estrutural que isso representa. Segmentação 2D, detecção e ancoragem texto-imagem se fundiram em um único modelo. A pergunta de produção não é mais "qual pipeline eu encadeio" e sim "qual modelo promptável atende meu caso de uso de ponta a ponta".

## O conceito

### As três gerações

```mermaid
flowchart LR
    subgraph SAM1["SAM (2023)"]
        A1["Image + point/box prompt"] --> A2["ViT encoder"] --> A3["Mask decoder"]
        A3 --> A4["Mask for that prompt"]
    end
    subgraph GSAM2["Grounded SAM 2 (2024)"]
        B1["Text"] --> B2["Grounding DINO"] --> B3["Boxes"] --> B4["SAM 2"] --> B5["Masks + tracking"]
        B6["Image"] --> B2
        B6 --> B4
    end
    subgraph SAM3["SAM 3 (2025)"]
        C1["Text OR image exemplar"] --> C2["Shared backbone"]
        C3["Image"] --> C2
        C2 --> C4["Image detector + memory tracker<br/>+ presence head"]
        C4 --> C5["All matching masks<br/>+ instance IDs"]
    end

    style SAM1 fill:#e5e7eb,stroke:#6b7280
    style GSAM2 fill:#fef3c7,stroke:#d97706
    style SAM3 fill:#dcfce7,stroke:#16a34a
```

### Promptable Concept Segmentation

Um "prompt de conceito" é um sintagma nominal curto (`"yellow school bus"`, `"striped red umbrella"`, `"hand holding a mug"`) ou uma imagem exemplar. O modelo retorna máscaras de segmentação para toda instância na imagem que corresponde ao conceito, além de um ID de instância único por correspondência.

Isso difere do SAM clássico de prompt visual de três maneiras:

1. Não exige prompting por instância — um prompt de texto retorna todas as correspondências.
2. Vocabulário aberto — o conceito pode ser qualquer coisa descritível em linguagem natural.
3. Retorna múltiplas instâncias de uma vez em vez de uma máscara por prompt.

### Peças arquiteturais principais

- **Backbone compartilhado** — um único ViT processa a imagem. Tanto a cabeça do detector quanto o rastreador baseado em memória leem dele.
- **Cabeça de presença (Presence head)** — prevê se o conceito está presente na imagem. Desacopla "isso está aqui?" de "onde está?". Reduz falsos positivos em conceitos ausentes.
- **Detector-rastreador desacoplado** — detecção em nível de imagem e rastreamento em nível de vídeo têm cabeças separadas para não interferirem entre si.
- **Banco de memória** — armazena features por instância entre quadros para rastreamento de vídeo (mesmo mecanismo usado pelo SAM 2).

### Treinamento em escala

O SAM 3 foi treinado em **4 milhões de conceitos únicos** gerados por um motor de dados que anota e corrige iterativamente usando IA + revisão humana. O novo **benchmark SA-CO** contém 270K conceitos únicos, 50x maior que benchmarks anteriores. O SAM 3 atinge 75-80% do desempenho humano no SA-CO e dobra sistemas existentes em PCS de imagem + vídeo.

### SAM 3.1 Object Multiplex

Atualização de março de 2026: **Object Multiplex** introduz um mecanismo de memória compartilhada para rastreamento conjunto de muitas instâncias do mesmo conceito de uma só vez. Antes, rastrear N instâncias significava N bancos de memória separados. O Multiplex colapsa isso em uma memória compartilhada com consultas por instância. Resultado: rastreamento multiobjeto substancialmente mais rápido sem sacrificar acurácia.

### Onde o Grounded SAM ainda importa em 2026

- Quando você precisa de um detector de vocabulário aberto específico plugado no lugar (DINO-X, Florence-2).
- Quando a licença do SAM 3 (com acesso restrito no HF) é um bloqueio.
- Quando você precisa de mais controle sobre o limiar do detector do que o SAM 3 expõe.
- Para trabalho de pesquisa / ablação no componente detector.

Pipelines modulares ainda têm lugar. Para a maioria dos trabalhos em produção, o SAM 3 é a resposta mais simples.

### YOLO-World vs SAM 3

- **YOLO-World** — apenas detector de vocabulário aberto (sem máscaras). Tempo real. Melhor quando você precisa de caixas a alto fps.
- **SAM 3** — segmentação completa + rastreamento. Mais lento, porém saída mais rica.

Divisão em produção: YOLO-World para pipelines rápidos apenas de detecção (navegação robótica, painéis rápidos), SAM 3 para qualquer coisa que precise de máscaras ou rastreamento.

### Eficiência do SAM-MI

O SAM-MI (2025-2026) endereça o gargalo do decoder do SAM. Ideias principais:

- **Prompting esparso de pontos** — usa poucos pontos bem escolhidos em vez de prompts densos; reduz chamadas ao decoder em 96%.
- **Agregação rasa de máscaras** — funde predições grosseiras de máscara em uma máscara mais nítida.
- **Injeção desacoplada de máscara** — o decoder recebe features de máscara pré-computadas em vez de rodar novamente.

Resultado: aceleração de ~1,6× sobre o Grounded-SAM em benchmarks de vocabulário aberto.

### Formato de saída para os três modelos

Todos retornam a mesma estrutura geral (caixas + rótulos + pontuações + máscaras + IDs), o que é útil — seu pipeline downstream não precisa ramificar dependendo de qual modelo rodou.

```figure
cv3-open-vocab
```

## Construa na prática

### Passo 1: Construção de prompt

Construa um auxiliar que transforma uma frase do usuário em uma lista de prompts de conceito do SAM 3. Esta é a fronteira onde "o que o usuário digitou" encontra "o que o modelo consome".

```python
def split_concepts(sentence):
    """
    Divisor heurístico para prompts multiconceito.
    Retorna lista de sintagmas nominais curtos.
    """
    for sep in [",", ";", "and", "or", "&"]:
        if sep in sentence:
            parts = [p.strip() for p in sentence.replace("and ", ",").split(",")]
            return [p for p in parts if p]
    return [sentence.strip()]

print(split_concepts("cats, dogs and balloons"))
```

O SAM 3 aceita um conceito por passo forward; para consultas multiconceito, faça um loop ou processe em batch.

### Passo 2: Auxiliares de pós-processamento

Transforme as saídas brutas do SAM 3 em uma lista limpa de detecções que obedecem ao nosso contrato de pipeline da Fase 4 Lição 16.

```python
from dataclasses import dataclass
from typing import List

@dataclass
class ConceptDetection:
    concept: str
    instance_id: int
    box: tuple          # (x1, y1, x2, y2)
    score: float
    mask_rle: str       # codificada em run-length


def rle_encode(binary_mask):
    flat = binary_mask.flatten().astype("uint8")
    runs = []
    prev, count = flat[0], 0
    for v in flat:
        if v == prev:
            count += 1
        else:
            runs.append((int(prev), count))
            prev, count = v, 1
    runs.append((int(prev), count))
    return ";".join(f"{v}x{c}" for v, c in runs)
```

RLE mantém os payloads de resposta pequenos mesmo para muitas máscaras de alta resolução. O mesmo formato funciona em SAM 2, SAM 3 e Grounded SAM 2.

### Passo 3: Uma interface unificada de segmentação de vocabulário aberto

Envolva qualquer backend que você tenha (SAM 3, Grounded SAM 2, YOLO-World + SAM 2) atrás de um único método. Seu código downstream não muda quando o backend muda.

```python
from abc import ABC, abstractmethod
import numpy as np

class OpenVocabSeg(ABC):
    @abstractmethod
    def detect(self, image: np.ndarray, concept: str) -> List[ConceptDetection]:
        ...


class StubOpenVocabSeg(OpenVocabSeg):
    """
    Stub determinístico usado para testes de pipeline quando modelos reais não estão carregados.
    """
    def detect(self, image, concept):
        h, w = image.shape[:2]
        return [
            ConceptDetection(
                concept=concept,
                instance_id=0,
                box=(w * 0.2, h * 0.3, w * 0.5, h * 0.8),
                score=0.89,
                mask_rle="0x100;1x50;0x200",
            ),
            ConceptDetection(
                concept=concept,
                instance_id=1,
                box=(w * 0.55, h * 0.25, w * 0.85, h * 0.75),
                score=0.74,
                mask_rle="0x80;1x40;0x220",
            ),
        ]
```

A subclasse real `SAM3OpenVocabSeg` envolveria `transformers.Sam3Model` e `Sam3Processor`.

### Passo 4: Uso do SAM 3 no Hugging Face (referência)

Para o modelo real, a integração com `transformers`:

```python
from transformers import Sam3Processor, Sam3Model
import torch

processor = Sam3Processor.from_pretrained("facebook/sam3")
model = Sam3Model.from_pretrained("facebook/sam3").eval()

inputs = processor(images=pil_image, return_tensors="pt")
inputs = processor.set_text_prompt(inputs, "yellow school bus")

with torch.no_grad():
    outputs = model(**inputs)

masks = processor.post_process_masks(
    outputs.masks, inputs.original_sizes, inputs.reshaped_input_sizes
)
boxes = outputs.boxes
scores = outputs.scores
```

Um prompt, todas as correspondências retornadas em uma única chamada.

### Passo 5: Medir o que o Grounded SAM 2 dava de graça

Um benchmark honesto: o que acontece quando você substitui o Grounded SAM 2 pelo SAM 3 em um pipeline real?

- Latência: o SAM 3 economiza um passo forward (sem detector separado), mas o modelo em si é mais pesado; geralmente neutro ou com leve ganho de velocidade.
- Acurácia: o SAM 3 é substancialmente melhor em conceitos raros ou composicionais ("striped red umbrella"). Semelhante em conceitos comuns de uma palavra.
- Flexibilidade: o Grounded SAM 2 permite trocar detectores (DINO-X, Florence-2, Grounding DINO 1.5); o SAM 3 é monolítico.

Conclusão: o SAM 3 é o padrão para segmentação de vocabulário aberto em 2026. O Grounded SAM 2 ainda é a resposta certa quando você precisa de flexibilidade de detector ou termos de licença diferentes.

## Use na prática

Padrões de implantação em produção:

- **Anotação em tempo real** — SAM 3 + recurso de rótulo-como-prompt-de-texto do CVAT. Anotadores selecionam um nome de rótulo; o SAM 3 pré-rotula cada instância correspondente. Revise e corrija.
- **Análise de vídeo** — SAM 3.1 Object Multiplex para rastreamento multiobjeto; alimente quadros ao rastreador baseado em memória.
- **Robótica** — SAM 3 para manipulação de vocabulário aberto ("pegue a xícara vermelha"); roda como uma primitiva de planejamento.
- **Imagem médica** — SAM 3 com fine-tuning em conceitos médicos; exige solicitação de acesso no HF.

A Ultralytics envolve o SAM 3 em seu pacote Python:

```python
from ultralytics import SAM

model = SAM("sam3.pt")
results = model(image_path, prompts="yellow school bus")
```

Mesma interface que YOLO e SAM 2.

## Entregue

Esta lição produz:

- `outputs/prompt-open-vocab-stack-picker.md` — um prompt que escolhe entre SAM 3 / Grounded SAM 2 / YOLO-World / SAM-MI com base em latência, complexidade de conceito e licenciamento.
- `outputs/skill-concept-prompt-designer.md` — uma skill que transforma falas de usuários em prompts de conceito bem-formados para o SAM 3 (divisão, desambiguação, fallbacks).

## Exercícios

1. **(Fácil)** Execute o SAM 3 em 10 imagens com prompts de conceito à sua escolha. Compare com SAM 2 + Grounding DINO 1.5 nas mesmas imagens. Reporte quais conceitos cada modelo perdeu.
2. **(Médio)** Construa uma interface "clique para incluir / clique para excluir" sobre o SAM 3: um prompt de texto retorna instâncias candidatas; o usuário clica para manter quais contam como positivas. Emita o conjunto final de conceitos como JSON.
3. **(Difícil)** Faça fine-tuning do SAM 3 em um conjunto personalizado de conceitos (ex.: 5 tipos de componentes eletrônicos) com 20 imagens rotuladas cada. Compare com o SAM 3 zero-shot no mesmo conjunto de teste; meça a melhoria de IoU de máscara.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Segmentação de vocabulário aberto | "Segmentar por texto" | Produzir máscaras para objetos descritos em linguagem natural, não um conjunto fixo de rótulos |
| PCS | "Promptable Concept Segmentation" | Tarefa central do SAM 3 — dado um sintagma nominal ou imagem exemplar, segmentar todas as instâncias correspondentes |
| Prompt de conceito | "A entrada de texto" | Sintagma nominal curto ou imagem exemplar; não uma frase completa |
| Cabeça de presença | "Está aqui?" | Módulo do SAM 3 que decide se o conceito existe na imagem antes da localização |
| SA-CO | "Benchmark do SAM 3" | Benchmark de segmentação de vocabulário aberto com 270K conceitos; 50x maior que benchmarks anteriores |
| Object Multiplex | "Atualização SAM 3.1" | Rastreamento multiobjeto com memória compartilhada; rastreamento conjunto rápido de muitas instâncias |
| Grounded SAM 2 | "Pipeline modular" | Cascata Detector + SAM 2; ainda relevante quando a troca de detector importa |
| SAM-MI | "Variante eficiente do SAM" | Mask Injection para aceleração de 1,6x sobre o Grounded-SAM |

## Leitura complementar

- [SAM 3: Segment Anything with Concepts (arXiv 2511.16719)](https://arxiv.org/abs/2511.16719)
- [SAM 3.1 Object Multiplex (Meta AI, March 2026)](https://ai.meta.com/blog/segment-anything-model-3/)
- [SAM 3 model page on Hugging Face](https://huggingface.co/facebook/sam3)
- [Grounded SAM 2 tutorial (PyImageSearch)](https://pyimagesearch.com/2026/01/19/grounded-sam-2-from-open-set-detection-to-segmentation-and-tracking/)
- [Ultralytics SAM 3 docs](https://docs.ultralytics.com/models/sam-3/)
- [SAM3-I: Instruction-aware SAM (arXiv 2512.04585)](https://arxiv.org/abs/2512.04585)
