# Inferência Assíncrona e Hogwild!

> A decodificação especulativa (Fase 10 · 15) paraleliza tokens dentro de uma única sequência. Frameworks multiagente paralelizam através de sequências inteiras, mas forçam coordenação explícita (votação, divisão em subtarefas). A Inferência Hogwild! (Rodionov et al., arXiv:2504.06261) faz outra coisa: executa N instâncias do mesmo LLM em paralelo contra um cache de chave-valor COMPARTILHADO. Cada worker vê os tokens gerados por todos os outros workers instantaneamente. Modelos de raciocínio modernos — QwQ, DeepSeek-R1 — conseguem se autocoordenar através desse cache compartilhado sem nenhum fine-tuning. A abordagem é experimental, mas abre um eixo totalmente novo de paralelismo de inferência que é ortogonal à decodificação especulativa. Esta lição implementa um simulador Hogwild! de dois workers em Python stdlib e explica por que a colaboração via cache compartilhado emerge das capacidades de raciocínio existentes do modelo.

**Tipo:** Build
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Fase 10 · 12 (otimização de inferência), Fase 10 · 15 (decodificação especulativa)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever as três topologias comuns de LLM paralelo (votação, subtarefa, Hogwild!) e nomear quais problemas cada uma visa.
- Enunciar a configuração central do Hogwild!: múltiplos workers, um KV cache compartilhado, coordenação emergente via autoprompting.
- Calcular a aceleração em tempo real do Hogwild! como função da contagem de workers `N`, paralelismo no nível da tarefa `p` e sobrecarga de coordenação `c`.
- Implementar um simulador Hogwild! de dois workers em um problema didático e observar a divisão emergente de tarefas.

## O problema

LLMs modernos resolvem problemas difíceis produzindo longas cadeias de raciocínio — 5000 tokens de lógica passo a passo é comum, dezenas de milhares de tokens acontecem em problemas profundos de matemática. A 35 tokens/s de decodificação em um modelo de 70B, 50k tokens levam 24 minutos. Interativo o modelo não é.

A decodificação especulativa (Fase 10 · 15) dá uma aceleração de 3-5x paralelizando dentro de uma sequência. Além disso, a dependência sequencial da decodificação autorregressiva é o teto rígido. Cada novo token depende de todos os tokens anteriores.

A pergunta óbvia: podemos paralelizar entre sequências? Rodar múltiplas cópias do mesmo modelo no mesmo problema, deixá-las cooperar, fazê-las dividir o trabalho?

Trabalhos anteriores: ensembles por votação (rodar N modelos, escolher a resposta majoritária), tree-of-thought (ramificar caminhos de raciocínio e recombinar) e frameworks multiagente (atribuir uma subtarefa a cada agente, usar um coordenador). Todos esses ajudam em domínios de tarefas específicos. Todos também introduzem maquinário de coordenação explícita — regras de votação, lógica de ramificação e poda, protocolos de mensagens agente-a-agente.

A Inferência Hogwild! adota uma abordagem diferente. N workers compartilham um único KV cache. Cada worker vê imediatamente os tokens gerados por todos os outros workers, como se fossem seu próprio contexto. Os workers — sem nenhum treinamento ou fine-tuning — descobrem como dividir o trabalho. Modelos de raciocínio modernos (QwQ, DeepSeek-R1, modo de raciocínio da família Claude) conseguem ler o cache compartilhado e dizer coisas como "Vejo que o worker 2 já cuidou do caso base, então vou trabalhar no passo indutivo".

A aceleração depende da carga de trabalho e é experimental em abril de 2026. Mas vale a pena conhecer a ideia porque ela abre um novo eixo de paralelismo de inferência.

## O conceito

### A configuração

Inicialize N processos workers, todos executando o mesmo LLM. Em vez de KV caches por worker, mantenha UM cache compartilhado. Quando o worker `i` gera o token `t_j`, o token é escrito no cache compartilhado na próxima posição. Quando o worker `k` dá seu próximo passo, ele lê o estado atual do cache (que inclui tudo o que todos os N workers geraram até agora).

No momento do passo, os workers competem para escrever tokens. Não há índice de posição por worker — o cache é uma única sequência crescente. A ordem é determinada pelo tempo de chegada da escrita.

### Por que a coordenação emerge

