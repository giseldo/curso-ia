# Particionamento de Estado do Otimizador ZeRO

> O Adam armazena duas estimativas de momento por parâmetro, ambas em float32. Um modelo de 7B de parâmetros carrega 56 GB de estado do otimizador. O estágio 1 do ZeRO particiona isso entre N ranks; cada rank é dono de 1/N do otimizador. Após o passo local, as fatias (shards) de parâmetros atualizadas são transmitidas de volta, todo rank reconstrói o modelo completo e o próximo passo começa. O ganho é uma queda linear de memória na maior alocação única da pilha de treinamento.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições 42-49 da Trilha C da Fase 19
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Particionar o estado do otimizador (primeiro momento, segundo momento, cópia mestre em fp32) entre N ranks de modo que cada rank detenha 1/N.
- Usar `reduce_scatter` para entregar a cada rank apenas a soma de gradientes de sua fatia e, então, `allgather` para transmitir de volta as fatias de parâmetros atualizadas.
- Calcular a tabela de economia de memória para estágio 1, estágio 2 e estágio 3 contra o DDP comum.
- Defender a escolha de estágio 1 vs estágio 2 vs estágio 3 com base no tamanho do modelo e no orçamento de largura de banda.

## O problema

O DDP comum replica tudo: parâmetros, gradientes e estado do otimizador estão presentes por inteiro em todo rank. Para um modelo de 7B de parâmetros em fp16 isso significa 14 GB de parâmetros, 14 GB de gradientes e 56 GB de estado do otimizador (os dois momentos Adam em float32) por rank. O treinamento em precisão mista adiciona uma cópia mestre em float32 de 28 GB dos pesos por cima. O estado do otimizador é o maior termo e o mais fácil de particionar porque só é tocado durante o passo do otimizador, não durante o forward ou o backward.

O estágio 1 do ZeRO particiona o estado do otimizador. Cada rank guarda 1/N dos momentos do Adam. Após o backward, em vez de fazer allreduce do gradiente completo e dar o passo localmente, o ZeRO faz `reduce_scatter` para que cada rank receba apenas o gradiente somado de sua fatia. O rank aplica o passo do otimizador à sua fatia dos parâmetros mestres. As fatias de parâmetros atualizadas então passam por `allgather` de volta para que todo rank tenha o modelo completo para o próximo forward. A memória do otimizador cai por um fator N. O tráfego no fio por passo é o mesmo do DDP: um `reduce_scatter` mais um `allgather` equivalem a um `allreduce` em largura de banda. A memória ganha, a vazão se mantém.

## O conceito

```mermaid
flowchart TD
  A[forward + backward on full model] --> B[grads complete on every rank]
  B --> C[reduce_scatter grads]
  C --> D[rank r holds summed grad shard r]
  D --> E[Adam step on shard r using local optimiser state]
  E --> F[updated param shard r]
  F --> G[allgather param shards]
  G --> H[next forward sees full model again]
```

### Estágios do ZeRO

| Estágio | O que é particionado | Memória por rank | Comunicação por passo |
|---------|----------------------|------------------|-----------------------|
| DDP | nada | params + grads + optim | 1x allreduce |
| ZeRO-1 | estado do otimizador | params + grads + optim/N | 1x reduce_scatter + 1x allgather |
| ZeRO-2 | optim + grads | params + grads/N + optim/N | 1x reduce_scatter + 1x allgather |
| ZeRO-3 | optim + grads + params | params/N + grads/N + optim/N | 1x allgather por camada + 1x reduce_scatter por camada |

O estágio 1 é o ganho mais barato porque o estado do otimizador domina o orçamento. O estágio 2 precisa de lógica de acumulação de fatias de gradiente, mas a largura de banda é a mesma. O estágio 3 (FSDP) paga comunicação por camada em todo forward e backward, ganhando a redução de memória das fatias de parâmetros. A lição implementa o estágio 1 por completo.

### A matemática da memória, números reais

Para um modelo com P parâmetros treinado com Adam em precisão mista:

| Termo | Comum | ZeRO-1 | Por quê |
|-------|-------|--------|---------|
| params fp16 | 2P bytes | 2P bytes | necessários para o forward |
| grads fp16 | 2P bytes | 2P bytes | necessários para o backward |
| cópia mestre fp32 | 4P bytes | 4P/N bytes | apenas o otimizador usa |
| primeiro momento fp32 | 4P bytes | 4P/N bytes | apenas o otimizador usa |
| segundo momento fp32 | 4P bytes | 4P/N bytes | apenas o otimizador usa |
| Total | 16P bytes | 4P + 12P/N bytes |   |

Em N=8: comum 16P, ZeRO-1 5.5P, uma queda de 65%. Em N=64: comum 16P, ZeRO-1 4.19P, uma queda de 74%.

### Por que reduce_scatter vence allreduce-e-depois-particionar

O `allreduce` entrega a todo rank o gradiente somado completo. Se você só precisa da fatia r, os (N-1)/N do gradiente que foram reduzidos são desperdiçados no rank r. O `reduce_scatter` entrega exatamente a fatia que pertence a cada rank; os bytes por rank são os mesmos do `allreduce` (já que `allreduce` é `reduce_scatter + allgather`), mas a segunda metade é substituída pelo `allgather` das fatias de parâmetros mais tarde. O tráfego líquido no fio é idêntico ao DDP, a memória é dividida.

