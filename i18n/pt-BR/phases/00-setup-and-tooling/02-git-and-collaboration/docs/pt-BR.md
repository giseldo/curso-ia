# Git e Colaboração

> Controle de versão não é opcional. Cada experimento, cada modelo e cada lição que você construir aqui será rastreado.

**Tipo:** Aprender
**Linguagens:** --
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~30 minutos

## Objetivos de aprendizagem

- Configurar sua identidade no Git e usar o fluxo diário de `add`, `commit` e `push`
- Criar e mesclar branches para experimentos isolados sem quebrar a `main`
- Escrever um `.gitignore` que exclua checkpoints de modelos e arquivos binários grandes
- Navegar pelo histórico de commits com `git log` para entender a evolução do projeto

## O problema

Você está prestes a escrever centenas de arquivos de código ao longo de 20 fases. Sem controle de versão, você vai perder trabalho, quebrar coisas sem conseguir desfazer e não terá como colaborar com outras pessoas.

Git é a ferramenta. GitHub é onde o código fica hospedado. Esta lição cobre exatamente o que você precisa para este curso — e nada além disso.

## O conceito

```mermaid
sequenceDiagram
    participant WD as Diretório de Trabalho
    participant SA as Área de Staging
    participant LR as Repositório Local
    participant R as Remoto (GitHub)
    WD->>SA: git add
    SA->>LR: git commit
    LR->>R: git push
    R->>LR: git fetch
    LR->>WD: git pull
```

Três coisas para lembrar:
1. Salve com frequência (`git commit`)
2. Envie para o repositório remoto (`git push`)
3. Crie uma branch para experimentos (`git checkout -b experiment`)

```figure
s0-commit-dag
```

## Construa do zero

### Passo 1: Configurar o Git

```bash
git config --global user.name "Seu Nome"
git config --global user.email "voce@exemplo.com"
```

### Passo 2: O fluxo de trabalho diário

```bash
git status
git add arquivo.py
git commit -m "Add perceptron implementation"
git push origin main
```

### Passo 3: Criando branches para experimentos

```bash
git checkout -b experiment/new-optimizer

# ... faça alterações e commits ...

git checkout main
git merge experiment/new-optimizer
```

### Passo 4: Trabalhando com o repositório do curso

Você não pode fazer push diretamente para o repositório original do curso — apenas os mantenedores têm permissão de escrita. Faça primeiro um fork no GitHub (botão **Fork**, no canto superior direito) para que `origin` aponte para a sua própria cópia:

```bash
git clone https://github.com/SEU-USUARIO/ai-engineering-from-scratch.git
cd ai-engineering-from-scratch

git checkout -b my-progress
# resolva as lições e faça commit do seu código
git push origin my-progress
```

## Use na prática

Para este curso, você precisa exatamente destes comandos:

| Comando | Quando usar |
|---------|-------------|
| `git clone` | Baixar o repositório do curso |
| `git add` + `git commit` | Salvar o seu trabalho |
| `git push` | Enviar uma cópia de segurança para o GitHub |
| `git checkout -b` | Testar algo novo sem quebrar a `main` |
| `git log --oneline` | Ver o histórico do que você fez |

É só isso. Você não precisa de `rebase`, `cherry-pick` ou submódulos para este curso.

## Exercícios

1. Faça um fork deste repositório, clone o seu fork, crie uma branch chamada `my-progress`, crie um arquivo, faça commit e envie com push.
2. Crie um `.gitignore` que ignore arquivos de checkpoint de modelos (`.pt`, `.pth`, `.safetensors`).
3. Explore o histórico de commits deste repositório com `git log --oneline` e veja como as lições foram adicionadas.

### Dicas

**Exercício 1.** Clique em **Fork** no GitHub e execute `git clone` com a URL do seu próprio fork. Depois de rodar `git push -u origin my-progress`, abra o seu fork no GitHub e confirme que a lista de branches mostra `my-progress` com o seu arquivo.

**Exercício 2.** Adicione um padrão por extensão, como `*.pt`, em um arquivo `.gitignore` na raiz do repositório. Crie um arquivo vazio com cada extensão e execute `git status`: nenhum deles deve aparecer na lista de arquivos não rastreados (*untracked files*).

**Exercício 3.** Execute `git log --oneline` e depois `git log --oneline -- phases/00-setup-and-tooling` para listar apenas os commits que alteraram esta fase. Escolha um commit e rode `git show --stat <hash>` para ver quais arquivos de lição ele adicionou.

## Termos-chave

| Termo | Como costumam chamar | O que realmente significa |
|-------|----------------------|---------------------------|
| Commit | "Salvar" | Um retrato completo do seu projeto em um determinado momento |
| Branch | "Uma cópia" | Um ponteiro para um commit que avança conforme você trabalha |
| Merge | "Juntar código" | Pegar alterações de uma branch e aplicá-las em outra |
| Remote | "A nuvem" | Uma cópia do seu repositório hospedada em outro lugar (GitHub, GitLab) |
