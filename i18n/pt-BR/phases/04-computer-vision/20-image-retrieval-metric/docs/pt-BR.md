# Recuperação de Imagens e Aprendizado de Métrica

> Um sistema de recuperação classifica candidatos por uma distância no espaço de embeddings. O aprendizado de métrica é a disciplina de moldar esse espaço para que as distâncias signifiquem o que você deseja.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 14 (ViT), Fase 4 Lição 18 (CLIP)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Explicar perdas de aprendizado de métrica baseadas em triplet, contrastiva e por proxy, e escolher a certa para um determinado dataset
- Implementar normalização L2 e similaridade de cosseno corretamente e auditar a diferença entre recuperação de "mesmo item" e "mesma classe"
- Construir um índice FAISS, consultá-lo por texto e por imagem, e reportar recall@K para um conjunto de consultas retido
- Usar DINOv2, CLIP e SigLIP como backbones de embedding prontos para uso e saber quando cada um vence

## O problema

A recuperação está em toda parte na visão em produção: detecção de duplicatas, busca reversa de imagens, busca visual ("encontre produtos similares"), reidentificação facial, re-ID de pessoas para vigilância, correspondência em nível de instância para e-commerce. A pergunta de produto é sempre a mesma: "dada esta imagem de consulta, classifique meu catálogo."

Duas decisões de projeto moldam todo o sistema. O embedding — qual modelo produz os vetores. O índice — como encontrar vizinhos mais próximos em escala. Ambos são commodities em 2026 (DINOv2 para o embedding, FAISS para o índice), o que eleva a régua: a parte difícil é definir *o que conta como similar* para a sua aplicação e, em seguida, moldar o espaço de embedding para que as distâncias correspondam.

Essa modelagem é o aprendizado de métrica. É uma disciplina pequena, mas de altíssima alavancagem.

## O conceito

### Recuperação em um relance

```mermaid
flowchart LR
    Q["Query image<br/>or text"] --> ENC["Encoder"]
    ENC --> EMB["Query embedding"]
    EMB --> IDX["FAISS index"]
    CAT["Catalogue images"] --> ENC2["Encoder (same)"] --> IDX_BUILD["Build index"]
    IDX_BUILD --> IDX
    IDX --> RANK["Top-k nearest<br/>by cosine / L2"]
    RANK --> OUT["Ranked results"]

    style ENC fill:#dbeafe,stroke:#2563eb
    style IDX fill:#fef3c7,stroke:#d97706
    style OUT fill:#dcfce7,stroke:#16a34a
```

### As quatro famílias de perda

| Perda | Exige | Prós | Contras |
|-------|-------|------|---------|
| **Contrastiva** | (âncora, positivo) + negativos | Simples, funciona com qualquer rótulo de par | Lenta para convergir sem muitos negativos |
| **Triplet** | (âncora, positivo, negativo) | Intuitiva; controle direto da margem | Mineração de tripletos difíceis é cara |
| **NT-Xent / InfoNCE** | Pares + negativos minerados do batch | Escala para batches grandes | Precisa de batch grande ou fila de momento |
| **Baseada em Proxy (ProxyNCA)** | Apenas rótulos de classe | Rápida, estável, sem mineração | Pode sofrer overfitting nos proxies em datasets pequenos |

Para a maioria dos casos de uso em produção, comece com um backbone pré-treinado e só adicione um fine-tuning de aprendizado de métrica se os embeddings prontos tiverem desempenho abaixo do esperado no seu conjunto de teste.

### Perda Triplet formalmente

```math
L = \max\left(0, \lVert f(a) - f(p) \rVert^2 - \lVert f(a) - f(n) \rVert^2 + \text{margin}\right)
```

Puxe a âncora `a` para perto do positivo `p`, empurre-a para longe do negativo `n`, com uma `margin` que garante uma folga. A estrutura de três imagens se generaliza para qualquer ordenação de similaridade.

A mineração importa: tripletos fáceis (`n` já longe de `a`) contribuem com perda zero; apenas tripletos difíceis ensinam a rede. A mineração semi-difícil (`n` mais distante que `p`, mas dentro da margem) é a receita do FaceNet de 2016 e ainda domina.

### Similaridade de cosseno vs L2

Duas métricas, duas convenções:

- **Cosseno**: ângulo entre vetores. Exige embeddings L2-normalizados.
- **L2**: distância euclidiana. Funciona em embeddings brutos ou normalizados, mas geralmente é pareada com L2-normalizado + L2 ao quadrado.

