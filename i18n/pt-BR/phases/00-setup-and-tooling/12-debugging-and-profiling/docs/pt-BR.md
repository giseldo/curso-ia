# Depuração e Profiling

> Os piores bugs de IA não travam o programa. Eles treinam silenciosamente em lixo e exibem uma curva de loss linda.

**Tipo:** Construção
**Linguagem:** Python
**Pré-requisitos:** Lição 1 (Ambiente de Desenvolvimento), familiaridade básica com PyTorch
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Usar `breakpoint()` condicional e `debug_print` para inspecionar formatos de tensores, dtypes e valores NaN no meio do treinamento
- Fazer profiling de loops de treinamento com `cProfile`, `line_profiler` e `tracemalloc` para encontrar gargalos
- Detectar bugs comuns de IA: incompatibilidade de formato (*shape mismatch*), loss NaN, vazamento de dados (*data leakage*) e tensores no dispositivo errado
- Configurar o TensorBoard para visualizar curvas de loss, histogramas de pesos e distribuições de gradientes

## O problema

Código de IA falha de forma diferente do código comum. Uma aplicação web quebra com um stack trace. Um loop de treinamento mal configurado roda por 8 horas, queima US$ 200 em tempo de GPU e produz um modelo que prevê a média de toda entrada. O código nunca deu erro. O bug era um tensor no dispositivo errado, um `.detach()` esquecido ou rótulos vazando para as features.

Você precisa de ferramentas de depuração que capturem essas falhas silenciosas antes que elas desperdicem seu tempo e computação.

## O conceito

A depuração em IA opera em três níveis:

```mermaid
graph TD
    L3["3. Dinâmica de Treinamento<br/>Curvas de loss, normas de gradiente, ativações"] --> L2
    L2["2. Operações com Tensores<br/>Formas (shapes), dtypes, dispositivos, valores NaN/Inf"] --> L1
    L1["1. Python Padrão<br/>Breakpoints, logging, profiling, memória"]
```

A maioria das pessoas pula direto para o nível 3 (ficar olhando para o TensorBoard). Mas 80% dos bugs de IA vivem nos níveis 1 e 2.

```figure
s0-flame-hot
```

## Construa na prática

### Parte 1: Depuração com print (sim, funciona)

A depuração com print costuma ser subestimada. Não deveria. Para código com tensores, um `print` direcionado supera avançar passo a passo no depurador porque você precisa ver formatos, dtypes e intervalos de valores tudo de uma vez.

```python
def debug_print(name, tensor):
    print(f"{name}: shape={tensor.shape}, dtype={tensor.dtype}, "
          f"device={tensor.device}, "
          f"min={tensor.min().item():.4f}, max={tensor.max().item():.4f}, "
          f"mean={tensor.mean().item():.4f}, "
          f"has_nan={tensor.isnan().any().item()}")
```

Chame isso após cada operação suspeita. Quando encontrar o bug, remova os prints. Simples.

### Parte 2: Depurador do Python (pdb e breakpoint)

O depurador nativo é subestimado no trabalho com IA. Coloque `breakpoint()` no seu loop de treinamento e inspecione tensores interativamente.

```python
def training_step(model, batch, criterion, optimizer):
    inputs, labels = batch
    outputs = model(inputs)
    loss = criterion(outputs, labels)

    if loss.item() > 100 or torch.isnan(loss):
        breakpoint()

    loss.backward()
    optimizer.step()
```

Quando o depurador parar a execução, comandos úteis:

- `p outputs.shape` para checar formatos
- `p loss.item()` para ver o valor da loss
- `p torch.isnan(outputs).sum()` para contar NaNs
- `p model.fc1.weight.grad` para checar gradientes
- `c` para continuar, `q` para sair

Isso é depuração condicional. Você só para quando algo parece errado. Em um treinamento de 10.000 passos, isso faz toda a diferença.

### Parte 3: Logging em Python

Substitua instruções print por logging quando sua depuração for além de uma checagem rápida.

```python
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler("training.log"),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

logger.info("Starting training: lr=%.4f, batch_size=%d", lr, batch_size)
logger.warning("Loss spike detected: %.4f at step %d", loss.item(), step)
logger.error("NaN loss at step %d, stopping", step)
```

Logging dá carimbos de data/hora, níveis de severidade e saída em arquivo. Quando um treinamento falha às 3 da manhã, você quer um arquivo de log, não uma saída de terminal que já rolou para fora da tela.

### Parte 4: Cronometrando seções de código

Saber para onde vai o tempo é o primeiro passo para otimizar.

```python
import time

class Timer:
    def __init__(self, name=""):
        self.name = name

    def __enter__(self):
        self.start = time.perf_counter()
        return self

    def __exit__(self, *args):
        elapsed = time.perf_counter() - self.start
        print(f"[{self.name}] {elapsed:.4f}s")

with Timer("data loading"):
    batch = next(dataloader_iter)

with Timer("forward pass"):
    outputs = model(batch)

with Timer("backward pass"):
    loss.backward()
```