Os workers compartilham um prompt. Tipicamente algo como "Você é uma de N instâncias trabalhando juntas neste problema. Cada instância lê a memória compartilhada e pode ver o que as outras instâncias escreveram. Evite trabalho redundante." O prompt mais o cache compartilhado são suficientes. Modelos de raciocínio leem o cache, percebem quais partes do problema já foram tentadas e (frequentemente, mas nem sempre) mudam para partes não exploradas.

O artigo do Hogwild! (Rodionov et al., 2025) relata observações como:

- Workers formulam planos e os comunicam a outros workers via cache.
- Workers percebem erros no raciocínio de outros workers e apontam o erro.
- Workers se adaptam quando um plano falha e propõem alternativas.
- Quando instruídos a verificar redundância, workers a detectam e mudam de direção.

Nada disso requer fine-tuning. O comportamento emergente vem das capacidades de raciocínio que o modelo já possui.

### O nome

O nome do artigo faz referência ao Hogwild! SGD (Recht et al., 2011), um otimizador de atualização assíncrona. A analogia: os workers assíncronos do SGD escrevem todos em um vetor de parâmetros compartilhado; os workers da Inferência Hogwild! escrevem todos em um KV cache compartilhado. Ambos dependem de convergência empírica em vez de garantias de sincronização.

### O RoPE torna isso tratável

Rotary Position Embeddings (RoPE, Su et al. 2021) codificam informação de posição por meio de rotação nos vetores Q e K. Como a pontuação de atenção entre uma query rotacionada e uma key rotacionada depende apenas da distância relativa entre elas, um bloco inteiro de entradas em cache pode se mover para um novo deslocamento sem recomputação: rotacione a query em vez de rerrotacionar cada key em cache. A Inferência Hogwild! faz isso uma vez por bloco de cache: para uma query na posição `i_q` e um bloco que começa em `i_k` na visão daquele worker, a query é rotacionada pela distância relativa `i_q - i_k`. É assim que cada worker vê os blocos do cache compartilhado em sua própria ordem. O truque funciona para um deslocamento uniforme de um bloco contíguo. Mover tokens individuais para posições diferentes mudaria suas rotações e ainda precisaria de recomputação.

Em um modelo de posição aprendida ou absoluta, o Hogwild! precisaria de invalidação de cache a cada escrita concorrente. O RoPE permite que o cache permaneça estável.

### Matemática do tempo real

Seja `T_serial` o tempo para um worker resolver o problema sozinho. Seja `p` a fração paralelizável no nível da tarefa. Seja `c` a sobrecarga de coordenação por passo (ler o cache estendido, decidir o que escrever).

Tempo de um único worker: `T_serial`.
Tempo do Hogwild! com N workers, se a coordenação for gratuita: `T_serial * ((1 - p) + p / N)`. Amdahl clássico.
Com sobrecarga de coordenação: `T_serial * ((1 - p) + p / N) + c * steps_per_worker`.

Para um worker ser produtivo, `c` deve ser pequeno em relação ao tempo de decodificação por passo. Em modelos de raciocínio produzindo 5k+ tokens, os workers podem arcar com centenas de tokens de sobrecarga de coordenação e ainda sair na frente. Em tarefas curtas de chat, a coordenação domina e o Hogwild! é pior que o serial.

### Exemplo concreto

Problema de raciocínio: 10k tokens de cadeia de pensamento. Suponha que o problema tenha `p = 0.7` de conteúdo paralelizável (diferentes estratégias de prova, diferentes análises de casos) e `c = 200` tokens de sobrecarga de coordenação por worker. Com `N = 4` workers:

- Tempo serial: 10000 passos de decodificação.
- Tempo Hogwild!: 10000 * (0.3 + 0.7 / 4) + 200 * 4 = 10000 * 0.475 + 800 = 5550 passos de decodificação.
- Aceleração: 10000 / 5550 = 1,8x.

Isso é modesto. Mas em problemas de raciocínio mais longos (50k tokens), a sobrecarga de coordenação é amortizada e a aceleração chega a 2,5-3x. Hogwild! é o equivalente na inferência ao paralelismo em nível de thread em uma linguagem que permite escrever código multithread naturalmente.

### Quando recorrer ao Hogwild!

- Problemas longos de raciocínio (milhares de tokens) onde a tarefa pode ser paralelizada em subobjetivos independentes.
- Modelos de raciocínio que foram treinados para pensar passo a passo. Modelos que não são de raciocínio não se autocoordenam bem.
- Implantações em nó único com VRAM suficiente para manter o cache compartilhado mais N processos workers. O cache é compartilhado, mas cada worker tem sua própria memória de ativação.

