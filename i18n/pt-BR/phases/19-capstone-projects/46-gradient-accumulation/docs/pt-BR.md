# Acumulação de Gradientes

> Treine em um batch efetivo que você não pode pagar, um micro-batch por vez. Escale a perda, segure o passo do otimizador e deixe os gradientes se acumularem.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 42 a 45
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Derivar a identidade do batch efetivo: `effective_batch = micro_batch * accum_steps * world_size`, que é `micro_batch * accum_steps` no único dispositivo que esta lição usa.
- Implementar a escala de perda por micro-batch para que o gradiente acumulado corresponda a um único backward de batch completo.
- Pular a sincronização do otimizador até o último micro-batch (sync-on-last-step).
- Ler uma curva de throughput versus batch efetivo e explicar o retorno decrescente.

## O problema

Você quer treinar em um batch efetivo de 512 porque a curva de perda é mais suave e o passo do otimizador faz mais sentido nessa escala. O acelerador na mesa comporta 32 exemplos antes de ficar sem memória. Dobrar o batch não é uma opção. Reduzir o modelo pela metade não é uma opção. O truque que a área adotou em 2017 e nunca parou de usar é executar 16 backward passes, deixar os gradientes se acumularem dentro dos buffers de parâmetros e só dar o passo no otimizador quando a contagem atingir o alvo.

O risco é que a perda não é mais o mesmo número que era no batch maior. A entropia cruzada de 16 mini-batches somados ingenuamente é 16 vezes a perda de um batch completo. Sem escala, a direção do gradiente está correta, mas a magnitude está errada, e o passo do otimizador é 16 vezes grande demais. A correção é uma divisão. A correção também é fácil de esquecer.

## O conceito

```mermaid
flowchart LR
  start[start] --> zero[zero grads]
  zero --> mb1[micro batch 1: forward + scaled backward]
  mb1 --> mb2[micro batch 2: forward + scaled backward]
  mb2 --> dots[...]
  dots --> mbN[micro batch N: forward + scaled backward + sync]
  mbN --> step[optimizer step]
  step --> next[next effective step]
```

O contrato é curto:

- A perda de cada micro-batch é dividida por `accum_steps` antes de `backward()`. O PyTorch soma gradientes em `param.grad` por padrão; a divisão traz a soma acumulada de volta para a escala certa.
- O passo do otimizador dispara uma vez por batch efetivo, após o backward do último micro-batch. Dar o passo no meio da acumulação distorce todos os parâmetros dos quais o restante da execução depende.
- O estado do otimizador (buffers de momentum, momentos do Adam) avança uma vez por passo efetivo, não uma vez por micro-batch. Caso contrário, as médias móveis exponenciais veriam a frequência errada e queimariam o agendamento antes da hora.
- Em um único dispositivo isso é contabilidade. Em um cluster multi-rank, o mesmo padrão envolve os micro-batches não finais em um contexto `no_sync` que pula o all-reduce do gradiente; o último micro-batch reduz o gradiente acumulado completo em uma única passagem em vez de pagar o custo de rede N vezes.

### A prova de equivalência em código

```python
loss = criterion(model(x_full), y_full)
loss.backward()
opt.step()
```

é equivalente a

```python
for x, y in chunks(x_full, y_full, n):
    scaled = criterion(model(x), y) / n
    scaled.backward()
opt.step()
```

a menos da ordem de soma em ponto flutuante. O buffer de gradiente acumulado ao final do loop é o mesmo tensor que um único backward de batch completo produziria. O código da lição garante isso com uma diferença absoluta máxima menor que 1e-4 em `equivalence_check`.

### Para onde vai o custo

Cada micro-batch custa um forward e um backward. Com acumulação você troca memória por tempo. A curva de throughput em `outputs/accum-curve.json` mostra o que acontece à medida que o batch efetivo cresce com micro-batch fixo:

```mermaid
flowchart TD
  micro[fixed micro batch] --> small[small accum: low loss noise budget, high stepper churn]
  micro --> large[large accum: smooth loss, optimizer step rare]
  small --> sps1[samples per second saturates at hardware limit]
  large --> sps2[samples per second still hits hardware limit]
  sps1 --> note[total samples per optimizer step scales linearly with accum]
  sps2 --> note
```

Não existe almoço grátis. Dobrar `accum_steps` dobra o tempo de relógio por passo do otimizador. O que muda é a variância da estimativa do gradiente: com o mesmo orçamento de tempo você fez menos passos de otimizador, mas cada um foi calculado sobre a média de mais amostras. A literatura trata batch grande e batch pequeno como problemas de otimização diferentes; a lição aqui é mecânica, não estatística.

```figure
cc-grad-accumulation
```

## Construa na prática

`code/main.py` é o artefato executável. Ele faz três coisas.

### Passo 1: verificação de equivalência

