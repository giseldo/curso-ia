# Fundamentos de Imagem — Pixels, Canais, Espaços de Cor

> Uma imagem é um tensor de amostras de luz. Todo modelo de visão que você vai usar parte deste único fato.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 1 Lição 12 (Operações com Tensores), Fase 3 Lição 11 (Introdução ao PyTorch)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Explicar como uma cena contínua é discretizada em pixels e por que as decisões de amostragem/quantização definem o teto para qualquer modelo downstream
- Ler, fatiar e inspecionar imagens como arrays NumPy e alternar com fluência entre os layouts HWC e CHW
- Converter entre RGB, escala de cinza, HSV e YCbCr e justificar por que cada espaço de cor existe
- Aplicar pré-processamento em nível de pixel (normalizar, padronizar, redimensionar, channel-first) exatamente como modelos de visão pré-treinados do PyTorch esperam

## O problema

Todo artigo que você ler, todo peso pré-treinado que você baixar, toda API de visão que você chamar assume uma codificação específica da entrada. Passe uma imagem `uint8` onde o modelo espera `float32` e ele ainda vai rodar — e produzir lixo silenciosamente. Alimente BGR em uma rede treinada em RGB e a acurácia despenca dez pontos. Entregue a um modelo uma entrada channels-last quando ele espera channels-first e a primeira camada convolucional trata a altura como um canal de características. Nada disso lança um erro. Apenas destrói suas métricas e você passa uma semana caçando um bug que mora em como você carregou o arquivo.

Uma convolução não é complicada depois que você sabe sobre o que ela está deslizando. A parte difícil é que "uma imagem" significa coisas diferentes para uma câmera, um decodificador JPEG, PIL, OpenCV, torchvision e um kernel CUDA. Cada stack tem sua própria ordem de eixos, intervalo de bytes e convenção de canais. Um engenheiro de visão que não consegue manter isso organizado entrega pipelines quebrados.

Esta lição corrige a base para que o resto da fase possa construir sobre ela. Ao final, você saberá o que é um pixel, por que há três números por pixel em vez de um, o que "normalizar com as estatísticas do ImageNet" realmente faz e como transitar entre os dois ou três layouts que todas as outras lições desta fase vão assumir.

## O conceito

### O pipeline completo de pré-processamento em resumo

Todo sistema de visão em produção é a mesma sequência de transformações reversíveis. Erre um passo e o modelo vê uma entrada diferente daquela em que foi treinado.

```mermaid
flowchart LR
    A["Arquivo de imagem<br/>(JPEG/PNG)"] --> B["Decodificar<br/>uint8 HWC"]
    B --> C["Converter<br/>espaço de cor<br/>(RGB/BGR/YCbCr)"]
    C --> D["Redimensionar<br/>lado menor"]
    D --> E["Recorte central<br/>tamanho do modelo"]
    E --> F["Dividir por 255<br/>float32 [0,1]"]
    F --> G["Subtrair média<br/>Dividir pelo desvio"]
    G --> H["Transpor<br/>HWC → CHW"]
    H --> I["Lote (Batch)<br/>CHW → NCHW"]
    I --> J["Modelo"]

    style A fill:#fef3c7,stroke:#d97706
    style J fill:#ddd6fe,stroke:#7c3aed
    style G fill:#fecaca,stroke:#dc2626
    style H fill:#bfdbfe,stroke:#2563eb
```

As duas caixas vermelha e azul são onde moram 80% das falhas silenciosas: padronização ausente e layout errado.

### Um pixel é uma amostra, não um quadrado

O sensor de uma câmera conta fótons que atingem uma grade de detectores minúsculos. Cada detector integra luz por uma fração de segundo e emite uma voltagem proporcional a quantos fótons o atingiram. O sensor então discretiza essa voltagem em um inteiro. Um detector se torna um pixel.

```
Cena contínua                    Grade do sensor                 Imagem digital
(detalhe infinito)               (detectores H x W)              (inteiros H x W)

    ~~~~~                        +--+--+--+--+--+                 210 198 180 155 120
   ~   ~   ~                     |  |  |  |  |  |                 205 195 178 152 118
  ~  luz  ~      ---->           +--+--+--+--+--+     ---->       200 190 175 150 115
   ~~~~~                         |  |  |  |  |  |                 195 185 170 148 112
                                 +--+--+--+--+--+                 188 180 165 145 108
```

