# Fine-Tuning com LoRA e QLoRA

> O fine-tuning completo de um modelo 7B exige 56GB de VRAM. Você não tem isso. Nem a maioria das empresas. O LoRA permite fazer fine-tuning do mesmo modelo em 6GB treinando menos de 1% dos parâmetros. Isso não é uma concessão — ele iguala a qualidade do fine-tuning completo na maioria das tarefas. Todo o ecossistema de fine-tuning de código aberto funciona com esse único truque.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 10, Lição 06 (Instruction Tuning / SFT)
**Tempo:** ~75 minutos
**Relacionado:** A Fase 10 cobre os loops de SFT/DPO do zero. Esta lição conecta esses loops aos toolkits de PEFT de 2026 (PEFT, TRL, Unsloth, Axolotl, LLaMA-Factory).

## Objetivos de aprendizagem

- Implementar LoRA injetando matrizes adaptadoras de baixo posto (A e B) nas camadas de atenção de um modelo pré-treinado
- Calcular a economia de parâmetros do LoRA vs fine-tuning completo: posto $r$ com $d_{\text{model}}$ dimensões treina $2 \cdot r \cdot d$ parâmetros em vez de $d^2$
- Fazer fine-tuning de um modelo usando QLoRA (base quantizada em 4-bit + adaptadores LoRA) para caber na memória de GPUs de consumo
- Mesclar pesos LoRA de volta no modelo base para implantação e comparar velocidade de inferência com e sem adaptadores

## O problema

Você tem um modelo base. Llama 3 8B. Você quer que ele responda tickets de suporte ao cliente com a voz da sua empresa. SFT é a resposta. Mas SFT tem um problema de custo.

O fine-tuning completo atualiza cada parâmetro do modelo. O Llama 3 8B tem 8 bilhões de parâmetros. Em fp16, cada parâmetro ocupa 2 bytes. São 16GB só para carregar os pesos. Durante o treinamento, você também precisa de gradientes (16GB), estados do otimizador para o Adam (32GB para momentum + variância) e ativações. Total: aproximadamente 56GB de VRAM para um único modelo 8B.

Uma A100 80GB mal consegue acomodar isso. Duas A100 custam $3-4/hora em provedores de nuvem. Treinar por 3 épocas em 50.000 exemplos leva 6-10 horas. São $30-40 por experimento. Execute 10 experimentos para acertar os hiperparâmetros e você gastou $400 antes de implantar qualquer coisa.

Escale isso para o Llama 3 70B e os números ficam absurdos. 140GB só para os pesos. Você precisa de um cluster. $100+ por experimento.

Há um problema mais profundo também. O fine-tuning completo modifica cada peso do modelo. Se você fizer fine-tuning em dados de suporte ao cliente, pode degradar as capacidades gerais do modelo. Isso é chamado de esquecimento catastrófico (catastrophic forgetting). O modelo fica melhor na sua tarefa e pior em todo o resto.

Você precisa de um método que treine menos parâmetros, use menos memória e não destrua o conhecimento existente do modelo.

## O conceito

### LoRA: Low-Rank Adaptation

Edward Hu e colegas da Microsoft publicaram o LoRA em junho de 2021. A sacada do artigo: as atualizações de peso durante o fine-tuning têm posto intrínseco baixo (low intrinsic rank). Você não precisa atualizar todos os 16,7 milhões de parâmetros em uma matriz de pesos 4096x4096. A informação útil na atualização pode ser capturada por uma matriz de posto 16 ou 32.

Aqui está a matemática. Uma camada linear padrão computa:

```math
y = Wx
```

Onde $W$ é uma matriz $d_{\text{out}} \times d_{\text{in}}$. Para uma projeção de atenção 4096x4096, são 16.777.216 parâmetros.

O LoRA congela $W$ e adiciona uma decomposição de baixo posto:

```math
y = Wx + BAx
```

