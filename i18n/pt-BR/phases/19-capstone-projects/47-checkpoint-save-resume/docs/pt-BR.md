# Salvar e retomar checkpoints

> Interrupções matam execuções de treinamento; checkpoints permitem que elas continuem. Salve modelo, otimizador, scheduler, histórico de perdas, contador de passos e estado do RNG, de forma atômica, para que uma interrupção em qualquer momento deixe um arquivo válido em disco.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42 a 45 da Fase 19
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Capturar o estado completo do treinamento em um único payload que possa ser recarregado em um processo novo.
- Implementar o salvamento atômico com escrita em arquivo temporário seguida de renomeação, para que uma falha nunca deixe um arquivo escrito pela metade.
- Restaurar o estado do RNG para Python, NumPy e PyTorch, de modo que a perda após a retomada corresponda à linha de base ininterrupta.
- Construir um layout de checkpoint fragmentado (sharded) para modelos que não cabem mais em um único arquivo, com shards verificados por hash e um índice JSON.

## O problema

Você agenda um job de treinamento de 18 horas. O scheduler limita cada alocação a 4 horas, então a execução já é uma cadeia de jobs retomados. Aí o cluster reinicia na hora 11 da execução, porque alguém acima do seu nível aprovou uma atualização de kernel. Sem checkpoints, você recomeça do zero. Sem retomada, você também perde o estado do otimizador que levou as primeiras 11 horas para ser aprendido; então, mesmo que os pesos do modelo sobrevivam, os momentos do AdamW se foram e o próximo passo dá um solavanco numa direção que a trajetória de treinamento já havia superado.

O artefato certo é um único arquivo que guarda tudo o que é necessário para continuar: parâmetros do modelo, estado do otimizador, estado do scheduler, o histórico de perdas para gráficos, os contadores de passo atual, época e batch-na-época e o estado do RNG de cada fonte de aleatoriedade. Sem o estado do RNG, a curva de perda retomada é uma curva diferente. Mesmo modelo, mesmos dados, embaralhamento diferente, máscara de dropout diferente, número diferente no dashboard.

O salvamento atômico é a outra metade do contrato. Escrever direto no nome final do arquivo significa que uma falha no meio da escrita deixa um arquivo corrompido; a retomada lê lixo. Escrever em um arquivo temporário no mesmo diretório e depois renomear significa que uma falha no meio da escrita deixa intacto o arquivo bom anterior. A renomeação é atômica em sistemas de arquivos POSIX.

## O conceito

```mermaid
flowchart TD
  ckpt[checkpoint payload] --> m[model state_dict]
  ckpt --> o[optimizer state_dict]
  ckpt --> s[scheduler state_dict]
  ckpt --> tr[train state: step, epoch, batch_in_epoch, losses]
  ckpt --> rng[rng state: python, numpy, torch_cpu, torch_cuda]
  ckpt --> meta[wall_saved_at, schema]
  ckpt --> write[atomic write: tmp file then os.replace]
```

### Os cinco baldes de estado

| Balde | Por que importa |
|--------|----------------|
| Modelo | Pesos e buffers; o que o modelo é. |
| Otimizador | Momentum e momentos adaptativos; sem eles, o próximo passo é um problema de otimização diferente. |
| Scheduler | Onde a taxa de aprendizado está em sua curva; schedules cosseno, em especial, são sensíveis a isso. |
| Contadores de treinamento | Passo, época, batch-na-época, mais o histórico de perdas que desenha o dashboard. |
| Estado do RNG | Determinismo para dropout, embaralhamento de dados e qualquer amostragem dentro do modelo. |

### Salvamento atômico

```mermaid
flowchart LR
  payload[payload] --> tmpf[write to .ckpt.pt.XXXX.tmp]
  tmpf --> rename[os.replace to ckpt.pt]
  rename --> done[ckpt.pt is valid]
  crash1[crash before rename] --> orig[ckpt.pt unchanged]
  crash2[crash after rename] --> done
```

Duas regras. Primeira: o arquivo temporário fica no mesmo diretório do destino, para que a renomeação permaneça dentro do mesmo sistema de arquivos; renomeações entre dispositivos não são atômicas. Segunda: o nome temporário é único a cada tentativa, para que dois escritores não se atropelem.

