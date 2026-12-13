# Ambientes Python

> O inferno das dependências é real. Ambientes virtuais são a cura.

**Tipo:** Construção
**Linguagens:** Shell
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~30 minutos

## Objetivos de aprendizagem

- Criar ambientes virtuais isolados usando `uv`, `venv` ou `conda`
- Escrever um `pyproject.toml` com grupos de dependências opcionais e gerar lockfiles para reprodutibilidade
- Diagnosticar e corrigir armadilhas comuns: instalações globais, mistura de pip/conda e incompatibilidade de versão do CUDA
- Implementar uma estratégia de ambiente por fase para projetos com dependências conflitantes

## O problema

Você instala o PyTorch 2.4 para um projeto de fine-tuning. Na semana seguinte, outro projeto precisa do PyTorch 2.1 porque seu build de CUDA está fixado. Você atualiza globalmente e o primeiro projeto quebra. Você faz downgrade e o segundo quebra.

Isso é o inferno das dependências (*dependency hell*). Ele acontece o tempo todo em trabalhos de IA/ML porque:

- PyTorch, JAX e TensorFlow trazem suas próprias ligações (*bindings*) de CUDA
- Bibliotecas de modelos fixam versões específicas de frameworks
- Um `pip install` global sobrescreve o que estava lá antes
- Builds de CUDA 11.8 não funcionam com drivers CUDA 12.x (e vice-versa)

A solução: cada projeto ganha seu próprio ambiente isolado com seus próprios pacotes.

## O conceito

```mermaid
graph TD
    subgraph without["Sem ambientes virtuais"]
        SP[Python do Sistema] --> T24["torch 2.4.0 (CUDA 12.4)\nProjeto A precisa disso"]
        SP --> T21["torch 2.1.0 (CUDA 11.8)\nProjeto B precisa disso"]
        SP --> CONFLICT["CONFLITO: apenas uma\nversão do torch pode existir"]
    end

    subgraph with["Com ambientes virtuais"]
        PA["Projeto A (.venv/)"] --> PA1["torch 2.4.0 (CUDA 12.4)"]
        PA --> PA2["transformers 4.44"]
        PB["Projeto B (.venv/)"] --> PB1["torch 2.1.0 (CUDA 11.8)"]
        PB --> PB2["diffusers 0.28"]
    end
```

```figure
s0-env-isolation
```

## Construa na prática

### Opção 1: uv venv (Recomendado)

`uv` é o gerenciador de pacotes Python mais rápido (10-100x mais rápido que o pip). Ele lida com ambientes virtuais, versões do Python e resolução de dependências em uma única ferramenta.

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh

uv python install 3.12

cd your-project
uv venv
source .venv/bin/activate
```

Instale pacotes:

```bash
uv pip install torch numpy
```

Crie um projeto com `pyproject.toml` em um único passo:

```bash
uv init my-ai-project
cd my-ai-project
uv add torch numpy matplotlib
```

### Opção 2: venv (Nativo)

Se você não puder instalar o `uv`, o Python já vem com o `venv`:

```bash
python3 -m venv .venv
source .venv/bin/activate  # Linux/macOS
.venv\Scripts\activate     # Windows

pip install torch numpy
```

Mais lento que o `uv`, mas funciona em qualquer lugar onde o Python esteja instalado.

### Opção 3: conda (Quando você precisar)

O Conda gerencia dependências que não são Python, como toolkits CUDA, cuDNN e bibliotecas em C. Use-o quando:

- Você precisar de uma versão específica do toolkit CUDA sem instalá-la no sistema inteiro
- Você estiver em um cluster compartilhado onde não pode instalar pacotes do sistema
- As instruções de instalação de uma biblioteca disserem "use conda"

```bash
# Instale o miniconda (não o Anaconda completo)
curl -LsSf https://repo.anaconda.com/miniconda/Miniconda3-latest-Linux-x86_64.sh -o miniconda.sh
bash miniconda.sh -b

conda create -n myproject python=3.12
conda activate myproject

conda install pytorch torchvision torchaudio pytorch-cuda=12.4 -c pytorch -c nvidia
```

Uma regra: se você usar conda para um ambiente, use conda para todos os pacotes naquele ambiente. Misturar `pip install` dentro de um ambiente conda causa conflitos de dependências difíceis de depurar.

### Para este curso: estratégia por fase

Você poderia criar um único ambiente para todo o curso. Não faça isso. Fases diferentes precisam de dependências diferentes (às vezes conflitantes).

Estratégia:

```text
ai-engineering-from-scratch/
├── .venv/                    <-- ambiente leve compartilhado para as fases 0-3
├── phases/
│   ├── 04-neural-networks/
│   │   └── .venv/            <-- ambiente PyTorch
│   ├── 05-cnns/
│   │   └── .venv/            <-- mesmo ambiente PyTorch (symlink ou compartilhado)
│   ├── 08-transformers/
│   │   └── .venv/            <-- pode precisar de versões diferentes de transformers
│   └── 11-llm-apis/
│       └── .venv/            <-- SDKs de API, não precisa de torch
```

O script em `code/env_setup.sh` cria o ambiente base para este curso.

## Noções básicas de pyproject.toml

Todo projeto Python deve ter um `pyproject.toml`. Ele substitui `setup.py`, `setup.cfg` e `requirements.txt` em um único arquivo.

```toml
[project]
name = "ai-engineering-from-scratch"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = [
    "numpy>=1.26",
    "matplotlib>=3.8",
    "jupyter>=1.0",
    "scikit-learn>=1.4",
]

