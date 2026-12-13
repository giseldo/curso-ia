# Linux para IA

> A maior parte da IA roda em Linux. Você precisa saber o suficiente para não ficar travado.

**Tipo:** Aprendizado
**Linguagens:** --
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~30 minutos

## Objetivos de aprendizagem

- Navegar pelo sistema de arquivos Linux e realizar operações essenciais com arquivos pela linha de comando
- Gerenciar permissões de arquivos com `chmod` e `chown` para resolver erros de "Permission denied"
- Instalar pacotes de sistema com `apt` e configurar uma máquina GPU recém-criada para trabalho com IA
- Identificar diferenças entre macOS e Linux que costumam pegar desenvolvedores de surpresa em máquinas remotas

## O problema

Você desenvolve no macOS ou Windows. Mas no instante em que acessa via SSH uma máquina com GPU na nuvem, aluga uma instância na Lambda ou sobe uma máquina EC2, você cai no Ubuntu. O terminal é sua única interface. Não há Finder, nem Explorer, nem interface gráfica. Se você não souber navegar pelo sistema de arquivos, instalar pacotes e gerenciar processos pela linha de comando, vai ficar pagando horas de GPU ociosa enquanto pesquisa no Google "como descompactar um arquivo no Linux".

Este é um guia de sobrevivência. Ele cobre exatamente o que você precisa para operar uma máquina Linux remota para trabalho com IA. Nada além disso.

## Layout do sistema de arquivos

O Linux organiza tudo sob uma única raiz `/`. Não existe `C:\` ou `/Volumes`. Os diretórios que você realmente vai tocar:

```mermaid
graph TD
    root["/"] --> home["home/seu-usuario/<br/>Seus arquivos — clonar repos, rodar treinos"]
    root --> tmp["tmp/<br/>Arquivos temporários, limpos ao reiniciar"]
    root --> usr["usr/<br/>Programas e bibliotecas do sistema"]
    root --> etc["etc/<br/>Arquivos de configuração"]
    root --> varlog["var/log/<br/>Logs — verifique quando algo quebrar"]
    root --> mnt["mnt/ ou /media/<br/>Discos e volumes externos"]
    root --> proc["proc/ e /sys/<br/>Arquivos virtuais — info do kernel e hardware"]
```

Seu diretório home é `~` ou `/home/seu-usuario`. Quase tudo o que você faz acontece aqui.

## Comandos essenciais

Estes são os 13 comandos que cobrem a maior parte do que você fará em uma máquina remota com GPU.

### Movendo-se pelos diretórios

```bash
pwd                         # Onde estou?
ls                          # O que tem aqui?
ls -la                      # O que tem aqui, incluindo arquivos ocultos com detalhes?
cd /path/to/dir             # Ir para lá
cd ~                        # Ir para a home
cd ..                       # Subir um nível
```

### Arquivos e diretórios

```bash
mkdir my-project            # Criar um diretório
mkdir -p a/b/c              # Criar diretórios aninhados de uma vez

cp file.txt backup.txt      # Copiar um arquivo
cp -r src/ src-backup/      # Copiar um diretório (recursivo)

mv old.txt new.txt          # Renomear um arquivo
mv file.txt /tmp/           # Mover um arquivo

rm file.txt                 # Excluir um arquivo (sem lixeira, já era)
rm -rf my-dir/              # Excluir um diretório e tudo dentro dele
```

`rm -rf` é permanente. Não há desfazer. Confira o caminho duas vezes antes de apertar Enter.

### Lendo arquivos

```bash
cat file.txt                # Imprimir arquivo inteiro
head -20 file.txt           # Primeiras 20 linhas
tail -20 file.txt           # Últimas 20 linhas
tail -f log.txt             # Acompanhar um arquivo de log em tempo real (Ctrl+C para parar)
less file.txt               # Rolar por um arquivo (q para sair)
```

### Buscando

```bash
grep "error" training.log           # Encontrar linhas contendo "error"
grep -r "learning_rate" .           # Buscar em todos os arquivos no diretório atual
grep -i "cuda" config.yaml          # Busca sem diferenciar maiúsculas/minúsculas

find . -name "*.py"                 # Encontrar todos os arquivos Python abaixo do diretório atual
find . -name "*.ckpt" -size +1G     # Encontrar checkpoints maiores que 1 GB
```

## Permissões

Todo arquivo no Linux tem um dono e bits de permissão. Você vai esbarrar nisso quando scripts não executarem ou quando não conseguir gravar em um diretório.

```bash
ls -l train.py
# -rwxr-xr-- 1 user group 2048 Mar 19 10:00 train.py
#  ^^^             permissões do dono: leitura, escrita, execução
#     ^^^          permissões do grupo: leitura, execução
#        ^^        todos os outros: apenas leitura
```

Correções comuns:

```bash
chmod +x train.sh           # Tornar um script executável
chmod 755 deploy.sh         # Dono: completo, outros: leitura+execução
chmod 644 config.yaml       # Dono: leitura+escrita, outros: apenas leitura