Duas escolhas acontecem nesta etapa e elas fixam o teto para tudo o que vem depois:

- **Amostragem espacial** decide quantos detectores existem por grau da cena. Poucos demais, e as bordas ficam serrilhadas (aliasing). Muitos demais, e o armazenamento e o custo computacional explodem.
- **Quantização de intensidade** decide quão finamente a voltagem é agrupada em faixas. 8 bits dão 256 níveis e são o padrão para exibição. 10, 12, 16 bits dão gradientes mais suaves e importam para imagens médicas, HDR e pipelines de sensor raw.

Um pixel não é um quadrado colorido com área. Ele é uma única medição. Quando você redimensiona ou rotaciona, você está reamostrando essa grade de medições.

### Por que três canais

Um detector conta fótons ao longo de todo o espectro visível — isso é escala de cinza. Para obter cor, o sensor cobre a grade com um mosaico de filtros vermelho, verde e azul. Após o demosaicing, cada posição espacial tem três inteiros: a resposta do detector filtrado para vermelho, para verde e para azul nas proximidades. Esses três inteiros formam o trio RGB de um pixel.

```
Um pixel na memória:

    (R, G, B) = (210, 140, 30)   <- laranja-avermelhado

Uma imagem RGB H x W:

    shape (H, W, 3)     armazenado como   H linhas de W pixels com 3 valores
                                          cada um em [0, 255] para uint8
```

Três não é um número mágico. Câmeras de profundidade adicionam um canal Z. Satélites adicionam bandas infravermelha e ultravioleta. Exames médicos frequentemente têm um canal (raio-X, tomografia) ou muitos (hiperespectral). O número de canais é o último eixo; camadas convolucionais aprendem a misturar ao longo dele.

### Duas convenções de layout: HWC e CHW

Mesmo tensor, duas ordenações. Cada biblioteca escolhe uma.

```
HWC (altura, largura, canais)           CHW (canais, altura, largura)

   W ->                                    H ->
  +-----+-----+-----+                     +-----+-----+
H |R G B|R G B|R G B|                   C |R R R R R R|
| +-----+-----+-----+                   | +-----+-----+
v |R G B|R G B|R G B|                   v |G G G G G G|
  +-----+-----+-----+                     +-----+-----+
                                          |B B B B B B|
                                          +-----+-----+

   PIL, OpenCV, matplotlib,              PyTorch, maioria dos frameworks
   quase todo arquivo no disco           de deep learning, kernels cuDNN
```

CHW existe porque os kernels de convolução deslizam sobre H e W. Manter o eixo de canais primeiro significa que cada kernel vê um plano 2D contíguo por canal, o que vetoriza de forma limpa. Formatos em disco mantêm HWC porque isso corresponde à ordem em que as linhas de varredura saem de um sensor.

A conversão de uma linha que você vai digitar mil vezes:

```
img_chw = img_hwc.transpose(2, 0, 1)      # NumPy
img_chw = img_hwc.permute(2, 0, 1)        # tensor PyTorch
```

Layout de memória, visualizado:

```mermaid
flowchart TB
    subgraph HWC["HWC — pixels armazenados intercalados (PIL, OpenCV, JPEG)"]
        H1["linha 0: R G B | R G B | R G B ..."]
        H2["linha 1: R G B | R G B | R G B ..."]
        H3["linha 2: R G B | R G B | R G B ..."]
    end
    subgraph CHW["CHW — canais armazenados como planos empilhados (PyTorch, cuDNN)"]
        C1["plano R: todo o H x W de valores vermelhos"]
        C2["plano G: todo o H x W de valores verdes"]
        C3["plano B: todo o H x W de valores azuis"]
    end
    HWC -->|"transpose(2, 0, 1)"| CHW
    CHW -->|"transpose(1, 2, 0)"| HWC
```

### Intervalos de bytes e dtype

Três convenções dominam:

| Convenção | dtype | Intervalo | Onde você vê |
|-----------|-------|-----------|--------------|
| Bruto (Raw) | `uint8` | [0, 255] | Arquivos em disco, PIL, saída do OpenCV |
| Normalizado | `float32` | [0.0, 1.0] | Após `img.astype('float32') / 255` |
| Padronizado | `float32` | aproximadamente [-2, +2] | Após subtrair média e dividir por desvio padrão |

