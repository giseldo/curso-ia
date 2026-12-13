# Docker para IA

> Contêineres fazem "funciona na minha máquina" virar coisa do passado.

**Tipo:** Construção
**Linguagens:** Docker
**Pré-requisitos:** Fase 0, Lições 01 e 03
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Construir uma imagem Docker com suporte a GPU, CUDA, PyTorch e bibliotecas de IA a partir de um Dockerfile
- Montar diretórios do host como volumes para persistir modelos, conjuntos de dados e código entre reconstruções de contêiner
- Configurar o NVIDIA Container Toolkit para expor GPUs dentro de contêineres
- Orquestrar aplicações de IA com múltiplos serviços (servidor de inferência + banco de dados vetorial) usando Docker Compose

## O problema

Você treinou um modelo no seu notebook com PyTorch 2.3, CUDA 12.4 e Python 3.12. Seu colega tem PyTorch 2.1, CUDA 11.8 e Python 3.10. Seu modelo quebra na máquina dele. Seu Dockerfile funciona nas duas.

Projetos de IA são pesadelos de dependências. Uma stack típica inclui Python, PyTorch, drivers CUDA, cuDNN, bibliotecas C de sistema e pacotes especializados como `flash-attn` que exigem versões exatas de compilador. O Docker empacota tudo isso em uma única imagem que roda de forma idêntica em qualquer lugar.

## O conceito

O Docker empacota seu código, runtime, bibliotecas e ferramentas de sistema em uma unidade isolada chamada contêiner. Pense nele como uma máquina virtual leve, exceto pelo fato de compartilhar o kernel do sistema operacional do host em vez de rodar o seu próprio, então ele inicia em segundos em vez de minutos.

```mermaid
graph TD
    subgraph without["Sem Docker"]
        A1["Sua máquina<br/>Python 3.12<br/>CUDA 12.4<br/>PyTorch 2.3"] -->|quebra| X1["???"]
        A2["Máquina do colega<br/>Python 3.10<br/>CUDA 11.8<br/>PyTorch 2.1"] -->|quebra| X2["???"]
        A3["Servidor<br/>Python 3.11<br/>CUDA 12.1<br/>PyTorch 2.2"] -->|quebra| X3["???"]
    end

    subgraph with_docker["Com Docker — Mesma imagem em todo lugar"]
        B1["Sua máquina<br/>Python 3.12 | CUDA 12.4<br/>PyTorch 2.3 | Seu código"]
        B2["Máquina do colega<br/>Python 3.12 | CUDA 12.4<br/>PyTorch 2.3 | Seu código"]
        B3["Servidor<br/>Python 3.12 | CUDA 12.4<br/>PyTorch 2.3 | Seu código"]
    end
```

### Por que projetos de IA precisam mais do Docker do que a maioria

1. **Drivers de GPU são frágeis.** Código CUDA 12.4 não roda em CUDA 11.8. O Docker isola o toolkit CUDA dentro do contêiner enquanto compartilha o driver de GPU do host por meio do NVIDIA Container Toolkit.

2. **Pesos de modelos são grandes.** Um modelo de 7B parâmetros tem 14 GB em fp16. Você não quer baixá-lo novamente toda vez que reconstruir a imagem. Volumes Docker permitem montar um diretório de modelos a partir do host.

3. **Arquiteturas com múltiplos serviços são comuns.** Uma aplicação real de IA não é apenas um script Python. É um servidor de inferência, um banco de dados vetorial para RAG e talvez um frontend web. O Docker Compose orquestra tudo isso com um único comando.

### Vocabulário-chave

| Termo | O que significa |
|-------|-----------------|
| Imagem (*Image*) | Um modelo somente leitura. Sua receita. Construída a partir de um Dockerfile. |
| Contêiner (*Container*) | Uma instância em execução de uma imagem. Sua cozinha. |
| Dockerfile | Instruções para construir uma imagem. Camada por camada. |
| Volume | Armazenamento persistente que sobrevive a reinicializações do contêiner. |
| docker-compose | Uma ferramenta para definir aplicações multicontêiner em YAML. |

### Padrões comuns de contêineres em IA

