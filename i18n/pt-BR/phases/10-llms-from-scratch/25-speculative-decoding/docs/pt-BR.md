# Decodificação Especulativa e EAGLE

> Um LLM de fronteira gerando um token requer um forward pass completo sobre bilhões de parâmetros. Esse forward pass é massivamente superprovisionado: na maioria das vezes um modelo muito menor consegue adivinhar corretamente os próximos 3-5 tokens, e o modelo grande só precisa *verificar* o palpite. Quando o palpite está certo você ganhou 5 tokens pelo preço de um. A decodificação especulativa (Leviathan et al. 2023) tornou isso exato, e o EAGLE-3 (2025) elevou as taxas de aceitação para ~4,5 tokens por verificação — uma aceleração de 4-5x mantendo a mesma distribuição de saída.

**Tipo:** Build
**Linguagens:** Python (com numpy)
**Pré-requisitos:** Fase 10 Lição 12 (Otimização de Inferência), Fase 10 Lição 04 (Pré-treinamento de Mini-GPT)
**Tempo:** ~75 minutos

## O problema

A vazão de decodificação para um modelo da classe 70B em H100 é tipicamente de 40-80 tokens/segundo. Cada token exige um forward pass completo lendo todos os pesos do modelo da HBM. Você não pode tornar o modelo menor sem mudar sua saída. Você não pode aumentar o tamanho do batch além da memória. Você está preso — a menos que consiga fazer o modelo produzir mais de um token por forward pass.

A geração autorregressiva parece inerentemente serial: `x_{t+1} = sample(p(· | x_{1:t}))`. Mas há uma oportunidade de concorrência. Se você tivesse um preditor barato que dissesse "os próximos 4 tokens provavelmente são [a, b, c, d]", você poderia verificar todas as 5 posições em um **único forward pass do modelo grande** e aceitar o maior prefixo correspondente.

Leviathan, Kalai, Matias (2023, "Fast Inference from Transformers via Speculative Decoding") tornaram isso exato por meio de uma regra inteligente de aceitação/rejeição que preserva a distribuição de amostragem do modelo-alvo. A mesma distribuição de saída, 2-4× mais rápido.

## O conceito

### A Configuração de Dois Modelos

- **Modelo-alvo (Target)** `M_p`: o modelo grande, lento e de alta qualidade do qual você realmente quer amostras. Distribuição: `p(x)`.
- **Modelo rascunho (Draft)** `M_q`: um modelo pequeno, rápido e de qualidade inferior. Distribuição: `q(x)`. 5-30× menor.

Por passo:

1. O modelo rascunho propõe `K` tokens autorregressivamente: `x_1, x_2, ..., x_K ~ q`.
2. O modelo-alvo executa UM forward pass sobre todas as `K+1` posições em paralelo, produzindo `p(x_k)` para cada token proposto.
3. Aceite/rejeite cada token da esquerda para a direita pela regra modificada de amostragem por rejeição abaixo. Aceite o maior prefixo correspondente.
4. Se algum token for rejeitado, amostre a substituição da distribuição corrigida e pare. Caso contrário, amostre um token bônus de `p(· | x_1...x_K)`.

Se o rascunho corresponder perfeitamente ao alvo, você obtém K+1 tokens por forward do alvo. Se o rascunho errar na posição 1, você obtém apenas 1 token.

### A Regra de Exatidão

A decodificação especulativa é **comprovadamente equivalente em distribuição a amostrar de p**. A regra de rejeição:

```
For each drafted token x_t:
    r ~ Uniform(0, 1)
    if r < p(x_t) / q(x_t):
        accept x_t
    else:
        sample replacement from residual: (p - q)+ / ||(p - q)+||_1
        stop
```

onde `(p - q)+` denota a parte positiva da diferença ponto a ponto. Quando o rascunho e o alvo concordam (`p ≈ q`), a aceitação é quase 1. Quando discordam, a distribuição residual é construída de forma que a amostra geral ainda seja exatamente `p`.

**Caso guloso (Greedy).** Para amostragem com temperature=0, basta verificar `argmax(p) == x_t`. Se sim, aceite; se não, emita `argmax(p)` e pare.

### Aceleração Esperada

