# Configuração do Editor

> Seu editor é seu copiloto. Configure-o uma vez para que ele saia do seu caminho e comece a trabalhar a seu favor.

**Tipo:** Construção
**Linguagens:** --
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~20 minutos

## Objetivos de aprendizagem

- Instalar o VS Code com extensões essenciais para Python, Jupyter, linting e SSH remoto
- Configurar formatação ao salvar (*format-on-save*), verificação de tipos e rolagem de saída de notebooks para fluxos de IA
- Configurar o Remote SSH para editar e depurar código em máquinas remotas com GPU como se fossem locais
- Avaliar alternativas de editor (Cursor, Windsurf, Neovim) e suas vantagens e desvantagens para trabalho com IA

## O problema

Você vai passar milhares de horas dentro do seu editor escrevendo Python, executando notebooks, depurando loops de treinamento e acessando máquinas com GPU via SSH. Um editor mal configurado transforma cada sessão em atrito: sem autocompletar, sem dicas de tipo, sem erros inline, formatação manual e um fluxo de terminal desajeitado.

A configuração certa leva 20 minutos. Pulá-la custa a você 20 minutos todos os dias.

## O conceito

Uma configuração de editor para engenharia de IA precisa de cinco coisas:

```mermaid
graph TD
    L5["5. Desenvolvimento Remoto<br/>SSH em máquinas GPU, VMs na nuvem"] --> L4
    L4["4. Integração com Terminal<br/>Executar scripts, depurar, monitorar GPU"] --> L3
    L3["3. Configurações Específicas de IA<br/>Autoformatação, verificação de tipos, réguas"] --> L2
    L2["2. Extensões<br/>Python, Jupyter, Pylance, GitLens"] --> L1
    L1["1. Editor Base<br/>VS Code — gratuito, extensível, universal"]
```

```figure
s0-lsp-roundtrip
```

## Construa na prática

### Passo 1: Instale o VS Code

O VS Code é o editor recomendado. Ele é gratuito, roda em qualquer sistema operacional, tem suporte de primeira classe a Jupyter notebooks e o ecossistema de extensões cobre tudo o que você precisa para trabalho com IA.

