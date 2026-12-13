# Visão Autossupervisionada — SimCLR, DINO, MAE

> Rótulos são o gargalo da visão supervisionada. O pré-treinamento autossupervisionado os remove: aprenda features visuais com 100M de imagens não rotuladas e faça fine-tuning em 10 mil rotuladas.

**Tipo:** Aprender + Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 04 (Classificação de Imagens), Fase 4 Lição 14 (ViT)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Traçar as três grandes famílias autossupervisionadas — contrastiva (SimCLR), professor-aluno (DINO), reconstrução mascarada (MAE) — e enunciar o que cada uma otimiza
- Implementar uma perda InfoNCE do zero e explicar por que um batch de 512 funciona, mas um batch de 32 falha
- Explicar por que a taxa de mascaramento de 75% do MAE não é arbitrária e como ela difere dos 15% do BERT para texto
- Usar checkpoints ImageNet do DINOv2 ou MAE para linear probing e recuperação zero-shot

## O problema

O ImageNet supervisionado tem 1,3M de imagens rotuladas, o que custou cerca de US$ 10M para anotar. Datasets médicos e industriais são menores e ainda mais caros de rotular. Toda equipe de visão se pergunta: podemos pré-treinar em dados baratos e não rotulados — quadros do YouTube, rastreamentos da web, imagens de webcam, varreduras de satélite — e depois fazer fine-tuning em um conjunto pequeno e rotulado?

O aprendizado autossupervisionado é a resposta. Um ViT autossupervisionado moderno treinado no LAION ou JFT atinge ou supera a acurácia do ImageNet supervisionado quando ajustado (fine-tuned). Ele também transfere melhor para tarefas downstream (detecção, segmentação, profundidade) do que o pré-treinamento supervisionado. DINOv2 (Meta, 2023) e MAE (Meta, 2022) são os padrões atuais de produção para features visuais transferíveis.

A mudança conceitual é que a tarefa pretexto — aquilo que o modelo é treinado para fazer — não precisa ser a tarefa downstream. O que importa é que ela force o modelo a aprender features úteis. Prever a cor de imagens em escala de cinza, rotacionar imagens e pedir ao modelo para classificar a rotação, mascarar patches e reconstruí-los — tudo isso funcionou. As três abordagens que escalam são aprendizado contrastivo, destilação professor-aluno e reconstrução mascarada.

## O conceito

### Três famílias

```mermaid
flowchart LR
    A["Contrastive<br/>SimCLR, MoCo, CLIP"] --> AT["positive pairs<br/>(same image, 2 augs)<br/>pulled together,<br/>negatives pushed apart"]
    B["Teacher-student<br/>DINO, BYOL, iBOT"] --> BT["student predicts<br/>teacher's output;<br/>teacher is EMA of student"]
    C["Masked reconstruction<br/>MAE, BEiT, SimMIM"] --> CT["mask 75% of patches;<br/>reconstruct pixel or<br/>token targets"]

    style A fill:#dbeafe,stroke:#2563eb
    style B fill:#fef3c7,stroke:#d97706
    style C fill:#dcfce7,stroke:#16a34a
```

### Aprendizado contrastivo (SimCLR)

Pegue uma imagem, aplique duas data augmentations aleatórias, obtenha duas visões. Passe ambas pelo mesmo encoder mais uma cabeça de projeção. Minimize uma perda que diz "esses dois embeddings devem ficar próximos" e "este embedding deve ficar longe dos embeddings de todas as outras imagens no batch".

```text
Perda para o par positivo (z_i, z_j) entre 2N visões por batch:

   L_ij = -log( exp(sim(z_i, z_j) / tau) / sum_k in batch \ {i} exp(sim(z_i, z_k) / tau) )

sim = similaridade de cosseno
tau = temperatura (0.1 padrão)
```

Esta é a perda InfoNCE. Ela exige muitos negativos por positivo, então o tamanho do batch importa — o SimCLR precisa de 512-8192. O MoCo introduziu uma fila de momento (momentum queue) de batches passados para desacoplar a contagem de negativos do tamanho do batch.

### Professor-aluno (DINO)

Duas redes com a mesma arquitetura: aluno e professor. O professor é uma média móvel exponencial (EMA) dos pesos do aluno. Ambos veem visões aumentadas da imagem. A saída do aluno é treinada para corresponder à do professor — sem negativos explícitos.

```text
loss = CE( student_output(view_1),  teacher_output(view_2) )
     + CE( student_output(view_2),  teacher_output(view_1) )

teacher_weights = m * teacher_weights + (1 - m) * student_weights   (m ≈ 0.996)
```

Por que ele não colapsa para "prever uma constante": a saída do professor é centralizada (subtrai-se a média por dimensão) e aguçada (divide-se por uma temperatura pequena). A centralização impede que uma dimensão domine; o aguçamento impede o colapso da saída para uma distribuição uniforme.