Descoberta comum: o carregamento de dados consome 60% do tempo de treinamento. A solução é `num_workers > 0` no seu DataLoader, não uma GPU mais rápida.

### Parte 5: cProfile e line_profiler

Quando você precisa de mais do que cronômetros manuais:

```bash
python -m cProfile -s cumtime train.py
```

Isso mostra cada chamada de função ordenada por tempo acumulado. Para profiling linha a linha:

```bash
pip install line_profiler
```

```python
@profile
def train_step(model, data, target):
    output = model(data)
    loss = F.cross_entropy(output, target)
    loss.backward()
    return loss

# Execute com: kernprof -l -v train.py
```

### Parte 6: Profiling de memória

#### Memória de CPU com tracemalloc

```python
import tracemalloc

tracemalloc.start()

# seu código aqui
model = build_model()
data = load_dataset()

snapshot = tracemalloc.take_snapshot()
top_stats = snapshot.statistics("lineno")
for stat in top_stats[:10]:
    print(stat)
```

#### Memória de CPU com memory_profiler

```bash
pip install memory_profiler
```

```python
from memory_profiler import profile

@profile
def load_data():
    raw = read_csv("data.csv")       # observe a memória saltar aqui
    processed = preprocess(raw)       # e aqui
    return processed
```

Execute com `python -m memory_profiler your_script.py` para ver o uso de memória linha a linha.

#### Memória de GPU com PyTorch

```python
import torch

if torch.cuda.is_available():
    print(torch.cuda.memory_summary())

    print(f"Allocated: {torch.cuda.memory_allocated() / 1e9:.2f} GB")
    print(f"Cached: {torch.cuda.memory_reserved() / 1e9:.2f} GB")
```

Quando você atingir OOM (Out of Memory — falta de memória):

1. Reduza o tamanho do batch (primeira coisa a tentar, sempre)
2. Use `torch.cuda.empty_cache()` para liberar memória em cache
3. Use `del tensor` seguido de `torch.cuda.empty_cache()` para tensores intermediários grandes
4. Use precisão mista (`torch.cuda.amp`) para reduzir pela metade o uso de memória
5. Use gradient checkpointing para modelos muito profundos

### Parte 7: Bugs comuns de IA e como capturá-los

#### Incompatibilidade de formato (*Shape Mismatch*)

O bug mais frequente. Um tensor tem formato `[batch, features]` quando o modelo espera `[batch, channels, height, width]`.

```python
def check_shapes(model, sample_input):
    print(f"Input: {sample_input.shape}")
    hooks = []

    def make_hook(name):
        def hook(module, inp, out):
            in_shape = inp[0].shape if isinstance(inp, tuple) else inp.shape
            out_shape = out.shape if hasattr(out, "shape") else type(out)
            print(f"  {name}: {in_shape} -> {out_shape}")
        return hook

    for name, module in model.named_modules():
        hooks.append(module.register_forward_hook(make_hook(name)))

    with torch.no_grad():
        model(sample_input)

    for h in hooks:
        h.remove()
```

Execute isso uma vez com um batch de exemplo. Ele mapeia cada transformação de formato no seu modelo.

#### Loss NaN

Loss NaN significa que algo explodiu. Causas comuns:

- Taxa de aprendizado (*learning rate*) alta demais
- Divisão por zero em uma função de perda customizada
- Logaritmo de zero ou número negativo
- Gradientes explodindo em RNNs

```python
def detect_nan(model, loss, step):
    if torch.isnan(loss):
        print(f"NaN loss at step {step}")
        for name, param in model.named_parameters():
            if param.grad is not None:
                if torch.isnan(param.grad).any():
                    print(f"  NaN gradient in {name}")
                if torch.isinf(param.grad).any():
                    print(f"  Inf gradient in {name}")
        return True
    return False
```

#### Vazamento de dados (*Data Leakage*)

Seu modelo atinge 99% de acurácia no conjunto de teste. Parece ótimo. É um bug.

```python
def check_data_leakage(train_set, test_set, id_column="id"):
    train_ids = set(train_set[id_column].tolist())
    test_ids = set(test_set[id_column].tolist())
    overlap = train_ids & test_ids
    if overlap:
        print(f"DATA LEAKAGE: {len(overlap)} samples in both train and test")
        return True
    return False
```

Verifique também vazamento temporal: usar dados futuros para prever o passado. Ordene por timestamp antes de dividir.

#### Dispositivo errado (*Wrong Device*)

Tensores em dispositivos diferentes (CPU vs GPU) causam erros em tempo de execução. Mas às vezes um tensor fica silenciosamente na CPU enquanto todo o resto está na GPU, e o treinamento apenas roda devagar.

```python
def check_devices(model, *tensors):
    model_device = next(model.parameters()).device
    print(f"Model device: {model_device}")
    for i, t in enumerate(tensors):
        if t.device != model_device:
            print(f"  WARNING: tensor {i} on {t.device}, model on {model_device}")
```

### Parte 8: Noções básicas de TensorBoard

O TensorBoard mostra o que está acontecendo dentro do treinamento ao longo do tempo.

```bash
pip install tensorboard
```

