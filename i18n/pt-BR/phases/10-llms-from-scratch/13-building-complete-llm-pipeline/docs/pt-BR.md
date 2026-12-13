# Construindo um Pipeline Completo de LLM

> Tudo das Lições 01 a 12 é um estágio de um único pipeline. Esta lição é o andaime que transforma esses estágios em uma única execução ponta a ponta: tokenizar, pré-treinar, escalar, SFT, alinhar, avaliar, quantizar, servir. Você não vai treinar um modelo de 70B em um laptop. Você vai produzir a camada de orquestração, o manifesto, o gate de avaliação e o plano de rollback que uma equipe de fronteira de 2026 usa para decidir o que vai para produção. Este é o projeto final.

**Tipo:** Build
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Todas as lições 01-12 da Fase 10
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Compor as doze lições anteriores (duas lições de tokenizador, dados, pré-treinamento, escalonamento, SFT, RLHF, DPO, CAI, avaliação, quantização, inferência) em uma única especificação de pipeline reproduzível
- Definir o contrato de artefatos entre estágios: o que cada estágio consome, o que produz e como o próximo estágio verifica a entrada
- Construir um orquestrador que rastreia experimentos, gera hashes de artefatos e condiciona decisões de envio a limiares de avaliação
- Projetar o plano de rollback: quais artefatos são baratos para reexecutar, quais são caros e quanto custa um checkpoint corrompido

## O problema

As lições anteriores funcionam cada uma por si. Tokenizador treinado. Pequeno GPT pré-treinado. Dataset de SFT montado. Modelo de recompensa treinado. DPO executado. Avaliações medidas. Pesos quantizados exportados. Servidor de inferência iniciado. Cada um é um notebook. Cada um tem suas próprias convenções, seus próprios caminhos de saída, sua própria semente (seed).

Uma execução de treinamento de fronteira não é um notebook. O Llama 3 405B levou 30 milhões de horas de H100 ao longo de aproximadamente 54 dias. O DeepSeek-V3 usou cerca de 2,8 milhões de horas de H800. Durante esse tempo, um checkpoint corrompido, uma contaminação de dados ou uma regressão na avaliação podem custar à equipe uma semana de tempo real e um mês de orçamento de GPU. A forma como as equipes sobrevivem a isso é por meio da higiene de pipeline: cada estágio tem uma entrada determinística, uma saída determinística, um manifesto, um hash e um gate.

Este é o projeto final. Você não vai executar o pipeline ponta a ponta em um laptop. Você vai escrever o orquestrador que coordena os estágios, o manifesto que descreve a execução, o verificador que condiciona decisões de envio e o plano de replay que permite a terceiros reexecutar seu trabalho a partir de um único arquivo. O código é pequeno; a disciplina é grande.

O padrão escala de 100M a 1T de parâmetros sem alterações. Os mesmos quatro componentes -- manifesto, orquestrador, gate de avaliação, armazenamento de artefatos -- executam o Llama 3 e também executam o seu GPT de hobby. A diferença é o tamanho dos números dentro da configuração de cada estágio, não o formato do pipeline.

## O conceito

### Os Doze Estágios

Cada lição da Fase 10 é um estágio. Aqui está o grafo completo de dependências.

```mermaid
graph TD
    S1["01 Vocabulário do tokenizador"] --> S2["02 Tokenizador treinado"]
    S2 --> S3["03 Dataset fragmentado"]
    S3 --> S4["04 Checkpoint do modelo base"]
    S4 --> S5["05 Receita de treinamento escalada"]
    S5 --> S6["06 Checkpoint SFT"]
    S6 --> S7["07 Modelo de recompensa + política PPO"]
    S6 --> S8["08 Política DPO"]
    S7 --> S9["09 Política refinada CAI / GRPO"]
    S8 --> S9
    S9 --> S10["10 Relatório de avaliação"]
    S9 --> S11["11 Pesos quantizados"]
    S11 --> S12["12 Servidor de inferência"]
    S10 --> GATE["Gate de envio"]
    S12 --> GATE

    style S1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style S4 fill:#1a1a2e,stroke:#0f3460,color:#fff
    style S9 fill:#1a1a2e,stroke:#0f3460,color:#fff
    style GATE fill:#1a1a2e,stroke:#51cf66,color:#fff
```

Os estágios 07 e 08 podem rodar em paralelo. Todo o resto é uma dependência rígida. Uma mudança no estágio 02 (tokenizador) invalida todos os artefatos posteriores. Uma mudança no estágio 10 (avaliação) invalida apenas a decisão de envio.

### O Manifesto

