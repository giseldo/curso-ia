# Jamba — SSM-Transformer Híbrido

> Modelos de espaço de estados (SSMs) e transformers querem coisas diferentes. Transformers compram qualidade via atenção a um custo quadrático. SSMs compram inferência em tempo linear e memória constante via recorrência, mas ficam atrás em qualidade. O Jamba (março de 2024) e o Jamba 1.5 (agosto de 2024) da AI21 os colocaram no mesmo modelo: 1 camada Transformer para cada 7 camadas Mamba, MoE a cada dois blocos e uma janela de contexto de 256k que cabe em uma única GPU de 80GB. O Mamba-3 (ICLR 2026) aperta o lado SSM com espaços de estados de valores complexos e projeções MIMO. Esta lição lê ambas as arquiteturas de ponta a ponta e explica por que a receita híbrida sobreviveu a três anos de escalonamento enquanto tentativas de contexto longo apenas com SSM puro ou Transformer puro não sobreviveram.

**Tipo:** Learn
**Linguagens:** Python (stdlib, calculadora de mistura de camadas), Rust
**Pré-requisitos:** Fase 10 · 14 (arquiteturas de modelos abertos), Fase 10 · 17 (atenção esparsa nativa)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar as três primitivas em um bloco Jamba — camadas Transformer, camadas Mamba, MoE — e a receita de intercalação 1:7:par.
- Enunciar como é a recorrência de um SSM em alto nível e por que ela permite inferência com memória constante.
- Calcular a pegada de KV cache de um modelo Jamba em contexto de 256k e comparar com o que um modelo Transformer puro precisaria.
- Nomear as três inovações do Mamba-3 (discretização exponencial-trapezoidal, atualização de estado com valores complexos, MIMO) e o problema que cada uma ataca.

## O problema

A atenção é quadrática no comprimento da sequência. Modelos de espaço de estados são lineares. Essa diferença se acumula: em 256k tokens, um mapa de atenção Transformer tem 65B de entradas por cabeça; o estado recorrente de um SSM tem tamanho fixo independentemente do comprimento da sequência.

Modelos SSM puros (Mamba, Mamba-2) igualam a perplexidade do Transformer em escalas pequenas, mas ficam atrás em tarefas de rastreamento de estado e falham em algumas categorias de recuperação em contexto. A intuição: SSMs comprimem o histórico em um estado fixo e, quando o histórico é longo, informação vaza. A atenção lembra de tudo exatamente, mas paga custo quadrático.

A correção óbvia: usar ambos. Colocar camadas Transformer onde a recordação exata importa. Usar camadas SSM no restante. Ajustar a proporção. O Jamba é o primeiro modelo de nível de produção a lançar essa receita híbrida em escala (52B total, 12B ativos, contexto de 256k, única GPU de 80GB). O Jamba 1.5 estende a família para 398B total / 94B ativos. O Mamba-3 (ICLR 2026) é a melhor linha de base SSM pura atual em torno da qual híbridos podem ser reconstruídos.

Esta lição lê todos os três artigos e produz o modelo mental para "escolher a proporção certa".

## O conceito

### Um SSM em uma página

Um modelo de espaço de estados processa uma sequência `x_1, ..., x_N` por meio de um estado de tamanho fixo `h`:

```math
\begin{aligned}
h_t &= A h_{t-1} + B x_t \\
y_t &= C h_t
\end{aligned}
```

A cada passo o estado evolui via uma dinâmica linear `A`, recebe a entrada `B x_t` e emite a saída `C h_t`. `A, B, C` podem ser aprendidos. Observe a propriedade crítica: calcular `y_t` precisa apenas de `h_{t-1}` e `x_t`, não de qualquer `x` anterior. A memória é constante. A inferência é $O(1)$ por token.

O truque para a qualidade da modelagem é a estrutura de `A`. O S4 (Gu 2021) usava uma matriz altamente estruturada que podia ser avaliada eficientemente como uma convolução longa durante o treinamento. O Mamba (Gu, Dao 2023) substituiu `A, B, C` fixos por outros dependentes dos dados (a parte "seletiva"). O Mamba-2 (2024) simplificou ainda mais a estrutura. O Mamba-3 (2026) readiciona complexidade em pontos específicos.