DINO é o que o DINOv2 escala, em 142M de imagens curadas. As features resultantes são o estado da arte atual para recuperação visual zero-shot e predição densa.

### Reconstrução mascarada (MAE)

Mascare 75% dos patches de uma entrada ViT. Passe apenas os 25% visíveis pelo encoder. Um pequeno decoder recebe a saída do encoder mais tokens de máscara nas posições mascaradas, e é treinado para reconstruir os pixels dos patches mascarados.

```text
Encoder:  25% visíveis dos patches -> features
Decoder:  features + mask tokens nas posições mascaradas -> pixels reconstruídos
Loss:     MSE entre pixels reconstruídos e originais apenas nos patches mascarados
```

Escolhas de projeto fundamentais que fazem o MAE funcionar:

- **Taxa de máscara de 75%** — alta. Força o encoder a aprender features semânticas; reconstruir 25% seria quase trivial (pixels vizinhos são tão correlacionados que uma CNN acertaria facilmente).
- **Encoder/decoder assimétrico** — o grande encoder ViT só vê patches visíveis; um decoder pequeno (8 camadas, dimensão 512) cuida da reconstrução. Pré-treinamento 3x mais rápido que o BEiT ingênuo.
- **Alvo de reconstrução no espaço de pixels** — mais simples que o alvo tokenizado do BEiT e funciona melhor em ViT.

Após o pré-treinamento, descarte o decoder. O encoder é o extrator de features.

### Por que 75% e não 15%

O BERT mascara 15% dos tokens. O MAE mascara 75%. A diferença é a densidade de informação.

- A linguagem natural tem alta entropia por token. Prever 15% dos tokens ainda é difícil porque cada posição mascarada tem muitas continuações plausíveis.
- Patches de imagem têm baixa entropia — uma vizinhança não mascarada frequentemente determina os pixels do patch mascarado quase exatamente. Para fazer a predição exigir compreensão semântica, você precisa mascarar agressivamente.

75% é alto o suficiente para que uma simples extrapolação espacial não consiga resolver a tarefa; o encoder precisa representar o conteúdo da imagem.

### Avaliação por linear-probe

Após o pré-treinamento autossupervisionado, a avaliação padrão é um **linear probe**: congele o encoder e treine um único classificador linear no topo sobre rótulos do ImageNet. Reporta a acurácia top-1.

- SimCLR ResNet-50: ~71% (2020)
- DINO ViT-S/16: ~77% (2021)
- MAE ViT-L/16: ~76% (2022)
- DINOv2 ViT-g/14: ~86% (2023)

O linear probe é uma medida pura da qualidade das features; o fine-tuning tipicamente adiciona de 2 a 5 pontos, mas também mistura o efeito do retreinamento da cabeça.

```figure
data-augmentation
```

## Construa na prática

### Passo 1: Pipeline de aumento de dados em duas visões

```python
import torch
import torchvision.transforms as T

two_view_train = lambda: T.Compose([
    T.RandomResizedCrop(96, scale=(0.2, 1.0)),
    T.RandomHorizontalFlip(),
    T.ColorJitter(0.4, 0.4, 0.4, 0.1),
    T.RandomGrayscale(p=0.2),
    T.ToTensor(),
])


class TwoViewDataset(torch.utils.data.Dataset):
    def __init__(self, base):
        self.base = base
        self.aug = two_view_train()

    def __len__(self):
        return len(self.base)

    def __getitem__(self, i):
        img, _ = self.base[i]
        v1 = self.aug(img)
        v2 = self.aug(img)
        return v1, v2
```

Cada `__getitem__` retorna duas visões aumentadas da mesma imagem; rótulos não são necessários.

### Passo 2: Perda InfoNCE

```python
import torch.nn.functional as F

def info_nce(z1, z2, tau=0.1):
    """
    z1, z2: (N, D) embeddings L2-normalizados de visões pareadas
    """
    N, D = z1.shape
    z = torch.cat([z1, z2], dim=0)  # (2N, D)
    sim = z @ z.T / tau              # (2N, 2N)

    mask = torch.eye(2 * N, dtype=torch.bool, device=z.device)
    sim = sim.masked_fill(mask, float("-inf"))

    targets = torch.cat([torch.arange(N, 2 * N), torch.arange(0, N)]).to(z.device)
    return F.cross_entropy(sim, targets)
```

Normalize L2 os embeddings antes de chamar. `tau=0.1` é o padrão do SimCLR; valores menores tornam a perda mais aguda e exigem mais negativos.

### Passo 3: Verificação de sanidade da InfoNCE

```python
z1 = F.normalize(torch.randn(16, 32), dim=-1)
z2 = z1.clone()
loss_same = info_nce(z1, z2, tau=0.1).item()
z2_random = F.normalize(torch.randn(16, 32), dim=-1)
loss_random = info_nce(z1, z2_random, tau=0.1).item()
print(f"InfoNCE with identical pairs:  {loss_same:.3f}")
print(f"InfoNCE with random pairs:     {loss_random:.3f}")
```

