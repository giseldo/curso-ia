# Treinamento Distribuído Ponta a Ponta

> As lições 76 a 80 construíram cada uma uma peça. Esta é a montagem: um GPT minúsculo treinado em 4 ranks simulados com DDP para sincronização de gradientes, ZeRO-1 para particionamento do estado do otimizador e um checkpoint particionado na metade do caminho. A demonstração executa 20 passos, encerra automaticamente, imprime uma curva de perda mais um perfil de memória e grava um checkpoint retomável.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42-49 da Trilha C da Fase 19
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Compor DDP (lição 77) mais ZeRO-1 (lição 78) mais checkpoints particionados (lição 80) em um único loop de treinamento.
- Treinar um modelo de linguagem transformer de 2 camadas em um pequeno corpus sintético por 20 passos em 4 ranks simulados.
- Imprimir uma tabela de perda por passo, um perfil de memória por rank e um manifesto de checkpoint que retoma idêntico byte a byte no mesmo world size.
- Defender a composição: cada peça é testável de forma independente nas lições anteriores e esta lição prova que elas se compõem.

## O problema

Um projeto de conclusão (capstone) é a prova de que as peças se encaixam. A lição 76 implementou coletivas. A lição 77 as envolveu em DDP. A lição 78 particionou o estado do otimizador com `reduce_scatter`. A lição 79 analisou pipeline. A lição 80 salvou um checkpoint particionado. Cada lição ficou de pé sozinha com seu próprio teste. Uma execução real de treinamento usa todas as primitivas ao mesmo tempo; se a composição estiver errada, a perda diverge, o checkpoint se recusa a retomar ou a memória por rank cresce quando deveria encolher.

Esta lição executa a demonstração ponta a ponta e verifica quatro invariantes: (a) a perda cai monotonicamente ao longo dos 20 passos dentro do ruído de ponto flutuante, (b) todo rank mantém a mesma norma de parâmetros em todo passo, (c) a memória do otimizador por rank é igual à fórmula do ZeRO-1 de 12P/N bytes, e (d) o checkpoint no passo 10 recarrega idêntico byte a byte na reinicialização. A demonstração se encerra automaticamente: 20 passos, comando único, código de saída 0.

## O conceito

```mermaid
flowchart TB
  A[spawn 4 ranks] --> B[broadcast initial GPT params]
  B --> C[for step in 20: forward + backward on rank-local batch]
  C --> D[ZeRO-1 step: reduce_scatter grads + Adam on shard + allgather params]
  D --> E[at step 10: save sharded checkpoint]
  E --> F[continue to step 20]
  F --> G[memory profile + resume verify + exit 0]
```

### O mini GPT

O modelo é pequeno de propósito: 2 blocos transformer, dimensão de embedding 32, 4 cabeças de atenção, vocabulário 64, comprimento de sequência 16, lote 4. Alguns milhares de parâmetros. Grande o suficiente para exercitar cada decisão de fiação (atenção multi-cabeça executa o caminho mascarado padrão; LayerNorm tem pesos para sincronizar; a cabeça LM é uma projeção linear separada de volta para o vocabulário). Pequeno o suficiente para que 20 passos em 4 ranks de CPU terminem em segundos.

### As regras de composição

| Peça da lição | O que ela detém | O que ela deixa para o loop |
|---------------|-----------------|-----------------------------|
| Broadcast do DDP | Sincronização inicial de parâmetros | Uma chamada no momento da construção |
| Passo do ZeRO-1 | Sincronização de gradientes, atualização da cópia mestre, broadcast de parâmetros | Uma chamada por passo substituindo `optimizer.step` |
| Checkpoint particionado | Persistir estado por rank, manifesto com sha256 | Chamado no rank 0 com estado coletado via allgather |
| Loop de treinamento | Forward, backward, registro de perda | Chama os três acima em ordem |

O loop não sabe sobre `reduce_scatter` ou arquivos de rendezvous. Os módulos de ZeRO e checkpoint expõem interfaces estreitas que o loop compõe.

### Por que um GPT minúsculo e não apenas um MLP

O MLP da lição 77 foi suficiente para verificar a sincronização de gradientes. Um GPT minúsculo adiciona três coisas: uma cabeça LM separada sobre o vocabulário (nesta lição, desvinculada por clareza; um GPT completo tipicamente vincula a cabeça ao embedding de tokens), softmax + entropia cruzada como função de perda (mais casos extremos numéricos que MSE) e um forward assimétrico (embeddings, depois atenção, depois MLP por camada). Ficar com um MLP no capstone esconderia se a composição lida corretamente com LayerNorm ou com o formato do gradiente da camada de embedding.

### Encerramento automático significa saída 0

O loop executa 20 passos fixos e sai. Sem `while True`, sem intervenção humana, sem retomada a partir de estado externo. Um capstone que você pode deixar rodando sem supervisão e encontrar um log completo quando termina é um capstone que prova que o sistema está conectado corretamente. Se qualquer peça entrar em deadlock, a demonstração nunca retorna e a suíte de testes captura isso.

