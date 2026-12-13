# Mixture of Experts (MoE)

> Um transformer denso de 70B ativa todos os parâmetros para cada token. Um MoE de 671B ativa apenas 37B por token e o supera em todos os benchmarks. Esparsidade é a ideia de escala mais importante da década.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 05 (Transformer Completo), Fase 7 · 07 (GPT)
**Tempo:** ~45 minutos

## O problema

Os FLOPs de um transformer denso na inferência são iguais à sua contagem de parâmetros (vezes 2 para o forward pass). Escale um modelo denso e cada token paga a conta inteira. Em 2024, a fronteira estava batendo em uma parede de computação: para ficar significativamente mais inteligente, você precisava de exponencialmente mais FLOPs por token.

Mixture of Experts quebra esse vínculo. Substitua cada FFN por $E$ especialistas independentes + um roteador que escolhe $k$ especialistas por token. Parâmetros totais = $E \times \text{tamanho da FFN}$. Parâmetros ativos por token = $k \times \text{tamanho da FFN}$. Configuração típica de 2026: $E=256$, $k=8$. Armazenamento escala com $E$, computação escala com $k$.

A fronteira de 2026 é quase inteiramente MoE: DeepSeek-V3 (671B totais / 37B ativos), Mixtral 8×22B, Qwen2.5-MoE, Llama 4, Kimi K2, gpt-oss. No ranking independente da Artificial Analysis, os 10 melhores modelos open-source são todos MoE.

## O conceito

![Camada MoE: roteador seleciona k de E especialistas por token](../assets/moe.svg)

### A troca da FFN

Bloco de transformer denso:

```
h = x + attn(norm(x))
h = h + FFN(norm(h))
```

Bloco MoE:

```
h = x + attn(norm(x))
scores = router(norm(h))              # (N_tokens, E)
top_k = argmax_k(scores)              # escolhe k de E por token
h = h + sum_{e in top_k}(
        gate(scores[e]) * Expert_e(norm(h))
    )
```

Cada especialista é uma FFN independente (tipicamente SwiGLU). O roteador é uma única camada linear. Cada token escolhe seus próprios `k` especialistas e recebe uma mistura ponderada de suas saídas.

### O problema do balanceamento de carga

Se o roteador mandar 90% dos tokens pelo especialista 3, os outros especialistas ficam subtreinados. Três correções foram tentadas:

1. **Perda auxiliar de balanceamento de carga** (Switch Transformer, Mixtral). Adiciona uma penalidade proporcional à variância no uso dos especialistas. Funciona, mas adiciona um hiperparâmetro e um segundo sinal de gradiente.
2. **Capacidade do especialista + descarte de tokens** (Switch inicial). Cada especialista processa no máximo $C \times N/E$ tokens; tokens excedentes pulam a camada. Prejudica a qualidade.
3. **Balanceamento sem perda auxiliar** (DeepSeek-V3). Adiciona um viés aprendido por especialista que desloca a seleção top-k do roteador. O viés é atualizado fora da função de perda do treinamento. Nenhuma penalidade no objetivo principal. A grande virada de 2024.

A abordagem do DeepSeek-V3: após cada passo de treinamento, para cada especialista, verifique se seu uso está acima ou abaixo do alvo. Ajuste o viés por `±γ`. A seleção usa `scores + bias`. As probabilidades dos especialistas usadas para o gating são os `scores` brutos inalterados. Desacopla o roteamento da expressão.

### Especialistas compartilhados

DeepSeek-V2/V3 também dividem os especialistas em *compartilhados* (shared) e *roteados* (routed). Todo token passa por todos os especialistas compartilhados. Especialistas roteados são escolhidos via top-k. Especialistas compartilhados capturam conhecimento comum; especialistas roteados se especializam. O V3 executa 1 especialista compartilhado mais top-8 de 256 roteados.

### Especialistas de grão fino (fine-grained)

MoE clássico (GShard, Switch): cada especialista é tão largo quanto uma FFN completa. `E` é pequeno (8–64), `k` é pequeno (1–2).

