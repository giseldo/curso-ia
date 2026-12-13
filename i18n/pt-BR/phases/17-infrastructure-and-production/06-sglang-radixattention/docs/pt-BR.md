# Serving com Cache de Prefixo — RadixAttention e Reuso de KV

> Trate o KV cache como um recurso reutilizável de primeira classe armazenado em uma árvore radix, e o escalonamento muda junto: em vez de FCFS (first-come, first-served), a política padrão do vLLM, um escalonador ciente de cache prioriza requisições com prefixos compartilhados mais longos — efetivamente uma travessia em profundidade na radix para que ramos quentes permaneçam residentes na HBM. O SGLang é o motor que construiu o serving em torno dessa ideia, embora sua política padrão enviada seja `fcfs` e o escalonamento por prefixo mais longo exija `--schedule-policy lpm` (verificado no SGLang v1.0.0, dezembro de 2026). Seu artigo reporta vazão até 6,4x maior do que os sistemas de linha de base de 2023 em suas tarefas de benchmark, com taxas de acerto de cache de 50% a 99%. A documentação do SGLang diz que ele roda em mais de 400.000 GPUs. O detalhe é que o ganho evapora quando a ordenação do prefixo é inconsistente — a ordenação é a alavanca do engenheiro.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, cache em árvore radix ilustrativo + escalonador ciente de cache)
**Pré-requisitos:** Fase 17 · 04 (Internos de Motores de Serving), Fase 14 (RAG Agêntico)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Diagramar o RadixAttention: como prefixos são armazenados em uma árvore radix e como blocos de KV são compartilhados entre sequências enraizadas no mesmo ramo.
- Explicar o escalonamento ciente de cache e por que FCFS é errado para tráfego intensivo em prefixos.
- Calcular o speedup esperado para uma carga de trabalho dada a taxa de acerto do cache de prefixo e a distribuição de comprimento de prompts.
- Nomear a disciplina de ordenação de prompts que torna o número de 6,4x real em vez de um ganho perdido.

## O problema

Um motor de serving sem cache de prefixo trata o prompt de cada requisição como opaco. Mesmo quando 5.000 requisições de RAG começam todas com o mesmo system prompt de 2.000 tokens mais o mesmo preâmbulo de recuperação, ele faz o prefill desse prefixo de 2.000 tokens 5.000 vezes. A GPU faz o mesmo trabalho repetidamente. Esse era o estado do serving open-source quando o SGLang foi publicado em 2023. O vLLM tem Automatic Prefix Caching desde a v0.4.0 (março de 2024), e o vLLM atual o liga por padrão para modelos que o suportam.

A observação: prompts em cargas agênticas e de RAG quase sempre compartilham prefixos longos. System prompt, esquemas de ferramentas, exemplos few-shot, cabeçalhos de recuperação, histórico de conversa — tudo se repete entre requisições. Se você armazenasse o KV cache desse prefixo uma vez e o reutilizasse, não faria o prefill novamente.

O RadixAttention faz exatamente isso. Tokens são indexados em uma árvore radix; cada nó possui blocos de KV para a sequência de tokens em seu caminho a partir da raiz. Uma nova requisição percorre a árvore: qualquer nó cujo token coincida reutiliza os blocos de KV daquele nó. O custo de prefill torna-se proporcional ao sufixo "novo", não ao prompt completo.

O desafio é o escalonamento. Se duas requisições compartilham um prefixo de 2.000 tokens e uma terceira compartilha apenas 200 tokens do mesmo prefixo, você quer servir juntas as duas requisições com compartilhamento longo para que o prefixo longo permaneça na HBM. O FCFS faz o oposto — ele serve quem chegou primeiro, potencialmente despejando o ramo quente antes que a próxima requisição de prefixo longo chegue.

## O conceito

### A árvore radix como um índice de KV

Uma árvore radix (trie compacta) armazena sequências de tokens. Cada nó possui um intervalo de tokens e os blocos de KV computados para esse intervalo. Filhos estendem a sequência em um ou mais tokens.

```
root
 |- "You are a helpful assistant..."  (2,000 tokens, 124 KV blocks)
      |- "Context: <doc A>..."        (500 tokens, 31 blocks)
           |- "Question: Alice..."    (80 tokens, 5 blocks)
           |- "Question: Bob..."      (95 tokens, 6 blocks)
      |- "Context: <doc B>..."        (520 tokens, 33 blocks)
```