Onde $B$ é $(d_{\text{out}} \times r)$ e $A$ é $(r \times d_{\text{in}})$. O posto $r$ é muito menor que $d$ — tipicamente 8, 16 ou 32.

Para $r=16$ em uma camada 4096x4096:
- Parâmetros originais: 4096 x 4096 = 16.777.216
- Parâmetros LoRA: (4096 x 16) + (16 x 4096) = 65.536 + 65.536 = 131.072
- Redução: 131.072 / 16.777.216 = 0,78%

Você está treinando 0,78% dos parâmetros e obtendo 95-100% da qualidade.

```mermaid
graph LR
    X["Entrada x"] --> W["W congelado (d x d)"]
    X --> A["A (r x d)"]
    A --> B["B (d x r)"]
    W --> Plus["+ (mesclar)"]
    B --> Plus
    Plus --> Y["Saída y"]

    style W fill:#1a1a2e,stroke:#e94560,color:#fff
    style A fill:#0f3460,stroke:#16213e,color:#fff
    style B fill:#0f3460,stroke:#16213e,color:#fff
```

$A$ é inicializada com uma Gaussiana aleatória. $B$ é inicializada com zero. Isso significa que a contribuição do LoRA começa em zero — o modelo inicia o treinamento a partir do seu comportamento original e gradualmente aprende a adaptação.

### O Fator de Escala: Alpha

O LoRA introduz um fator de escala $\alpha$ que controla o quanto a atualização de baixo posto afeta a saída:

```math
y = Wx + \frac{\alpha}{r} \cdot BAx
```

Quando $\alpha = r$, a escala é 1x. Quando $\alpha = 2r$ (o padrão comum), a escala é 2x. Esse hiperparâmetro controla a taxa de aprendizado do caminho LoRA independentemente da taxa de aprendizado base.

Orientação prática:
- $\alpha = 2 \cdot \text{rank}$ é uma convenção comum da comunidade (o artigo original usou $\alpha = \text{rank}$ na maioria dos experimentos)
- $\alpha = \text{rank}$ dá escala 1x, conservadora mas estável
- $\alpha$ maior significa atualizações maiores por passo, o que pode acelerar a convergência ou causar instabilidade

### Onde Aplicar LoRA

Um transformer tem muitas camadas lineares. Você não precisa adicionar LoRA a todas elas. O artigo original testou diferentes combinações:

| Camadas Alvo | Params Treináveis (7B) | Qualidade |
|--------------|------------------------|-----------|
| apenas q_proj | 4.7M | Boa |
| q_proj + v_proj | 9.4M | Melhor |
| q_proj + k_proj + v_proj + o_proj | 18.9M | Melhor para atenção |
| Todas lineares (atenção + MLP) | 37.7M | Ganho marginal, 2x params |

O ponto ideal para a maioria das tarefas: `q_proj + v_proj`. Isso mira as projeções de query e value na autoatenção, que controlam ao que o modelo presta atenção e qual informação ele extrai. Adicionar camadas MLP ajuda em tarefas complexas como geração de código, mas dobra a contagem de parâmetros com retornos decrescentes em tarefas mais simples.

### Seleção de Posto (Rank)

O posto $r$ controla a expressividade da adaptação:

| Posto | Params Treináveis (por camada) | Melhor Para |
|-------|--------------------------------|-------------|
| 4 | 32.768 | Classificação simples, sentimento |
| 8 | 65.536 | Q&A de domínio único, resumo |
| 16 | 131.072 | Tarefas multidomínio, seguimento de instruções |
| 32 | 262.144 | Raciocínio complexo, geração de código |
| 64 | 524.288 | Retornos decrescentes para maioria das tarefas |
| 128 | 1.048.576 | Raramente justificado |

Hu et al. mostraram que $r=4$ já captura a maior parte da adaptação para tarefas simples. $r=8$ e $r=16$ são as escolhas mais comuns na prática. Passar de $r=64$ raramente melhora a qualidade e começa a perder a vantagem de memória do LoRA.