### Checkpoints fragmentados (sharded)

Quando o modelo fica grande, o payload em arquivo único se torna grande demais para carregar rápido, grande demais para inspecionar e doloroso demais quando um compartilhamento de rede falha no meio da leitura. A solução é dividir o estado dos parâmetros em shards e escrever um pequeno índice que os una.

```mermaid
flowchart LR
  state[state_dict] --> split[split keys round robin into N shards]
  split --> s0[model.shard-000.pt]
  split --> s1[model.shard-001.pt]
  split --> sN[model.shard-NNN.pt]
  s0 --> idx[index.json]
  s1 --> idx
  sN --> idx
  meta[meta.pt: optimizer + scheduler + train_state + rng] --> idx
```

O índice registra o número de shards, o sha256 de cada shard e o sha256 do arquivo meta. O loader falha de forma explícita quando qualquer hash não confere. Os shards podem ficar em discos físicos diferentes; o meta é pequeno e é lido primeiro.

### A retomada continua no meio da época

Uma retomada que volta ao início da próxima época desperdiça de minutos a um dia. A solução é `(epoch, batch_in_epoch)` mais o estado do RNG. Após o carregamento, o loop de treinamento avança o gerador de números aleatórios além dos batches já consumidos na época atual e continua a partir de `batch_in_epoch`. O código da lição faz exatamente isso; a asserção é que a trajetória de perda após a retomada corresponde à linha de base ininterrupta dentro de 1e-4.

```figure
cc-atomic-checkpoint
```

## Construa na prática

`code/main.py` fornece quatro primitivas e uma demo.

### Passo 1: capturar e restaurar o estado do RNG

`capture_rng_state` retorna um dict com `random.getstate` do Python, `np.random.get_state` do NumPy e os bytes do RNG de CPU e CUDA do PyTorch. Cada peça é armazenada como números, tuplas e listas simples do Python (o array de chaves do NumPy passa por `tolist()`), de modo que o loader do Passo 3 possa lê-lo de volta sem fazer unpickling de objetos arbitrários. `restore_rng_state` faz o inverso. O tensor de CPU é um buffer de bytes uint8 que o RNG do PyTorch sabe consumir.

### Passo 2: salvamento atômico

`atomic_save` escreve o payload em um arquivo temporário no diretório de destino, e então `os.replace` o coloca no nome final. `atomic_write_json` faz o mesmo para o índice fragmentado.

### Passo 3: round trip completo do checkpoint

`save_checkpoint` empacota o modelo, o otimizador, o scheduler, o estado de treinamento e o RNG em um único dict. `load_checkpoint` faz o inverso e retorna um `TrainState`. O campo schema é o gancho de atualização: mudanças futuras de formato incrementam a string de versão e o loader despacha de acordo.

`load_checkpoint` chama `torch.load(..., weights_only=True)`. Um arquivo `.pt` é um pickle, e fazer unpickling de um arquivo não confiável com `weights_only=False` executa qualquer código que o arquivo indicar. O loader weights-only aceita tensores e contêineres primitivos e rejeita todo o resto, e é por isso que o Passo 1 mantém o estado do RNG em listas simples. As verificações de integridade levantam `ValueError` em vez de usar `assert`, porque `python -O` remove os asserts. Use torch 2.6 ou mais recente: antes dessa versão, `weights_only=True` tinha um bypass conhecido (CVE-2025-32434), então a garantia em que esta lição se apoia só vale a partir da 2.6.

### Passo 4: variante fragmentada

`save_sharded_checkpoint` distribui as chaves dos parâmetros em round-robin por N shards, escreve cada shard com seu próprio salvamento atômico, escreve um arquivo meta com o estado do otimizador, do scheduler e do treinamento e escreve o índice JSON com os sha256 dos shards. `load_sharded_checkpoint` verifica cada shard antes de mesclar e recusa qualquer caminho de shard que resolva para fora do diretório do checkpoint.

### Passo 5: demo de retomada