A propriedade-chave: para um LLM decodificador, uma camada SSM é uma substituição direta (drop-in) para uma camada de atenção, com estado de tamanho fixo por camada em vez de um KV cache crescente.

### O bloco Jamba

Um bloco Jamba intercala camadas de acordo com dois números:

- `l`: a razão atenção-para-Mamba. O Jamba usa `l = 8`, significando 1 camada Transformer para cada 7 camadas Mamba (7 Mamba + 1 Atenção = 8 camadas por grupo).
- `e`: a frequência de MoE. O Jamba usa `e = 2`, significando que uma a cada duas camadas aplica MoE.

A sequência de camadas dentro de um bloco:

```
M  M  M  M  M  M  M  A    (7 Mamba + 1 Atenção)
|  M  |  M  |  M  |  M    (onde | marca MoE aplicado)
```

Cada bloco Jamba tem 8 camadas. Com 4 blocos de profundidade (32 camadas no total), você obtém 28 camadas Mamba e 4 camadas de Atenção. 16 delas usam MoE.

### Por que a razão 1:7

A AI21 realizou ablações: qual razão de atenção-para-Mamba dá a melhor perplexidade por parâmetro E recuperação em contexto em suas avaliações de contexto longo?

- Atenção demais (1:1): a qualidade sobe, mas memória e velocidade degradam.
- Atenção de menos (1:15): a memória é ótima, mas a recuperação em contexto falha.
- Ponto ideal: 1:7 ou 1:8.

A intuição: as camadas Transformer lidam com recordação exata e rastreamento de estado. As camadas Mamba lidam com o volume barato do processamento.

### Codificação posicional

Camadas Mamba são por si só conscientes de posição (via recorrência). Camadas de atenção nos híbridos originais baseados em Mamba não usavam RoPE — as camadas SSM forneciam a informação posicional. O Jamba 1.5 adiciona RoPE às camadas de atenção para generalização em contextos mais longos, um refinamento posterior baseado em avaliação empírica de contexto longo.

### O orçamento de memória

Para um formato Jamba-1 (32 camadas: 28 Mamba + 4 Atenção, hidden 4096, 32 cabeças de atenção):

- KV cache (apenas camadas de atenção): `2 * 4 * 32 * 128 * 256k * 2 = 16 GB` em 256k BF16. Apenas as 4 camadas de atenção contribuem. O Jamba lançado usa GQA com 8 cabeças KV nessas camadas, o que traz isso para 4 GB, o valor no artigo do Jamba.
- Estado SSM: `28 * hidden * state_size` por prefixo de token, mas este tem tamanho fixo por camada, não escala com o comprimento da sequência. O estado típico do Mamba é 16 por feature, hidden 4096: `28 * 4096 * 16 * 2 = 3.7 MB` no total.

Compare com um Transformer puro de 32 camadas, mesmo hidden, MHA completo com 32 cabeças: `2 * 32 * 32 * 128 * 256k * 2 = 128 GB` em 256k BF16. Uma redução de 8x no KV cache. Mesmo contra a linha de base GQA(8) que a maioria dos modelos de 2024 usa (`2 * 32 * 8 * 128 * 256k * 2 = 32 GB`), um híbrido 1:7 com 32 cabeças KV a 16 GB ainda é 2x menor. O Jamba lançado, a 4 GB, é 8x menor.

É isso que a AI21 quer dizer com "contexto de 256k em uma única GPU de 80GB". O KV cache de um Transformer puro com MHA completo não caberia; mesmo uma linha de base GQA não deixa espaço para pesos e ativações; o do Jamba cabe.

### Mamba-3: a linha de base SSM pura em 2026

O Mamba-3 (ICLR 2026, arXiv:2603.15569) introduz três inovações no lado SSM puro:

1. **Discretização exponencial-trapezoidal.** Substitui a discretização pelo método de Euler do Mamba-2 por uma recorrência mais expressiva. Operação semelhante a convolução aplicada na entrada de estado dentro da recorrência central, em vez de ser uma convolução externa sobre `x_t`.

2. **Atualização de estado com valores complexos.** Mambas anteriores reduziram a matriz de estado de complexa (S4) para diagonal real (Mamba) e para identidade escalada (Mamba-2). O Mamba-3 readiciona valores complexos — equivalente a um embedding rotativo dependente dos dados no estado. Isso restaura capacidades de rastreamento de estado que as simplificações anteriores de valores reais custaram.