MoE moderno de grão fino (DeepSeek-V3, Qwen-MoE): cada especialista é mais estreito (1/8 do tamanho da FFN). $E$ é grande (256+), $k$ é maior (8+). Mesmos parâmetros totais, mas as combinações escalam muito mais rápido. $\binom{256}{8} \approx 400$ trilhões de "especialistas" possíveis por token. A qualidade sobe, a latência fica estável.

### O perfil de custo

Por token, por camada:

| Configuração | Parâmetros ativos / token | Parâmetros totais |
|--------------|---------------------------|-------------------|
| Mixtral 8×22B | ~39B | 141B |
| Llama 3 70B (denso) | 70B | 70B |
| DeepSeek-V3 | 37B | 671B |
| Kimi K2 (MoE) | ~32B | 1T |

O DeepSeek-V3 supera o Llama 3 70B (denso) em quase todos os benchmarks fazendo **menos FLOPs ativos por token**. Mais parâmetros = mais conhecimento. Mais FLOPs ativos = mais computação por token. O MoE os desacopla.

### O porém: memória

Todos os especialistas vivem na GPU independentemente de quais disparam. Um modelo de 671B precisa de ~1,3 TB de VRAM para pesos em fp16. A implantação de MoE de fronteira exige paralelismo de especialistas (expert parallelism) — fragmentar especialistas entre GPUs, rotear tokens pela rede. A latência é dominada pela comunicação all-to-all, não pela multiplicação de matrizes.

```figure
expert-routing
```

## Construa na prática

Veja `code/main.py`. Uma camada MoE compacta em stdlib pura com:

- `n_experts=8` especialistas estilo SwiGLU (uma linear cada, para ilustração)
- roteamento top-k=2
- pesos de gating normalizados por softmax
- balanceamento sem perda auxiliar via viés por especialista

`code/main.rs` é um porte em Rust com as mesmas funções e demonstrações. Usa apenas a biblioteca padrão. Os números aleatórios diferem dos do Python, mas as conclusões impressas são as mesmas.

```bash
python3 code/main.py
rustc --edition 2021 -O code/main.rs -o /tmp/lesson && /tmp/lesson
```

### Passo 1: o roteador

```python
def route(hidden, W_router, top_k, bias):
    scores = [sum(h * w for h, w in zip(hidden, W_router[e])) for e in range(len(W_router))]
    biased = [s + b for s, b in zip(scores, bias)]
    top_idx = sorted(range(len(biased)), key=lambda i: -biased[i])[:top_k]
    # softmax sobre os scores ORIGINAIS dos especialistas escolhidos
    chosen = [scores[i] for i in top_idx]
    m = max(chosen)
    exps = [math.exp(c - m) for c in chosen]
    s = sum(exps)
    gates = [e / s for e in exps]
    return top_idx, gates
```

O viés afeta a seleção, não o peso do gate. Esse é o truque do DeepSeek-V3 — o viés corrige o desbalanceamento de carga sem direcionar as predições do modelo.

### Passo 2: passar 100 tokens pelo roteador

Acompanhe quais especialistas disparam com que frequência. Sem o viés, o uso fica enviesado. Com um laço de atualização de viés (`-γ` para especialistas superutilizados, `+γ` para subutilizados), o uso converge para uma distribuição uniforme em poucas iterações.

### Passo 3: comparação de contagem de parâmetros

Imprima o "equivalente denso" de uma configuração MoE. Formato DeepSeek-V3: 256 roteados + 1 compartilhado, 8 ativos, d_model=7168. A contagem total de parâmetros é impressionante. A contagem ativa é um sétimo de um Llama 3 70B denso.

## Use na prática

Carregamento no HuggingFace:

```python
from transformers import AutoModelForCausalLM, AutoTokenizer
model = AutoModelForCausalLM.from_pretrained("mistralai/Mixtral-8x22B-v0.1")
```

Inferência em produção em 2026: o vLLM suporta roteamento MoE nativamente. O SGLang tem o caminho de paralelismo de especialistas mais rápido. Ambos lidam automaticamente com seleção top-k e paralelismo de especialistas.