`run_resume_demo` treina um modelo pequeno por `total_steps`, salva um checkpoint em `interrupt_at` e depois continua. Um segundo processo restaura o checkpoint e executa os passos restantes. A função retorna a diferença absoluta máxima entre as duas trajetórias de perda após o ponto de interrupção. Com o RNG restaurado, a diferença é zero ou ruído de ponto flutuante.

Execute:

```bash
python3 code/main.py
```

As demos de arquivo único e fragmentada afirmam ambas uma diferença máxima abaixo de 1e-4. O resumo vai para `outputs/resume-demo.json`.

## Use na prática

Stacks de treinamento de produção entregam o checkpointing como parte do trainer. O formato é o mesmo: modelo + otimizador + scheduler + contadores + RNG, escritos atomicamente, nomeados por passo para que o mais recente seja fácil de achar. Layouts fragmentados sustentam o carregamento de modelos grandes com leituras paralelas; o index.json é o que faz isso funcionar.

Quatro padrões a impor:

- **Carregue com `weights_only=True`.** Um checkpoint vindo de um drive compartilhado ou de um download é entrada não confiável. O loader weights-only impede que um arquivo malicioso execute código na máquina que retoma.
- **O schema é uma string no payload.** As migrações se ramificam a partir dela. Sem ela, você não consegue evoluir o formato sem quebrar execuções antigas.
- **Sha256 em cada shard.** Um download silenciosamente truncado é o pior tipo de bug; o loader falha cedo ou falha tarde.
- **Mantenha a cadência de checkpoints honesta.** Salve a cada N passos e a cada minuto de relógio, o que for menor. Caso contrário, o passo longo que falha desperdiça uma janela inteira de trabalho.

## Entregue

`outputs/skill-checkpoint-save-resume.md` é a receita para qualquer novo script de treinamento: formato do payload, escrita atômica, captura do RNG, índice fragmentado. Coloque a skill em um repositório, ligue `save_checkpoint` no ponto de salvamento periódico, ligue `load_checkpoint` na inicialização e a execução sobrevive a interrupções.

## Exercícios

1. Substitua o sharding round-robin por sharding por grupo de parâmetros (camadas terminadas em `.weight` vs `.bias`). Quando cada layout é preferível?
2. Estenda o loop de salvamento para manter os últimos K checkpoints e podar os mais antigos. Qual é o K certo quando o disco é pequeno?
3. Adicione uma flag `--ckpt-every-seconds` que dispara um salvamento por intervalo de relógio, e não só por contagem de passos.
4. Adicione um caminho de verificação de checksum que rode na inicialização, varra todo checkpoint do diretório e informe quais estão corrompidos.
5. Implemente uma função `migrate_v1_to_v2` que adiciona um novo campo ao payload e incrementa a string de schema. Faça o carregamento tolerar ambas as versões.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Salvamento atômico | "Escrever e rezar" | Escrever em um arquivo temporário no mesmo diretório e depois fazer os.replace para o nome de destino |
| State dict | "Os pesos" | Parâmetros e buffers do modelo, indexados pelo nome do parâmetro |
| Checkpoint fragmentado | "Arquivo grande de modelo" | Vários arquivos, um por shard, mais um arquivo meta e um índice JSON com sha256 |
| Estado do RNG | "Seed aleatória" | Estado capturado do random do Python, NumPy, torch CPU e torch CUDA; não apenas a seed |
| Retomada no meio da época | "Reiniciar" | Avançar o RNG e continuar a partir do próximo batch na mesma época |

## Leituras complementares

- A semântica de `rename` do POSIX, para a afirmação de atomicidade em que `os.replace` se apoia.
- A documentação do PyTorch sobre `torch.save` e `torch.load`, incluindo `map_location` para restaurações entre dispositivos e `weights_only` para carregar arquivos não confiáveis.
- A lição 46 da Fase 19 cobre a acumulação de gradientes, que o payload de checkpoint desta lição atravessa sem perda.
- A lição 48 da Fase 19 cobre os wrappers distribuídos cujo formato de state dict este esquema acomoda.
- A documentação de `fsync` do kernel Linux, para a garantia de durabilidade por trás da renomeação atômica.
