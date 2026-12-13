# Paralelismo DualPipe

> O DeepSeek-V3 foi treinado em 2.048 GPUs H800 com especialistas MoE espalhados pelos nós. A comunicação all-to-all de especialistas entre nós custava 1 hora de GPU de comunicação para cada 1 hora de GPU de computação. As GPUs ficavam ociosas metade do tempo. O DualPipe (DeepSeek, dez 2024) é um pipeline bidirecional que sobrepõe a computação de forward e backward com as comunicações all-to-all que elas disparam. As bolhas caem, a vazão sobe, e manter duas cópias dos parâmetros do modelo (o "dual" que dá o nome) é barato uma vez que o Expert Parallelism já está espalhando especialistas pelos ranks de qualquer forma. Esta lição é um guia do tipo Learn do que o DualPipe realmente faz e por que o refinamento DualPipeV do Sea AI Lab elimina o custo de 2x de parâmetros à custa de uma bolha marginalmente maior.

**Tipo:** Learn
**Linguagens:** Python (stdlib, simulador de agendamento), Rust
**Pré-requisitos:** Fase 10 · 05 (treinamento distribuído, FSDP, DeepSpeed), Fase 10 · 14 (arquiteturas de modelos abertos e MoE)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os quatro componentes de um chunk forward-backward do DualPipe e por que cada um recebe sua própria janela de sobreposição.
- Explicar o problema da bolha de pipeline em escala e o que "livre de bolhas" (bubble-free) significa na prática versus no marketing.
- Traçar um agendamento DualPipe manualmente para 8 ranks de PP e 16 micro-batches e confirmar que os fluxos forward e reverso preenchem os espaços ociosos um do outro.
- Enunciar o compromisso que o DualPipeV (Sea AI Lab, 2025) faz: elimina a replicação 2x de parâmetros ao custo de uma bolha ligeiramente maior quando o Expert Parallelism está inativo.

## O problema

Treinar um modelo MoE de 671B em 2 mil GPUs H800 esbarra em três gargalos que se acumulam:

1. **Pressão de memória.** Cada GPU mantém uma fatia do modelo. A memória de ativação em sequência de 8k através de 61 camadas em 128 cabeças é enorme.
2. **Bolhas de pipeline.** O paralelismo de pipeline tradicional (GPipe, 1F1B) deixa GPUs ociosas enquanto esperam pela entrada ou gradiente de seu estágio. Em 8 estágios, cerca de 12% do tempo de GPU pode virar bolha mesmo com agendamento 1F1B.
3. **All-to-all entre nós.** MoE com paralelismo de especialistas espalha especialistas pelos nós. Todo forward pass dispara um all-to-all para despachar tokens aos seus especialistas e outro para combinar. Em 2 mil GPUs isso facilmente vira uma proporção de 1:1 entre computação e comunicação.

Cada um desses tem soluções separadas: gradient checkpointing para memória, Zero Bubble (Sea AI Lab, 2023) para bolhas de pipeline, kernels de comunicação expert-parallel para all-to-all. O que o DualPipe faz é fazê-los trabalhar juntos. O agendamento sobrepõe computação e comunicação dentro de um único chunk forward-backward, injeta micro-batches de ambas as extremidades do pipeline simultaneamente e usa o agendamento resultante para esconder o all-to-all dentro das janelas de computação.

Resultado reportado: quase eliminação das bolhas de pipeline, mais de 95% de utilização de GPU na execução de treinamento de 14,8T de tokens do DeepSeek-V3.

## O conceito

### Revisão de paralelismo de pipeline

Divida um modelo de N camadas entre P dispositivos. O dispositivo `i` mantém as camadas `i * N/P .. (i+1) * N/P - 1`. Um micro-batch flui para frente (forward) pelos dispositivos 0 até P-1, depois para trás (backward) de P-1 até 0. Cada dispositivo só pode iniciar seu estágio forward quando o dispositivo anterior envia sua saída e só pode iniciar o backward quando o dispositivo posterior envia o gradiente a montante.