Um manifesto é um único arquivo que descreve uma execução de forma completa o suficiente para reproduzi-la. Nada do que o pipeline produz deve depender de estado que não esteja no manifesto. Os campos são tediosos e obrigatórios.

```
pipeline_version: 1.2.3
seed: 42
git_commit: a1b2c3d4
stages:
  01_tokenizer:
    recipe: bpe_32k
    input_hash: sha256:...
    output_hash: sha256:...
    wall_clock_sec: 3600
    cost_usd: 12
```

O hash de saída do estágio N é o hash de entrada do estágio N+1. Qualquer desvio faz o pipeline parar. É assim que você detecta corrupção de dados cedo. É também como um colega de equipe em outro continente verifica que o replay de um estágio determinístico produziu o mesmo artefato que o seu.

Na prática, as equipes usam um pequeno esquema YAML mais um verificador de manifesto que compara diferenças contra a execução bem-sucedida anterior. Qualquer delta fora dos campos esperados (custo, tempo de execução) é um sinal de alerta.

### Tipagem de Artefatos

A saída de cada estágio é um artefato tipado. Não um blob de diretório, não um pickle, mas um tipo nomeado com um esquema conhecido.

| Estágio | Tipo de Artefato | Campos-Chave |
|---------|------------------|--------------|
| 01-02 | Tokenizer | vocab.json, merges.txt, config.json, hash |
| 03 | Dataset | shards[], contagem de linhas, contagem de tokens, estatísticas de deduplicação |
| 04-05 | Checkpoint | weights.safetensors, config.json, estado do otimizador, contagem de passos |
| 06 | SFT Model | checkpoint + receita SFT + mistura de dados |
| 07 | Reward Model | checkpoint RM + hash dos dados de preferência |
| 08-09 | Policy | checkpoint + hash de referência + beta + orçamento KL consumido |
| 10 | Eval Report | pontuações de benchmark + diffs de regressão + hash dos dados de avaliação |
| 11 | Quantized Model | pesos quantizados + dados de calibração + delta de acurácia vs FP16 |
| 12 | Server Spec | endpoint + hash do modelo + config + hooks de observabilidade |

A tipagem evita o modo de falha mais comum: usar uma saída do estágio 08 como entrada do estágio 06, enviando um modelo treinado com DPO pelo caminho de SFT. Artefatos tipados e assinaturas de estágio tipadas tornam esses erros falhas em tempo de compilação, não falhas no quinto dia.

### O Gate de Avaliação

Enviar não é "o treinamento terminou". Enviar é "o treinamento terminou e o gate de avaliação passou". O gate é definido antes do início da execução.

```
gates:
  mmlu:      >= baseline + 0.5   # sem regressão
  humaneval: >= baseline + 1.0
  truthfulqa: >= baseline         # sem queda
  safety_refusal_rate: <= 0.05
  kl_from_reference: <= 25.0
  cost_total_usd: <= 50000
```

Cada gate é um limiar numérico. Sem gates de "parece bom". Sem aprovações subjetivas. Se todos os gates passarem, o artefato é marcado como enviável. Se algum gate falhar, a execução fica retida aguardando uma sobrescrita explícita por um revisor nomeado, que por sua vez é registrada no manifesto.

Dois gates capturam a maioria dos desastres. Um gate de *regressão* (o novo modelo deve ser pelo menos tão bom quanto o anterior nos benchmarks principais) captura bugs de treinamento. Um gate de *orçamento KL* (a política alinhada não deve ter se desviado mais do que X de sua referência) captura excesso de alinhamento. Todo pipeline em produção tem ambos.

### O Orquestrador

Um pequeno trecho de código que lê o manifesto, despacha estágios, rastreia artefatos e interrompe em qualquer violação de contrato. Isto não é Airflow. Isto não é Kubeflow. Para higiene de pipeline, você quer algo simples que você mesmo escreveu.

O trabalho do orquestrador é restrito:

1. Resolver o DAG a partir do manifesto.
2. Para cada estágio, verificar se a saída esperada já existe com o hash correto (pular se existir).
3. Executar o estágio, capturar stdout/stderr, medir tempo de execução e custo.
4. Verificar o hash de saída contra o hash de entrada esperado pelo estágio seguinte.
5. Em caso de falha, escrever um manifesto parcial com o estágio exato que falhou e sair com código diferente de zero.

São 200 linhas de Python. Vai parecer com o arquivo `code/main.py` desta lição. Por baixo dos panos, o pipeline real usa `torchrun` ou `ray` para executar estágios individuais em clusters, mas o orquestrador em si roda em uma única máquina.

### Rastreamento de Experimentos e Armazenamento de Artefatos

Dois sistemas externos ancoram o pipeline.