**Quando escolher MoE:**
- Você quer qualidade de fronteira com menor custo de inferência por token.
- Você tem a infraestrutura de VRAM / paralelismo de especialistas.
- Sua carga de trabalho é pesada em tokens (chat, código), não pesada em contexto (documentos longos).

**Quando NÃO escolher MoE:**
- Implantação em borda (edge) — você paga o armazenamento completo por qualquer FLOP ativo.
- Atendimento a usuário único crítico em latência — o roteamento de especialistas adiciona sobrecarga.
- Modelos pequenos (<7B) — a vantagem de qualidade do MoE só aparece acima de um limiar de computação (~6B de parâmetros ativos).

## Entregue

Veja `outputs/skill-moe-configurator.md`. A skill escolhe E, k e layout de especialistas compartilhados para um novo MoE dado o orçamento de parâmetros, tokens de treinamento e alvo de implantação.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Observe como a atualização de viés sem perda auxiliar nivela o uso dos especialistas ao longo de 50 iterações.
2. **Médio.** Substitua o roteador aprendido por um roteador baseado em hash (determinístico, sem aprendizado). Compare qualidade e balanceamento. Por que o roteador aprendido é melhor?
3. **Difícil.** Implemente roteamento estilo GRPO "rollout-matched routing" (truque do DeepSeek-V3.2): registre quais especialistas disparam durante a inferência, force o mesmo roteamento durante o cálculo do gradiente. Meça o efeito em uma configuração simples de policy-gradient.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Especialista (Expert) | "Uma FFN entre muitas" | Uma rede feed-forward independente; parâmetros dedicados a uma fatia esparsa da computação da FFN. |
| Roteador (Router) | "O portão" | Uma pequena camada linear que pontua cada token contra cada especialista; seleção top-k. |
| Roteamento top-k | "k especialistas ativos por token" | A computação da FFN de cada token passa exatamente por k especialistas, ponderados pelo gate. |
| Perda auxiliar | "Penalidade de balanceamento" | Termo extra na função de perda que penaliza o uso enviesado de especialistas. |
| Sem perda auxiliar (Auxiliary-loss-free) | "O truque do DeepSeek-V3" | Balanceamento via viés por especialista apenas na seleção do roteador; sem gradiente extra. |
| Especialista compartilhado | "Sempre ligado" | Especialista extra pelo qual todo token passa; captura conhecimento comum. |
| Paralelismo de especialistas | "Fragmentar por especialista" | Distribuir diferentes especialistas em GPUs diferentes; rotear tokens pela rede. |
| Esparsidade | "Parâmetros ativos < parâmetros totais" | A razão $k \times \text{tamanho do especialista} / (E \times \text{tamanho do especialista})$; 37/671 ≈ 5,5% para o DeepSeek-V3. |

## Leitura complementar

- [Shazeer et al. (2017). Outrageously Large Neural Networks: The Sparsely-Gated Mixture-of-Experts Layer](https://arxiv.org/abs/1701.06538) — a ideia.
- [Fedus, Zoph, Shazeer (2022). Switch Transformer: Scaling to Trillion Parameter Models with Simple and Efficient Sparsity](https://arxiv.org/abs/2101.03961) — Switch, o MoE clássico.
- [Jiang et al. (2024). Mixtral of Experts](https://arxiv.org/abs/2401.04088) — Mixtral 8×7B.
- [DeepSeek-AI (2024). DeepSeek-V3 Technical Report](https://arxiv.org/abs/2412.19437) — MLA + MoE sem perda auxiliar + MTP.
- [Wang et al. (2024). Auxiliary-Loss-Free Load Balancing Strategy for Mixture-of-Experts](https://arxiv.org/abs/2408.15664) — o artigo do balanceamento baseado em viés.
- [Dai et al. (2024). DeepSeekMoE: Towards Ultimate Expert Specialization in Mixture-of-Experts Language Models](https://arxiv.org/abs/2401.06066) — a divisão de grão fino + especialista compartilhado que o roteador desta lição usa.
- [Kim et al. (2022). DeepSpeed-MoE: Advancing Mixture-of-Experts Inference and Training](https://arxiv.org/abs/2201.05596) — artigo original de especialista compartilhado.