O GPipe (Huang et al., 2019) agenda um micro-batch por vez, o que desperdiça a maior parte do tempo de GPU. O 1F1B (Narayanan et al., 2021) intercala passadas forward e backward para múltiplos micro-batches. O Zero Bubble (Qi et al., 2023) divide a passada backward em duas partes — backward-para-entrada (B) e backward-para-pesos (W) — e as agenda para preencher a bolha. Depois do Zero Bubble, o pipeline fica quase justo.

O DualPipe é o próximo passo. Ele adiciona duas ideias em cima:

### Ideia 1: decomposição de chunks

Cada chunk forward é dividido em quatro componentes:

- **Atenção.** Projeções Q/K/V, atenção, projeção de saída.
- **Despacho all-to-all.** Comunicação entre nós que envia tokens aos seus especialistas.
- **MLP.** A computação dos especialistas MoE.
- **Combinação all-to-all.** Comunicação entre nós que traz as saídas dos especialistas de volta.

Um chunk backward adiciona versões de gradiente de cada um desses. O DualPipe os agenda de modo que o despacho all-to-all aconteça em paralelo com a computação de atenção do próximo chunk, e a combinação all-to-all aconteça em paralelo com a computação de MLP do chunk seguinte.

### Ideia 2: agendamento bidirecional

A maioria dos agendamentos de pipeline injeta micro-batches a partir do estágio 0 e flui em direção ao estágio P-1. O DualPipe injeta micro-batches a partir de AMBAS as extremidades. O estágio 0 vê micro-batches forward originados ali; o estágio P-1 também vê micro-batches forward originados ali. Os dois fluxos se encontram no meio.

Para isso funcionar, o dispositivo `i` deve manter TANTO a camada inicial do pipeline `i` QUANTO a camada tardia do pipeline `P - 1 - i`. Essa é a parte "dual" do DualPipe: cada dispositivo mantém duas cópias das camadas do modelo que precisa servir (uma para cada direção). Na escala do DeepSeek-V3, esse é um custo de replicação de parâmetros de 2x. É acessível porque o Expert Parallelism já espalha os especialistas MoE de forma tão fina que replicar as camadas não-especialistas duas vezes é irrelevante.

Crucialmente, o fluxo forward em uma direção e o fluxo backward na outra direção se sobrepõem exatamente onde as bolhas estariam em um agendamento unidirecional. As bolhas desaparecem.

### Um agendamento traçado à mão

Considere P = 4 ranks, 8 micro-batches, divididos em 4 forward / 4 reversos. O tempo avança da esquerda para a direita; as linhas são ranks de dispositivos.

```
           Time →
rank 0:  F1 F2 F3 F4  F5R F6R F7R F8R  B1 B2 B3 B4  ...
rank 1:     F1 F2 F3  F4/F5R F6R F7R   B1 B2 ...
rank 2:        F1 F2  F3/F5R F4/F6R    B1 ...
rank 3:           F1  F2/F5R F3/F6R    ...
```

Lendo a notação "F4/F5R": o rank 1 está executando o forward do micro-batch 4 (indo da esquerda para a direita no pipeline) E o forward do micro-batch 5 (indo da direita para a esquerda) no mesmo slot de tempo. É isso que "bidirecional" significa operacionalmente.

No rank 2 os fluxos cruzados se sobrepõem mais cedo, no rank 0 e P-1 eles se sobrepõem por último. Na fase intermediária estável do agendamento, cada rank executa forward-da-direção-X sobreposto com backward-da-direção-Y. A computação está ocupada. Despachos all-to-all para a passada forward se escondem dentro da computação backward. Combinações all-to-all se escondem dentro da computação forward. As bolhas são espremidas para fora.

### Contabilidade de bolhas

Bolha padrão de pipeline 1F1B (tempo desperdiçado por rank):

```
bubble_1F1B = (P - 1) * forward_chunk_time
```

O refinamento Zero Bubble reduz, mas não a zero. O DualPipe, na fase estável, tem bolha zero se a contagem de micro-batches for divisível por 2 vezes a profundidade do pipeline. Fora da fase estável (aquecimento e resfriamento), há alguma bolha, mas ela não cresce com o número de micro-batches — uma propriedade-chave que o artigo destaca.

Em termos de marketing: "livre de bolhas". Em termos técnicos: as bolhas não crescem com a contagem de micro-batches. A análise posterior do Sea AI Lab (DualPipeV / Cut-in-half) mostra que o zero-bolha completo só ocorre quando o Expert Parallelism não é o gargalo; com all-to-all impulsionado por EP, algum compromisso de agendamento está sempre presente.