```text
Contêiner de Desenvolvimento (Dev Container)
  Toolkit completo. Suporte a editor. Jupyter. Ferramentas de depuração.
  Usado durante desenvolvimento e experimentação.

Contêiner de Treinamento (Training Container)
  Minimalista. Apenas o script de treinamento e dependências.
  Roda em clusters de GPU. Sem editor, sem Jupyter.

Contêiner de Inferência (Inference Container)
  Otimizado para servir modelos. Imagem pequena. Inicialização rápida (cold start).
  Roda atrás de um balanceador de carga em produção.
```

```figure
s0-image-layers
```

## Construa na prática

### Passo 1: Instale o Docker

```bash
# macOS
brew install --cask docker
open /Applications/Docker.app

# Ubuntu
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# Faça logout e login novamente para a mudança de grupo fazer efeito
```

Verifique:

```bash
docker --version
docker run hello-world
```

### Passo 2: Instale o NVIDIA Container Toolkit (Linux com GPU NVIDIA)

Isso permite que contêineres Docker acessem sua GPU. Usuários de macOS e Windows (WSL2) podem pular esta etapa; o Docker Desktop lida com o repasse de GPU de forma diferente nessas plataformas.

```bash
distribution=$(. /etc/os-release;echo $ID$VERSION_ID)
curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
curl -s -L https://nvidia.github.io/libnvidia-container/$distribution/libnvidia-container.list | \
    sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' | \
    sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list

sudo apt-get update
sudo apt-get install -y nvidia-container-toolkit
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
```

Teste o acesso à GPU dentro de um contêiner:

```bash
docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi
```

Se você vir as informações da sua GPU, o toolkit está funcionando.

### Passo 3: Entenda imagens base

Escolher a imagem base certa economiza horas de depuração.

```text
nvidia/cuda:12.4.1-devel-ubuntu22.04
  Toolkit CUDA completo. Compiladores incluídos.
  Use para: compilar pacotes que precisam do nvcc (flash-attn, bitsandbytes)
  Tamanho: ~4 GB

nvidia/cuda:12.4.1-runtime-ubuntu22.04
  Apenas runtime CUDA. Sem compiladores.
  Use para: executar código pré-compilado
  Tamanho: ~1.5 GB

pytorch/pytorch:2.6.0-cuda12.4-cudnn9-runtime
  PyTorch pré-instalado sobre CUDA.
  Use para: pular a etapa de instalação do PyTorch
  Tamanho: ~6 GB

python:3.12-slim
  Sem CUDA. Apenas CPU.
  Use para: inferência em CPU, ferramentas leves
  Tamanho: ~150 MB
```

### Passo 4: Escreva um Dockerfile para desenvolvimento em IA

Aqui está o Dockerfile em `code/Dockerfile`. Acompanhe:

```dockerfile
FROM --platform=linux/amd64 nvidia/cuda:12.4.1-devel-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    software-properties-common \
    git \
    curl \
    build-essential \
    && add-apt-repository -y ppa:deadsnakes/ppa \
    && apt-get update && apt-get install -y --no-install-recommends \
    python3.12 \
    python3.12-venv \
    python3.12-dev \
    && rm -rf /var/lib/apt/lists/*

RUN update-alternatives --install /usr/bin/python python /usr/bin/python3.12 1

RUN curl -sSL https://raw.githubusercontent.com/pypa/get-pip/3b73145063be545b649ad9ca83ea8da5fc915a4f/public/get-pip.py -o /tmp/get-pip.py \
    && echo "a341e1a43e38001c551a1508a73ff23636a11970b61d901d9a1cad2a18f57055  /tmp/get-pip.py" | sha256sum -c - \
    && python /tmp/get-pip.py \
    && rm /tmp/get-pip.py \
    && update-alternatives --install /usr/bin/pip pip /usr/local/bin/pip3.12 1

RUN python -m pip install --no-cache-dir --upgrade pip setuptools wheel

RUN python -m pip install --no-cache-dir \
    torch==2.6.0+cu124 \
    torchvision==0.21.0+cu124 \
    torchaudio==2.6.0+cu124 \
    --index-url https://download.pytorch.org/whl/cu124

RUN python -m pip install --no-cache-dir \
    numpy \
    pandas \
    scikit-learn \
    matplotlib \
    jupyter \
    transformers \
    datasets \
    accelerate \
    safetensors

WORKDIR /workspace

VOLUME ["/workspace", "/models"]

EXPOSE 8888

CMD ["python"]
```

