# Internos de Motores de Serving — PagedAttention, Continuous Batching, Chunked Prefill

> A vazão moderna de motores de serving se apoia em três padrões que se somam, não em um único truque. O PagedAttention está sempre ligado. O continuous batching injeta novas requisições no batch ativo entre iterações de decode. O chunked prefill fatia prompts longos para que os tokens de decode nunca passem fome. Ligue os três e um Llama 3.3 70B FP8 em uma H100 SXM5 entrega 2.200–2.400 tok/s com 128 requisições simultâneas — cerca de 25% acima do padrão do próprio vLLM e 3-4x um loop PyTorch ingênuo. Esta lição lê o escalonador e o kernel de atenção do vLLM — o motor de referência para todas as três técnicas — em um nível que você consegue diagramar, e termina com um continuous batcher ilustrativo em `code/main.py` que escalona prefill e decode do jeito que o vLLM faz.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, escalonador ilustrativo de continuous batching)
**Pré-requisitos:** Fase 17 · 01 (Model Serving), Fase 11 (Engenharia de LLM)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar o PagedAttention como um alocador de KV cache: blocos, tabelas de blocos e por que a fragmentação fica abaixo de 4% sob carga de produção.
- Diagramar o continuous batching no nível da iteração: como sequências concluídas deixam o batch e novas entram sem drenar.
- Descrever o chunked prefill em uma frase e nomear qual métrica de latência ele protege (dica: é a cauda de ITL de decodes simultâneos, não a vazão média).
- Verificar uma combinação de recursos do vLLM contra a matriz de compatibilidade da sua versão antes de habilitar todas as otimizações de uma vez.

## O problema

Um loop de serving ingênuo em PyTorch executa uma requisição por vez: tokenizar, prefill, decode até EOS, retornar. Para um usuário isso funciona. Para cem, é uma fila de pessoas pacientes. A correção óbvia — static batching — preenche com padding toda requisição até o prompt mais longo da janela, preenche todo decode até a saída máxima esperada e trava o batch inteiro na sequência mais lenta. Você paga por padding que nunca usa, e requisições rápidas esperam pelas lentas.

O vLLM resolve três problemas de uma vez. O PagedAttention impede que a fragmentação do KV cache consuma 60-80% da memória da GPU como faz a alocação contígua clássica. O continuous batching permite que requisições entrem e saiam do batch entre cada iteração de decode, mantendo o batch sempre cheio de trabalho real. O chunked prefill quebra um prompt de 32k tokens em fatias de ~512 tokens que se intercalam com o decode, de modo que um prompt longo não congela todos os tokens de decode na GPU.

O padrão de produção em 2026 é ter os três ligados. Você precisa entender o que cada um faz porque todos os modos de falha ficam no escalonador, não no modelo.

## O conceito

### PagedAttention como um sistema de memória virtual

Um KV cache ocupa `num_layers × 2 × num_heads × head_dim × seq_len × bytes_per_element` por sequência. Para o Llama 3.3 70B em 8192 tokens, isso dá cerca de 1,25 GB por sequência em BF16. Se você pré-reservar 8192 slots para cada requisição, mas a requisição média usar apenas 1500 tokens, você desperdiça cerca de 82% da HBM que reservou. O batching clássico paga esse desperdício.

O PagedAttention pega emprestada a ideia da memória virtual de sistemas operacionais. O KV cache não é contíguo por sequência. Ele é alocado em blocos de tamanho fixo (padrão de 64 tokens no vLLM v0.34.0; 16 com o backend ROCm `ROCM_ATTN`). Cada sequência tem uma tabela de blocos que mapeia suas posições lógicas de token para IDs de blocos físicos. Quando uma sequência cresce além dos blocos alocados, mais um bloco é adicionado. Quando ela termina, seus blocos retornam ao pool.

A fragmentação cai de 60-80% (clássico) para menos de 4% (PagedAttention). Você não habilita o PagedAttention com uma flag — ele é o único alocador que o vLLM oferece. O ajuste é `--gpu-memory-utilization`, a fração da HBM da GPU que uma instância do vLLM pode usar no total: os blocos de KV ficam com o que sobra dessa fatia após pesos e ativações, então 0.5 limita a instância inteira à metade da placa. No vLLM v0.34.0, o padrão é 1.0 com o KV cache extensível, que vem ligado por padrão em CUDA e ROCm e dimensiona o cache a partir da memória livre medida, e 0.92 com o dimensionamento antigo baseado em estimativa. Deixe-o sem definir no caso normal de cache extensível. Uma exceção ao limite: quando `--kv-cache-memory-bytes` está definido, o vLLM dimensiona o KV cache para essa quantidade de bytes e ignora `--gpu-memory-utilization`, então 0.5 não limita mais a instância à metade da placa.