Para a maioria das redes modernas as duas são equivalentes: `||a - b||^2 = 2 - 2 cos(a, b)` quando `||a|| = ||b|| = 1`. Escolha a convenção que corresponde ao treinamento do seu embedding; misturá-las muda silenciosamente o que "mais próximo" significa.

### Recall@K

A métrica padrão de recuperação:

```text
recall@K = fração de consultas em que pelo menos uma correspondência correta está nos K primeiros resultados
```

Reporte recall@1, @5, @10 lado a lado. Um recall@10 acima de 0,95 com recall@1 abaixo de 0,5 significa que o espaço de embedding tem a estrutura certa, mas o ranqueamento é ruidoso — tente fine-tuning mais longo ou uma etapa de re-ranqueamento.

Para detecção de duplicatas, precision@K importa mais porque todo falso positivo é um erro visível ao usuário. Para busca visual, recall@K é o sinal do produto.

### FAISS em um parágrafo

Facebook AI Similarity Search. A biblioteca de facto para busca de vizinhos mais próximos. Três escolhas de índice:

- `IndexFlatIP` / `IndexFlatL2` — força bruta, exato, sem treinamento. Use até ~1M de vetores.
- `IndexIVFFlat` — particiona em K células, busca apenas nas poucas células mais próximas. Aproximado, rápido, precisa de dados de treinamento.
- `IndexHNSW` — baseado em grafo, mais rápido para muitas consultas, índice grande.

Para 100k vetores você provavelmente quer `IndexFlatIP` em similaridade de cosseno. Para 10M você quer `IndexIVFFlat`. Para 100M+ combinado com quantização de produto (`IndexIVFPQ`).

### Recuperação em nível de instância vs nível de categoria

Dois problemas muito diferentes com o mesmo nome:

- **Nível de categoria** — "encontre gatos no meu catálogo." Similaridade condicionada à classe; embeddings CLIP / DINOv2 prontos funcionam bem.
- **Nível de instância** — "encontre *este produto exato* no meu catálogo." Exige discriminação refinada entre objetos visualmente similares da mesma classe; embeddings prontos têm desempenho inferior; fine-tuning com aprendizado de métrica faz diferença.

Sempre pergunte qual dos dois você está resolvendo antes de escolher um modelo.

```figure
metric-embedding
```

## Construa na prática

### Passo 1: Perda Triplet

```python
import torch
import torch.nn.functional as F

def triplet_loss(anchor, positive, negative, margin=0.2):
    d_ap = F.pairwise_distance(anchor, positive, p=2)
    d_an = F.pairwise_distance(anchor, negative, p=2)
    return F.relu(d_ap - d_an + margin).mean()
```

Uma linha. Funciona em embeddings L2-normalizados ou brutos.

### Passo 2: Mineração semi-difícil

Dado um batch de embeddings e rótulos, encontre o negativo semi-difícil mais difícil para cada âncora.

```python
def semi_hard_negatives(emb, labels, margin=0.2):
    dist = torch.cdist(emb, emb)
    same_class = labels[:, None] == labels[None, :]
    diff_class = ~same_class
    N = emb.size(0)

    positives = dist.clone()
    positives[~same_class] = float("-inf")
    positives.fill_diagonal_(float("-inf"))
    pos_idx = positives.argmax(dim=1)

    semi_hard = dist.clone()
    semi_hard[same_class] = float("inf")
    d_ap = dist[torch.arange(N), pos_idx].unsqueeze(1)
    semi_hard[dist <= d_ap] = float("inf")
    neg_idx = semi_hard.argmin(dim=1)

    fallback_mask = semi_hard[torch.arange(N), neg_idx] == float("inf")
    if fallback_mask.any():
        hardest = dist.clone()
        hardest[same_class] = float("inf")
        neg_idx = torch.where(fallback_mask, hardest.argmin(dim=1), neg_idx)
    return pos_idx, neg_idx
```

Cada âncora recebe o positivo mais difícil dentro da classe e um negativo semi-difícil que está mais longe que o positivo, mas dentro da margem.

### Passo 3: Recall@K

```python
def recall_at_k(query_emb, gallery_emb, query_labels, gallery_labels, k=1):
    sim = query_emb @ gallery_emb.T
    _, top_k = sim.topk(k, dim=-1)
    matches = (gallery_labels[top_k] == query_labels[:, None]).any(dim=-1)
    return matches.float().mean().item()
```

Top-k por produto interno em embeddings L2-normalizados equivale a top-k por cosseno. Reporte a proporção média de consultas com pelo menos um vizinho correto.

### Passo 4: Juntando tudo

