# Terminal e Shell

> O terminal é onde engenheiros de IA vivem. Fique à vontade aqui.

**Tipo:** Aprendizado
**Linguagens:** --
**Pré-requisitos:** Fase 0, Lição 01
**Tempo:** ~35 minutos

## Objetivos de aprendizagem

- Usar pipes, redirecionamentos e `grep` para filtrar e processar logs de treinamento pela linha de comando
- Criar sessões persistentes no tmux com múltiplos painéis para treinamento simultâneo e monitoramento de GPU
- Monitorar recursos do sistema e da GPU com `htop`, `nvtop` e `nvidia-smi`
- Transferir arquivos entre máquinas locais e remotas usando SSH, `scp` e `rsync`

## O problema

Você vai passar mais tempo no terminal do que em qualquer editor. Execuções de treinamento, monitoramento de GPU, acompanhamento de logs, sessões SSH remotas, gerenciamento de ambientes. Todo fluxo de IA passa pelo shell. Se você é lento aqui, é lento em todo lugar.

Esta lição cobre as habilidades de terminal que importam para o trabalho com IA. Sem história do Unix. Sem mergulho profundo em Bash scripting. Apenas o que você precisa.

## O conceito

```mermaid
graph TD
    subgraph tmux["sessão tmux: training"]
        subgraph top["Linha superior"]
            P1["Painel 1: Treinamento<br/>python train.py<br/>Epoch 12/100 ..."]
            P2["Painel 2: Monitor de GPU<br/>watch -n1 nvidia-smi<br/>GPU: 78% | Mem: 14/24G"]
        end
        P3["Painel 3: Logs + experimentos<br/>tail -f logs/train.log | grep loss"]
    end
```

Três coisas rodando ao mesmo tempo. Um único terminal. Você pode desanexar (*detach*), ir para casa, voltar via SSH e anexar novamente (*reattach*). O treinamento continua rodando.

```figure
s0-shell-pipeline
```

## Construa na prática

### Passo 1: Conheça seu shell

Verifique qual shell você está usando:

```bash
echo $SHELL
```

A maioria dos sistemas usa `bash` ou `zsh`. Ambos funcionam bem. Os comandos deste curso funcionam em qualquer um dos dois.

Coisas importantes para saber:

```bash
# Navegar
cd ~/projects/ai-engineering-from-scratch
pwd
ls -la

# Busca no histórico (o atalho mais útil que você vai aprender)
# Ctrl+R e digite parte de um comando anterior
# Pressione Ctrl+R novamente para alternar entre correspondências

# Limpar o terminal
clear   # ou Ctrl+L

# Cancelar um comando em execução
# Ctrl+C

# Suspender um comando em execução (retomar com fg)
# Ctrl+Z
```

### Passo 2: Pipes e redirecionamentos

Pipes conectam comandos entre si. É assim que você processa logs, filtra saídas e encadeia ferramentas. Você vai usar isso constantemente.

```bash
# Contar quantas vezes "loss" aparece em um log
cat train.log | grep "loss" | wc -l

# Extrair apenas os valores de loss da saída do treinamento
grep "loss:" train.log | awk '{print $NF}' > losses.txt

# Acompanhar um arquivo de log em tempo real, filtrando por erros
tail -f train.log | grep --line-buffered "ERROR"

# Ordenar experimentos pela acurácia final
grep "final_accuracy" results/*.log | sort -t= -k2 -n -r

# Redirecionar stdout e stderr para arquivos separados
python train.py > output.log 2> errors.log

# Redirecionar ambos para o mesmo arquivo
python train.py > train_full.log 2>&1
```

Os quatro redirecionamentos e o pipe que você precisa:

| Símbolo | O que faz |
|---------|-----------|
| `>` | Escreve stdout em arquivo (sobrescreve) |
| `>>` | Anexa stdout ao final do arquivo |
| `2>` | Escreve stderr em arquivo |
| `2>&1` | Envia stderr para o mesmo destino que stdout |
| `\|` | Envia stdout de um comando como stdin do próximo |

### Passo 3: Processos em segundo plano

Execuções de treinamento levam horas. Você não quer manter o terminal aberto o tempo todo.

```bash
# Executar em segundo plano (a saída ainda vai para o terminal)
python train.py &

# Executar em segundo plano, imune a hangup (fechar o terminal não vai encerrá-lo)
nohup python train.py > train.log 2>&1 &

# Verificar o que está rodando em segundo plano
jobs
ps aux | grep train.py

# Trazer um job em segundo plano para o primeiro plano
fg %1

# Encerrar um processo em segundo plano
kill %1
# ou encontrar seu PID e encerrá-lo
kill $(pgrep -f "train.py")
```