### Continuous batching no nível da iteração

O antigo "dynamic batching" esperava uma janela (digamos 10 ms) para encher um batch e depois rodava prefill + decode + decode + decode até toda sequência terminar. Sequências rápidas terminavam cedo e ficavam ociosas enquanto a GPU concluía as lentas.

O continuous batching opera entre cada passo de decode. Chame o conjunto de sequências em execução de lista `RUNNING`. A cada iteração:

1. Qualquer sequência em `RUNNING` que acabou de atingir EOS ou max_tokens é removida.
2. O escalonador olha a fila de espera. Se houver blocos de KV livres, ele admite novas sequências (prefill ou retomadas).
3. O forward pass roda sobre o que está agora em `RUNNING`, emitindo um novo token por sequência.

O tamanho do batch nunca recebe padding até um número fixo. Sequências em posições diferentes de sua saída compartilham um único forward fundido. No vLLM de 2026 isso se chama `V1 scheduler`. A invariante-chave: o escalonador roda uma vez por iteração de decode, não uma vez por requisição.

### Chunked prefill protege a cauda de ITL

Prefill é limitado por computação. Um prompt de 32k tokens no Llama 3.3 70B leva ~800 ms de prefill puro em uma H100. Enquanto o prefill roda, os tokens de decode de todas as outras sequências no batch esperam. Em um loop de serving, a latência do primeiro token (TTFT) de um prompt longo vira o soluço de latência entre tokens (ITL) para dezenas de outros usuários.

O chunked prefill divide o prefill em blocos de tamanho fixo (padrão 512 tokens) e escalona cada bloco como uma unidade. Entre os blocos, o escalonador pode avançar sequências de decode em um token. Você troca um pequeno impacto na latência absoluta de prefill (alguns ms por bloco) por muito menos jitter no tempo de decode. O ITL P99 sob carga mista cai de ~50 ms para ~15 ms em benchmarks publicados.

### Os três padrões interagem

Todos os três recursos pressupõem uns aos outros. O PagedAttention dá ao escalonador um recurso de KV granular para negociar. O continuous batching precisa desse recurso granular para que admitir uma nova requisição não force uma reorganização global. O chunked prefill é uma decisão que o escalonador toma sobre a mesma lista `RUNNING` — é mais uma política do escalonador, não um sistema separado.

Você não precisa conhecer todas as flags. Você precisa saber o que o escalonador otimiza: goodput sob orçamento de blocos de KV, sujeito ao fatiamento do chunked prefill.

### Verifique a matriz de compatibilidade

Verifique toda combinação de recursos contra a matriz de compatibilidade da sua versão exata do vLLM antes de habilitar tudo de uma vez, porque o que compõe muda entre lançamentos. Na v0.18.0, a matriz de recursos marca speculative decoding como compatível com chunked prefill e prefix caching, e a página de speculative decoding lista duas incompatibilidades conhecidas: pipeline parallelism até a v0.15.0 e draft-model speculation até a v0.10.0. Para o método de rascunho em si, o padrão de 2026 costuma ser o EAGLE-3 (`"method": "eagle3"`), abordado na Fase 17 · 05.

### Números que você deve lembrar

- Llama 3.3 70B FP8, H100 SXM5, 128 simultâneas, os três ligados: 2.200–2.400 tok/s.
- Mesmo modelo, vLLM padrão (sem chunked prefill): ~1.800 tok/s.
- Mesmo modelo, loop forward ingênuo em PyTorch: ~600 tok/s.
- Desperdício por fragmentação de KV com PagedAttention sob carga de produção: <4%.
- ITL P99 sob carga mista: ~15 ms com chunked prefill, ~50 ms sem.

### Como o escalonador se parece

```
while True:
    finished = [s for s in RUNNING if s.is_done()]
    for s in finished: release_blocks(s); RUNNING.remove(s)

    while WAITING and have_free_blocks_for(WAITING[0]):
        s = WAITING.pop(0)
        allocate_initial_blocks(s)
        RUNNING.append(s)

    # schedule prefill chunks + decode in one batch
    batch = []
    for s in RUNNING:
        if s.in_prefill:
            batch.append(next_prefill_chunk(s))   # e.g. 512 tokens
        else:
            batch.append(decode_one_token(s))     # 1 token

    run_forward(batch)                            # one fused GPU call
```