Uma nova requisição chega com system prompt + "Context: <doc A>" + "Question: Carol". O escalonador percorre: o prefixo de sistema coincide (124 blocos reutilizados), o ramo doc-A coincide (31 blocos reutilizados), então aloca blocos novos apenas para "Question: Carol" (4 blocos). Custo de prefill: 4 blocos de tokens novos. Sem a árvore: 160 blocos. ~40x de economia no prefill.

### Escalonamento ciente de cache

Reuso apoiado em árvore radix é inútil se o cache ficar rotacionando. Duas políticas-chave:

1. **Despacho em profundidade**. Ao escolher a próxima requisição da fila, prefira requisições enraizadas no mesmo ramo que o conjunto atualmente em execução. Isso mantém o ramo quente fixado.
2. **LRU no nível de ramo, não no nível de bloco**. Despeje ramos inteiros (começando pelas folhas usadas há mais tempo) em vez de blocos individuais, para que o formato do cache acompanhe o formato da radix.

O FCFS viola ambas. Uma requisição compartilhando 2.000 tokens fica atrás de uma requisição compartilhando 50, e então o ramo de 2.000 tokens é despejado para admitir a de 50 tokens.

### Números de benchmark que você deve memorizar

Todos, exceto o último, vêm do artigo do SGLang (arXiv:2312.07104), que mediu contra sistemas de linha de base de 2023.

- Vazão até 6,4x maior nas tarefas do artigo: controle de agentes, raciocínio lógico, benchmarks few-shot, decodificação JSON, pipelines de RAG e chat multi-turno.
- Taxa de acerto de cache nesses benchmarks: 50% a 99%. O escalonamento ciente de cache atinge 96% da taxa de acerto ótima em média.
- Um mês servindo o Chatbot Arena: taxa de acerto de 52,4% para LLaVA-NeXT-34B e 74,1% para Vicuna-33B, o que reduziu a latência do primeiro token do Vicuna-33B em 1,7x em média.
- Contra o vLLM atual não há um número de fonte primária para memorizar. Ambos os motores agora fazem cache de prefixos, então meça no seu próprio tráfego.
- Mais de 400.000 GPUs executam SGLang, segundo sua documentação (lida em dezembro de 2026).

### A armadilha da ordenação

Um ganho desse tamanho depende de ordenação consistente do template de prompt. Se o seu cliente constrói prompts como `[system, tools, context, history, question]` em algumas requisições e `[system, context, tools, history, question]` em outras, a árvore não consegue encontrar o prefixo compartilhado. O que parece um prefixo compartilhado para um humano são duas sequências distintas para a árvore radix.

Alavanca do engenheiro: seu template de prompt é uma chave de cache. Fixe a ordem. Coloque tudo o que é imutável (sistema, ferramentas, esquemas) primeiro. Coloque o contexto de recuperação em seguida. Coloque a pergunta do usuário por último. Não intercale conteúdo dinâmico no prefixo.

A ablação do artigo mostra por que isso importa: uma taxa de acerto de cache maior leva a um tamanho de batch maior, maior vazão e menor latência (Fig. 8).

Um estudo de caso reportado: a ProjectDiscovery escreveu que mover conteúdo dinâmico para fora do prefixo cacheável levou sua implantação de 7% para 74% de taxa de acerto de cache em uma única mudança. Esse é o número próprio da empresa para o seu próprio tráfego, não uma medição feita neste curso.

### Onde o RadixAttention vence e onde perde

Vence:
- RAG (mesmo preâmbulo de recuperação, pergunta variável).
- Agentes (mesmos esquemas de ferramentas, consulta variável).
- Chat com system prompt longo.
- Cargas de voz / visão com preâmbulos repetidos.

Perde (sem prefixo compartilhado para reutilizar):
- Geração single-shot com prompts únicos (autocompletar de código, chat aberto sem system prompt).
- Prompts dinâmicos em que cada requisição intercala conteúdo único no prefixo.

### Por que este é um problema de escalonador, não apenas de kernel

Você pode implementar reuso de KV como um truque de kernel. A sacada do SGLang é que o reuso só compensa se o escalonador mantiver o ramo quente residente. Uma política ingênua de "reutilizar se disponível" vai causar churn no cache sob carga mista. O escalonador indexado por árvore radix é o que transforma o truque de kernel em um ganho de produção.

### Interação com o vLLM