[project.optional-dependencies]
torch = ["torch>=2.3", "torchvision>=0.18"]
llm = ["anthropic>=0.39", "openai>=1.50"]
```

Depois instale:

```bash
uv pip install -e ".[torch]"    # base + PyTorch
uv pip install -e ".[llm]"     # base + SDKs de LLM
uv pip install -e ".[torch,llm]" # tudo
```

## Lockfiles

Um lockfile fixa cada dependência (incluindo dependências transitivas) em versões exatas. Isso garante reprodutibilidade: qualquer pessoa que instalar a partir do lockfile terá exatamente os mesmos pacotes.

```bash
# uv gera uv.lock automaticamente ao usar uv add
uv add numpy

# abordagem pip-tools
uv pip compile pyproject.toml -o requirements.lock
uv pip install -r requirements.lock
```

Faça commit do seu lockfile no git. Quando alguém clonar o repositório, instalará a partir do lockfile e obterá versões idênticas.

## Erros comuns

### 1. Instalar globalmente

```bash
pip install torch  # RUIM: instala no Python do sistema

source .venv/bin/activate
pip install torch  # BOM: instala no ambiente virtual
```

Verifique para onde vão seus pacotes:

```bash
which python       # deve mostrar .venv/bin/python, não /usr/bin/python
which pip          # deve mostrar .venv/bin/pip
```

### 2. Misturar pip e conda

```bash
conda create -n myenv python=3.12
conda activate myenv
conda install pytorch -c pytorch
pip install some-other-package   # RUIM: pode quebrar o rastreamento de dependências do conda
conda install some-other-package # BOM: deixe o conda gerenciar tudo
```

Se você precisar usar pip dentro do conda (alguns pacotes só existem no pip), instale todos os pacotes conda primeiro e os pacotes pip por último.

### 3. Esquecer de ativar

```bash
python train.py           # usa o Python do sistema, faltam pacotes
source .venv/bin/activate
python train.py           # usa o Python do projeto, pacotes encontrados
```

O prompt do seu shell deve mostrar o nome do ambiente:

```text
(.venv) $ python train.py
```

### 4. Fazer commit do .venv no git

```bash
echo ".venv/" >> .gitignore
```

Ambientes virtuais têm entre 200 MB e 2 GB. Eles são locais e não são portáveis entre máquinas. Em vez disso, faça commit do `pyproject.toml` e do lockfile.

### 5. Incompatibilidade de versão do CUDA

```bash
nvidia-smi                # mostra a versão CUDA do driver (ex.: 12.4)
python -c "import torch; print(torch.version.cuda)"  # mostra a versão CUDA do PyTorch

# Elas precisam ser compatíveis.
# A versão CUDA do PyTorch deve ser <= à versão CUDA do driver.
```

## Use na prática

Execute o script de configuração para criar o ambiente do curso:

```bash
bash phases/00-setup-and-tooling/06-python-environments/code/env_setup.sh
```

Isso cria um `.venv` na raiz do repositório com as dependências principais instaladas e verificadas.

## Exercícios

1. Execute `env_setup.sh` e verifique se todas as checagens passam
2. Crie um segundo ambiente virtual, instale uma versão diferente do numpy nele e confirme que os dois ambientes estão isolados
3. Escreva um `pyproject.toml` para um projeto que precise tanto do PyTorch quanto do SDK da Anthropic
4. Instale um pacote globalmente de propósito (sem ativar um venv), observe onde ele vai parar e depois desinstale-o

### Dicas

**Exercício 1.** Execute `bash phases/00-setup-and-tooling/06-python-environments/code/env_setup.sh` a partir da raiz do repositório. Leia cada linha da saída; se uma checagem falhar, corrija esse item e execute o script novamente até que nenhuma checagem falhe.

**Exercício 2.** Crie o segundo ambiente em uma nova pasta com `uv venv`, ative-o e instale um numpy mais antigo com uma versão fixada como `numpy==1.26.4`. Execute `python -c "import numpy; print(numpy.__version__)"` em cada ambiente; as duas versões devem ser diferentes.

**Exercício 3.** Comece pelo exemplo em Noções básicas de pyproject.toml e liste `torch` e `anthropic` em `dependencies`. Execute `uv pip install -e .` ou `uv sync` em um novo ambiente; o arquivo está correto quando ambos os pacotes forem importados sem erro.

**Exercício 4.** Desative todos os ambientes, execute `pip install --user <small package>`, depois execute `pip show <package>` e leia a linha `Location`. Desinstale-o com `pip uninstall <package>` e execute `pip show` novamente para confirmar que foi removido.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ambiente virtual (*Virtual environment*) | "Um venv" | Um diretório isolado contendo um interpretador Python e pacotes, separado do Python do sistema |
| Lockfile | "Dependências fixadas" | Um arquivo que lista cada pacote e sua versão exata, garantindo instalações idênticas entre máquinas |
| pyproject.toml | "O novo setup.py" | O arquivo padrão de configuração de projetos Python, substituindo setup.py/setup.cfg/requirements.txt |
| Dependência transitiva | "Uma dependência de uma dependência" | O pacote B depende de C; se você instala A que depende de B, C é uma dependência transitiva de A |
| Incompatibilidade de CUDA | "Minha GPU não está funcionando" | O PyTorch foi compilado para uma versão de CUDA diferente da que o driver da sua GPU suporta |