A diferença entre `&`, `nohup` e `screen`/`tmux`:

| Método | Sobrevive ao fechamento do terminal? | Permite reconectar? |
|--------|--------------------------------------|---------------------|
| `command &` | Não | Não |
| `nohup command &` | Sim | Não (verifique o arquivo de log) |
| `screen` / `tmux` | Sim | Sim |

Para qualquer coisa que dure mais do que alguns minutos, use tmux.

### Passo 4: tmux

O tmux permite criar sessões de terminal persistentes com vários painéis. Esta é a ferramenta mais útil para gerenciar execuções de treinamento.

```bash
# Instalar
# macOS
brew install tmux
# Ubuntu
sudo apt install tmux

# Iniciar uma sessão nomeada
tmux new -s training

# Dividir horizontalmente
# Ctrl+B depois "

# Dividir verticalmente
# Ctrl+B depois %

# Navegar entre painéis
# Ctrl+B depois setas

# Desanexar (a sessão continua rodando)
# Ctrl+B depois d

# Reconectar
tmux attach -t training

# Listar sessões
tmux ls

# Encerrar uma sessão
tmux kill-session -t training
```

Uma sessão típica de fluxo de IA:

```bash
tmux new -s train

# Painel 1: iniciar treinamento
python train.py --epochs 100 --lr 1e-4

# Ctrl+B, " para dividir, depois rodar o monitor de GPU
watch -n1 nvidia-smi

# Ctrl+B, % para dividir verticalmente, acompanhar os logs
tail -f logs/experiment.log

# Agora desanexar com Ctrl+B, d
# Sair do SSH, pegar um café, voltar
# tmux attach -t train
```

### Passo 5: Monitoramento com htop e nvtop

```bash
# Processos do sistema (melhor que o top)
htop

# Processos da GPU (se você tiver GPU NVIDIA)
# Instalar: sudo apt install nvtop (Ubuntu) ou brew install nvtop (macOS)
nvtop

# Verificação rápida da GPU sem nvtop
nvidia-smi

# Acompanhar uso da GPU atualizado a cada segundo
watch -n1 nvidia-smi

# Ver quais processos estão usando a GPU
nvidia-smi --query-compute-apps=pid,name,used_memory --format=csv
```

Atalhos do `htop` que você vai usar:
- `F6` ou `>` para ordenar por coluna (ordene por memória para encontrar vazamentos de memória)
- `F5` para alternar visualização em árvore (ver processos filhos)
- `F9` para encerrar um processo
- `/` para buscar pelo nome de um processo

### Passo 6: SSH para máquinas remotas com GPU

Quando você aluga uma GPU na nuvem (Lambda, RunPod, Vast.ai), você se conecta via SSH.

```bash
# Conexão básica
ssh user@gpu-box-ip

# Com uma chave específica
ssh -i ~/.ssh/my_gpu_key user@gpu-box-ip

# Copiar arquivos para a máquina remota
scp model.pt user@gpu-box-ip:~/models/

# Copiar arquivos da máquina remota
scp user@gpu-box-ip:~/results/metrics.json ./

# Sincronizar um diretório inteiro (mais rápido para muitos arquivos)
rsync -avz ./data/ user@gpu-box-ip:~/data/

# Encaminhamento de porta (acessar Jupyter/TensorBoard remoto localmente)
ssh -L 8888:localhost:8888 user@gpu-box-ip
# Agora abra localhost:8888 no seu navegador

# Configuração SSH por praticidade
# Adicione a ~/.ssh/config:
# Host gpu
#     HostName 192.168.1.100
#     User ubuntu
#     IdentityFile ~/.ssh/gpu_key
#
# Depois basta:
# ssh gpu
```

### Passo 7: Aliases úteis para trabalho com IA

Adicione estes ao seu `~/.bashrc` ou `~/.zshrc`:

```bash
source phases/00-setup-and-tooling/10-terminal-and-shell/code/shell_aliases.sh
```

Ou copie os que você quiser. Os aliases principais:

```bash
# Status da GPU de relance
alias gpu='nvidia-smi --query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader'

# Encerrar todos os processos Python de treinamento
alias killtraining='pkill -f "python.*train"'

# Ativação rápida do ambiente virtual
alias ae='source .venv/bin/activate'

# Acompanhar loss do treinamento
alias watchloss='tail -f logs/*.log | grep --line-buffered "loss"'
```

Veja `code/shell_aliases.sh` para o conjunto completo.