```python
import torch
import torch.nn as nn
from torch.optim import Adam

class Encoder(nn.Module):
    def __init__(self, in_dim=128, emb_dim=64):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, 128), nn.ReLU(),
            nn.Linear(128, emb_dim),
        )

    def forward(self, x):
        return F.normalize(self.net(x), dim=-1)

torch.manual_seed(0)
num_classes = 6
protos = F.normalize(torch.randn(num_classes, 128), dim=-1)

def sample_batch(bs=32):
    labels = torch.randint(0, num_classes, (bs,))
    x = protos[labels] + 0.15 * torch.randn(bs, 128)
    return x, labels

enc = Encoder()
opt = Adam(enc.parameters(), lr=3e-3)

for step in range(200):
    x, y = sample_batch(32)
    emb = enc(x)
    pos_idx, neg_idx = semi_hard_negatives(emb, y)
    loss = triplet_loss(emb, emb[pos_idx], emb[neg_idx])
    opt.zero_grad(); loss.backward(); opt.step()
```

Após algumas centenas de passos, os clusters de embedding formam um cluster por classe.

## Use na prática

Stacks de produção em 2026:

- **DINOv2 + FAISS** — recuperação visual de uso geral. Funciona pronto para uso.
- **CLIP + FAISS** — quando as consultas são texto.
- **DINOv2 com fine-tuning + FAISS** — recuperação em nível de instância, re-ID facial, moda, e-commerce.
- **Milvus / Weaviate / Qdrant** — wrappers de bancos vetoriais gerenciados em torno de FAISS ou HNSW.

Para recuperação de instâncias SOTA, a receita é: backbone DINOv2, adicionar uma cabeça de embedding, fazer fine-tuning com perda triplet ou InfoNCE em pares rotulados por instância e indexar no FAISS.

## Entregue

Esta lição produz:

- `outputs/prompt-retrieval-loss-picker.md` — um prompt que escolhe triplet / InfoNCE / ProxyNCA para um determinado problema de recuperação.
- `outputs/skill-recall-at-k-runner.md` — uma skill que escreve um harness limpo de avaliação para recall@K com divisões treino/val/galeria e contrato de dados adequado.

## Exercícios

1. **(Fácil)** Execute o exemplo didático acima. Plote os embeddings com PCA antes e depois do treinamento para ver os seis clusters se formarem.
2. **(Médio)** Adicione uma implementação de perda ProxyNCA: um "proxy" aprendido por classe, entropia cruzada padrão sobre a similaridade de cosseno. Compare a velocidade de convergência vs perda triplet nos dados didáticos.
3. **(Difícil)** Pegue 1.000 imagens de validação do ImageNet, faça o embedding com DINOv2 via HuggingFace, construa um índice flat do FAISS e reporte recall@{1, 5, 10} contra as mesmas imagens como consultas (deve ser 1.0) e contra uma divisão retida com rótulos do ImageNet como verdade de base.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Aprendizado de métrica | "Moldar o espaço" | Treinar um encoder para que distâncias em seu espaço de saída reflitam uma similaridade alvo |
| Perda Triplet | "Puxar e empurrar" | $L = \max(0, d(a, p) - d(a, n) + \text{margin})$; a perda canônica de aprendizado de métrica |
| Mineração semi-difícil | "Negativos úteis" | Negativos mais distantes da âncora que o positivo, mas dentro da margem; empiricamente os mais informativos |
| Perda baseada em proxy | "Protótipos de classe" | Um proxy aprendido por classe; entropia cruzada sobre a similaridade aos proxies; sem mineração de pares |
| Recall@K | "Taxa de acerto Top-K" | Fração de consultas com pelo menos um resultado correto no top K |
| Recuperação de instância | "Encontre esta coisa exata" | Correspondência refinada; features prontas geralmente têm desempenho inferior |
| FAISS | "A biblioteca de NN" | Biblioteca de vizinhos mais próximos do Facebook; suporta índices exatos e aproximados |
| HNSW | "Índice em grafo" | Hierarchical navigable small world; NN aproximado rápido com baixo overhead de memória |

## Leitura complementar

- [FaceNet: A Unified Embedding for Face Recognition (Schroff et al., 2015)](https://arxiv.org/abs/1503.03832) — o artigo da perda triplet / mineração semi-difícil
- [In Defense of the Triplet Loss for Person Re-Identification (Hermans et al., 2017)](https://arxiv.org/abs/1703.07737) — guia prático para fine-tuning com triplet
- [FAISS documentation](https://github.com/facebookresearch/faiss/wiki) — cada índice, cada trade-off
- [SMoT: Metric Learning Taxonomy (Kim et al., 2021)](https://arxiv.org/abs/2010.06927) — levantamento de perdas modernas e suas conexões