Pares idênticos devem gerar uma perda baixa (próxima de 0 para um batch grande e temperatura fria). Pares aleatórios devem gerar $\log(2N-1) \approx \log(31) \approx 3.4$ com um batch de 16 pares.

### Passo 4: Mascaramento estilo MAE

```python
def random_mask_indices(num_patches, mask_ratio=0.75, seed=0):
    g = torch.Generator().manual_seed(seed)
    n_keep = int(num_patches * (1 - mask_ratio))
    perm = torch.randperm(num_patches, generator=g)
    visible = perm[:n_keep]
    masked = perm[n_keep:]
    return visible.sort().values, masked.sort().values


num_patches = 196
visible, masked = random_mask_indices(num_patches, mask_ratio=0.75)
print(f"visible: {len(visible)} / {num_patches}")
print(f"masked:  {len(masked)} / {num_patches}")
```

Simples, rápido e determinístico para uma dada semente. Implementações reais do MAE fazem isso em batch e mantêm máscaras por amostra.

## Use na prática

DINOv2 é o padrão de produção em 2026:

```python
import torch
from transformers import AutoImageProcessor, AutoModel

processor = AutoImageProcessor.from_pretrained("facebook/dinov2-base")
model = AutoModel.from_pretrained("facebook/dinov2-base")
model.eval()

# Embeddings por imagem para recuperação zero-shot
with torch.no_grad():
    inputs = processor(images=[pil_image], return_tensors="pt")
    outputs = model(**inputs)
    embedding = outputs.last_hidden_state[:, 0]  # token CLS
```

O embedding resultante de 768 dimensões é o backbone de pipelines modernos de recuperação de imagens, correspondência densa e transferência zero-shot. O fine-tuning em uma tarefa downstream raramente precisa de mais do que uma cabeça linear.

Para embeddings imagem-texto, SigLIP ou OpenCLIP são os equivalentes; para fine-tuning estilo MAE, o repositório `timm` distribui todos os checkpoints MAE.

## Entregue

Esta lição produz:

- `outputs/prompt-ssl-pretraining-picker.md` — um prompt que escolhe entre SimCLR / MAE / DINOv2 dados o tamanho do dataset, a computação e a tarefa downstream.
- `outputs/skill-linear-probe-runner.md` — uma skill que escreve a avaliação de linear-probe para qualquer encoder congelado + dataset rotulado.

## Exercícios

1. **(Fácil)** Verifique que a perda InfoNCE cai quando você diminui a temperatura para embeddings bem alinhados e sobe quando você diminui a temperatura para embeddings aleatórios. Produza um gráfico `tau in [0.05, 0.1, 0.2, 0.5]` vs perda.
2. **(Médio)** Implemente um buffer de centro estilo DINO. Mostre que sem a centralização, o aluno colapsa para um vetor constante em poucas épocas.
3. **(Difícil)** Treine um MAE no CIFAR-100 usando a TinyUNet da Lição 10 como backbone. Reporte a acurácia de linear-probe em 10, 50 e 200 épocas. Mostre que um linear probe pré-treinado com MAE supera um linear probe supervisionado treinado do zero no mesmo subconjunto de 1.000 imagens.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Autossupervisionado | "Sem rótulos" | Uma tarefa pretexto que produz representações úteis a partir de dados não rotulados |
| Tarefa pretexto | "A tarefa falsa" | O objetivo usado durante o SSL (reconstruir patches, parear visões); descartado após o pré-treinamento |
| Linear probe | "Encoder congelado + cabeça linear" | Avaliação padrão de SSL: treina apenas um classificador linear sobre features congeladas |
| InfoNCE | "Perda contrastiva" | Softmax sobre similaridades de cosseno; o par positivo é a classe alvo, todos os outros são negativos |
| Professor EMA | "Professor por média móvel" | Professor cujos pesos são uma média móvel exponencial dos do aluno; usado por BYOL, MoCo, DINO |
| Taxa de máscara | "% de patches ocultos" | Fração de patches mascarados durante o MAE; 75% para visão, 15% para texto |
| Colapso de representação | "Saída constante" | Falha de SSL em que o encoder gera um vetor constante para todas as entradas; evitado por centralização, aguçamento ou negativos |
| DINOv2 | "Backbone SSL de produção" | ViT autossupervisionado da Meta de 2023; features de imagem de uso geral mais fortes em 2026 |

## Leitura complementar

- [SimCLR (Chen et al., 2020)](https://arxiv.org/abs/2002.05709) — referência de aprendizado contrastivo
- [DINO (Caron et al., 2021)](https://arxiv.org/abs/2104.14294) — professor-aluno com momento, centralização e aguçamento
- [MAE (He et al., 2022)](https://arxiv.org/abs/2111.06377) — pré-treinamento de autoencoder mascarado para ViT
- [DINOv2 (Oquab et al., 2023)](https://arxiv.org/abs/2304.07193) — escalando ViT autossupervisionado para features de produção