Redes convolucionais foram treinadas em entradas padronizadas. As estatísticas do ImageNet `mean=[0.485, 0.456, 0.406]`, `std=[0.229, 0.224, 0.225]` são a média aritmética e o desvio padrão dos três canais ao longo de todo o conjunto de treino do ImageNet, computados em pixels normalizados em [0, 1]. Alimentar `uint8` bruto em um modelo que espera float padronizado é a falha silenciosa mais comum em visão aplicada.

### Espaços de cor e por que eles existem

RGB é o formato de captura, mas nem sempre é a representação mais útil para um modelo.

```
 RGB               HSV                       YCbCr / YUV

 R vermelho        H matiz (ângulo 0-360)    Y luminância (brilho)
 G verde           S saturação (0-1)         Cb croma azul-amarelo
 B azul            V valor/brilho (0-1)      Cr croma vermelho-verde

 Linear à          Separa cor de brilho.     Separa brilho de cor.
 saída do          Útil para limiarização    JPEG e a maioria dos codecs
 sensor            por cor, seletores de     de vídeo comprimem mais os
                   UI, filtros simples       canais de croma porque o olho
                                             humano é menos sensível a
                                             detalhes de croma do que a Y.
```

Para a maioria das CNNs modernas você alimenta RGB. Você encontra outros espaços quando:

- **HSV** — código clássico de visão computacional, segmentação baseada em cor, balanço de branco.
- **YCbCr** — leitura de internos de JPEG, pipelines de vídeo, modelos de super-resolução que operam apenas em Y.
- **Escala de cinza (Grayscale)** — OCR, modelos de documentos, qualquer caso em que a cor seja uma variável de ruído em vez de sinal.

Escala de cinza a partir de RGB é uma soma ponderada, não uma média simples, porque o olho humano é mais sensível ao verde do que ao vermelho ou ao azul:

```math
Y = 0.299 R + 0.587 G + 0.114 B \qquad \text{(ITU-R BT.601, os pesos clássicos)}
```

### Proporção de aspecto, redimensionamento e interpolação

Todo modelo tem um tamanho fixo de entrada (224x224 para a maioria dos classificadores ImageNet, 384x384 ou 512x512 para detectores modernos). Suas imagens raramente correspondem. As três escolhas de redimensionamento que importam:

- **Redimensionar o lado menor e depois recorte central (center crop)** — a receita padrão do ImageNet. Preserva a proporção de aspecto, descarta uma faixa de pixels das bordas.
- **Redimensionar e preencher (pad)** — preserva a proporção de aspecto e todos os pixels, adiciona barras pretas. Padrão para detecção e OCR.
- **Redimensionar diretamente para o alvo** — estica a imagem. Barato, distorce a geometria, funciona bem para muitas tarefas de classificação.

O método de interpolação decide como pixels intermediários são computados quando a nova grade não se alinha com a antiga:

```
Nearest neighbour     mais rápido, pixelado, única escolha para máscaras/rótulos
Bilinear              rápido, suave, padrão para a maioria dos redimensionamentos
Bicubic               mais lento, mais nítido ao ampliar
Lanczos               mais lento, melhor qualidade, usado para exibição final
```

Regra prática: bilinear para treino, bicubic ou lanczos para ativos visuais que serão exibidos, nearest para qualquer coisa que contenha IDs inteiros de classe.

```figure
conv-output-size
```

## Construa na prática

### Passo 1: Construir um tensor de imagem e inspecionar seu formato

Comece com uma imagem sintética determinística para que o primeiro laboratório rode offline usando apenas NumPy. Decodificação de arquivos é uma fronteira separada: depois que um decodificador JPEG ou PNG retorna bytes RGB, toda operação de tensor abaixo é a mesma.

```python
import numpy as np

def synthetic_rgb(h=128, w=192, seed=0):
    rng = np.random.default_rng(seed)
    yy, xx = np.meshgrid(np.linspace(0, 1, h), np.linspace(0, 1, w), indexing="ij")
    r = (np.sin(xx * 6) * 0.5 + 0.5) * 255
    g = yy * 255
    b = (1 - yy) * xx * 255
    rgb = np.stack([r, g, b], axis=-1) + rng.normal(0, 6, (h, w, 3))
    return np.clip(rgb, 0, 255).astype(np.uint8)

arr = synthetic_rgb()

print(f"type:   {type(arr).__name__}")
print(f"dtype:  {arr.dtype}")
print(f"shape:  {arr.shape}     # (H, W, C)")
print(f"min:    {arr.min()}")
print(f"max:    {arr.max()}")
print(f"pixel at (0, 0): {arr[0, 0]}")
```