### Passo 8: Padrões comuns de terminal em IA

Estes aparecem repetidamente na prática:

```bash
# Rodar treinamento, registrar tudo em log, notificar quando terminar
python train.py 2>&1 | tee train.log; echo "DONE" | mail -s "Training complete" you@email.com

# Comparar dois logs de experimento lado a lado
diff <(grep "accuracy" exp1.log) <(grep "accuracy" exp2.log)

# Encontrar os maiores arquivos de modelo (liberar espaço em disco)
find . -name "*.pt" -o -name "*.safetensors" | xargs du -h | sort -rh | head -20

# Baixar um modelo do Hugging Face
wget https://huggingface.co/model/resolve/main/model.safetensors

# Descompactar um conjunto de dados
tar xzf dataset.tar.gz -C ./data/

# Contar linhas em todos os arquivos Python (ver o tamanho do seu projeto)
find . -name "*.py" | xargs wc -l | tail -1

# Verificar espaço em disco (dados de treinamento enchem discos rápido)
df -h
du -sh ./data/*

# Verificar variáveis de ambiente antes do treinamento
env | grep -i cuda
env | grep -i torch
```

## Use na prática

Aqui está quando cada ferramenta entra em cena durante este curso:

| Ferramenta | Quando você a usa |
|------------|-------------------|
| tmux | Toda execução de treinamento (Fases 3+) |
| `tail -f` + `grep` | Monitorar logs de treinamento |
| `nohup` / `&` | Tarefas rápidas em segundo plano |
| `htop` / `nvtop` | Depurar treinamento lento, erros de falta de memória (OOM) |
| SSH + `rsync` | Trabalhar em GPUs na nuvem |
| Pipes + redirecionamentos | Processar resultados de experimentos |
| Aliases | Economizar tempo em comandos repetitivos |

## Exercícios

1. Instale o tmux, crie uma sessão com três painéis e execute `htop` em um, `watch -n1 date` em outro e um script Python no terceiro. Desanexe e reconecte.
2. Adicione os aliases de `code/shell_aliases.sh` à configuração do seu shell e recarregue com `source ~/.zshrc` (ou `~/.bashrc`).
3. Crie um log de treinamento fictício com `for i in $(seq 1 100); do echo "epoch $i loss: $(echo "scale=4; 1/$i" | bc)"; sleep 0.1; done > fake_train.log` e depois use `grep`, `tail` e `awk` para extrair apenas os valores de loss.
4. Configure uma entrada no `~/.ssh/config` para um servidor ao qual você tenha acesso (ou use `localhost` para praticar a sintaxe).

### Dicas

**Exercício 1.** Comece com `tmux new -s practice`, depois divida com o prefixo `Ctrl+B` seguido de `"` e `%`, e navegue entre painéis com `Ctrl+B` e uma tecla de seta. Desanexe com `Ctrl+B` depois `d`, execute `tmux ls` e reconecte com `tmux attach -t practice`; todos os três programas devem continuar rodando.

**Exercício 2.** Copie as linhas de `code/shell_aliases.sh` para o final de `~/.zshrc` ou `~/.bashrc` e execute `source` nesse arquivo. Execute `alias` ou `type <name>` para um dos novos aliases para confirmar que o shell o reconhece.

**Exercício 3.** Primeiro execute `tail -5 fake_train.log` para ver o formato da linha. Depois filtre com `grep loss` e imprima apenas o último campo com `awk '{print $NF}'`; a saída deve ter 100 números que vão diminuindo.

**Exercício 4.** Copie o bloco `Host gpu` da lição para `~/.ssh/config` e altere `HostName` e `User` para o seu servidor, ou para `localhost` e seu nome de usuário. Execute `ssh -G gpu` para imprimir as configurações que o SSH vai usar. Se você tiver um servidor SSH acessível que aceite sua chave, execute `ssh gpu` para conectar.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Shell | "O terminal" | O programa que interpreta seus comandos (bash, zsh, fish) |
| tmux | "Multiplexador de terminal" | Um programa que permite executar várias sessões de terminal dentro de uma janela e desanexar/reconectar |
| Pipe | "Aquela barrinha" | O operador `\|` que envia a saída de um comando como entrada para outro |
| PID | "ID do processo" | Um número único atribuído a cada processo em execução, usado para monitorá-lo ou encerrá-lo |
| nohup | "Sem hangup" | Executa um comando imune ao sinal de hangup, para que fechar o terminal não o encerre |
| SSH | "Conectar ao servidor" | Secure Shell, um protocolo criptografado para executar comandos em uma máquina remota |