### QLoRA: Quantização 4-Bit + LoRA

Tim Dettmers e colegas da Universidade de Washington publicaram o QLoRA em maio de 2023. A ideia: quantizar o modelo base congelado para precisão de 4 bits e depois anexar adaptadores LoRA em fp16 por cima.

Isso muda dramaticamente a equação de memória:

| Método | Memória de Pesos (7B) | Memória de Treino (7B) | GPU Necessária |
|--------|-----------------------|------------------------|----------------|
| Fine-tune completo (fp16) | 14GB | ~56GB | 1x A100 80GB |
| LoRA (base fp16) | 14GB | ~18GB | 1x A100 40GB |
| QLoRA (base 4-bit) | 3.5GB | ~6GB | 1x RTX 3090 24GB |

O QLoRA traz três contribuições técnicas:

**NF4 (Normal Float 4-bit)**: Um novo tipo de dado projetado especificamente para pesos de redes neurais. Pesos de redes neurais seguem aproximadamente uma distribuição normal. O NF4 posiciona seus 16 níveis de quantização nos quantis de uma distribuição normal padrão. Isso é ótimo do ponto de vista da teoria da informação para dados normalmente distribuídos. Perde menos informação do que a quantização uniforme de 4 bits (INT4) ou Float4 padrão.

**Quantização dupla (Double quantization)**: As próprias constantes de quantização consomem memória. Cada bloco de 64 pesos precisa de um fator de escala fp32 (4 bytes). Para um modelo 7B, isso dá 0,4GB extra. A quantização dupla quantiza essas constantes para fp8, reduzindo a sobrecarga para 0,1GB. Pequeno, mas faz diferença.

**Otimizadores paginados (Paged optimizers)**: Durante o treinamento, estados do otimizador (momentum e variância do Adam) podem exceder a memória da GPU em sequências longas. Otimizadores paginados usam a memória unificada da NVIDIA para paginar automaticamente estados do otimizador para a RAM da CPU quando a memória da GPU se esgota, e trazê-los de volta quando necessário. Isso previne quedas por OOM ao custo de alguma vazão.

### A Questão da Qualidade

Reduzir parâmetros ou quantizar a base prejudica a qualidade? Os resultados de múltiplos artigos:

| Método | MMLU (5-shot) | MT-Bench | HumanEval |
|--------|---------------|----------|-----------|
| Fine-tune completo (Llama 2 7B) | 48.3 | 6.72 | 14.6 |
| LoRA r=16 | 47.9 | 6.68 | 14.0 |
| QLoRA r=16 (NF4) | 47.5 | 6.61 | 13.4 |
| QLoRA r=64 (NF4) | 48.1 | 6.70 | 14.2 |

LoRA em $r=16$ fica dentro de 1% do fine-tuning completo na maioria dos benchmarks. QLoRA em $r=16$ perde outra fração de por cento. QLoRA em $r=64$ essencialmente iguala o fine-tuning completo enquanto usa 90% menos memória.

### Custos no Mundo Real

Fine-tuning do Llama 3 8B em 50.000 exemplos (3 épocas):

| Método | GPU | Tempo | Custo |
|--------|-----|-------|-------|
| Fine-tune completo | 2x A100 80GB | 8 horas | ~$32 |
| LoRA r=16 | 1x A100 40GB | 4 horas | ~$8 |
| QLoRA r=16 | 1x RTX 4090 24GB | 6 horas | ~$5 |
| QLoRA r=16 (Unsloth) | 1x RTX 4090 24GB | 2.5 horas | ~$2 |
| QLoRA r=16 | 1x T4 16GB | 12 horas | ~$4 |

QLoRA em uma única GPU de consumo custa menos que um almoço. É por isso que a comunidade de fine-tuning de pesos abertos explodiu em 2023 e por que todo framework de treinamento abaixo traz QLoRA por padrão em 2026.