Se a taxa de aceitação no nível de token do modelo rascunho for `α`, os tokens esperados produzidos por passada forward do alvo são:

```math
\mathbb{E}[\text{tokens}] = \frac{1 - \alpha^{K+1}}{1 - \alpha} \qquad K = \text{draft length}, \ \alpha \in [0, 1]
```

Em `α = 0.8, K = 4`: `(1 - 0.8^5)/(1 - 0.8) = 3.36` tokens por forward. Um único forward do alvo custa aproximadamente `cost_q * K + cost_p` (K passos do rascunho mais uma verificação do alvo). Se `cost_p >> cost_q * K`, a razão de aceleração é `3.36× / 1 = 3.36×` na vazão.

O único parâmetro real é `α`, que depende inteiramente do alinhamento rascunho-alvo. Um bom rascunho é tudo.

### Treinando o Rascunho: Destilação

Um modelo pequeno aleatório faz um rascunho ruim. A receita padrão é destilar a partir do alvo:

1. Escolha uma arquitetura pequena (~1B para um alvo de 70B, ~500M para um alvo de 7B).
2. Execute o modelo-alvo em um grande corpus de texto; armazene suas distribuições de próximo token.
3. Treine o rascunho com divergência KL contra a distribuição do alvo (não contra tokens verdadeiros).

O resultado: `α` tipicamente 0,6-0,8 em programação, 0,7-0,85 em chat de linguagem natural. Acelerações de 2-3× em produção.

### EAGLE: Rascunho em Árvore + Reuso de Características

Li, Wei, Zhang, Zhang (2024, "EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty") observaram duas ineficiências na decodificação especulativa padrão:

1. O rascunho faz K passos seriais, cada um com a pilha completa. Mas o rascunho poderia reutilizar as características (estados ocultos) do alvo da verificação mais recente — o alvo já calculou representações ricas que o rascunho está rederivando do zero.
2. O rascunho gera uma cadeia linear. Se o rascunho pudesse gerar uma *árvore* de candidatos (cada nó múltiplos palpites), o único forward pass do alvo poderia verificar múltiplos caminhos candidatos em paralelo via uma máscara de atenção em árvore, e escolher o maior ramo aceito.

Mudanças do EAGLE-1:
- Entrada do rascunho = estado oculto final do alvo na posição t, não tokens brutos.
- Arquitetura do rascunho = 1 camada decodificadora transformer (não um modelo pequeno separado).
- Saída = árvore de K = 4-8 candidatos por profundidade, profundidade 4-6.

EAGLE-2 (2024) adiciona topologia dinâmica de árvore: a árvore cresce mais larga onde o rascunho está incerto e permanece estreita onde está confiante. Aumenta `α_effective` sem aumentar o custo de verificação.

EAGLE-3 (Li et al. 2025, "EAGLE-3: Scaling up Inference Acceleration of Large Language Models via Training-Time Test") remove a dependência fixa de características da camada superior e treina o rascunho com uma nova perda de "simulação em tempo de teste" — o rascunho é treinado em saídas que correspondem à distribuição do alvo em tempo de teste em vez da distribuição de treinamento com *teacher forcing*. A taxa de aceitação sobe de 0,75 (EAGLE-2) para 0,82 (EAGLE-3), e a média de tokens/verificação de 3,0 para 4,5. Esses números vêm de uma configuração de referência. A aceitação depende do par de modelos, da árvore de rascunho e do tráfego: a Fase 10 · 15 cita 0,88 a 0,92 por token do caminho aceito em benchmarks de chat, e a Fase 17 · 05 planeja com 0,6 a 0,8 em chat geral de produção.

### Verificação com Atenção em Árvore

Quando o rascunho gera uma árvore, o modelo-alvo a verifica em um único forward pass usando uma **máscara de atenção em árvore** — uma máscara causal que codifica a topologia da árvore em vez de uma linha pura. Cada token atende apenas aos seus ancestrais na árvore. A passada de verificação ainda é um forward, uma multiplicação de matrizes; a máscara topológica custa apenas algumas entradas KV extras.

```
        root
       /    \
      a      b
     / \    / \
    c  d   e   f
```