chown user:group file.txt   # Mudar quem é o dono do arquivo (precisa de sudo)
```

Quando algo diz "Permission denied", quase sempre é um problema de permissões. `chmod +x` ou `sudo` resolvem a maioria dos casos.

## Gerenciamento de pacotes (apt)

O Ubuntu usa `apt`. É assim que você instala softwares de nível de sistema.

```bash
sudo apt update             # Atualizar a lista de pacotes (sempre faça isso primeiro)
sudo apt install -y htop    # Instalar um pacote (-y pula a confirmação)
sudo apt install -y build-essential  # Compilador C, make, etc. Necessário para muitos pacotes Python
sudo apt install -y tmux    # Multiplexador de terminal (mantém sessões vivas após desconexão)

apt list --installed        # O que está instalado?
sudo apt remove htop        # Desinstalar
```

Pacotes comuns que você vai instalar em uma máquina GPU recém-criada:

```bash
sudo apt update && sudo apt install -y \
    build-essential \
    git \
    curl \
    wget \
    tmux \
    htop \
    unzip \
    python3-venv
```

## Usuários e sudo

Você geralmente está logado como um usuário comum. Algumas operações precisam de acesso root (administrador).

```bash
whoami                      # Qual usuário eu sou?
sudo command                # Executar um único comando como root
sudo su                     # Tornar-se root (exit para voltar, use com moderação)
```

Em instâncias de GPU na nuvem, você normalmente é o único usuário e já tem acesso sudo. Não rode tudo como root. Use `sudo` apenas quando necessário.

## Processos e systemd

Quando seu treinamento travar ou você precisar checar o que está rodando:

```bash
htop                        # Visualizador interativo de processos (q para sair)
ps aux | grep python        # Encontrar processos Python em execução
kill 12345                  # Encerrar graciosamente o processo com PID 12345
kill -9 12345               # Forçar encerramento (use quando o gracioso não funcionar)
nvidia-smi                  # Processos da GPU e uso de memória
```

O `systemd` gerencia serviços (daemons em segundo plano). Você vai usá-lo se rodar servidores de inferência:

```bash
sudo systemctl start nginx          # Iniciar um serviço
sudo systemctl stop nginx           # Parar o serviço
sudo systemctl restart nginx        # Reiniciar o serviço
sudo systemctl status nginx         # Verificar se está rodando
sudo systemctl enable nginx         # Iniciar automaticamente no boot
```

## Espaço em disco

Máquinas com GPU frequentemente têm espaço em disco limitado. Modelos e conjuntos de dados enchem o disco rápido.

```bash
df -h                       # Uso de disco para todos os volumes montados
df -h /home                 # Uso de disco especificamente para /home

du -sh *                    # Tamanho de cada item no diretório atual
du -sh ~/.cache             # Tamanho do seu cache (pip, modelos huggingface vão aqui)
du -sh /data/checkpoints/   # Verificar o tamanho dos seus checkpoints

# Encontrar os maiores consumidores de espaço
du -h --max-depth=1 / 2>/dev/null | sort -hr | head -20
```

Formas comuns de economizar espaço:

```bash
# Limpar cache do pip
pip cache purge

# Limpar cache do apt
sudo apt clean

# Remover checkpoints antigos que você não precisa
rm -rf checkpoints/epoch_01/ checkpoints/epoch_02/
```

## Rede

Você vai baixar modelos, transferir arquivos e chamar APIs pela linha de comando.

```bash
# Baixar arquivos
wget https://example.com/model.bin                   # Baixar um arquivo
curl -O https://example.com/data.tar.gz              # A mesma coisa com curl
curl -s https://api.example.com/health | python3 -m json.tool  # Chamar API e formatar JSON

# Transferir arquivos entre máquinas
scp model.bin user@remote:/data/                     # Copiar arquivo para máquina remota
scp user@remote:/data/results.csv .                  # Copiar arquivo da remota para local
scp -r user@remote:/data/checkpoints/ ./local-dir/   # Copiar diretório

# Sincronizar diretórios (mais rápido que scp para transferências grandes, retoma se falhar)
rsync -avz --progress ./data/ user@remote:/data/
rsync -avz --progress user@remote:/results/ ./results/
```

Prefira `rsync` ao `scp` para qualquer coisa grande. Ele transfere apenas os bytes alterados e lida com conexões interrompidas.

## tmux: mantenha sessões vivas

Quando você acessa uma máquina remota via SSH, fechar seu notebook encerra seu treinamento. O tmux evita isso.

```bash
tmux new -s train           # Iniciar uma nova sessão chamada "train"
# ... inicie seu treinamento, depois:
# Ctrl+B, depois D          # Desanexar (o treinamento continua rodando)

tmux ls                     # Listar sessões
tmux attach -t train        # Reconectar à sessão