**Rastreador de experimentos (wandb, neptune, mlflow).** Registra curvas de perda, métricas de avaliação e telemetria do sistema por estágio. O rastreador é onde você vai quando precisa comparar a execução A com a execução B três semanas depois. As equipes quase sempre usam um rastreador hospedado para isso -- escrever o seu próprio consome tempo que deveria ir para o treinamento.

**Armazenamento de artefatos (S3, R2, GCS).** Armazenamento de objetos imutável para checkpoints, datasets, tokenizadores, relatórios de avaliação. Artefatos são endereçados por hash, não por nome de arquivo. Um nome de arquivo como `latest.pt` é uma armadilha; `ckpt-7b-step-20000-sha256:abc123.safetensors` é um contrato.

O orquestrador escreve em ambos. O rastreador é para humanos olhando gráficos. O armazenamento de artefatos é para o próximo estágio buscar entradas.

### Custeio

Uma execução de fronteira tem um valor em dólares associado. A disciplina de orçamento acontece em dois lugares.

**Estimativa pré-execução.** A partir do manifesto, calcule os FLOPs esperados (para pré-treinamento: 6 x parâmetros x tokens), horas de GPU esperadas (FLOPs / vazão de pico / utilização) e custo em dólares pela taxa de aluguel atual. Se a estimativa exceder o gate de orçamento, o pipeline se recusa a iniciar.

**Rastreamento durante a execução.** O tempo de execução e o custo estágio por estágio são registrados no manifesto. Após cada estágio, o orçamento restante é verificado. Se um estágio estourou, o gate do próximo estágio é avaliado com o novo orçamento restante. Você não descobre que ficou sem dinheiro quando o investidor liga.

O custo reportado do Llama 3 foi de US$ 61M. O DeepSeek-V3 reportou US$ 5,6M para a execução principal de pré-treinamento. A proporção se deve principalmente à eficiência de hardware somada a mixture-of-experts -- mas o custo específico é visível porque ambas as equipes o rastrearam por estágio, não por execução.

### Reprodutibilidade vs Determinismo

Estes não são a mesma coisa. *Reproduzível* significa que o mesmo manifesto mais o mesmo código mais a mesma infraestrutura produzem um checkpoint com métricas finais equivalentes. *Determinístico* significa saída idêntica bit a bit.

O treinamento moderno de LLMs é reproduzível, mas não determinístico. A ordem de redução do treinamento distribuído, o não-determinismo de kernels de GPU (cuBLAS, flash-attn) e o arredondamento em precisão mista se combinam para produzir floats que diferem no nível de 1e-5 entre execuções. Isso é aceitável para as métricas finais, que não mudam. É fatal se você estiver tentando depurar com diffs bit a bit. A cura é registrar o hash de entrada, o hash de saída e as métricas principais de cada estágio. Em um replay, os hashes coincidem apenas para estágios determinísticos, como processamento de dados e tokenização. Um estágio de treinamento escreve novos pesos, portanto seu hash de saída muda. Para esses estágios, a execução é "reproduzida" quando as métricas principais coincidem, mesmo que os pesos não sejam idênticos bit a bit.

```mermaid
graph LR
    M["Manifesto v1.2.3"] --> O["Orquestrador"]
    O --> S["Estágios 01 → 12"]
    S --> AS["Artifact Store\n(endereçado por conteúdo)"]
    S --> ET["Experiment Tracker\n(métricas, curvas)"]
    AS --> GATE["Gate de avaliação"]
    ET --> GATE
    GATE -->|passa| SHIP["Enviar"]
    GATE -->|falha| ROLL["Plano de rollback"]

    style M fill:#1a1a2e,stroke:#0f3460,color:#fff
    style GATE fill:#1a1a2e,stroke:#e94560,color:#fff
    style SHIP fill:#1a1a2e,stroke:#51cf66,color:#fff
    style ROLL fill:#1a1a2e,stroke:#c0392b,color:#fff
```

### Plano de Rollback

Antes do início da execução, anote o que acontece em caso de falha de cada estágio. Três categorias.

- **Barato para reexecutar** (horas): tokenizador, avaliação, quantização, servidor de inferência. Basta reexecutar.
- **Médio** (dias): SFT, DPO, CAI. Mantenha o modelo base; reexecute apenas os estágios de alinhamento.
- **Caro** (semanas e milhões de dólares): pré-treinamento. O plano de rollback aqui não é "reexecutar". É "usar o último checkpoint bom e reexecutar os estágios posteriores mais baratos com dados revisados".