Se `a, b` são candidatos concorrentes de primeiro token e `c, d, e, f` são candidatos de segundo token, todas as seis posições são verificadas em um único forward pass. A saída é o maior prefixo ao longo de qualquer caminho aceito.

### Quando Vence, Quando Não Vence

**Vence:**
- Chat / autocompletar com texto previsível (código, inglês comum, saída estruturada). `α` é alto.
- Cenários com computação de GPU não utilizada durante a decodificação (fase limitada por memória). O rascunho em árvore usa os FLOPs disponíveis.

**Perde / sem ganho:**
- Saídas altamente estocásticas (escrita criativa em temperatura alta). `α` cai em direção a `1/|vocab|`.
- Serving em lote com concorrência muito alta — o batching já preenche os FLOPs, pouco espaço para verificação em árvore.
- Modelos-alvo muito pequenos onde o rascunho não é muito menor.

Equipes de produção tipicamente relatam aceleração de 2-3× no tempo real em chat, 3-5× em geração de código e quase zero em escrita criativa.

```figure
speculative-decoding
```

## Construa na prática

`code/main.py`:

- Uma função de referência `speculative_decode(target, draft, prompt, K, temperature)` que implementa a regra exata de rejeição e verifica que ela preserva a distribuição do alvo (KL empírico < 0.01 vs amostragem simples do alvo).
- Um rascunhador em árvore estilo EAGLE que constrói uma árvore de profundidade K com ramificação top-p.
- Um construtor de máscara de atenção em árvore que produz o padrão causal correto para um verificador.
- Um harness de taxa de aceitação que executa ambos em um LM minúsculo (destila um GPT-2-small a partir de um alvo GPT-2-medium).

```python
def speculative_step(p_target, q_draft, K, temperature=1.0):
    """Uma rodada de decodificação especulativa. Retorna lista de tokens aceitos."""
    # 1. Rascunha K tokens
    draft_tokens = []
    q_dists = []
    state = draft_state_init()
    for _ in range(K):
        probs = softmax(q_draft(state) / temperature)
        t = np.random.choice(len(probs), p=probs)
        draft_tokens.append(t)
        q_dists.append(probs)
        state = draft_step(state, t)

    # 2. Alvo calcula p em cada posição rascunhada + 1 extra
    p_probs_all = target_forward_batched(p_target, draft_tokens, temperature)

    # 3. Aceita/rejeita da esquerda para a direita
    accepted = []
    for k, tok in enumerate(draft_tokens):
        r = np.random.uniform()
        if r < p_probs_all[k][tok] / q_dists[k][tok]:
            accepted.append(tok)
        else:
            residual = np.maximum(p_probs_all[k] - q_dists[k], 0)
            residual /= residual.sum()
            accepted.append(np.random.choice(len(residual), p=residual))
            return accepted
    # 4. Todos os K aceitos -> amostra token bônus do alvo
    accepted.append(np.random.choice(len(p_probs_all[-1]), p=p_probs_all[-1]))
    return accepted
```

## Use na prática

- **vLLM** e **SGLang** oferecem decodificação especulativa de primeira classe. No vLLM, passe para `--speculative-config` um objeto JSON com `method`, `model` e `num_speculative_tokens`; EAGLE-3 é `"method": "eagle3"`.
- **NVIDIA TensorRT-LLM** suporta árvores Medusa e EAGLE nativamente.
- **Modelos de rascunho de referência**: `Qwen/Qwen3-0.6B` (rascunho para Qwen3-32B), `meta-llama/Llama-3.2-1B-Instruct` (rascunho para Llama 3.x 70B).
- **Medusa heads** (Cai et al. 2024, "Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads"): em vez de um modelo rascunho, adicione K heads de predição paralelos ao próprio alvo. Mais simples de implantar, aceitação ligeiramente menor que EAGLE.

## Entregue

Esta lição produz `outputs/skill-speculative-tuning.md` — uma skill que faz o perfil da carga de trabalho de um modelo-alvo e escolhe: modelo rascunho, K (comprimento do rascunho), largura da árvore, temperatura e quando recuar para decodificação simples.

## Exercícios