Saída esperada: `shape: (H, W, 3)`, `dtype: uint8`, intervalo `[0, 255]`. Essa é a representação decodificada canônica, quer os bytes tenham vindo de uma câmera, de um decodificador de imagens ou deste gerador sintético.

### Passo 2: Separar canais e reordenar o layout

Extraia R, G, B separadamente e depois converta de HWC para CHW para o PyTorch.

```python
R = arr[:, :, 0]
G = arr[:, :, 1]
B = arr[:, :, 2]
print(f"R shape: {R.shape}, mean: {R.mean():.1f}")
print(f"G shape: {G.shape}, mean: {G.mean():.1f}")
print(f"B shape: {B.shape}, mean: {B.mean():.1f}")

arr_chw = arr.transpose(2, 0, 1)
print(f"\nHWC shape: {arr.shape}")
print(f"CHW shape: {arr_chw.shape}")
```

Três planos em escala de cinza, um por canal. CHW apenas reordena os eixos; nenhuma cópia de dados é estritamente necessária quando o layout de memória permite.

### Passo 3: Conversões para escala de cinza e HSV

Escala de cinza por soma ponderada e depois um RGB-para-HSV manual.

```python
def rgb_to_grayscale(rgb):
    weights = np.array([0.299, 0.587, 0.114], dtype=np.float32)
    return (rgb.astype(np.float32) @ weights).astype(np.uint8)

def rgb_to_hsv(rgb):
    rgb_f = rgb.astype(np.float32) / 255.0
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    cmax = np.max(rgb_f, axis=-1)
    cmin = np.min(rgb_f, axis=-1)
    delta = cmax - cmin

    h = np.zeros_like(cmax)
    mask = delta > 0
    argmax = np.argmax(rgb_f, axis=-1)
    rmax = mask & (argmax == 0)
    gmax = mask & (argmax == 1)
    bmax = mask & (argmax == 2)
    h[rmax] = ((g[rmax] - b[rmax]) / delta[rmax]) % 6
    h[gmax] = ((b[gmax] - r[gmax]) / delta[gmax]) + 2
    h[bmax] = ((r[bmax] - g[bmax]) / delta[bmax]) + 4
    h = h * 60.0

    s = np.divide(delta, cmax, out=np.zeros_like(delta), where=cmax > 0)
    v = cmax
    return np.stack([h, s, v], axis=-1)

gray = rgb_to_grayscale(arr)
hsv = rgb_to_hsv(arr)
print(f"gray shape: {gray.shape}, range: [{gray.min()}, {gray.max()}]")
print(f"hsv   shape: {hsv.shape}")
print(f"hue range: [{hsv[..., 0].min():.1f}, {hsv[..., 0].max():.1f}] degrees")
print(f"sat range: [{hsv[..., 1].min():.2f}, {hsv[..., 1].max():.2f}]")
print(f"val range: [{hsv[..., 2].min():.2f}, {hsv[..., 2].max():.2f}]")
```

O matiz (hue) sai em graus, saturação e valor em [0, 1]. Isso corresponde à convenção `hsv_full` do OpenCV.

### Passo 4: Normalizar, padronizar e reverter

Vá de bytes brutos para o tensor exato que um modelo pré-treinado no ImageNet espera e depois volte.

```python
mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
std = np.array([0.229, 0.224, 0.225], dtype=np.float32)

def preprocess_imagenet(rgb_uint8):
    x = rgb_uint8.astype(np.float32) / 255.0
    x = (x - mean) / std
    x = x.transpose(2, 0, 1)
    return x

def deprocess_imagenet(chw_float32):
    x = chw_float32.transpose(1, 2, 0)
    x = x * std + mean
    x = np.clip(x * 255.0, 0, 255).astype(np.uint8)
    return x

x = preprocess_imagenet(arr)
print(f"preprocessed shape: {x.shape}     # (C, H, W)")
print(f"preprocessed dtype: {x.dtype}")
print(f"preprocessed mean per channel:  {x.mean(axis=(1, 2)).round(3)}")
print(f"preprocessed std  per channel:  {x.std(axis=(1, 2)).round(3)}")

roundtrip = deprocess_imagenet(x)
max_diff = np.abs(roundtrip.astype(int) - arr.astype(int)).max()
print(f"roundtrip max pixel diff: {max_diff}    # deve ser 0 ou 1")
```