Baixe em [code.visualstudio.com](https://code.visualstudio.com/).

Verifique pelo terminal:

```bash
code --version
```

Se `code` não for encontrado no macOS, abra o VS Code, pressione `Cmd+Shift+P`, digite "Shell Command" e selecione "Install 'code' command in PATH".

### Passo 2: Instale as extensões essenciais

Abra o terminal integrado no VS Code (`` Ctrl+` `` em qualquer plataforma) e instale as extensões que importam para trabalho com IA:

```bash
code --install-extension ms-python.python
code --install-extension ms-python.vscode-pylance
code --install-extension ms-toolsai.jupyter
code --install-extension eamodio.gitlens
code --install-extension ms-vscode-remote.remote-ssh
code --install-extension ms-python.debugpy
code --install-extension ms-python.black-formatter
code --install-extension charliermarsh.ruff
```

O que cada uma faz:

| Extensão | Por quê |
|----------|---------|
| Python | Suporte à linguagem, detecção de ambiente virtual, execução/depuração |
| Pylance | Verificação rápida de tipos, autocompletar, resolução de imports |
| Jupyter | Executar notebooks dentro do VS Code, explorador de variáveis |
| GitLens | Ver quem alterou o quê, git blame inline |
| Remote SSH | Abrir uma pasta em uma máquina remota com GPU como se fosse local |
| Debugpy | Depuração passo a passo para Python |
| Black Formatter | Formatação automática ao salvar, estilo consistente |
| Ruff | Linting rápido, captura erros comuns |

O arquivo `code/vscode/extensions.json` desta lição contém a lista completa de recomendações. Copie-o para `.vscode/extensions.json` na pasta do seu projeto, e o VS Code sugerirá instalá-las quando você abrir essa pasta.

### Passo 3: Configure as preferências

Copie as configurações de `code/vscode/settings.json` desta lição, ou aplique-as manualmente em `Settings > Open Settings (JSON)`.

As configurações-chave para trabalho com IA:

```jsonc
{
    "python.analysis.typeCheckingMode": "basic",
    "editor.formatOnSave": true,
    "editor.rulers": [88, 120],
    "notebook.output.scrolling": true,
    "files.autoSave": "afterDelay"
}
```

Por que elas importam:

- **Verificação de tipos no modo basic**: Captura tipos de argumentos errados antes de você executar. Economiza tempo de depuração com incompatibilidades de formato de tensores e parâmetros errados de API.
- **Formatar ao salvar (*Format on save*)**: Nunca mais pense em formatação. O Black cuida disso.
- **Réguas em 88 e 120**: O Black quebra linhas em 88. O marcador 120 mostra quando docstrings e comentários estão ficando longos demais.
- **Rolagem de saída de notebooks**: Loops de treinamento imprimem milhares de linhas. Sem rolagem, o painel de saída explode.
- **Salvamento automático (*Auto-save*)**: Você vai esquecer de salvar. Seu script de treinamento vai rodar código desatualizado. O auto-save evita isso.

### Passo 4: Integração com o terminal

O terminal integrado do VS Code é onde você executa scripts de treinamento, monitora GPUs e gerencia ambientes.

Configure-o corretamente:

```jsonc
{
    "terminal.integrated.defaultProfile.osx": "zsh",
    "terminal.integrated.defaultProfile.linux": "bash",
    "terminal.integrated.fontSize": 13,
    "terminal.integrated.scrollback": 10000
}
```

Atalhos úteis:

| Ação | macOS | Linux/Windows |
|------|-------|---------------|
| Alternar terminal | `` Ctrl+` `` | `` Ctrl+` `` |
| Novo terminal | `` Ctrl+Shift+` `` | `` Ctrl+Shift+` `` |
| Dividir terminal | `Cmd+\` | `Ctrl+Shift+5` |

Terminais divididos são úteis: um para rodar seu script, outro para monitorar a GPU com `nvidia-smi -l 1` ou `watch -n 1 nvidia-smi`.

### Passo 5: Desenvolvimento remoto (SSH em máquinas com GPU)

Esta é a extensão mais importante para trabalho com IA. Você vai executar treinamentos em máquinas remotas (VMs na nuvem, servidores de laboratório, Lambda, Vast.ai). O Remote SSH permite abrir o sistema de arquivos remoto, editar arquivos, rodar terminais e depurar como se tudo fosse local.

Configuração:

1. Instale a extensão Remote SSH (feito no Passo 2).
2. Pressione `Ctrl+Shift+P` (ou `Cmd+Shift+P`), digite "Remote-SSH: Connect to Host".
3. Informe `user@your-gpu-box-ip`.
4. O VS Code instala seu componente de servidor na máquina remota automaticamente.

Para acesso sem senha, configure chaves SSH:

```bash
ssh-keygen -t ed25519 -C "your-email@example.com"
ssh-copy-id user@your-gpu-box-ip
```

Adicione o host a `~/.ssh/config` por praticidade:

```text
Host gpu-box
    HostName 203.0.113.50
    User ubuntu
    IdentityFile ~/.ssh/id_ed25519
    ForwardAgent yes
```

Agora `Remote-SSH: Connect to Host > gpu-box` conecta instantaneamente.

## Alternativas

### Cursor

[cursor.com](https://cursor.com) é um fork do VS Code com geração de código por IA integrada. Ele usa o mesmo ecossistema de extensões e formato de configurações. Se você usa o Cursor, tudo nesta lição continua válido. Importe os mesmos `settings.json` e `extensions.json`.

### Windsurf

[windsurf.com](https://windsurf.com) é outro fork do VS Code focado em IA. Mesma história: mesmas extensões, mesmo formato de configurações, mesmo suporte a Remote SSH.

### Vim/Neovim

Se você já usa Vim ou Neovim e é produtivo nele, continue nele. A configuração mínima para trabalho com Python em IA:

- **pyright** ou **pylsp** para verificação de tipos (via Mason ou instalação manual)
- **nvim-lspconfig** para integração com servidor de linguagem
- **jupyter-vim** ou **molten-nvim** para execução estilo notebook
- **telescope.nvim** para busca de arquivos/símbolos
- **none-ls.nvim** com black e ruff para formatação/linting

Se você ainda não usa Vim, não comece agora. A curva de aprendizado vai competir com o aprendizado de engenharia de IA. Use o VS Code.

## Use na prática

Com essa configuração, seu fluxo diário fica assim:

1. Abra a pasta do projeto no VS Code (ou conecte-se via Remote SSH a uma máquina com GPU).
2. Escreva Python no editor com autocompletar, dicas de tipo e erros inline.
3. Execute Jupyter notebooks inline com a extensão Jupyter.
4. Use o terminal integrado para scripts de treinamento, `uv pip install` e monitoramento de GPU.
5. Revise as alterações com o GitLens antes de fazer commit.

## Exercícios

1. Instale o VS Code e todas as extensões listadas no Passo 2
2. Copie o `settings.json` desta lição para a configuração do seu VS Code
3. Abra um arquivo Python e verifique se o Pylance mostra dicas de tipo e se o Black formata ao salvar
4. Se você tiver acesso a uma máquina remota, configure o Remote SSH e abra uma pasta nela

### Dicas

**Exercício 1.** Instale as extensões da tabela do Passo 2, ou instale cada ID em `code/vscode/extensions.json` com `code --install-extension <id>`. Execute `code --list-extensions` e confira cada ID com o arquivo.

**Exercício 2.** Abra Settings > Open Settings (JSON) e copie o conteúdo de `code/vscode/settings.json` para dentro dele. Se o arquivo já tiver configurações, mescle as chaves mantendo um JSON válido; o VS Code marca um arquivo quebrado com uma linha vermelha.

**Exercício 3.** Escreva uma função com anotação de tipo e passe o mouse sobre uma chamada a ela; o Pylance mostra o tipo inferido. Adicione espaços extras em uma linha e salve o arquivo; o Black deve reformatar a linha ao salvar.

**Exercício 4.** Adicione o servidor a `~/.ssh/config` primeiro e confirme que `ssh <host>` funciona em um terminal. Depois use o comando Remote SSH para conectar; a barra de status mostra o nome do host quando o VS Code está rodando na máquina remota.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| LSP | "Motor de autocompletar" | Language Server Protocol: um padrão para editores obterem informações de tipo, autocompletar e diagnósticos de um servidor específico da linguagem |
| Pylance | "O plugin de Python" | Servidor de linguagem Python da Microsoft que usa o Pyright para verificação de tipos e IntelliSense |
| Remote SSH | "Trabalhar no servidor" | Extensão do VS Code que executa um servidor leve em uma máquina remota e transmite a interface para o seu editor local |
| Formatar ao salvar (*Format on save*) | "Auto-prettier" | O editor executa um formatador (Black, Ruff) toda vez que você salva, mantendo o estilo do código sempre consistente |