### A Stack PEFT de 2026

| Framework | O que é | Escolha quando |
|-----------|---------|----------------|
| **Hugging Face PEFT** | A biblioteca canônica de LoRA/QLoRA/DoRA/IA3 | Você quer controle bruto e seu loop de treino já está no `transformers.Trainer` |
| **TRL** | Treinadores de reforço a partir de feedback da HF (SFT, DPO, GRPO, PPO, ORPO) | Você precisa de DPO/GRPO após SFT; construído sobre o PEFT |
| **Unsloth** | Reescrita em kernels Triton da passagem direta/reversa | Você quer aceleração de 2-5x + metade da VRAM sem perda de acurácia; família Llama/Mistral/Qwen |
| **Axolotl** | Wrapper com configuração YAML sobre PEFT + TRL + DeepSpeed + Unsloth | Você quer execuções de treino reproduzíveis e versionadas |
| **LLaMA-Factory** | GUI/CLI/API sobre PEFT + TRL | Você quer fine-tuning sem código; 100+ famílias de modelos suportadas |
| **torchtune** | Receitas nativas em PyTorch, sem dependência de `transformers` | Você quer dependências mínimas e sua organização já padroniza em PyTorch |

Regra prática: uso em pesquisa ou experimento pontual → PEFT. Pipeline de produção repetível → Axolotl com kernels Unsloth habilitados. Prototipagem descartável → LLaMA-Factory.

### Mesclando Adaptadores

Após o treinamento, você tem duas coisas: o modelo base congelado e um pequeno adaptador LoRA (tipicamente 10-100MB). Você pode:

1. **Mantê-los separados**: Carregar o modelo base, carregar o adaptador por cima. Trocar adaptadores para tarefas diferentes. É assim que você serve múltiplas variantes ajustadas a partir de um único modelo base.

2. **Mesclá-los permanentemente**: Calcular $W' = W + (\alpha/r) \cdot BA$ e salvar o resultado como um novo modelo completo. O modelo mesclado tem o mesmo tamanho do original. Nenhuma sobrecarga de inferência. Nenhum adaptador para gerenciar.

Para servir múltiplas tarefas (adaptador de suporte ao cliente, adaptador de código, adaptador de tradução), mantenha-os separados. Para implantar um único modelo especializado, mescle.

Técnicas avançadas de mesclagem para combinar múltiplos adaptadores:

- **TIES-Merging** (Yadav et al. 2023): Poda parâmetros de pequena magnitude, resolve conflitos de sinal e depois mescla. Reduz interferência entre adaptadores.
- **DARE** (Yu et al. 2023): Descarta aleatoriamente parâmetros do adaptador antes de mesclar e reescala o restante. Surpreendentemente eficaz em combinar capacidades.
- **Aritmética de tarefas (Task arithmetic)**: Simplesmente somar ou subtrair pesos de adaptadores. Somar um adaptador de "código" e um de "matemática" frequentemente produz um modelo bom em ambos.

### Quando NÃO fazer Fine-Tuning

Fine-tuning é a terceira opção, não a primeira.

**Primeiro: engenharia de prompt.** Escreva um system prompt melhor. Adicione exemplos few-shot. Use chain-of-thought. Isso não custa nada e leva minutos. Se o prompting te leva a 80% do caminho, você provavelmente não precisa de fine-tuning.

**Segundo: RAG.** Se o modelo precisa saber sobre seus dados específicos (documentos, base de conhecimento, catálogo de produtos), a recuperação é mais barata e mais sustentável do que gravar nos pesos. Veja a Lição 06.

**Terceiro: fine-tuning.** Use quando precisar que o modelo adote um estilo, formato ou padrão de raciocínio específico que não pode ser alcançado via prompting. Quando precisar de saída estruturada consistente. Quando precisar destilar um modelo maior em um menor. Quando latência importa e você não pode arcar com os tokens extras do few-shot prompting.