### Quando não usar

- Chat interativo curto. A sobrecarga de coordenação domina.
- Tarefas que não paralelizam (prova linear única, compilação única). N=1 é o máximo.
- Modelos que não são de raciocínio. Nenhuma coordenação emerge.
- Implantações multinó. O cache compartilhado precisa de sincronização muito rápida entre workers. Intranó funciona; entre nós é um desastre de latência.

### O status experimental

Em abril de 2026, o Hogwild! é um método de pesquisa com uma implementação PyTorch open-source. A adoção em produção ainda não aconteceu. Três bloqueios:

1. Gerenciamento de KV cache compartilhado entre processos concorrentes é engenharia não trivial.
2. Coordenação emergente depende da tarefa; benchmarks ainda estão sendo construídos.
3. As acelerações são modestas comparadas ao que a decodificação especulativa já entrega, e os dois podem ser combinados, mas a engenharia combinada é mais uma camada.

Vale a pena conhecer. Vale a pena experimentar. Ainda não vale apostar um produto nisso.

```figure
continuous-batching
```

## Construa na prática

`code/main.py` implementa um simulador didático do Hogwild!:

- Dois processos workers, cada um um "LLM" determinístico que produz uma de várias categorias de tokens (work-token, observe-token, coordinate-token) com probabilidades conhecidas.
- Um cache compartilhado (apenas uma lista de tokens) que ambos os workers leem e escrevem.
- Uma lógica simples de coordenação: quando um worker vê que o outro já produziu tokens de trabalho suficientes em uma categoria, ele escolhe uma categoria diferente.

O simulador roda por um orçamento fixo de passos e reporta:

- Total de tokens de trabalho produzidos.
- Tempo real total (número de passos de worker).
- Aceleração efetiva sobre um único worker.
- Um rastro de qual worker escreveu qual token.

### Passo 1: o cache compartilhado

Uma lista na qual ambos os workers adicionam ao final. Travamento simples (`threading.Lock` do Python) em uma implementação real; simulamos com um contador.

### Passo 2: o loop do worker

Cada worker, a cada passo:

- Lê o cache compartilhado atual.
- Decide qual categoria de token escrever com base no que já está lá.
- Escreve um token.

### Passo 3: a heurística de coordenação

Se a categoria X já tem K tokens no cache e a categoria pretendida pelo worker é X, o worker muda para a categoria Y. Este é um substituto didático para o comportamento do modelo de raciocínio de "perceber que isso já está coberto, fazer outra coisa em vez disso".

### Passo 4: aceleração medida

Execute o simulador com N=1 worker e com N=2 workers, mesmo orçamento total de passos. Conte os tokens de trabalho produzidos. N=2 deve produzir cerca de 1,5-1,8x mais tokens de trabalho por causa da divisão de tarefas orientada pela coordenação.

### Passo 5: estresse a coordenação

Reduza a sensibilidade da heurística de coordenação. Execute novamente. Observe que sem boa coordenação, N=2 produz redundantemente os mesmos tokens e a aceleração cai abaixo de 1. Isso corresponde à observação do artigo: o truque só funciona se os workers tiverem a capacidade de raciocínio para se autocoordenar.

## Use na prática

A integração do Hogwild! em produção em abril de 2026 é de nível de pesquisa. A implementação de referência da Yandex/HSE/IST é baseada em PyTorch e visa configurações multiprocesso em nó único nos modelos DeepSeek-R1 e QwQ.

Caminho pragmático de adoção:

1. Faça o perfil da sua carga de trabalho de tarefas de raciocínio. Meça a fração de tokens que são exploratórios (múltiplas estratégias, análises de casos, busca) vs lineares.
2. Se a exploração dominar, execute um experimento Hogwild! com dois workers. Meça a melhoria de tempo real.
3. Se a melhoria for menor que 1,3x, você está no regime dominado pela coordenação. Reverta para um único worker.
4. Se a melhoria for maior que 1,5x, suba para N=4 e meça novamente. Retornos decrescentes tipicamente atingem por volta de N=4-8.

Combine com decodificação especulativa: cada worker Hogwild! pode usar spec decode independentemente. As duas acelerações se multiplicam (aproximadamente), levando um spec decode de 3x e um Hogwild! de 1,8x a efetivos 5,4x sobre a decodificação ingênua de um único worker.

## Entregue