`code/main.py` é exatamente esse loop em Python stdlib com contagens de tokens fictícias e latência de forward fictícia. Executá-lo mostra como o chunked prefill mantém sequências de decode vivas durante um prefill longo.

```figure
tensor-parallel
```

## Use na prática

`code/main.py` simula um escalonador no estilo vLLM com recursos alternáveis. Execute-o para ver:

- Modo `NAIVE`: uma requisição por vez, sem batching.
- Modo `STATIC`: preencher com padding e esperar, batching clássico.
- Modo `CONTINUOUS`: admissão e liberação no nível da iteração.
- Modo `CONTINUOUS + CHUNKED`: fatias de prefill intercaladas com decode.

A saída mostra a vazão total (tokens por segundo virtual), TTFT médio e ITL P99. A linha `CONTINUOUS + CHUNKED` deve dominar em tráfego misto.

## Entregue

Esta lição produz `outputs/skill-vllm-scheduler-reader.md`. Dada uma configuração de serving (tamanho de batch, utilização de memória KV, tamanho de chunked prefill, configuração especulativa), ela produz um diagnóstico do escalonador que aponta qual dos três padrões está gargalando e o que ajustar.

## Exercícios

1. Execute `code/main.py`. Compare `STATIC` com `CONTINUOUS` em uma carga de trabalho com mistura de requisições curtas e longas. De onde vem a diferença de vazão — eficiência de prefill, eficiência de decode ou latência de cauda?
2. Modifique o escalonador ilustrativo para adicionar `--max-num-batched-tokens`. Qual é o valor ideal para uma H100 rodando Llama 3.3 70B FP8? (Dica: é função do tamanho do bloco de KV e do número de blocos livres, não da HBM bruta.)
3. Releia as notas de lançamento do vLLM v0.18.0. Quais combinações de flags são mutuamente exclusivas? Liste-as.
4. Calcule o desperdício por fragmentação do KV cache para um trace de 1.000 requisições com média de 1.500 tokens de saída, desvio padrão de 600 tokens, sob (a) alocação contígua por requisição com máximo de 8192, (b) PagedAttention com blocos de 16 tokens.
5. Explique em um parágrafo por que o chunked prefill ajuda o ITL P99, mas não a vazão isoladamente. De onde vem o ganho de vazão na prática?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| PagedAttention | "o truque de KV" | Alocador de blocos de tamanho fixo para KV cache; fragmentação <4% |
| Tabela de blocos | "a tabela de páginas" | Mapa por sequência da posição lógica do token para o bloco físico de KV |
| Continuous batching | "dynamic batching, mas certo" | Decisões de admissão/liberação tomadas a cada iteração de decode |
| Chunked prefill | "divisão de prefill" | Quebra prefill longo em fatias de 512 tokens intercaladas com decode |
| TTFT | "tempo do primeiro token" | Prefill + fila + rede; dominado pelo prefill em prompts longos |
| ITL | "latência entre tokens" | Tempo entre tokens de decode consecutivos; dominado pelo tamanho do batch |
| Goodput | "vazão que cumpre SLO" | Requisições/s que ainda atingem metas de TTFT e ITL (Fase 17 · 08 reporta como fração das requisições) |
| V1 scheduler | "o novo escalonador" | Escalonador do vLLM em 2026; executa continuous batching com chunked prefill |
| `--gpu-memory-utilization` | "o ajuste de memória" | Fração da HBM que uma instância pode usar no total; blocos de KV ficam com o que sobra após pesos e ativações. Ignorado quando `--kv-cache-memory-bytes` está definido |

## Leitura complementar

- [vLLM documentation — Speculative Decoding](https://docs.vllm.ai/en/latest/features/spec_decode/) — fonte oficial sobre compatibilidade de chunked-prefill e speculative-decoding na V1.
- [vLLM Release Notes (NVIDIA)](https://docs.nvidia.com/deeplearning/frameworks/vllm-release-notes/index.html) — cadência de lançamentos em 2026 e comportamento específico por versão.
- [vLLM Blog — PagedAttention](https://blog.vllm.ai/2023/06/20/vllm.html) — o artigo original que ainda define como pensar sobre o alocador.
- [PagedAttention paper (arXiv:2309.06180)](https://arxiv.org/abs/2309.06180) — análise de fragmentação e design do escalonador.
- [Aleksa Gordic — Inside vLLM](https://www.aleksagordic.com/blog/vllm) — passo a passo detalhado do escalonador V1 com flame graphs.