Como as dependências de estágio são tipadas e têm hash, o orquestrador pode calcular o conjunto de rollback automaticamente: invalidar o estágio que falhou mais cada descendente. Uma falha no estágio 06 (SFT) invalida 06, 07, 08, 09, 10, 11, 12. Uma falha no estágio 11 (quantização) invalida apenas 11 e 12. Definir isso antecipadamente evita improvisar enquanto a equipe está exausta às 4h da manhã.

### Receitas de Produção Observadas em 2026

A maioria das equipes de fronteira convergiu para o mesmo esqueleto.

- Tokenizador: BPE de 128k com fallback de byte. Treinado em uma fatia multilíngue pequena e balanceada.
- Pré-treinamento: 10-20T tokens, majoritariamente web mais código mais sintético. Otimizador Muon ou AdamW. FSDP2 ou DeepSpeed ZeRO-3. Gradient checkpointing. Pesos BF16, mestre FP32.
- SFT: 500k-2M pares de instrução, mistura humana e sintética, com deduplicação estrita contra o conjunto de avaliação.
- Alinhamento: DPO ou CAI + GRPO. RLHF apenas onde o sinal de preferência é multidimensional demais para DPO.
- Avaliação: MMLU-Pro, MATH, HumanEval+, GPQA, SWE-Bench Verified, LiveBench, além de um conjunto privado retido que o público nunca vê.
- Quantização: GPTQ ou AWQ de 4 bits para servir, 8 bits para avaliações de segurança onde deltas de acurácia importam.
- Serving: vLLM, TensorRT-LLM ou interno. Continuous batching. Speculative decoding. Despejo de KV cache.

Os números mudam a cada seis meses. O esqueleto não.

```figure
beam-search
```

## Construa na prática

O código da lição é um orquestrador e um verificador de manifesto, não doze scripts de treinamento. Cada estágio é simulado com um placeholder que produz um artefato de saída com o formato e o hash corretos. Executar o orquestrador ponta a ponta prova que o encanamento do pipeline funciona antes que você queime dinheiro de GPU nos estágios reais.

Veja `code/main.py` para a implementação completa. As peças principais:

- Dataclass `Manifest`: versão do pipeline, seed, commit git, estágios, gates.
- Dataclass `Stage`: nome, tipo, entradas (hashes), saída (hash), tempo de execução, custo.
- `Orchestrator.run()`: resolve o DAG, despacha estágios, verifica hashes, atualiza o manifesto.
- `EvalGate.check()`: lê limiares, compara contra o último relatório de avaliação, retorna aprovação/reprovação.
- `ArtifactStore` (stub em memória): put/get por hash, simula o S3.
- `CostTracker`: por estágio e cumulativo, interrompe quando o teto é excedido.

O pipeline em `main.py` executa doze estágios placeholder, produz um manifesto e exercita um gate de avaliação com falha para mostrar como é uma execução retida. Troque cada placeholder pelo script de treinamento real da lição correspondente e você terá o esqueleto que um pipeline de fronteira real usa.

## Use na prática

O fluxo de trabalho canônico tem três comandos.

```bash
python code/main.py plan    # valida manifesto, calcula estimativa de custo, imprime DAG
python code/main.py run     # executa estágios, escrevendo em manifest.out.yaml
python code/main.py gate    # lê manifest.out.yaml, aplica gates de avaliação, envia ou retém
```

A versão em Rust executa o mesmo passo `plan`:

```bash
rustc --edition 2021 -O code/main.rs -o /tmp/lesson && /tmp/lesson plan
```

Execute `plan` primeiro todas as vezes. A maioria dos bugs de pipeline aparece na hora do planejamento -- limiares de gate ausentes, hashes obsoletos, estouros de orçamento. Executar `plan` é grátis. Executar `run` é caro. Economize dinheiro capturando bugs do lado barato.

A saída de `gate` é `SHIP` ou `HOLD: <reason>`. Uma execução retida não é uma falha; é um ponto de decisão. Um revisor nomeado ou sobrescreve (e a sobrescrita é registrada), ou aprova o rollback.

## Entregue

Esta lição produz `outputs/skill-llm-pipeline-reviewer.md`. Forneça a ela uma proposta de manifesto de pipeline e ela verifica todos os contratos: tipagem de estágios, cadeia de hashes, gates, plano de rollback, estimativa de custo. Ela se recusa a aprovar um manifesto com um gate de avaliação ausente, um orçamento KL ilimitado ou uma execução que misture dados de avaliação e treinamento.

## Exercícios

1. Estenda o orquestrador para suportar execução paralela dos estágios 07 e 08. Use o módulo `concurrent.futures` da stdlib. Confirme que o manifesto final registra as saídas de ambos os estágios e que o hash de entrada do estágio 09 é uma combinação determinística de ambos.