```python
from torch.utils.tensorboard import SummaryWriter

writer = SummaryWriter("runs/experiment_1")

for step in range(num_steps):
    loss = train_step(model, batch)

    writer.add_scalar("loss/train", loss.item(), step)
    writer.add_scalar("lr", optimizer.param_groups[0]["lr"], step)

    if step % 100 == 0:
        for name, param in model.named_parameters():
            writer.add_histogram(f"weights/{name}", param, step)
            if param.grad is not None:
                writer.add_histogram(f"grads/{name}", param.grad, step)

writer.close()
```

Inicie:

```bash
tensorboard --logdir=runs
```

O que observar:

- **Loss não diminui**: Taxa de aprendizado baixa demais ou problema na arquitetura do modelo
- **Loss oscilando descontroladamente**: Taxa de aprendizado alta demais
- **Loss vai para NaN**: Instabilidade numérica (veja a seção de NaN acima)
- **Loss de treino diminuindo, loss de validação aumentando**: Overfitting
- **Histogramas de pesos colapsando para zero**: Gradientes desaparecendo (*vanishing gradients*)
- **Histogramas de gradientes explodindo**: Precisa de *gradient clipping*

### Parte 9: Depurador do VS Code

Para depuração interativa, configure o VS Code com um `launch.json`:

```json
{
    "version": "0.2.0",
    "configurations": [
        {
            "name": "Debug Training",
            "type": "debugpy",
            "request": "launch",
            "program": "${file}",
            "console": "integratedTerminal",
            "justMyCode": false
        }
    ]
}
```

Defina breakpoints clicando na margem lateral. Use o painel Variables para inspecionar propriedades dos tensores. O Debug Console permite executar expressões Python arbitrárias no meio da execução.

Útil para percorrer passo a passo pipelines de pré-processamento de dados onde você quer ver cada transformação.

## Use na prática

Aqui está o fluxo de depuração que captura a maioria dos bugs de IA:

1. **Antes do treinamento**: Execute `check_shapes` com um batch de exemplo. Verifique se as dimensões de entrada e saída batem com o esperado.
2. **Primeiros 10 passos**: Use `debug_print` na loss, saídas e gradientes. Confirme que nada é NaN e que os valores estão em faixas razoáveis.
3. **Durante o treinamento**: Registre loss, taxa de aprendizado e normas de gradiente. Use o TensorBoard para visualização.
4. **Quando algo quebrar**: Coloque `breakpoint()` no ponto da falha. Inspecione tensores interativamente.
5. **Para desempenho**: Cronometre o carregamento de dados vs passagem forward vs backward. Faça profiling de memória se estiver perto de OOM.

## Entregue

Execute o script do kit de depuração:

```bash
python phases/00-setup-and-tooling/12-debugging-and-profiling/code/debug_tools.py
```

Veja `outputs/prompt-debug-ai-code.md` para um prompt que ajuda a diagnosticar bugs específicos de IA.

## Exercícios

1. Execute `debug_tools.py` e leia a saída de cada seção. Modifique o modelo fictício para introduzir um NaN (dica: divida por zero na passagem forward) e veja o detector capturá-lo.
2. Faça profiling de um loop de treinamento com `cProfile` e identifique a função mais lenta.
3. Use `tracemalloc` para descobrir qual linha no seu pipeline de carregamento de dados aloca mais memória.
4. Configure o TensorBoard para uma execução simples de treinamento e identifique se o modelo está sofrendo overfitting.
5. Use `breakpoint()` dentro de um loop de treinamento. Pratique inspecionar formatos de tensores, dispositivos e valores de gradientes pelo prompt do depurador.

### Dicas

**Exercício 1.** Execute `python3 phases/00-setup-and-tooling/12-debugging-and-profiling/code/debug_tools.py` e leia a saída de cada função de demonstração. Depois altere o modelo em `demo_nan_detection` para que sua saída divida por zero e execute novamente; `detect_nan` deve imprimir um aviso de NaN com o número do passo.

**Exercício 2.** Execute o loop sob `python -m cProfile -s cumtime your_script.py`, ou envolva-o em `cProfile.Profile()`. Leia as primeiras linhas da coluna `cumtime`; a função com maior tempo que pertence ao seu próprio código é a mais lenta.

**Exercício 3.** Chame `tracemalloc.start()` antes do código de carregamento de dados e `tracemalloc.take_snapshot()` depois dele, como em `demo_memory_tracking`. Imprima `snapshot.statistics("lineno")[:5]`; a primeira linha mostra o arquivo e o número da linha com a maior alocação.

**Exercício 4.** Registre a loss de treinamento e a loss de validação em um `SummaryWriter` a cada época e depois execute `tensorboard --logdir=runs`. Se a loss de treinamento continuar caindo enquanto a loss de validação sobe, o modelo está em overfitting.

**Exercício 5.** Coloque `breakpoint()` dentro do loop após `loss.backward()` e execute o script. No prompt `(Pdb)`, imprima `x.shape`, `x.device` e `next(model.parameters()).grad`, depois digite `c` para continuar para o próximo passo.