```mermaid
graph TD
    Start["Precisa de melhor comportamento do modelo?"] --> PE["Tente engenharia de prompt"]
    PE -->|"Funciona"| Done["Entregue"]
    PE -->|"Não é suficiente"| RAG["Precisa de conhecimento externo?"]
    RAG -->|"Sim"| RAGBuild["Construa pipeline RAG"]
    RAG -->|"Não, precisa mudar estilo/formato"| FT["Faça fine-tune com LoRA/QLoRA"]
    RAGBuild -->|"Funciona"| Done
    RAGBuild -->|"Também precisa mudar estilo"| FT
    FT --> Done

    style Start fill:#1a1a2e,stroke:#e94560,color:#fff
    style Done fill:#0f3460,stroke:#16213e,color:#fff
```

```figure
lora-params
```

## Construa na prática

Implementamos o LoRA do zero em PyTorch puro. Sem bibliotecas. Sem mágica. Você construirá a camada LoRA, injetará em um modelo, treinará e mesclará os pesos de volta.

### Passo 1: A Camada LoRA

```python
import torch
import torch.nn as nn
import math

class LoRALayer(nn.Module):
    def __init__(self, in_features, out_features, rank=8, alpha=16):
        super().__init__()
        self.rank = rank
        self.alpha = alpha
        self.scaling = alpha / rank

        self.A = nn.Parameter(torch.randn(in_features, rank) * (1 / math.sqrt(rank)))
        self.B = nn.Parameter(torch.zeros(rank, out_features))

    def forward(self, x):
        return (x @ self.A @ self.B) * self.scaling
```

`A` é inicializada com valores aleatórios escalados. `B` é inicializada com zero. O produto `BA` começa em zero, então o modelo começa com seu comportamento original.

### Passo 2: Camada Linear Envolvida por LoRA

```python
class LinearWithLoRA(nn.Module):
    def __init__(self, linear, rank=8, alpha=16):
        super().__init__()
        self.linear = linear
        self.lora = LoRALayer(
            linear.in_features, linear.out_features, rank, alpha
        )

        for param in self.linear.parameters():
            param.requires_grad = False

    def forward(self, x):
        return self.linear(x) + self.lora(x)
```

A camada linear original está congelada. Apenas os parâmetros LoRA (`A` e `B`) são treináveis.

### Passo 3: Injetar LoRA em um Modelo

```python
def inject_lora(model, target_modules, rank=8, alpha=16):
    for param in model.parameters():
        param.requires_grad = False

    lora_layers = {}
    for name, module in model.named_modules():
        if isinstance(module, nn.Linear):
            if any(t in name for t in target_modules):
                parent_name = ".".join(name.split(".")[:-1])
                child_name = name.split(".")[-1]
                parent = dict(model.named_modules())[parent_name]
                lora_linear = LinearWithLoRA(module, rank, alpha)
                setattr(parent, child_name, lora_linear)
                lora_layers[name] = lora_linear
    return lora_layers
```

Primeiro, congele cada parâmetro no modelo. Depois percorra a árvore do modelo, encontre camadas lineares que correspondam aos nomes alvo e substitua-as por versões envolvidas por LoRA. As matrizes `A` e `B` do LoRA são os únicos parâmetros treináveis em todo o modelo.

### Passo 4: Contar Parâmetros

```python
def count_parameters(model):
    total = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    frozen = total - trainable
    return {
        "total": total,
        "trainable": trainable,
        "frozen": frozen,
        "trainable_pct": 100 * trainable / total if total > 0 else 0
    }
```

### Passo 5: Mesclar Pesos de Volta