Construa a imagem:

```bash
docker build -t ai-dev -f phases/00-setup-and-tooling/07-docker-for-ai/code/Dockerfile .
```

Isso leva um tempo na primeira vez (baixando a imagem base CUDA + PyTorch). Construções seguintes usam camadas em cache.

**macOS / Apple Silicon (M1/M2/M3/M4):** A opção `--platform=linux/amd64` na linha `FROM` é o que faz esse build funcionar em um Mac. A imagem base CUDA também oferece uma variante arm64 e o Docker Desktop a escolhe automaticamente no Apple Silicon, mas o PyTorch publica seus wheels `cu124` apenas para x86_64, então a camada `pip install torch==2.6.0+cu124` falha com `No matching distribution found for torch==2.6.0+cu124`. Fixar a plataforma baixa a imagem x86_64 e a executa sob emulação: o build é mais lento e o contêiner não tem GPU (não há CUDA em um Mac de qualquer forma). Remova `--gpus all` dos comandos `docker run` abaixo em um Mac. Para trabalho com GPU no Apple Silicon, execute as lições nativamente com o build MPS da Lição 01 e mantenha esta imagem para hosts Linux x86_64 com GPU NVIDIA.

Execute:

```bash
docker run --rm -it --gpus all \
    -v $(pwd):/workspace \
    -v ~/models:/models \
    ai-dev python -c "import torch; print(f'PyTorch {torch.__version__}, CUDA: {torch.cuda.is_available()}')"
```

Execute o Jupyter dentro do contêiner:

```bash
docker run --rm -it --gpus all \
    -v $(pwd):/workspace \
    -v ~/models:/models \
    -p 8888:8888 \
    ai-dev jupyter notebook --ip=0.0.0.0 --port=8888 --no-browser --allow-root
```

### Passo 5: Montagem de volumes para dados e modelos

Montagens de volume são críticas para trabalhos de IA. Sem elas, seus downloads de modelos de 14 GB somem quando o contêiner para.

```bash
# Monte seu código
-v $(pwd):/workspace

# Monte um diretório compartilhado de modelos
-v ~/models:/models

# Monte conjuntos de dados
-v ~/datasets:/data
```

Dentro do seu script de treinamento, carregue a partir do caminho montado:

```python
from transformers import AutoModel

model = AutoModel.from_pretrained("/models/llama-7b")
```

O modelo fica no sistema de arquivos do seu host. Reconstrua o contêiner quantas vezes quiser sem baixar novamente.

### Passo 6: Docker Compose para apps de IA com múltiplos serviços

Uma aplicação real de RAG precisa de um servidor de inferência e de um banco de dados vetorial. O Docker Compose executa ambos com um único comando.

Veja `code/docker-compose.yml`:

```yaml
services:
  ai-dev:
    build:
      context: .
      dockerfile: Dockerfile
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: all
              capabilities: [gpu]
    volumes:
      - ../../../:/workspace
      - ~/models:/models
      - ~/datasets:/data
    ports:
      - "8888:8888"
    stdin_open: true
    tty: true
    command: jupyter notebook --ip=0.0.0.0 --port=8888 --no-browser --allow-root

  qdrant:
    image: qdrant/qdrant:v1.12.5
    ports:
      - "6333:6333"
      - "6334:6334"
    volumes:
      - qdrant_data:/qdrant/storage

volumes:
  qdrant_data:
```

Inicie tudo:

```bash
cd phases/00-setup-and-tooling/07-docker-for-ai/code
docker compose up -d
```

Agora seu contêiner de desenvolvimento de IA pode acessar o banco de dados vetorial em `http://qdrant:6333` pelo nome do serviço. O Docker Compose cria uma rede compartilhada automaticamente.

Teste a conexão de dentro do contêiner de IA:

```python
from qdrant_client import QdrantClient

client = QdrantClient(host="qdrant", port=6333)
print(client.get_collections())
```