```figure
cd-zero-shard
```

## Construa na prática

`code/main.py` implementa:

- `flatten_params(module)` e `unflatten_into(module, flat)` que empacotam os parâmetros de um modelo em um único tensor contíguo e desempacotam de volta. O layout plano é o que torna o particionamento por rank um simples fatiamento.
- `ZeroOptimizer(model, world_size, rank, lr)` que detém a fatia do rank da cópia mestre e dos momentos do Adam.
- `step()` que executa `reduce_scatter` no gradiente plano, aplica Adam à fatia do rank e faz `allgather` dos parâmetros atualizados de volta.
- Uma demonstração que treina um MLP de 3 camadas por 20 passos e imprime o orçamento de memória por passo ao lado de uma linha de base DDP comum.

Execute:

```bash
python3 code/main.py
```

Saída: perda por passo e a tabela de memória que mostra que o ZeRO-1 retém 1/N do estado do otimizador em cada rank contra a cópia completa do DDP.

## Padrões de produção no mundo real

Três padrões endurecem o ZeRO o suficiente para ir a produção.

**Checkpointing particionado importa.** O estado do otimizador do ZeRO-1 é dividido entre ranks; o checkpoint precisa registrar qual rank é dono de quê. A lição 80 constrói o manifesto de checkpoint particionado que retoma uma execução ZeRO no mesmo world size. Sem ele, o estado salvo fica ilegível na reinicialização.

**Precisão mista é o ponto central.** O ZeRO é uma técnica de precisão mista; a cópia mestre em fp32 é o que é particionado. Rodar ZeRO sem precisão mista paga o imposto de memória da cópia mestre em fp32 sem o ganho correspondente do forward em fp16. Execuções em produção sempre pareiam ZeRO com autocast ou pesos bf16.

**O estágio 1 é um ganho quase gratuito.** A comunicação é idêntica ao DDP em largura de banda. A economia de memória é linear em N. O único custo é a contabilidade da fatia do otimizador. Pilhas de produção usam estágio 1 por padrão, a menos que memória de gradiente ou de parâmetro também seja um problema. O estágio 2 particiona gradientes sem largura de banda extra; apenas o estágio 3 particiona os próprios parâmetros, e ele troca comunicação por camada por essa memória.

## Use na prática

Padrões de produção:

- **DeepSpeed ZeRO.** A implementação de referência. `deepspeed_config.json` seleciona estágio 1/2/3 e tamanhos de partição.
- **PyTorch FSDP.** O equivalente nativo do PyTorch. `ShardingStrategy.SHARD_GRAD_OP` é ZeRO-2; `FULL_SHARD` é ZeRO-3.
- **HuggingFace Accelerate.** Envolve tanto DeepSpeed quanto FSDP sob uma configuração uniforme.

## Entregue

A lição 79 (paralelismo de pipeline) é o eixo ortogonal de particionamento: em vez de particionar o estado do otimizador ao longo do mesmo modelo, o pipeline particiona camadas entre ranks. A lição 81 compõe DDP + ZeRO na demonstração ponta a ponta.

## Exercícios

1. Estenda para ZeRO-2 particionando gradientes: cada rank armazena apenas o gradiente de sua fatia, obtido zerando a porção fora da fatia após o backward.
2. Adicione um perfilador de memória que imprima o uso real de bytes fp32 no rank 0 versus a previsão da fórmula.
3. Meça o tempo de relógio por passo do DDP comum versus ZeRO-1 e decomponha em forward, backward e comunicação.
4. Implemente recorte de gradiente (gradient clipping) sob ZeRO-1: a norma L2 deve ser computada entre todas as fatias via allreduce da norma local ao quadrado.
5. Implemente um "ZeRO ingênuo" com `allreduce` em vez de `reduce_scatter` e meça a diferença de tempo de fio. Defenda a escolha do `reduce_scatter` com números.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| ZeRO-1 | "Particionar o otimizador" | Cada rank retém 1/N do mestre fp32 + momentos do Adam |
| ZeRO-2 | "Particionar grads também" | Cada rank também descarta os gradientes fora da fatia após reduce_scatter |
| ZeRO-3 | "Particionar params" | Cada rank retém 1/N dos params fp16; allgather por camada no forward |
| Cópia mestre | "Pesos fp32" | A cópia de parâmetros de alta precisão que o otimizador atualiza |
| Reduce_scatter | "Dividir a soma" | Entregar a cada rank apenas o gradiente somado de sua fatia |

## Leitura complementar

- [Rajbhandari et al, ZeRO: Memory Optimizations Toward Training Trillion Parameter Models](https://arxiv.org/abs/1910.02054)
- [Documentação do DeepSpeed ZeRO](https://www.deepspeed.ai/tutorials/zero/)
- [Documentação do PyTorch FSDP](https://pytorch.org/docs/stable/fsdp.html)
- Fase 19 Lição 76 - o `reduce_scatter` e `allgather` sobre os quais esta lição se apoia
- Fase 19 Lição 80 - checkpointing particionado que o estado do ZeRO precisa usar
