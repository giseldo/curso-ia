# Ambiente de Desenvolvimento

> Suas ferramentas moldam a forma como você pensa. Configure-as uma vez, e configure direito.

**Tipo:** Prática (Build)
**Linguagens:** Python, Node.js, Rust
**Pré-requisitos:** Nenhum
**Tempo:** ~45 minutos

## Objetivos de Aprendizagem

- Configurar as toolchains de Python 3.11+, Node.js 20+ e Rust do zero
- Configurar ambientes virtuais e gerenciadores de pacotes para builds reproduzíveis
- Verificar o acesso à GPU com CUDA e executar uma operação de teste com tensores
- Entender a pilha em quatro camadas: sistema, gerenciadores de pacotes, runtimes e bibliotecas de IA

## O Problema

Você está prestes a aprender engenharia de IA em mais de 500 lições usando Python, TypeScript, Rust e Julia. Se o seu ambiente estiver quebrado, cada lição vira uma briga contra ferramentas em vez de aprendizado.

A maioria das pessoas pula a configuração do ambiente. Depois, passa horas depurando erros de importação, conflitos de versões e drivers CUDA ausentes. Vamos fazer isso direito uma única vez.

## O Conceito

Um ambiente de engenharia de IA possui quatro camadas:

```mermaid
graph TD
    A["4. Bibliotecas de IA/ML\nPyTorch, JAX, transformers, etc."] --> B["3. Runtimes de Linguagem\nPython 3.11+, Node 20+, Rust, Julia"]
    B --> C["2. Gerenciadores de Pacotes\nuv, pnpm, cargo, juliaup"]
    C --> D["1. Base do Sistema\nSO, shell, git, editor, drivers de GPU"]
```

Instalamos de baixo para cima. Cada camada depende da camada imediatamente abaixo.

```figure
s0-env-stack
```

## Construa na Prática

### Passo 1: Base do Sistema

Verifique o seu sistema e instale os utilitários essenciais.

```bash
# Ubuntu/Debian
sudo apt update && sudo apt install -y build-essential git curl wget unzip

# Windows (use WSL2)
wsl --install -d Ubuntu-24.04
```

O pacote `build-essential` fornece `cc` (`gcc`), `ld` e as bibliotecas padrão em C — necessários para o Rust (`rustc`/`cargo`) e para pacotes Python com extensões nativas:

```bash
sudo apt update && sudo apt install -y build-essential
```

### Passo 2: Clonar o Repositório do Curso

Antes de criar o ambiente virtual ou rodar os scripts de verificação e das lições, você precisa **clonar o repositório para a sua máquina** e entrar na pasta raiz dele (onde ficam `README.md` e `phases/`):

```bash
git clone https://github.com/giseldo/curso-ia.git
cd curso-ia
```

Confira se está na raiz correta listando os arquivos principais:

```bash
ls README.md phases/
```

> Todos os comandos de ambiente virtual (`uv venv`), execução de códigos e testes das lições nos passos seguintes devem ser rodados a partir dessa pasta raiz (`curso-ia/`).

### Passo 3: Python com uv

Usamos o `uv` — ele é de 10 a 100 vezes mais rápido que o `pip` e gerencia ambientes virtuais automaticamente.

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh

uv python install 3.12

uv venv
source .venv/bin/activate  # ou .venv\Scripts\activate no Windows

uv pip install numpy matplotlib jupyter
```

Verifique a instalação:

```python
import sys
print(f"Python {sys.version}")

import numpy as np
print(f"NumPy {np.__version__}")
a = np.array([1, 2, 3])
print(f"Vetor: {a}, produto escalar por si mesmo: {np.dot(a, a)}")
```

### Passo 4: Node.js com pnpm

Necessário para as lições em TypeScript (agentes, servidores MCP e aplicações web).

```bash
curl -fsSL https://fnm.vercel.app/install | bash
fnm install 22
fnm use 22

npm install -g pnpm

node -e "console.log('Node', process.version)"
```

O instalador do `fnm` verifica primeiro se o `unzip` está disponível e encerra com `Not installing fnm due to missing dependencies.` quando ele não existe, pois precisa descompactar um arquivo zip no Linux. No Ubuntu, Debian e WSL2, o `unzip` já é instalado pelo comando `apt` do Passo 1 (rode `sudo apt install -y unzip` caso tenha pulado esse passo).

### Passo 5: Rust

Usado nas lições críticas de desempenho (inferência e sistemas).

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

rustc --version
cargo --version
```

> **Nota:** No Ubuntu/Debian (ou WSL2), o `rustc` e o `cargo` precisam de `cc` (`gcc`), `ld` e das bibliotecas padrão em C fornecidas pelo pacote `build-essential` (`sudo apt update && sudo apt install -y build-essential`) para linkar binários.

### Passo 6: Julia (Opcional)

Usada em lições com foco pesado em matemática, onde Julia se destaca.

```bash
curl -fsSL https://install.julialang.org | sh

julia -e 'println("Julia ", VERSION)'
```

### Passo 7: Configuração de GPU (Se Você Tiver Uma)

**NVIDIA (Linux / Windows):**