Esta lição produz `outputs/skill-parallel-inference-router.md`. Dado um perfil de carga de trabalho de raciocínio (orçamento de tokens, perfil de paralelismo da tarefa, família do modelo, alvo de implantação), ela roteia entre estratégias de votação, tree-of-thought, multiagente, Hogwild! e decodificação especulativa.

## Exercícios

1. Execute `code/main.py` com as configurações padrão. Confirme que a configuração Hogwild! com N=2 produz mais tokens de trabalho do que a linha de base N=1 no mesmo tempo real.

2. Reduza a força da heurística de coordenação (defina `coordination_weight=0.1`). Reexecute. Mostre que a aceleração colapsa. Explique por quê: os workers duplicam esforço quando não conseguem se coordenar.

3. Calcule a aceleração esperada do Hogwild! para uma tarefa de raciocínio de 50k tokens com `p=0.8, c=500` e N=4 workers. Faça o mesmo para uma tarefa de chat de 1k tokens com `p=0.3, c=200` e N=4. Por que uma é um ganho e a outra uma perda?

4. Leia a Seção 4 (avaliação preliminar) do artigo do Hogwild!. Identifique os dois modos de falha que os autores relatam. Descreva como um prompt de coordenação melhor poderia mitigar cada um.

5. Combine Hogwild! com decodificação especulativa no código didático: cada worker usa um spec-decode de 2 tokens internamente. Reporte a aceleração multiplicativa. Qual problema de contabilidade surge quando dois workers querem estender o mesmo prefixo do cache compartilhado?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Hogwild! | "Workers paralelos, cache compartilhado" | N instâncias do mesmo LLM rodando concorrentemente com um KV cache compartilhado; coordenação emergente via autoprompting |
| KV cache compartilhado | "O meio de coordenação" | Um único buffer KV crescente que todos os workers leem e escrevem; permite visibilidade instantânea de tokens entre workers |
| Coordenação emergente | "Sem treinamento necessário" | LLMs capazes de raciocínio conseguem ler o cache compartilhado e dividir trabalho sem nenhum fine-tuning ou protocolo explícito |
| Sobrecarga de coordenação (c) | "Tokens gastos se orientando" | O custo por worker de ler o cache estendido e decidir o que fazer; deve permanecer pequeno vs tempo total de decodificação |
| Fração paralelizável (p) | "O que pode rodar em paralelo" | Paralelismo no nível da tarefa: a fração do trabalho total que não é intrinsecamente sequencial |
| RoPE viabiliza o Hogwild! | "Posições rotativas são invariantes a deslocamento" | Como posições são rotações, escrever em um cache compartilhado não exige recomputar tokens anteriores |
| Ensemble por votação | "Rodar N, escolher a maioria" | A topologia mais simples de inferência paralela; útil para classificação, menos para raciocínio de formato longo |
| Tree of thought | "Ramificar e podar" | Estratégia de raciocínio que explora múltiplos ramos e poda; lógica explícita de coordenação |
| Framework multiagente | "Atribuir subtarefas" | Cada agente recebe um papel; um coordenador orquestra; sobrecarga pesada de protocolo |

## Leitura complementar

- [Rodionov et al. — Hogwild! Inference: Parallel LLM Generation via Concurrent Attention (arXiv:2504.06261)](https://arxiv.org/abs/2504.06261) — o artigo do Hogwild!, avaliação preliminar no QwQ e DeepSeek-R1
- [Recht, Re, Wright, Niu — Hogwild!: A Lock-Free Approach to Parallelizing Stochastic Gradient Descent (arXiv:1106.5730, NeurIPS 2011)](https://arxiv.org/abs/1106.5730) — o Hogwild! original, origem do nome
- [Su et al. — RoFormer: Enhanced Transformer with Rotary Position Embedding (arXiv:2104.09864)](https://arxiv.org/abs/2104.09864) — RoPE, a propriedade que torna tratável a inferência com cache compartilhado
- [Yao et al. — Tree of Thoughts: Deliberate Problem Solving with Large Language Models (arXiv:2305.10601)](https://arxiv.org/abs/2305.10601) — a estratégia de raciocínio tree-of-thought à qual o Hogwild! é ortogonal
- [Leviathan et al. — Fast Inference from Transformers via Speculative Decoding (arXiv:2211.17192)](https://arxiv.org/abs/2211.17192) — decodificação especulativa, o paralelismo intrasequência com o qual o Hogwild! se compõe
- [Hogwild! reference PyTorch implementation](https://github.com/eqimp/hogwild_llm) — a fonte única da verdade para os experimentos do artigo