```python
def merge_lora_weights(model):
    for name, module in model.named_modules():
        if isinstance(module, LinearWithLoRA):
            with torch.no_grad():
                merged = (
                    module.lora.A @ module.lora.B
                ) * module.lora.scaling
                module.linear.weight.data += merged.T
            parent_name = ".".join(name.split(".")[:-1])
            child_name = name.split(".")[-1]
            if parent_name:
                parent = dict(model.named_modules())[parent_name]
            else:
                parent = model
            setattr(parent, child_name, module.linear)
```

Após mesclar, as camadas LoRA desaparecem. O modelo tem o mesmo tamanho do original com a adaptação gravada nos pesos. Sem sobrecarga de inferência.

### Passo 6: Quantização QLoRA Simulada

```python
def quantize_to_nf4(tensor, block_size=64):
    blocks = tensor.reshape(-1, block_size)
    scales = blocks.abs().max(dim=1, keepdim=True).values / 7.0
    scales = torch.clamp(scales, min=1e-8)
    quantized = torch.round(blocks / scales).clamp(-8, 7).to(torch.int8)
    return quantized, scales

def dequantize_from_nf4(quantized, scales, original_shape):
    dequantized = quantized.float() * scales
    return dequantized.reshape(original_shape)
```

Isso simula quantização de 4 bits mapeando pesos em 16 níveis discretos dentro de blocos de 64. O QLoRA em produção usa a biblioteca `bitsandbytes` para NF4 verdadeiro em GPU.

### Passo 7: Loop de Treinamento

```python
def train_lora(model, data, epochs=5, lr=1e-3, batch_size=4):
    optimizer = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad], lr=lr
    )
    criterion = nn.MSELoss()

    losses = []
    for epoch in range(epochs):
        epoch_loss = 0.0
        n_batches = 0
        indices = torch.randperm(len(data["inputs"]))

        for i in range(0, len(indices), batch_size):
            batch_idx = indices[i:i + batch_size]
            x = data["inputs"][batch_idx]
            y = data["targets"][batch_idx]

            output = model(x)
            loss = criterion(output, y)

            optimizer.zero_grad()
            loss.backward()
            optimizer.step()

            epoch_loss += loss.item()
            n_batches += 1

        avg_loss = epoch_loss / n_batches
        losses.append(avg_loss)

    return losses
```

### Passo 8: Demo Completa

```python
def demo():
    torch.manual_seed(42)
    d_model = 256
    n_classes = 10

    model = nn.Sequential(
        nn.Linear(d_model, 512),
        nn.ReLU(),
        nn.Linear(512, 512),
        nn.ReLU(),
        nn.Linear(512, n_classes),
    )

    n_samples = 500
    x = torch.randn(n_samples, d_model)
    y = torch.randint(0, n_classes, (n_samples,))
    y_onehot = torch.zeros(n_samples, n_classes).scatter_(1, y.unsqueeze(1), 1.0)

    data = {"inputs": x, "targets": y_onehot}

    params_before = count_parameters(model)

    lora_layers = inject_lora(
        model, target_modules=["0", "2"], rank=8, alpha=16
    )

    params_after = count_parameters(model)

    losses = train_lora(model, data, epochs=20, lr=1e-3)

    merge_lora_weights(model)
    params_merged = count_parameters(model)

    return {
        "params_before": params_before,
        "params_after": params_after,
        "params_merged": params_merged,
        "losses": losses,
    }
```

A demo cria um modelo pequeno, injeta LoRA em duas camadas, treina-o e mescla os pesos de volta. A contagem de parâmetros cai de totalmente treinável para ~1% treinável durante o treinamento LoRA, depois retorna à arquitetura original após a mesclagem.

## Use na prática

Com o ecossistema Hugging Face, LoRA em um modelo real leva cerca de 20 linhas:

```python
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import LoraConfig, get_peft_model, TaskType

model = AutoModelForCausalLM.from_pretrained("meta-llama/Llama-3.1-8B")
tokenizer = AutoTokenizer.from_pretrained("meta-llama/Llama-3.1-8B")

lora_config = LoraConfig(
    task_type=TaskType.CAUSAL_LM,
    r=16,
    lora_alpha=32,
    lora_dropout=0.05,
    target_modules=["q_proj", "v_proj"],
)

model = get_peft_model(model, lora_config)
model.print_trainable_parameters()
```

Para QLoRA, adicione quantização `bitsandbytes`:

```python
from transformers import BitsAndBytesConfig

bnb_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_compute_dtype=torch.bfloat16,
    bnb_4bit_use_double_quant=True,
)

model = AutoModelForCausalLM.from_pretrained(
    "meta-llama/Llama-3.1-8B",
    quantization_config=bnb_config,
    device_map="auto",
)

model = get_peft_model(model, lora_config)
```

É isso. Mesmo loop de treinamento. Mesmo pipeline de dados. O modelo base agora vive em 4 bits, adaptadores LoRA treinam em fp16 e tudo cabe em 6GB.

Para treinar com o `Trainer` da Hugging Face:

```python
from transformers import TrainingArguments, Trainer
from datasets import load_dataset

dataset = load_dataset("tatsu-lab/alpaca", split="train[:5000]")

training_args = TrainingArguments(
    output_dir="./lora-llama",
    num_train_epochs=3,
    per_device_train_batch_size=4,
    gradient_accumulation_steps=4,
    learning_rate=2e-4,
    fp16=True,
    logging_steps=10,
    save_strategy="epoch",
    optim="paged_adamw_8bit",
)

trainer = Trainer(
    model=model,
    args=training_args,
    train_dataset=dataset,
)

trainer.train()

model.save_pretrained("./lora-adapter")
```

O adaptador salvo tem 10-100MB. O modelo base permanece intocado. Você pode compartilhar adaptadores no Hugging Face Hub sem redistribuir o modelo completo.

## Entregue

Esta lição produz:
- `outputs/prompt-lora-advisor.md` -- um prompt que ajuda a decidir posto LoRA, módulos alvo e hiperparâmetros para sua tarefa específica
- `outputs/skill-fine-tuning-guide.md` -- uma skill que ensina agentes a árvore de decisão de quando e como fazer fine-tuning

## Exercícios

1. **Estudo de ablação de posto (rank).** Execute a demo com postos 2, 4, 8, 16, 32 e 64. Plote a perda final vs. posto. Encontre o ponto de retornos decrescentes onde dobrar o posto não reduz mais a perda pela metade. Para uma tarefa simples de classificação em features de 256-dim, isso deve ficar em torno de r=8-16.

2. **Comparação de módulos alvo.** Modifique `inject_lora` para mirar apenas a camada "0", apenas a camada "2", apenas a camada "4" e todas as três. Treine cada variante por 20 épocas. Compare velocidade de convergência e perda final. Isso espelha a decisão real de mirar `q_proj` vs `v_proj` vs todas as camadas lineares.

3. **Análise de erro de quantização.** Pegue as matrizes de peso do modelo treinado antes e depois de `quantize_to_nf4` / `dequantize_from_nf4`. Calcule o erro quadrático médio, o erro absoluto máximo e a correlação entre pesos originais e reconstruídos. Experimente com valores de `block_size` de 32, 64, 128 e 256.

4. **Serviço multi-adaptador.** Treine dois adaptadores LoRA em subconjuntos diferentes dos dados (índices pares vs índices ímpares). Salve ambos os adaptadores. Carregue o modelo base uma vez, depois troque os adaptadores e verifique que cada um produz saídas diferentes na mesma entrada. É assim que sistemas em produção servem múltiplos modelos ajustados a partir de uma única base.