A média por canal deve ficar próxima de zero e o desvio padrão próximo de um. O par preprocess/deprocess é exatamente o que toda chamada `transforms.Normalize` do torchvision faz por baixo dos panos.

### Passo 5: Redimensionar do zero

Nearest neighbor arredonda cada coordenada de saída para um pixel de origem. A interpolação bilinear encontra os quatro pixels ao redor e os mistura pela distância. Ambas as implementações abaixo usam coordenadas alinhadas às extremidades para que o primeiro e o último pixels de origem permaneçam fixos.

```python
def resize_coordinates(source_length, target_length):
    if target_length == 1:
        return np.zeros(1, dtype=np.float32)
    return np.linspace(0, source_length - 1, target_length, dtype=np.float32)

def nearest_resize(image, target_height, target_width):
    y = np.rint(resize_coordinates(image.shape[0], target_height)).astype(int)
    x = np.rint(resize_coordinates(image.shape[1], target_width)).astype(int)
    return image[y[:, None], x[None, :]]

def bilinear_resize(image, target_height, target_width):
    y = resize_coordinates(image.shape[0], target_height)
    x = resize_coordinates(image.shape[1], target_width)
    y0 = np.floor(y).astype(int)
    x0 = np.floor(x).astype(int)
    y1 = np.minimum(y0 + 1, image.shape[0] - 1)
    x1 = np.minimum(x0 + 1, image.shape[1] - 1)
    wy = (y - y0)[:, None, None]
    wx = (x - x0)[None, :, None]

    source = image.astype(np.float32)
    top = source[y0[:, None], x0[None, :]] * (1 - wx)
    top += source[y0[:, None], x1[None, :]] * wx
    bottom = source[y1[:, None], x0[None, :]] * (1 - wx)
    bottom += source[y1[:, None], x1[None, :]] * wx
    result = top * (1 - wy) + bottom * wy
    return np.clip(np.rint(result), 0, 255).astype(image.dtype)

target_height = arr.shape[0] * 3
target_width = arr.shape[1] * 3
nearest = nearest_resize(arr, target_height, target_width)
bilinear = bilinear_resize(arr, target_height, target_width)

def local_roughness(x):
    gy = np.diff(x.astype(float), axis=0)
    gx = np.diff(x.astype(float), axis=1)
    return float(np.abs(gy).mean() + np.abs(gx).mean())

for name, out in [("nearest", nearest), ("bilinear", bilinear)]:
    print(f"{name:>8}  shape={out.shape}  roughness={local_roughness(out):6.2f}")
```

Nearest obtém a maior rugosidade porque preserva bordas rígidas. Bilinear é mais suave porque cada novo pixel mistura duas posições em cada eixo. O código executável completo estende a mesma ideia separável para quatro vizinhos por eixo com um kernel cúbico Catmull-Rom e imprime todos os três resultados sem depender de biblioteca de imagens.

## Use na prática

O PyTorch executa as mesmas operações em tensores em lote (batched) e cientes do dispositivo. O código abaixo redimensiona o lado menor, faz um recorte central, padroniza cada canal e produz o tensor NCHW que um modelo pré-treinado espera.

```python
import torch
import torch.nn.functional as F

image_hwc = torch.from_numpy(synthetic_rgb(256, 320))
batch = image_hwc.permute(2, 0, 1).unsqueeze(0).float() / 255.0

height, width = batch.shape[-2:]
scale = 256 / min(height, width)
resized_height = round(height * scale)
resized_width = round(width * scale)
batch = F.interpolate(
    batch,
    size=(resized_height, resized_width),
    mode="bilinear",
    align_corners=False,
    antialias=True,
)

top = (resized_height - 224) // 2
left = (resized_width - 224) // 2
batch = batch[:, :, top:top + 224, left:left + 224]

mean = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
std = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
batch = (batch - mean) / std

print(f"tensor dtype: {batch.dtype}")
print(f"batched shape: {tuple(batch.shape)}")
print(f"per-channel mean: {batch.mean(dim=(0, 2, 3)).tolist()}")
print(f"per-channel std:  {batch.std(dim=(0, 2, 3)).tolist()}")
```