### DualPipeV — o refinamento

O Sea AI Lab (2025) observou que a replicação 2x de parâmetros é um desperdício quando a sobreposição de comunicação de EP não é o objetivo principal. Seu agendamento DualPipeV dobra a injeção bidirecional em um agendamento em "formato de V" que roda em uma única cópia de parâmetros. A bolha é ligeiramente maior que a do DualPipe, mas a economia de memória é substancial. A DeepSeek adotou o DualPipeV em sua implementação open-source do DualPipe como um modo EP-off.

O compromisso:

| Recurso | DualPipe | DualPipeV | 1F1B | Zero Bubble |
|---------|----------|-----------|------|-------------|
| Cópias de parâmetros por dispositivo | 2 | 1 | 1 | 1 |
| Bolha vs micro-batches | constante | crescimento pequeno | cresce | cresce |
| Sobreposição computação-comunicação | completa | parcial | mínima | parcial |
| Usar quando | MoE pesado em EP | denso ou EP leve | linha de base | qualquer pipeline |

### O que isso significa para uma execução de 14,8T de tokens

O pré-treinamento do DeepSeek-V3 consumiu 14,8T de tokens em 2.048 GPUs H800 em aproximadamente 2,8M horas de GPU. Com 1F1B ingênuo, eles teriam perdido 12-15% disso para bolhas de pipeline — 340-420K horas de GPU, o suficiente para treinar um modelo completo de 70B. O DualPipe recuperou a maior parte disso. Quantificar diretamente a contribuição é difícil sem os logs internos, mas a alegação no artigo é de mais de 95% de utilização de GPU em média ao longo do treinamento.

Para execuções menores (abaixo de 1k GPUs), o DualPipe é exagero — bolhas de pipeline são menores em relação ao custo total, e o treinamento de modelos densos raramente atinge o gargalo all-to-all. Para treinamento de MoE de fronteira em escala de múltiplos milhares de GPUs, ele é efetivamente obrigatório.

### Onde se encaixa na stack

- Complementar ao **FSDP** (Fase 10 · 05). O FSDP fragmenta os parâmetros do modelo entre ranks; o DualPipe agenda a computação entre ranks. Eles se combinam.
- Compatível com fragmentação de gradientes **ZeRO-3**. A contabilidade para a replicação de duas cópias precisa cooperar com os gradientes fragmentados do ZeRO.
- Requer **kernels all-to-all customizados** ajustados para a topologia específica do cluster. Os kernels open-source da DeepSeek são a implementação de referência.

```figure
expert-capacity
```

## Use na prática

`code/main.py` é um simulador de agendamento de pipeline. Ele recebe `(P, n_micro_batches, schedule)` e imprime a utilização na fase estável para cada um de 1F1B, Zero Bubble, DualPipe e DualPipeV. É uma ferramenta de ensino — os números correspondem às alegações qualitativas dos artigos, não são uma afirmação sobre aceleração medida em produção.

O valor do simulador: execute-o com diferentes P e contagens de micro-batches e observe como a fração de bolha cresce para o 1F1B, mas não para o DualPipe.

Considerações de integração para uma execução real de treinamento:

- Escolha uma profundidade de paralelismo de pipeline que divida exatamente a sua contagem de micro-batches.
- Garanta que sua malha de paralelismo de especialistas suporte all-to-all bidirecional. Os kernels da DeepSeek são a referência.
- Espere gastar uma semana de tempo de depuração no próprio agendamento na primeira vez. A contabilidade é delicada.
- Monitore a utilização de GPU por rank, não apenas agregada. O benefício do DualPipe vem de apertar os retardatários (stragglers).

## Entregue

Esta lição produz `outputs/skill-dualpipe-planner.md`. Dada uma especificação de cluster de treinamento (contagem de GPUs, topologia, interconexão, formato do modelo), ela recomenda uma estratégia de paralelismo de pipeline, o algoritmo de agendamento a usar e a fração de bolha esperada na escala alvo.

## Exercícios