```figure
ci-distributed-assembly
```

## Construa na prática

`code/main.py` implementa:

- `MiniGPT`: transformer de 2 camadas com autoatenção mascarada e uma cabeça LM separada.
- `make_corpus(seed, total_tokens)`: dados determinísticos de predição do próximo token.
- `_train_worker`: iniciado por rank; faz broadcast dos parâmetros iniciais, executa o loop, chama o passo ZeRO e grava o checkpoint particionado no passo 10.
- `verify_resume`: após a execução principal, recarrega o checkpoint do passo 10 em processo e verifica que as fatias mestres salvas correspondem ao instantâneo em memória byte por byte.
- `main`: orquestra toda a demonstração, imprime a tabela de perda, o perfil de memória e o resultado da verificação.

Execute:

```bash
python3 code/main.py
```

Saída: uma tabela de perda de 20 linhas, um perfil de memória por rank de 4 linhas, um manifesto de checkpoint e uma linha `"RESUME VERIFIED"` em caso de sucesso.

## Padrões de produção no mundo real

Três padrões finalizam a composição para execuções reais.

**Faça checkpoint a cada K minutos, não a cada K passos.** O tempo por passo varia com o comprimento de sequência e a contagem de microlotes. Uma cadência de checkpoint de 10 minutos captura a mesma quantidade de computação independentemente do tamanho do modelo. A lição usa base por passos pela simplicidade; a produção usa base por tempo de relógio.

**Detecte divergência cedo.** Execuções em produção adicionam uma guarda contra NaN após o backward e um detector de picos de perda; se a perda saltar mais de 2x em um único passo, reverta para o checkpoint anterior em vez de deixar o otimizador marchar para um estado degenerado. A curva de perda da lição é suave, então a guarda não é acionada, mas o gancho permanece.

**Agregue o perfil de memória entre ranks.** A memória por rank difere entre ranks em execuções reais (o rank com o maior estágio de pipeline retém mais ativações). A produção registra o máximo entre ranks mais a média; a lição imprime por rank para mostrar que a fórmula bate.

## Use na prática

Padrões de produção:

- **DeepSpeed.** Combina DDP + ZeRO + pipeline + checkpointing de ativações sob uma única configuração. A composição da lição é o formato do DeepSpeed em miniatura.
- **PyTorch FSDP.** O equivalente nativo. `FullyShardedDataParallel` com `ShardingStrategy.SHARD_GRAD_OP` é ZeRO-2.
- **NeMo e Megatron-LM.** Adicionam paralelismo de tensor para os modelos muito grandes; fora isso, a composição tem o mesmo formato.

## Entregue

A trilha completa termina aqui. As 6 lições juntas formam o subsistema de treinamento distribuído que uma equipe real construiria antes de adotar o DeepSpeed; a abstração foi provada contra o gloo e os modos de falha foram exercitados. A Fase 17 (infraestrutura e produção) é o lugar para levar isso a um cluster real.

## Exercícios

1. Adicione uma divisão por paralelismo de tensor da cabeça de atenção e verifique que a perda corresponde à linha de base de rank único. Dois ranks: metade das cabeças por rank, allreduce da saída de atenção.
2. Adicione acumulação de gradientes ao longo de 4 microlotes e prove que o gradiente é igual ao gradiente de um único lote grande.
3. Adicione um caminho de retomada a partir do passo 10 que de fato continue o treinamento até o passo 20 e produza a mesma perda final da execução original.
4. Adicione uma exportação de métricas (perda, norma do gradiente, tempo do passo) para JSONL para que a execução possa ser visualizada posteriormente.
5. Adicione uma guarda contra NaN que reverta para o checkpoint anterior em um pico de perda, e force um pico com um multiplicador de LR em um passo para exercitar a reversão.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ponta a ponta | "Conectar tudo" | Uma execução compõe cada peça, não um teste unitário por peça |
| Perfil de memória | "GB por rank" | Bytes retidos em cada rank para params, grads e estado do otimizador |
| Contrato de retomada | "Salvar e carregar" | Estado por rank idêntico byte a byte após uma ida e volta de checkpoint |
| Encerramento automático | "Execução limitada" | Contagem fixa de passos, saída 0 na conclusão, sem humano no loop |

## Leitura complementar

- [Tutorial de treinamento ponta a ponta do DeepSpeed](https://www.deepspeed.ai/getting-started/)
- [Tutorial avançado de PyTorch FSDP](https://pytorch.org/tutorials/intermediate/FSDP_advanced_tutorial.html)
- [Referência de script de treinamento do Megatron-LM](https://github.com/NVIDIA/Megatron-LM)
- Fase 19 Lições 76-80 - cada peça que esta lição compõe
- Fase 17 - levando a composição para um cluster real