3. **Projeções multi-entrada multi-saída (MIMO).** Em vez de projeções escalares por feature, usa projeções matriciais. Melhora o poder de modelagem e a utilização de hardware em tempo de inferência sem aumentar a latência de decodificação.

Com 1,5B de parâmetros, o Mamba-3 melhora a acurácia média em tarefas finais em 0,6 ponto sobre o Gated DeltaNet; a variante MIMO adiciona mais 1,2 para um ganho total de 1,8 ponto. Com o mesmo tamanho de estado, o Mamba-3 iguala o Mamba-2 com metade do estado.

O Mamba-3 ainda não está em produção em um híbrido em escala — mas é o candidato óbvio para o lado SSM do próximo modelo da classe Jamba.

### Quando recorrer a um híbrido

Híbridos vencem quando:

- O contexto é longo o suficiente para que o KV cache de um Transformer puro se torne doloroso (64k+).
- Tarefas misturam estrutura de curto alcance (bom para SSM) com recordação de longo alcance (precisa de Transformer).
- Você quer implantar em orçamentos de memória de uma única GPU onde o KV cache do Transformer sozinho não caberia.

Híbridos perdem quando:

- O contexto é curto (abaixo de 16k). A sobrecarga do SSM é desperdiçada; Transformer puro é suficiente.
- Tarefas precisam de atenção de todo lugar para todo lugar (raciocínio profundo, referência cruzada multi-documento). A esparsidade das camadas de atenção no híbrido atrapalha.
- Você está escalando para modelos de fronteira de trilhões de parâmetros. Transformer puro + MLA + MoE (estilo DeepSeek-V3) está vencendo atualmente a corrida de capacidade.

### O cenário competitivo

| Modelo | Família | Escala | Diferencial único |
|--------|---------|--------|-------------------|
| Mamba-2 | SSM puro | 3B | tempo linear, memória constante |
| Jamba | híbrido | 52B/12B | 256k em 80GB |
| Jamba 1.5 Large | híbrido | 398B/94B | contexto longo de nível corporativo |
| Mamba-3 | SSM puro | 1.5B (paper) | rastreamento de estado restaurado |
| DeepSeek-V3 | Transformer puro + MoE | 671B/37B | capacidade de fronteira |

O cenário de 2026: MoE de Transformer puro domina a fronteira, mas híbridos dominam o nicho de contexto acima de 256k. Os ganhos de rastreamento de estado do Mamba-3 podem empurrar as razões híbridas para baixo (mais SSM, menos atenção) na próxima geração.

```figure
swiglu-ffn
```

## Use na prática

`code/main.py` é uma calculadora de memória para arquiteturas híbridas. Dada uma razão SSM-Transformer e uma configuração de `hidden_size` / contagem de camadas, ela calcula:

- KV cache no contexto alvo.
- Memória de estado SSM.
- Memória total no contexto N para uma variedade de formatos de modelo.

A calculadora suporta:

- Linha de base Transformer puro (KV cache cresce com N).
- Híbrido 1:7 estilo Jamba.
- SSM puro (sem KV cache algum).

Os números vêm diretamente dos artigos do Jamba-1 e Jamba-1.5 para formatos publicados e são extrapolados para variantes hipotéticas.

Considerações de integração para uma implantação real:

- A maioria dos servidores de inferência em produção (vLLM, SGLang) suporta Jamba e Mamba. Verifique a versão específica.
- Em contexto de 256k, a vantagem de memória do Jamba aparece na vazão de requisições concorrentes. Na mesma VRAM você acomoda mais sequências Jamba do que sequências Transformer.
- O Mamba-3 como modelo independente ainda não está em produção — prévia de pesquisa em 1,5B.

## Entregue

Esta lição produz `outputs/skill-hybrid-picker.md`. Dada uma especificação de carga de trabalho (perfil de comprimento de contexto, mistura de tarefas, orçamento de memória), ela recomenda entre um Transformer puro, um híbrido estilo Jamba e um SSM puro, com raciocínio explícito sobre os compromissos de memória e qualidade.

## Exercícios