# Dentro do tmux:
# Ctrl+B, depois %          # Dividir painel verticalmente
# Ctrl+B, depois "          # Dividir painel horizontalmente
# Ctrl+B, depois setas      # Alternar entre painéis
```

Sempre rode trabalhos longos de treinamento dentro do tmux. Sempre.

## WSL2 para usuários Windows

Se você está no Windows, o WSL2 oferece um ambiente Linux real sem precisar de dual-boot.

```bash
# No PowerShell (administrador)
wsl --install -d Ubuntu-24.04

# Após reiniciar, abra o Ubuntu pelo menu Iniciar
sudo apt update && sudo apt upgrade -y
```

O WSL2 roda um kernel Linux real. Tudo nesta lição funciona dentro dele. Seus arquivos do Windows ficam em `/mnt/c/Users/SeuNome/` a partir do WSL.

O repasse de GPU funciona com os drivers NVIDIA instalados no lado do Windows. Instale o driver NVIDIA para Windows (não o do Linux), e o CUDA ficará disponível dentro do WSL2.

## Pegadinhas: do macOS para o Linux

Coisas que vão pegar você de surpresa se você vier do macOS:

| macOS | Linux | Observações |
|-------|-------|-------------|
| `brew install` | `sudo apt install` | Nomes de pacotes às vezes mudam. `brew install htop` vs `sudo apt install htop` funciona igual, mas `brew install readline` vs `sudo apt install libreadline-dev` não. |
| `open file.txt` | `xdg-open file.txt` | Mas você não terá interface gráfica em uma máquina remota. Use `cat` ou `less`. |
| `pbcopy` / `pbpaste` | Indisponível | Pipe para/da área de transferência não existe via SSH. |
| `~/.zshrc` | `~/.bashrc` | macOS usa zsh por padrão. A maioria dos servidores Linux usa bash. |
| `/opt/homebrew/` | `/usr/bin/`, `/usr/local/bin/` | Binários ficam em lugares diferentes. |
| `sed -i '' 's/a/b/' file` | `sed -i 's/a/b/' file` | O sed do macOS precisa de uma string vazia após `-i`. O do Linux não. |
| Sistema de arquivos insensível a maiúsculas | Sistema de arquivos sensível a maiúsculas | `Model.py` e `model.py` são dois arquivos diferentes no Linux. |
| Finais de linha `\n` | Finais de linha `\n` | Igual. Mas o Windows usa `\r\n`, o que quebra scripts bash. Rode `dos2unix` para corrigir. |

## Cartão de referência rápida

```text
Navegação:      pwd, ls, cd, find
Arquivos:       cp, mv, rm, mkdir, cat, head, tail, less
Busca:          grep, find
Permissões:     chmod, chown, sudo
Pacotes:        apt update, apt install
Processos:      htop, ps, kill, nvidia-smi
Serviços:       systemctl start/stop/restart/status
Disco:          df -h, du -sh
Rede:           curl, wget, scp, rsync
Sessões:        tmux new/attach/detach
```

```figure
s0-process-fork
```

## Exercícios

1. Acesse qualquer máquina Linux via SSH (ou abra o WSL2) e navegue até seu diretório home. Crie uma pasta de projeto, crie três arquivos vazios dentro dela com `touch` e liste-os com `ls -la`.
2. Instale `htop` com apt, execute-o e identifique qual processo está usando mais memória.
3. Inicie uma sessão tmux, rode `sleep 300` dentro dela, desanexe, liste as sessões e reconecte.
4. Use `df -h` para verificar o espaço disponível em disco e depois use `du -sh ~/.cache/*` para descobrir o que está ocupando espaço no seu cache.
5. Transfira um arquivo da sua máquina local para uma remota usando `scp`, depois faça a mesma transferência com `rsync` e compare a experiência.

### Dicas

**Exercício 1.** Use `cd ~`, `mkdir` e `cd` para entrar na nova pasta, depois execute `touch` com três nomes de arquivo. Na saída de `ls -la`, verifique se os três arquivos mostram tamanho 0 e seu nome de usuário como dono.

**Exercício 2.** Instale com `sudo apt install -y htop`, inicie-o e pressione `F6` (ou clique no nome da coluna) para ordenar por `MEM%`. O processo no topo da lista é o que usa mais memória.

**Exercício 3.** Use `tmux new -s train` da lição, execute `sleep 300` e desanexe com `Ctrl+B` depois `d`. Execute `tmux ls` para ver a sessão e depois `tmux attach -t train`; o `sleep` ainda deve estar rodando.

**Exercício 4.** Execute `df -h` e leia a coluna `Avail` para o sistema de arquivos que contém sua pasta home. Depois execute `du -sh ~/.cache/* | sort -h` para que a maior pasta fique na última linha.

**Exercício 5.** Copie um arquivo com `scp file.txt user@host:~/`, depois execute `rsync -avP file.txt user@host:~/` para o mesmo arquivo. Execute o comando `rsync` uma segunda vez: ele não envia quase nada, porque o arquivo no lado remoto não mudou.
