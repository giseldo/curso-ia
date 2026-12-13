# Configuração de GPU e Nuvem

> Treinar na CPU funciona bem para aprender. Treinar de verdade precisa de uma GPU.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Verificar a disponibilidade local de GPU usando `nvidia-smi` e a API CUDA do PyTorch
- Configurar o Google Colab com uma GPU T4 para experimentos gratuitos na nuvem
- Medir o desempenho da multiplicação de matrizes em CPU vs GPU e calcular o ganho de velocidade (*speedup*)
- Estimar o maior modelo que cabe na sua VRAM usando a regra prática de fp16

## O problema

A maioria das lições das fases 1 a 3 roda bem na CPU. Mas, assim que você começa a treinar CNNs, transformers ou LLMs (fases 4+), você precisa de aceleração por GPU. Um treinamento que leva 8 horas na CPU leva 10 minutos na GPU.

Você tem três opções: GPU local, GPU na nuvem ou Google Colab (gratuito).

## O conceito

```text
Suas opções:

1. GPU NVIDIA local
   Custo: US$ 0 (você já tem)
   Configuração: Instalar CUDA + cuDNN
   Ideal para: Uso regular, conjuntos de dados grandes

2. Google Colab (camada gratuita)
   Custo: US$ 0
   Configuração: Nenhuma
   Ideal para: Experimentos rápidos, sem GPU em casa

3. GPU na nuvem (Lambda, RunPod, Vast.ai)
   Custo: US$ 0,20-2,00/hora
   Configuração: SSH + instalação
   Ideal para: Treinamento sério, modelos grandes
```

```figure
s0-gpu-dispatch
```

## Construa na prática

### Opção 1: GPU NVIDIA local

Verifique se você tem uma:

```bash
nvidia-smi
```

Instale o PyTorch com CUDA. No Linux, o wheel padrão já vem com CUDA. No Windows, copie o comando CUDA no seletor em pytorch.org.

```bash
pip install torch torchvision torchaudio
```

Depois verifique se o PyTorch enxerga a GPU:

```python
import torch

print(f"CUDA available: {torch.cuda.is_available()}")
print(f"CUDA version: {torch.version.cuda}")
if torch.cuda.is_available():
    print(f"GPU: {torch.cuda.get_device_name(0)}")
    print(f"Memory: {torch.cuda.get_device_properties(0).total_memory / 1e9:.1f} GB")
```

### Opção 2: Google Colab

1. Acesse [colab.research.google.com](https://colab.research.google.com)
2. Runtime > Change runtime type > T4 GPU
3. Execute `!nvidia-smi` para verificar

Envie os notebooks deste curso diretamente para o Colab.

### Opção 3: GPU na nuvem

Para Lambda Labs, RunPod ou Vast.ai:

```bash
ssh user@your-gpu-instance

pip install torch torchvision torchaudio
python -c "import torch; print(torch.cuda.get_device_name(0))"
```

### Sem GPU? Sem problema.

A maioria das lições funciona na CPU. As que precisarem de GPU vão avisar e incluir links para o Colab.

```python
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print(f"Using: {device}")
```

## Construa na prática: benchmark GPU vs CPU

```python
import torch
import time

size = 5000

a_cpu = torch.randn(size, size)
b_cpu = torch.randn(size, size)

start = time.time()
c_cpu = a_cpu @ b_cpu
cpu_time = time.time() - start
print(f"CPU: {cpu_time:.3f}s")

if torch.cuda.is_available():
    a_gpu = a_cpu.to("cuda")
    b_gpu = b_cpu.to("cuda")

    torch.cuda.synchronize()
    start = time.time()
    c_gpu = a_gpu @ b_gpu
    torch.cuda.synchronize()
    gpu_time = time.time() - start
    print(f"GPU: {gpu_time:.3f}s")
    print(f"Speedup: {cpu_time / gpu_time:.0f}x")
```

## Exercícios

1. Execute o benchmark acima e compare os tempos de CPU vs GPU
2. Se você não tiver uma GPU, execute no Google Colab e compare
3. Verifique quanta memória de GPU você tem e estime o maior modelo que cabe nela (regra prática: 2 bytes por parâmetro em fp16)

### Dicas

**Exercício 1.** Execute o código da seção Construa na prática como está e anote o tempo da CPU, o tempo da GPU e a linha de speedup. Execute uma segunda vez; a primeira execução na GPU inclui o custo de inicialização, então os números da segunda execução são os que você deve comparar.

**Exercício 2.** No Colab, selecione Runtime > Change runtime type > GPU e cole o benchmark em uma célula. Execute `!nvidia-smi` em outra célula antes; ela precisa mostrar o nome de uma GPU para que o resultado do benchmark faça sentido.

**Exercício 3.** Leia a memória total com `torch.cuda.get_device_properties(0).total_memory / 1e9`, como em `code/gpu_check.py`. Divida a memória em bytes por 2 para obter a contagem de parâmetros em fp16 e deixe uma margem, porque as ativações e o contexto CUDA também consomem memória.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| CUDA | "Programação de GPU" | Plataforma de computação paralela da NVIDIA que permite executar código na GPU |
| VRAM | "Memória da GPU" | Memória de vídeo na GPU, separada da RAM do sistema. Limita o tamanho do modelo. |
| fp16 | "Meia precisão" | Ponto flutuante de 16 bits; usa metade da memória do fp32 com perda mínima de precisão |
| Tensor Core | "Hardware rápido para matrizes" | Núcleos especializados da GPU para multiplicação de matrizes, 4 a 8x mais rápidos que núcleos comuns |