`equivalence_check()` constrói duas cópias da mesma rede com a mesma semente. Uma vê um batch de 16 amostras em um único forward pass. A outra vê quatro pedaços de 4 amostras com a perda dividida por quatro. A função compara os buffers de gradiente antes do passo do otimizador e os parâmetros depois. A asserção é `max_abs_diff < 1e-4`.

### Passo 2: padrão sync-on-last-step

`train_one_optimizer_step` percorre os micro-batches. Para todo micro-batch exceto o último, ele entra em `no_sync_context(model)`. Em um único processo o contexto não faz nada (no-op); no DDP é onde o all-reduce do gradiente é pulado. A contabilidade é a mesma independentemente disso. Um `sync_counter` registra quantas vezes saímos do escopo `no_sync`; para N micro-batches a contagem é um por passo efetivo, não N.

### Passo 3: a curva de throughput

`sweep_effective_batches` executa o mesmo modelo com um micro-batch fixo e uma lista de passos de acumulação. Para cada configuração ele registra:

- `samples_per_sec`: total de amostras vistas dividido pelo tempo de relógio
- `median_step_ms`: percentil 50 por passo efetivo
- `sync_calls`: pontos coletivos exercitados
- `avg_loss`: média ao longo dos passos do otimizador da varredura

A saída cai em `outputs/accum-curve.json` e é reutilizável a partir de um notebook.

Execute:

```bash
python3 code/main.py
```

O script imprime a diferença de equivalência, depois a tabela da varredura, depois o caminho do JSON. Código de saída zero.

## Use na prática

No treinamento em produção, a acumulação de gradientes vive atrás de um único ajuste. O padrão do PyTorch é `accumulation_steps = effective_batch // (micro_batch * world_size)`. Frameworks que você não tem permissão de usar aqui envolvem o mesmo loop, mas os passos são os mesmos: escalar a perda, pular a sincronização nos micros não finais, acumular, dar um passo.

Três padrões no mundo real:

- O tamanho do micro-batch é escolhido para saturar a memória do dispositivo. Qualquer coisa menor desperdiça ciclos do acelerador. Qualquer coisa maior trava por falta de memória.
- O batch efetivo é escolhido a partir de um agendamento de taxa de aprendizado. Batches efetivos grandes precisam de taxas de aprendizado e warmup escalonados; esta é a regra de escala linear comentada desde 2017.
- A contagem de acumulação é a ponte entre os dois e o único ajuste que você está livre para regular em tempo de execução sem reescrever o data loader.

## Entregue

`outputs/skill-gradient-accumulation.md` captura a receita para que um colega possa colocá-la em um novo repositório: escalar a perda por `accum_steps`, pular a sincronização do otimizador nos micros não finais, dar um passo no otimizador uma vez por batch efetivo e registrar o throughput contra o batch efetivo como JSON para que o trade-off fique visível.

## Exercícios

1. Execute a varredura novamente com `--num-steps 100` e plote amostras por segundo contra batch efetivo. Onde a curva achata?
2. Adicione uma variante com escala errada (sem divisão) e mostre a diferença de parâmetros no passo 1 em relação à referência.
3. Troque SGD por AdamW e confirme que o estado do otimizador avança uma vez por passo efetivo, não uma vez por micro-batch.
4. Introduza um wrapper real `DistributedDataParallel` e direcione o `no_sync_context` para o método dele. Confirme que `sync_calls` cai em N-1 por batch efetivo.
5. Modifique a verificação de equivalência para comparar duas divisões de micro-batches diferentes (2 por 8 vs 4 por 4) e explique qualquer tolerância que você precise relaxar.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Micro batch | O batch do forward | A fatia que cabe na memória em um único forward pass |
| Passos de acumulação (Accum steps) | Backward passes por passo | Número de backwards somados antes de um passo do otimizador |
| Batch efetivo (Effective batch) | O batch | Micro batch vezes passos de acumulação vezes tamanho do mundo paralelo de dados |
| Escala de perda (Loss scaling) | Dividir por N | Divisão por micro-batch para que os gradientes somados correspondam ao batch completo |
| Sync no último (Sync on last) | Pular o resto | Executar a coletiva de gradiente apenas no último backward da janela |

## Leitura adicional

- Documentação do PyTorch sobre `DistributedDataParallel.no_sync` para a versão de produção do truque sync-on-last-step.
- Goyal et al., 2017, sobre escala linear para treinamento com batch grande, a razão canônica para se importar com o batch efetivo.
- Rastreador de issues do PyTorch sobre interações da acumulação de gradientes com remoção de escala em precisão mista.
- Fase 19 lições 42 a 45 cobrem o modelo, data loader, otimizador e andaime de treinador que esta lição assume.
- Fase 19 lição 47 cobre checkpoint e retomada para que uma execução longa de acumulação sobreviva a um limite de tempo de relógio.