```bash
nvidia-smi

# Instalar o PyTorch com suporte a CUDA
uv pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu124
```

**AMD Radeon (Linux / WSL2 com ROCm):**

```bash
rocm-smi

# Instalar o PyTorch com suporte a ROCm
uv pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/rocm6.2
```

> No PyTorch com ROCm, a verificação também usa `torch.cuda.is_available()` (via camada HIP) — se retornar `True`, sua Radeon está pronta para acelerar tensores.

**AMD Radeon (Windows nativo com DirectML):**

Se você estiver rodando Python diretamente no Windows (fora do WSL2 com ROCm), use o backend DirectML:

```bash
uv pip install torch-directml
```

```python
import torch_directml
device = torch_directml.device()
print(f"GPU DirectML: {torch_directml.device_name(0)}")
```

Verifique se o PyTorch reconhece a GPU (NVIDIA CUDA ou AMD ROCm):

```python
import torch
print(f"GPU disponível (CUDA/ROCm): {torch.cuda.is_available()}")
if torch.cuda.is_available():
    print(f"GPU: {torch.cuda.get_device_name(0)}")
    if getattr(torch.version, "hip", None):
        print(f"ROCm (HIP): {torch.version.hip}")
```

Não tem GPU? Sem problema. A maior parte das lições roda normalmente na CPU. Para lições que exigem treinamento mais pesado, você pode usar o Google Colab ou GPUs na nuvem.

### Passo 8: Verifique a Rota que Você Quer Começar

Execute todos os comandos desta lição a partir da raiz do repositório — o diretório que contém `README.md` e `phases/`. A verificação inicial (*preflight*) checa apenas o que você precisa para iniciar a rota escolhida e ignora ferramentas de etapas futuras por padrão, dando uma resposta direta em vez de uma enxurrada de avisos.

Para iniciar a sequência completa para iniciantes:

```bash
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route beginner
```

Ou verifique apenas a trilha que deseja seguir:

```bash
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route ml-foundations
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route llm-engineering
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route agents
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route mcp
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route agent-skills
python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route certification
```

Adicione `--show-later` se quiser que o script também inspecione ferramentas opcionais e dependências usadas em lições mais avançadas. A ausência de uma ferramenta futura nunca bloqueia a rota selecionada.

Cada verificação obrigatória que falhar mostra o caminho detectado ou o erro de importação junto com o comando exato de correção. As rotas de Agent Skills e de certificação também exibem checagens manuais para o host de IA, já que um script Python não consegue provar se o seu agente descobriu uma skill ou se o diretório escolhido tem permissão de escrita.

Quando a verificação inicial da rota `beginner` passar, ela exibe exatamente a primeira lição executável:

```text
Ready to start Beginner course.
Next: python3 phases/01-math-foundations/01-linear-algebra-intuition/code/vectors.py
```

## Use na Prática

Seu ambiente já está pronto para começar a rota verificada. Instale ferramentas adicionais apenas quando uma lição exigir, em vez de travar seu início tentando configurar toda a pilha de uma vez. Veja o que você vai usar ao longo do currículo:

| Linguagem | Onde é usada | Gerenciador de pacotes |
|-----------|--------------|------------------------|
| Python | Fases 1–12 (ML, DL, NLP, Visão, Áudio, LLMs) | uv |
| TypeScript | Fases 13–17 (Ferramentas, Agentes, Enxames, Infraestrutura) | pnpm |
| Rust | Fases 12, 15–17 (Sistemas críticos de desempenho) | cargo |
| Julia | Fase 1 (Fundamentos matemáticos) | Pkg |

## Entregue

Esta lição entrega um script de verificação que qualquer pessoa pode rodar para validar o próprio ambiente.

Consulte `outputs/prompt-env-check.md` para usar um prompt que ajuda assistentes de IA a diagnosticar problemas de configuração do ambiente.

## Exercícios

1. Execute o script de verificação e corrija todas as falhas encontradas.
2. Crie um ambiente virtual Python para este curso e instale o PyTorch.
3. Escreva um "hello world" nas quatro linguagens e execute cada um deles.

### Dicas

**Exercício 1.** Execute `python3 phases/00-setup-and-tooling/01-dev-environment/code/verify.py --route beginner` a partir da raiz do repositório e corrija a primeira linha com falha antes de passar para a próxima. O exercício está concluído quando você rodar o script novamente e todas as verificações obrigatórias passarem.

**Exercício 2.** Crie o ambiente com `uv venv` na raiz do repositório, ative-o e instale o PyTorch usando o comando do Passo 7 adequado ao seu hardware. Rode `python -c "import torch; print(torch.__version__)"` dentro do ambiente; se o número da versão aparecer, a instalação funcionou.

**Exercício 3.** Use os quatro runtimes da pilha apresentada em *O Conceito*: Python, TypeScript no Node.js, Rust e Julia. Escreva um pequeno arquivo em cada linguagem e execute com `python3`, `npx tsx` (o Node.js não executa arquivos `.ts` diretamente), `cargo run` ou `rustc`, e `julia`. Cada execução deve imprimir sua mensagem e encerrar com código `0`.