1. Implemente a regra exata de rejeição e verifique-a empiricamente. Execute 10 mil amostras via `speculative_decode` e via amostragem simples do alvo; calcule a distância TV entre as duas distribuições de saída. Deve ser < 0.01.

2. Calcule a fórmula de aceleração. Dados `α` e `K` fixos, trace os tokens esperados por forward do alvo. Encontre o $K$ ótimo para $\alpha \in \lbrace 0.5, 0.7, 0.9 \rbrace$.

3. Treine um rascunho minúsculo. Pegue um alvo GPT-2 de 124M e destile um rascunho GPT-2 de 30M em 100M de tokens com perda KL. Meça `α` em texto retido. Esperado: 0.6-0.7.

4. Implemente o rascunho em árvore estilo EAGLE. Em vez de uma cadeia, faça o rascunho gerar os top-3 ramos em cada profundidade. Construa a máscara de atenção em árvore. Verifique se o alvo aceita o maior ramo correto.

5. Meça modos de falha. Execute a decodificação especulativa em temperature=1.5 (alta estocasticidade). Mostre que `α` colapsa e o algoritmo fica mais lento que a decodificação simples devido à sobrecarga do rascunho.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo-alvo (Target) | "O modelo grande" | O modelo lento e de alta qualidade do qual você quer amostras (distribuição p) |
| Modelo rascunho (Draft) | "O especulador" | O preditor pequeno e rápido (distribuição q); 5-30x menor |
| K / comprimento do rascunho | "Look-ahead" | Número de tokens especulados por passada de verificação |
| α / taxa de aceitação | "Taxa de acerto" | Probabilidade por token de que a proposta do rascunho seja aceita |
| Regra exata de rejeição | "O teste de aceitação" | Comparação r < p/q que preserva a distribuição do alvo |
| Distribuição residual | "p-q corrigido" | (p - q)+ / ||(p - q)+||_1, a distribuição para amostrar na rejeição |
| Rascunho em árvore | "Especulação ramificada" | O rascunho gera uma árvore de candidatos, verificada em uma passada com máscara de atenção estruturada em árvore |
| Máscara de atenção em árvore | "Máscara topológica" | Máscara causal que codifica a topologia da árvore para que cada nó atenda apenas aos seus ancestrais |
| Medusa heads | "Heads paralelos" | K heads de predição extras no próprio alvo; sem modelo rascunho separado |
| Reuso de características EAGLE | "Rascunho de estado oculto" | A entrada do rascunho é o último estado oculto do alvo, não tokens brutos, encolhendo o rascunho |
| Perda de simulação em tempo de teste | "Treinamento do EAGLE-3" | Treina o rascunho em saídas que correspondem à distribuição em tempo de teste do alvo, não teacher forcing |

## Leitura complementar

- [Leviathan, Kalai, Matias, 2023 — "Fast Inference from Transformers via Speculative Decoding"](https://arxiv.org/abs/2211.17192) — a regra exata de rejeição e a análise teórica de aceleração
- [Chen, Borgeaud, Irving et al., 2023 — "Accelerating Large Language Model Decoding with Speculative Sampling"](https://arxiv.org/abs/2302.01318) — artigo simultâneo de amostragem especulativa na DeepMind
- [Cai, Li, Geng, Wang, Wang, Zhu, Dao, 2024 — "Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads"](https://arxiv.org/abs/2401.10774) — alternativa de heads paralelos a um modelo rascunho
- [Li, Wei, Zhang, Zhang, 2024 — "EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty"](https://arxiv.org/abs/2401.15077) — reuso de características e rascunho em árvore
- [Li et al., 2024 — "EAGLE-2: Faster Inference of Language Models with Dynamic Draft Trees"](https://arxiv.org/abs/2406.16858) — topologia dinâmica de árvore
- [Li et al., 2025 — "EAGLE-3: Scaling up Inference Acceleration of Large Language Models via Training-Time Test"](https://arxiv.org/abs/2503.01840) — correspondência entre tempo de treino e tempo de teste
- [Fu, Haotian, Peng et al., 2024 — "Break the Sequential Dependency of LLM Inference Using Lookahead Decoding"](https://arxiv.org/abs/2402.02057) — decodificação Jacobi/lookahead, uma alternativa sem especulador