Pare tudo:

```bash
docker compose down
```

Adicione `-v` para também excluir o volume do qdrant:

```bash
docker compose down -v
```

### Passo 7: Comandos Docker úteis para trabalho com IA

```bash
# Listar contêineres em execução
docker ps

# Listar todas as imagens e seus tamanhos
docker images

# Remover imagens não utilizadas (liberar espaço em disco)
docker system prune -a

# Verificar uso de GPU dentro de um contêiner em execução
docker exec -it <container_id> nvidia-smi

# Copiar um arquivo do contêiner para o host
docker cp <container_id>:/workspace/results.csv ./results.csv

# Ver logs do contêiner
docker logs -f <container_id>
```

## Use na prática

Agora você tem um ambiente de desenvolvimento de IA reproduzível. Para o restante deste curso:

- Use `docker compose up` para iniciar seu ambiente de desenvolvimento e banco de dados vetorial juntos
- Monte seu código, modelos e dados como volumes para que nada se perca entre reconstruções
- Quando uma lição exigir um novo pacote Python, adicione-o ao Dockerfile e reconstrua
- Compartilhe seu Dockerfile com colegas de equipe. Eles terão exatamente o mesmo ambiente.

### Sem GPU?

Remova a flag `--gpus all` e o bloco deploy da NVIDIA. O contêiner continua funcionando para lições baseadas em CPU. O PyTorch detecta a ausência de CUDA e recorre à CPU automaticamente.

## Exercícios

1. Construa o Dockerfile e execute `python -c "import torch; print(torch.__version__)"` dentro do contêiner
2. Inicie a stack do docker-compose e verifique se o Qdrant está acessível a partir do contêiner de IA em `http://qdrant:6333/collections`
3. Adicione `flask` ao Dockerfile, reconstrua e execute um servidor de API simples na porta 5000. Mapeie a porta com `-p 5000:5000`
4. Meça o tamanho da imagem com `docker images`. Experimente trocar a imagem base de `devel` para `runtime` e compare os tamanhos

### Dicas

**Exercício 1.** Construa com o comando `docker build -t ai-dev -f phases/00-setup-and-tooling/07-docker-for-ai/code/Dockerfile .` da lição e execute o import dentro de `docker run --rm ai-dev`. Em um Mac, omita `--gpus all`, como explicado na lição. O contêiner deve imprimir uma versão que começa com `2.6.0`.

**Exercício 2.** Execute `docker compose up -d` na pasta `code/` e abra um shell no serviço `ai-dev` com `docker compose exec ai-dev bash`. Dentro dele, execute `curl http://qdrant:6333/collections`; uma resposta JSON significa que o nome do serviço resolve na rede do compose.

**Exercício 3.** Adicione uma linha `RUN pip install flask` ao Dockerfile, reconstrua e inicie o servidor com `host="0.0.0.0"`, porque um servidor vinculado a localhost dentro do contêiner não é acessível de fora. Abra `http://localhost:5000` na sua máquina para confirmar que o mapeamento de porta funciona.

**Exercício 4.** Execute `docker images ai-dev` e anote a coluna SIZE. Mude `devel` para `runtime` na linha `FROM`, construa com uma nova tag e compare os dois tamanhos; a imagem runtime omite os compiladores e cabeçalhos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Contêiner (*Container*) | "VM leve" | Um processo isolado usando o kernel do host, com seu próprio sistema de arquivos e rede |
| Camada de imagem (*Image layer*) | "Passo em cache" | Cada instrução do Dockerfile cria uma camada. Camadas inalteradas ficam em cache, tornando reconstruções rápidas. |
| NVIDIA Container Toolkit | "GPU no Docker" | Um hook de runtime que expõe GPUs do host para contêineres via flag `--gpus` |
| Montagem de volume (*Volume mount*) | "Pasta compartilhada" | Um diretório no host mapeado dentro do contêiner. Alterações persistem após o contêiner parar. |
| Imagem base (*Base image*) | "Ponto de partida" | A imagem `FROM` sobre a qual seu Dockerfile constrói. Determina o que já vem pré-instalado. |