Os dois sistemas não são concorrentes estritos, e ambos fazem cache de prefixos. O vLLM adicionou Automatic Prefix Caching na v0.4.0 (março de 2024) atrás de `--enable-prefix-caching`; no vLLM atual ele vem ligado por padrão para modelos que o suportam (verificado na v0.34.0, novembro de 2026; `--no-enable-prefix-caching` desliga). Os designs diferem. O vLLM faz hash de cada bloco de KV junto com tudo o que vem antes dele e reutiliza a maior sequência de blocos completos no início de um prompt; seu escalonador padrão é first-come, first-served. O SGLang indexa o cache como uma árvore radix. Seu `--schedule-policy` padrão também é `fcfs` (verificado na v1.0.0, dezembro de 2026); `--schedule-policy lpm` escalona requisições pelo maior prefixo compartilhado. Para cargas dominadas por reuso de prefixo, teste o SGLang com `--schedule-policy lpm` primeiro. Para serving de propósito geral sem padrões fortes de prefixo, o vLLM é o padrão habitual. Meça ambos no seu próprio tráfego.

```figure
roofline
```

## Use na prática

`code/main.py` implementa um KV cache em árvore radix ilustrativo mais um escalonador com duas políticas: FCFS e ciente de cache. Executa a mesma carga de trabalho em ambos, reporta a taxa de acerto de cache de prefixo e a diferença de vazão. Em seguida, executa uma carga com "ordenação embaralhada" para mostrar o colapso do ganho.

A máquina [Inside an LLM Serving GPU](https://aiengineeringfromscratch.com/inside-an-llm-serving-gpu?workload=shared&shared=4096) mostra o cache radix em uma execução real em L4. Quatro grupos têm cada um seu próprio system prompt de 4.096 tokens. A primeira requisição de um grupo computa seu prompt. Enquanto esse prompt permanece no cache, requisições posteriores do grupo computam apenas a pergunta de 128 tokens. Desligue o cache radix para ver a mediana do primeiro token ir de 479 ms para 14.706 ms.

## Entregue

Esta lição produz `outputs/skill-radix-scheduler-advisor.md`. Dada uma descrição da carga de trabalho (formato do template de prompt, padrão de recuperação, número de tenants simultâneos), ela produz uma prescrição de ordenação de prompts e uma decisão go/no-go para adoção do SGLang.

## Exercícios

1. Execute `code/main.py`. Compare FCFS e ciente de cache na mesma carga de trabalho. De onde vem a diferença — economia de prefill, economia de decode ou atraso na fila?
2. Modifique a carga de trabalho para que os prompts permutem aleatoriamente `[system, tools, context]`. Execute novamente. O que acontece com a taxa de acerto? Por quê?
3. Calcule o custo de HBM para manter um system prompt de 2.000 tokens residente como um ramo radix no Llama 3.1 8B. Compare com o custo de um batch de 16 sequências sem reuso de prefixo.
4. Leia o artigo do RadixAttention do SGLang. Explique em três frases por que o despejo LRU em formato de árvore vence o LRU em formato de bloco sob carga intensiva em prefixos.
5. Um cliente reporta apenas 8% de taxa de acerto de cache. Nomeie três causas prováveis e o diagnóstico que você executaria para cada uma.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| RadixAttention | "a coisa do SGLang" | KV cache indexado como árvore radix para que prefixos compartilhados reutilizem blocos |
| Árvore radix | "trie compacta" | Árvore em que cada nó possui um intervalo de tokens e seus blocos de KV |
| Escalonador ciente de cache | "ramo quente primeiro" | Escalonador que prefere requisições compartilhando o ramo residente |
| Taxa de acerto de cache de prefixo | "quanto do seu prompt saiu de graça" | Fração dos tokens do prompt servida a partir de blocos de KV reutilizados |
| FCFS | "first-come first-served" | Escalonamento padrão que quebra a localidade de prefixo |
| LRU no nível de ramo | "despejar a folha" | Política de despejo alinhada ao formato da radix |
| Ordenação do template de prompt | "a chave de cache" | A ordem dos componentes do prompt determina o que a árvore consegue compartilhar |
| Fixação de system prompt | "prefixo residente" | Manter a porção imutável de sistema fixada para evitar thrashing de despejo |

## Leitura complementar

- [SGLang GitHub](https://github.com/sgl-project/sglang) — código-fonte e documentação.
- [SGLang documentation](https://sgl-project.github.io/) — detalhes de RadixAttention e escalonamento.
- [SGLang paper — Efficiently Programming Large Language Models (arXiv:2312.07104)](https://arxiv.org/abs/2312.07104) — a referência de design.
- [LMSYS blog — SGLang with RadixAttention](https://www.lmsys.org/blog/2024-01-17-sglang/) — números de benchmark e justificativa do escalonador.
- [vLLM — Automatic Prefix Caching](https://docs.vllm.ai/en/latest/features/automatic_prefix_caching/) — implementação baseada em hash do vLLM (um hash por bloco de KV, encadeado ao seu prefixo), para comparação.