5. **Inferência mesclada vs. não mesclada.** Compare a saída do modelo LoRA antes e depois de `merge_lora_weights` nas mesmas 100 entradas. Verifique se as saídas são idênticas (dentro da tolerância de ponto flutuante de 1e-5). Depois faça benchmark da velocidade de inferência para ambos — o mesclado deve ser ligeiramente mais rápido já que é uma única multiplicação de matriz em vez de duas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| LoRA | "Fine-tuning eficiente" | Low-Rank Adaptation: congela pesos base, treina duas matrizes pequenas A e B cujo produto aproxima a atualização completa de pesos |
| QLoRA | "Fine-tuning em um notebook" | Quantized LoRA: carrega o modelo base em NF4 de 4 bits, treina adaptadores LoRA em fp16 por cima, permitindo fine-tuning de 7B em 6GB de VRAM |
| Posto / Rank (r) | "Quanto o modelo consegue aprender" | A dimensão interna das matrizes A e B; controla expressividade vs. contagem de parâmetros |
| Alpha | "Taxa de aprendizado do LoRA" | Fator de escala aplicado à saída do LoRA; $\alpha/r$ escala a contribuição da adaptação para a saída final |
| NF4 | "Quantização 4-bit" | Normal Float 4: um tipo de dado de 4 bits com níveis de quantização nos quantis da distribuição normal, ótimo para pesos de redes neurais |
| Adaptador | "A parte pequena treinada" | As matrizes A e B do LoRA salvas como um arquivo separado (10-100MB), carregável sobre qualquer cópia do modelo base |
| Módulos alvo | "Quais camadas aplicar LoRA" | As camadas lineares específicas (q_proj, v_proj, etc.) onde adaptadores LoRA são injetados |
| Mesclagem (Merging) | "Gravar dentro do modelo" | Calcular $W + (\alpha/r) \cdot BA$ e substituir o peso original, eliminando a sobrecarga do adaptador na inferência |
| Otimizadores paginados | "Não dar OOM durante o treino" | Descarregar estados do otimizador (momentum, variância do Adam) para a CPU quando a memória da GPU se esgota |
| Esquecimento catastrófico | "O fine-tuning quebrou todo o resto" | Quando atualizar todos os pesos faz o modelo perder capacidades aprendidas anteriormente |

## Leitura complementar

- Hu et al., "LoRA: Low-Rank Adaptation of Large Language Models" (2021) -- o artigo original introduzindo o método de decomposição de baixo posto, testado no GPT-3 175B com posto tão baixo quanto 4
- Dettmers et al., "QLoRA: Efficient Finetuning of Quantized Language Models" (2023) -- introduz NF4, quantização dupla e otimizadores paginados, permitindo fine-tuning de 65B em uma única GPU de 48GB
- PEFT library documentation (huggingface.co/docs/peft) -- a biblioteca padrão para LoRA, QLoRA e outros métodos eficientes em parâmetros no ecossistema Hugging Face
- Yadav et al., "TIES-Merging: Resolving Interference When Merging Models" (2023) -- técnicas para combinar múltiplos adaptadores LoRA sem degradação de qualidade
- [Rafailov et al., "Direct Preference Optimization: Your Language Model is Secretly a Reward Model" (NeurIPS 2023)](https://arxiv.org/abs/2305.18290) -- derivação do DPO; a etapa de ajuste por preferência que vem após o SFT, sem necessidade de modelo de recompensa.
- [TRL documentation](https://huggingface.co/docs/trl/) -- referência oficial para `SFTTrainer`, `DPOTrainer`, `KTOTrainer` e a superfície de integração com PEFT/bitsandbytes/Unsloth.
- [Unsloth documentation](https://docs.unsloth.ai/) -- kernels fundidos que dobram a vazão de fine-tuning e reduzem a memória pela metade; a camada de desempenho sob o TRL.
- [Axolotl documentation](https://axolotl-ai-cloud.github.io/axolotl/) -- treinador multi-GPU SFT/DPO/QLoRA configurado via YAML; a alternativa config-as-code para scripts escritos à mão.