1. Execute `code/main.py` para calcular o KV cache em contexto de 256k para um Transformer puro de 32 camadas (hidden 4096, 32 cabeças) e para um híbrido Jamba-1 de mesmo formato. Verifique a redução de ~8x na memória que o artigo da AI21 afirma.

2. Modifique a calculadora para modelar um híbrido 1:3 (4 Mamba : 1 Atenção) e um híbrido 1:15 (14 Mamba : 1 Atenção). Trace KV cache vs razão. Em qual razão o KV cache iguala a memória de estado SSM?

3. Leia a Seção 3 do artigo do Jamba (arXiv:2403.19887). Explique por que a AI21 usa Mamba-1 em vez de Mamba-2 apesar de o Mamba-2 ser mais rápido. Dica: a seção de ablação híbrida documenta isso.

4. Calcule a sobrecarga de parâmetros do MoE em camadas alternadas no Jamba 1.5 Large (398B total, 94B ativos). Compare a razão de ativos com o DeepSeek-V3 (37B/671B) e explique por que a arquitetura do Jamba empurra a razão de ativos para cima.

5. Leia a Seção 3 do artigo do Mamba-3 (arXiv:2603.15569). Explique em três frases por que uma atualização de estado com valores complexos é equivalente a um embedding rotativo dependente dos dados. Conecte a resposta à derivação de RoPE da Fase 7 · Lição 04.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo de espaço de estados (SSM) | "Recorrência com estado fixo" | Uma camada com uma recorrência aprendida `h_t = A h_{t-1} + B x_t`; memória constante por token |
| SSM seletivo | "O truque do Mamba" | Parâmetros A, B, C dependentes dos dados que dão ao modelo seletividade semelhante a portas em tempo linear |
| Razão atenção-para-Mamba | "Quantas camadas de atenção" | No Jamba, `l = 8` significa 1 camada de atenção para cada 7 camadas Mamba |
| Bloco Jamba | "O grupo de 8 camadas" | Uma atenção + sete Mamba + MoE em posições alternadas |
| Estado SSM | "O buffer oculto" | Estado de tamanho fixo por camada que substitui o KV cache para camadas Mamba |
| Contexto de 256k | "O número principal do Jamba" | O comprimento de sequência que o Jamba-1 acomoda em uma única GPU de 80GB; Transformer puro não consegue nesse tamanho |
| Mamba-3 | "SSM puro de 2026" | Melhor arquitetura SSM pura atual com estado complexo + MIMO; a linha de base em torno da qual híbridos se reconstroem |
| MIMO | "Multi-entrada multi-saída" | Inovação do Mamba-3 usando projeções matriciais em vez de escalares por feature |
| Discretização exponencial-trapezoidal | "A recorrência do Mamba-3" | Recorrência mais expressiva que subsume a discretização pelo método de Euler do Mamba-2 |
| Arquitetura híbrida | "Misturar atenção e SSM" | Qualquer modelo que intercala camadas Transformer e SSM; o Jamba é o arquétipo de produção |

## Leitura complementar

- [Lieber et al. — Jamba: A Hybrid Transformer-Mamba Language Model (arXiv:2403.19887)](https://arxiv.org/abs/2403.19887) — o artigo original do Jamba, ablações de razão, afirmação de contexto de 256k
- [AI21 — Jamba 1.5: Hybrid Transformer-Mamba at Scale (arXiv:2408.12570)](https://arxiv.org/abs/2408.12570) — a família escalada, lançamentos públicos de 398B/94B e 12B/52B
- [Gu, Dao — Mamba: Linear-Time Sequence Modeling with Selective State Spaces (arXiv:2312.00752)](https://arxiv.org/abs/2312.00752) — o artigo de SSM seletivo sobre o qual o Jamba se constrói
- [Dao, Gu — Mamba-2 (arXiv:2405.21060)](https://arxiv.org/abs/2405.21060) — o sucessor simplificado de espaço de estados estruturado
- [Lahoti et al. — Mamba-3 (arXiv:2603.15569, ICLR 2026)](https://arxiv.org/abs/2603.15569) — estado com valores complexos, MIMO, a fronteira de SSM puro de 2026
- [Gu et al. — Efficiently Modeling Long Sequences with Structured State Spaces (arXiv:2111.00396)](https://arxiv.org/abs/2111.00396) — o artigo do S4, o ponto de partida da genealogia SSM para LLMs