2. Adicione um gate de "verificação de contaminação". Dados o hash do dataset de avaliação e os shards do dataset de treinamento, calcule a sobreposição (correspondência exata de string ou correspondência de 13-gramas). O gate falha se a sobreposição exceder 0,1%. Forneça a ele um conjunto de treinamento contaminado e confirme que o gate retém a execução.

3. Implemente um estimador de custo a partir dos primeiros princípios. Para o estágio 04 (pré-treinamento), estime os FLOPs como 6 x parâmetros x tokens, assuma 40% de MFU (model FLOPs utilization) em H100 a 989 TFLOPs BF16, a US$ 2,50/hora de GPU. Reporte a estimativa para um modelo de 7B treinado em 2T de tokens. Compare com os números publicados do Llama 2.

4. Construa um rollback parcial. Simule uma falha no estágio 09 (CAI) e depois reexecute os estágios 09 a 12 mantendo 01-08 em cache. O orquestrador deve detectar os artefatos em cache pelo hash e pulá-los. Meça o tempo economizado em comparação com uma reexecução completa.

5. Adicione observabilidade. Emita spans OpenTelemetry para cada estágio, com atributos para parâmetros, tokens vistos, perda e custo. Envie os spans para um coletor local. O objetivo não são dashboards; o objetivo é que a saúde de cada estágio seja rastreável a partir de um único trace ID.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Manifesto | "O arquivo de receita" | YAML ou JSON descrevendo versão do pipeline, seed, configuração por estágio e limiares de gate — suficiente para reproduzir uma execução |
| Endereçado por conteúdo (Content-addressed) | "Por hash, não por nome" | Artefatos armazenados pelo SHA-256 de seu conteúdo, para que você nunca confunda a versão A com a versão B |
| Gate de avaliação | "O critério de envio" | Limiares numéricos em métricas de benchmark e pontuações de segurança que devem passar antes que um artefato seja marcado como enviável |
| Orçamento KL | "O quanto o alinhamento desviou" | Um teto no $\mathrm{KL}(\text{policy} \Vert \text{reference})$ cumulativo ao longo dos estágios de alinhamento, aplicado como um gate |
| MFU | "Quanto da GPU você usou" | Model FLOPs Utilization — FLOPs alcançados divididos pelo pico teórico. 40% é típico na escala de 70B, 55% em 7B |
| Plano de rollback | "O que fazemos quando quebra" | Conjunto pré-escrito de ações por estágio em caso de falha: reexecutar, recuar, retreinar com entradas revisadas |
| Orquestrador | "O maestro" | O processo que lê o manifesto, despacha estágios, verifica hashes e interrompe em qualquer violação de contrato |
| Armazenamento de artefatos (Artifact store) | "S3 versionado para pesos" | Armazenamento de objetos imutável endereçado por conteúdo — fonte única da verdade para checkpoints, datasets, relatórios de avaliação |
| Reproduzível | "Mesmas métricas no replay" | Pesos bit a bit diferentes, mas métricas finais equivalentes — o alvo realista para treinamento distribuído de LLMs |
| Gate de custo | "Você não pode exceder X" | Estimativa de custo pré-execução mais rastreador em execução — o pipeline se recusa a iniciar se a estimativa exceder o orçamento |

## Leitura complementar

- [Dubey et al., 2024 -- "The Llama 3 Herd of Models"](https://arxiv.org/abs/2407.21783) -- a descrição pública mais detalhada de um pipeline de fronteira incluindo dados, treinamento, alinhamento, avaliação
- [DeepSeek-AI, 2024 -- "DeepSeek-V3 Technical Report"](https://arxiv.org/abs/2412.19437) -- pipeline focado em eficiência a cerca de 1/10 do custo do treinamento da classe Llama 3
- [Kaplan et al., 2020 -- "Scaling Laws for Neural Language Models"](https://arxiv.org/abs/2001.08361) -- a relação original de escalonamento entre computação, dados e parâmetros
- [Hoffmann et al., 2022 -- "Training Compute-Optimal Large Language Models (Chinchilla)"](https://arxiv.org/abs/2203.15556) -- a correção ao Kaplan que recalibrou os orçamentos modernos de dados
- [PyTorch FSDP2 documentation](https://pytorch.org/docs/stable/fsdp.html) -- a primitiva de treinamento distribuído que substitui o FSDP1 no PyTorch 2.4+
- [Weights & Biases LLM Reports](https://wandb.ai/site/solutions/llms/) -- manifestos reais e saídas de rastreador de experimentos para execuções de LLMs de código aberto, úteis como modelos de referência