Quatro passos, exatamente nesta ordem: converter bytes para float e trocar HWC para NCHW, redimensionar o lado menor para 256, fazer um recorte central de 224x224 e então subtrair a média do ImageNet e dividir pelo seu desvio padrão. Inverter essa ordem altera silenciosamente o que chega ao modelo.

## Entregue

Esta lição produz:

- `outputs/prompt-vision-preprocessing-audit.md` — um prompt que transforma qualquer model card ou dataset card em um checklist dos invariantes exatos de pré-processamento que uma equipe deve respeitar.
- `outputs/skill-image-tensor-inspector.md` — uma skill que, dado qualquer tensor ou array em formato de imagem, relata dtype, layout, intervalo e se ele parece bruto, normalizado ou padronizado.

## Exercícios

1. **(Fácil)** Crie um array RGB `uint8` 2x2 com quatro cores distintas. Converta HWC para CHW e de volta, imprima ambos os formatos e prove que a ida e volta preserva todos os valores.
2. **(Médio)** Escreva `standardize(img, mean, std)` e sua inversa que juntas passem em um teste `roundtrip_max_diff <= 1` em qualquer imagem uint8. Suas funções devem funcionar tanto em uma única imagem em HWC quanto em um lote em NCHW com a mesma chamada.
3. **(Difícil)** Pegue um tensor de 3 canais padronizado para ImageNet e passe-o por uma convolução 1x1 que aprende uma mistura ponderada de RGB em um único canal em escala de cinza. Inicialize os pesos para `[0.299, 0.587, 0.114]`, congele-os e verifique se a saída corresponde ao seu `rgb_to_grayscale` manual dentro do erro de ponto flutuante. Que outras transformações clássicas de espaço de cor podem ser escritas como convoluções 1x1?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Pixel | "Um quadrado colorido" | Uma amostra de intensidade de luz em uma posição da grade — três números para cor, um para escala de cinza |
| Canal | "A cor" | Uma das grades espaciais paralelas empilhadas em um tensor de imagem; último eixo em HWC, primeiro em CHW |
| HWC / CHW | "O formato (shape)" | Ordenações de eixos para um tensor de imagem; disco e PIL usam HWC, PyTorch e cuDNN usam CHW |
| Normalizar | "Escalar a imagem" | Dividir por 255 para que os pixels fiquem em [0, 1] — necessário, mas não suficiente |
| Padronizar | "Centralizar no zero" | Subtrair a média e dividir pelo desvio padrão por canal para que a distribuição de entrada corresponda à do treino do modelo |
| Conversão para escala de cinza | "Fazer a média dos canais" | Uma soma ponderada com coeficientes 0.299/0.587/0.114 que corresponde à percepção humana de luminância |
| Interpolação | "Como o resize escolhe pixels" | A regra que decide os valores de saída quando a nova grade não se alinha com a antiga — nearest para rótulos, bilinear para treino, bicubic para exibição |
| Proporção de aspecto | "Largura sobre altura" | A razão que distingue "redimensionar e preencher" de "redimensionar e esticar" |

## Leitura complementar

- [Charles Poynton — A Guided Tour of Color Space](https://web.archive.org/web/20251220000525/https://poynton.ca/PDFs/Guided_tour.pdf) — o tratamento técnico mais claro do porquê existem tantos espaços de cor e quando cada um importa
- [PyTorch Vision Transforms Docs](https://pytorch.org/vision/stable/transforms.html) — o pipeline completo de transformações que você realmente vai compor em produção
- [How JPEG Works (Colt McAnlis)](https://www.youtube.com/watch?v=F1kYBnY6mwg) — um tour visual direto sobre subamostragem de croma, DCT e por que JPEG codifica YCbCr em vez de RGB
- [ImageNet Preprocessing Conventions (torchvision models)](https://pytorch.org/vision/stable/models.html) — a fonte da verdade para `mean=[0.485, 0.456, 0.406]` e por que todo modelo no model zoo espera isso