1. Execute `code/main.py` em `(P=8, micro_batches=16, schedule=dualpipe)` e `(P=8, micro_batches=16, schedule=1f1b)`. Calcule a diferença de utilização de GPU e expresse-a como horas de GPU recuperadas por milhão de tokens de treinamento.

2. Esboce a tabela de agendamento para `(P=4, micro_batches=8, schedule=dualpipe)` à mão. Marque cada slot de tempo com o ID do micro-batch e a direção. Identifique o primeiro slot de tempo onde as bolhas estão ausentes.

3. Leia a Figura 5 do relatório técnico do DeepSeek-V3 (arXiv:2412.19437). Identifique a janela de sobreposição para o despacho all-to-all dentro de um chunk forward do DualPipe. Explique como o agendamento de computação a esconde.

4. Calcule a sobrecarga de 2x de parâmetros do DualPipe para um modelo denso de 70B com P=8 estágios de pipeline e um modelo MoE de 671B com P=16 estágios de pipeline. Mostre por que a sobrecarga do caso MoE é proporcionalmente menor (a maioria dos parâmetros são especialistas, fragmentados em um grande grupo EP).

5. Compare o DualPipe ao Chimera (um agendador bidirecional concorrente de 2021). Identifique as duas propriedades específicas que o DualPipe adicionou que o Chimera não tinha, usando a Seção 3.4 do artigo como referência.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Bolha de pipeline | "Tempo ocioso por rank" | Ciclos de GPU desperdiçados porque um estágio de pipeline está esperando sua entrada ou gradiente |
| 1F1B | "Agendamento padrão de pipeline" | Agendamento intercalado de um forward / um backward; a linha de base que o DualPipe supera |
| Zero Bubble | "Sea AI Lab 2023" | Divide o backward em B (gradiente de entrada) e W (gradiente de pesos); quase aperta totalmente o pipeline |
| DualPipe | "Agendamento do DeepSeek-V3" | Pipeline bidirecional + sobreposição computação-comunicação; bolhas não crescem com a contagem de micro-batches |
| DualPipeV | "Cut-in-half" | Refinamento em formato de V que elimina a replicação 2x de parâmetros ao custo de bolhas ligeiramente maiores |
| Chunk | "Unidade de trabalho do pipeline" | Uma passada forward ou backward de um micro-batch através de um estágio de pipeline |
| Despacho all-to-all | "Enviar tokens aos especialistas" | Comunicação entre nós que roteia tokens aos seus especialistas MoE atribuídos |
| Combinação all-to-all | "Trazer saídas dos especialistas de volta" | Comunicação entre nós que reúne as saídas dos especialistas após o MLP |
| Expert Parallelism (EP) | "Especialistas entre GPUs" | Fragmenta especialistas MoE entre ranks para que diferentes GPUs mantenham diferentes especialistas |
| Pipeline Parallelism (PP) | "Camadas entre GPUs" | Fragmenta camadas do modelo entre ranks; a dimensão que o DualPipe agenda |
| Fração de bolha | "Tempo de GPU desperdiçado" | (bubble_time / total_time); a fração que o DualPipe leva em direção a zero |

## Leitura complementar

- [DeepSeek-AI — DeepSeek-V3 Technical Report (arXiv:2412.19437), Section 3.3.2 and Figure 5](https://arxiv.org/abs/2412.19437) — a referência primária do DualPipe
- [DeepSeek — DualPipe GitHub repository](https://github.com/deepseek-ai/DualPipe) — a implementação de referência open-source, incluindo o modo DualPipeV (Cut-in-half)
- [Qi et al. — Zero Bubble Pipeline Parallelism (arXiv:2401.10241, Sea AI Lab 2023)](https://arxiv.org/abs/2401.10241) — o predecessor Zero Bubble
- [Sea AI Lab — DualPipe could be better without the Dual](https://sail.sea.com/blog/articles/63) — a análise do DualPipeV que informou o modo EP-off da DeepSeek
- [Narayanan et al. — PipeDream / 1F1B (arXiv:1806.03377, 2018-2021)](https://arxiv.org/abs/1806.03377) — o agendamento 1F1B com o qual o DualPipe se compara
- [Huang et al. — GPipe (arXiv:1811.06965, 2018)](https://arxiv.org/abs/1811.06965) — o artigo original de paralelismo de pipeline e o problema das bolhas
