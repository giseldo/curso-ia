# Decodificação Especulativa e EAGLE-3

> Fase 7 · Lição 16 provou a matemática: a regra de rejeição de Leviathan preserva exatamente a distribuição do verificador. Esta lição é a visão da stack de treinamento da decodificação especulativa em produção em 2026. O EAGLE-3 transformou o modelo rascunho (draft) de uma aproximação barata em uma rede minúscula construída sob medida e treinada nos próprios estados ocultos do verificador, e depois adicionou um loop de teste em tempo de treinamento que alinha suas distribuições de treino e inferência. Resultado: aceleração ponta a ponta de 3× a 6,5×, taxas de aceitação por token acima de 0,9 em chat, sem compromisso distribucional. Toda stack de inferência em produção em 2026 já vem com ele por padrão.

**Tipo:** Build
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Fase 7 · 16 (matemática da decodificação especulativa), Fase 10 · 12 (otimização de inferência)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Enunciar o teorema de Leviathan em uma frase e provar que o loop especulativo produz amostras identicamente distribuídas às do verificador.
- Percorrer a progressão de dois anos desde a decodificação especulativa tradicional (Leviathan 2023) passando por EAGLE, EAGLE-2 e EAGLE-3 e nomear a limitação exata que cada passo removeu.
- Calcular a aceleração esperada a partir da taxa de aceitação `α` e da razão de custo draft-para-verificador `c`, e escolher o comprimento de rascunho ótimo `N` para cada regime.
- Implementar o loop especulativo completo do zero: gerar rascunho, verificar, amostrar por rejeição a partir do resíduo, reverter o KV cache na rejeição, emitir o token bônus na aceitação total.

## O problema

A decodificação autorregressiva em um modelo de 70B roda a talvez 35 tokens por segundo em uma H100. A GPU não chega nem perto da saturação. A largura de banda de memória é o teto: cada token carrega 70B de pesos da HBM, faz um passo de aritmética e produz um float. As unidades de computação ficam em grande parte ociosas.

A decodificação especulativa transforma isso em um problema de vazão que você consegue de fato resolver. Um modelo rascunho (draft) barato propõe `N` tokens em `N` pequenos forward passes. O verificador executa uma única vez sobre o prefixo mais todos os `N` rascunhos. Se a distribuição do verificador na posição `i` concordar com o rascunho (em um sentido estatístico que tornaremos preciso), aceitamos; se não, rejeitamos e amostramos uma correção da distribuição residual. Um único forward do modelo grande produz até `N+1` tokens aceitos em vez de um.

O teorema que importa é o de Leviathan, Kalman, Matias (ICML 2023): a distribuição de saída é idêntica à que a amostragem direta do verificador teria produzido. Não aproximadamente. Identicamente. Esta é toda a razão pela qual a decodificação especulativa é aceitável em produção — é uma otimização pura de latência sem compromisso de qualidade.

O que a Fase 7 · Lição 16 lhe deu foi a matemática. O que esta lição lhe dá é a stack de treinamento. Um bom rascunho vale 2× mais aceleração do que um rascunho barato. EAGLE, EAGLE-2 e EAGLE-3 (Li et al., 2024–2025) transformaram "draft = versão menor do mesmo modelo" em uma disciplina de engenharia precisa. Servidores de inferência em produção de 2026 usam EAGLE-3 por padrão.

## O conceito

### O invariante: amostragem por rejeição de Leviathan

Seja `p(t)` a distribuição do rascunho para o próximo token dado algum prefixo, e `q(t)` a do verificador. Amostre um token de rascunho `d ~ p`. Aceite com probabilidade `min(1, q(d) / p(d))`. Na rejeição, amostre da distribuição residual `(q - p)_+ / ||(q - p)_+||_1`. As amostras resultantes são distribuídas segundo `q`. Isso vale independentemente de quão ruim seja `p` — quanto pior for, mais frequentemente você rejeita, mas a saída permanece exata.

Empilhe `N` dessas chamadas em sequência usando um único forward pass do verificador em `prefix + d_1 + ... + d_N`. O verificador retorna `q_1, q_2, ..., q_{N+1}` simultaneamente. Percorra da esquerda para a direita. Na primeira rejeição na posição `j`, amostre de `residual(q_j, p_j)` e pare. Na aceitação total, amostre um token bônus de `q_{N+1}`.

### O que determina a aceleração

Seja `α` a taxa esperada de aceitação por token rascunhado. Seja `c = cost(draft) / cost(verifier)` a razão de custo. O número esperado de tokens aceitos por chamada do verificador é:

```math
\mathbb{E}[\text{accepted}] = \frac{1 - \alpha^{N+1}}{1 - \alpha}
```

O tempo total esperado por token aceito é `(N * c + 1) / E[accepted]`. Minimize isso em relação a `N` e você obtém o ponto ideal. Para `α = 0.8, c = 0.05`: o `N` ótimo fica em torno de 5–7, aceleração de 3,2×. Para `α = 0.95, c = 0.02`: o `N` ótimo fica em torno de 8–10, aceleração chega perto de 5×.

A maior alavanca isolada é `α`. Ir de `α = 0.6` (rascunho tradicional) para `α = 0.9` (EAGLE-3) com `N = 5` fixo leva você de 2,2 tokens aceitos esperados por chamada do verificador para 4,1. Quase 2× mais vazão do mesmo verificador.

### A progressão de dois anos

**Especulativa tradicional (Leviathan, 2023).** O modelo rascunho é um LLM menor treinado de forma independente da mesma família. Fácil de conectar, `α ≈ 0.6`, aceleração em torno de 2× no máximo.

**EAGLE-1 (Li et al., 2024).** O rascunho é um transformer minúsculo — tipicamente uma ou duas camadas — que recebe o estado oculto da última camada do verificador como entrada e prevê o próximo token diretamente. Como o rascunho vê a representação de características do verificador, sua distribuição fica muito mais próxima da do verificador. `α` sobe para 0,7–0,8.

**EAGLE-2 (Li et al., 2024).** Adiciona uma árvore dinâmica de rascunho: em vez de propor uma única sequência de `N` tokens, propõe uma pequena árvore de candidatos, pontua cada um com o verificador em um único forward pass (atenção em árvore) e percorre o caminho de maior probabilidade. O comprimento do rascunho torna-se adaptativo por passo. `α` por token do caminho aceito sobe acima de 0,85.

**EAGLE-3 (Li et al., 2025, NeurIPS).** Mais duas mudanças. Primeiro, abandona completamente a perda de predição de características — EAGLE-1/2 treinavam o rascunho para imitar os estados ocultos do verificador, o que limita o quanto mais dados ajudam. O EAGLE-3 treina diretamente na predição de tokens. Segundo, teste em tempo de treinamento (TTT - training-time test): durante o treinamento do rascunho, alimente as próprias previsões anteriores do rascunho de volta como entradas por múltiplos passos, da mesma forma que ele opera na inferência. Isso alinha as distribuições de treino e teste e interrompe o acúmulo de erros. Aceleração medida: até 6,5× em chat, melhoria de 38% de vazão com batch 64 no SGLang em H100.

### Rollback de KV cache

A verificação estende o KV cache do verificador em `N` entradas em uma passada. Se ocorrer rejeição na posição `j`, o conteúdo do cache após a posição `j-1` agora está errado. Duas implementações comuns: escrever em um buffer temporário e confirmar na aceitação (vLLM, TensorRT-LLM), ou manter um KV cache físico mais um comprimento lógico e truncar na rejeição. De qualquer forma, o custo de rollback é de bytes por camada por cabeça, o que é desprezível perto do custo do forward pass.

Para a busca em árvore do EAGLE-2, o verificador executa atenção com uma máscara não-causal que respeita a topologia da árvore. A engenharia é trabalhosa, mas a computação é uma chamada padrão de flash-attention com uma máscara customizada.

### Arquiteturas de rascunho em 2026

| Estratégia | Tipo de rascunho | `α` | Aceleração | Custo de treinamento |
|------------|------------------|-----|------------|----------------------|
| Tradicional (Vanilla) | LLM pequeno separado | 0.55-0.70 | 1.8-2.3× | Nenhum (reutiliza modelo pequeno existente) |
| Medusa | Heads de LM extras no verificador | 0.65-0.75 | 2-3× | ~1B tokens SFT |
| EAGLE-1 | Transformer de 1 camada nos estados ocultos | 0.70-0.80 | 2.5-3× | ~60B tokens |
| EAGLE-2 | EAGLE-1 + árvore dinâmica de rascunho | 0.80-0.88 | 3-4× | ~60B tokens |
| EAGLE-3 | Fusão de características multicamada + TTT | 0.88-0.92 | 3.0-6.5× | ~60-200B tokens |
| Lookahead | Sem rascunho (iteração de Jacobi) | N/A | 1.3-1.6× | Nenhum |

A coluna `α` é a taxa de aceitação por token ao longo do caminho aceito, em benchmarks de chat, com um rascunho treinado em dados de chat correspondentes. É a faixa superior. A Fase 10 · 25 cita 0,82 para o EAGLE-3 a partir de uma configuração diferente, e a Fase 17 · 05 planeja implantações em produção com 0,6 a 0,8 em chat geral. Meça `α` no seu próprio tráfego antes de escolher `N`.

Em produção em 2026: vLLM e SGLang usam EAGLE-3 por padrão quando disponível, e EAGLE-2 caso contrário. O TensorRT-LLM tem o caminho Medusa mais rápido para modelos públicos da Meta e NVIDIA. O llama.cpp oferece rascunho tradicional para implantações em CPU.

```figure
l5-spec-decode-eagle
```

## Construa na prática

Veja `code/main.py`. Este é o loop especulativo completo de Leviathan com todas as peças: rascunho de `N`, passada paralela do verificador, rejeição por posição, amostragem residual, token bônus, rollback de KV e verificação empírica de que a distribuição de saída corresponde à amostragem direta de `q`.

### Passo 1: a regra de rejeição

```python
def accept(q_prob, p_prob, u):
    if p_prob <= 0:
        return True
    return u < min(1.0, q_prob / p_prob)
```

### Passo 2: distribuição residual

```python
def residual(q, p):
    raw = [max(0.0, qi - pi) for qi, pi in zip(q, p)]
    s = sum(raw)
    if s == 0:
        return list(q)
    return [r / s for r in raw]
```

### Passo 3: um passo especulativo completo

A função `spec_step` gera um rascunho de `N` tokens a partir de `p` e, em seguida, verifica todos eles em uma única avaliação paralela de `q`. Para cada token rascunhado ela aplica a regra de rejeição e, na primeira rejeição, amostra a correção a partir do resíduo. Se tudo for aceito, emite um token bônus de `q_{N+1}`.

### Passo 4: contabilidade de rollback de KV

O simulador rastreia um `kv_length` lógico por worker. Na aceitação de `k` rascunhos, `kv_length += k`. Em uma rejeição na posição `j`, o cache já foi escrito além de `j`, mas o comprimento lógico é definido para `prefix_length + j + 1` — um após o token de correção. Leituras subsequentes truncam para o comprimento lógico.

### Passo 5: a verificação de Leviathan

Execute 50.000 passos especulativos. Conte a distribuição empírica dos tokens aceitos. Compare com 50.000 amostras diretas de `q`. A estatística qui-quadrado deve ficar bem abaixo do valor crítico. O teorema passa na prática.

### Passo 6: aceleração vs. α

Varie a qualidade do rascunho perturbando `p` para longe de `q` em diferentes amplitudes. Meça `α` e, em seguida, trace os tokens esperados por chamada do verificador como função de `α` e `N`. O código imprime uma tabela mostrando como a qualidade de rascunho da classe EAGLE-3 (`α ≈ 0.9`) desbloqueia 4–5 tokens por chamada do verificador.

## Use na prática

`vllm serve` em nível de produção com EAGLE-3:

```bash
vllm serve meta-llama/Llama-3.3-70B-Instruct \
  --speculative-config '{
    "model": "yuhuili/EAGLE3-LLaMA3.3-Instruct-70B",
    "num_speculative_tokens": 5,
    "method": "eagle3"
  }'
```

SGLang com EAGLE-3 em batch 64 na H100: aproximadamente 1,38× mais vazão do que a decodificação tradicional em batch 64, segundo o artigo do EAGLE-3.

Quando recorrer à decodificação especulativa:

- Qualquer carga de trabalho de chat interativo onde a latência p50 importa mais que a vazão de pico.
- Geração de código e saída estruturada (JSON, SQL). `α` fica acima de 0,9 porque a distribuição-alvo é altamente previsível.
- Geração de formato longo (milhares de tokens). A aceleração amortizada continua compensando.

Quando não usar:

- Modelos muito pequenos (< 3B). O rascunho não é tão mais barato que o verificador.
- Implantações minúsculas em CPU com batch 1. A sobrecarga de memória do modelo rascunho pode não valer a pena.
- Amostragem criativa com temperatura muito alta onde `α` colapsa.

## Entregue

Esta lição produz `outputs/skill-eagle3-tuner.md`. Dada uma carga de trabalho de inferência (modelo, tamanho de batch, latência alvo, perfil de tarefa), ela recomenda uma estratégia de decodificação especulativa e parâmetros de ajuste (família do rascunho, `N`, profundidade da árvore, alternância consciente de temperatura).

## Exercícios

1. Execute `code/main.py`. Confirme que a estatística qui-quadrado na verificação de distribuição de Leviathan permanece abaixo do valor crítico de 95% em 50.000 amostras.

2. Varie `N` de 1 a 10 com `α` mantido em 0,9 e `c` mantido em 0,04. Trace os tokens esperados por chamada do verificador e o tempo real por token. Encontre o `N` que minimiza o tempo de execução. Explique o formato da curva.

3. Modifique o código para simular a busca em árvore do EAGLE-2: a cada passo, o rascunho propõe uma árvore de formato `[2, 2, 2]` (oito caminhos candidatos). O verificador executa uma vez e o caminho aceito de maior probabilidade vence. Calcule `α` por folha e o total de tokens por chamada do verificador. Compare com a decodificação especulativa em cadeia linear com computação equivalente.

4. Implemente um simulador de rollback de KV em lote para duas sequências concorrentes. A sequência A tem todos os rascunhos aceitos; a sequência B rejeita na posição 2. Mostre que o `kv_length` correto é atualizado por sequência e que nenhum trabalho é desperdiçado.

5. Leia a Seção 4 (Training-Time Test) do artigo do EAGLE-3. Explique em duas frases por que o treinamento ingênuo de rascunho sem TTT sofre de viés de exposição (exposure bias), e por que alimentar o rascunho com suas próprias previsões durante o treinamento corrige isso. Conecte isso à literatura de *scheduled sampling* em seq2seq.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Regra de Leviathan | "min(1, q sobre p)" | Aceitação/rejeição de Bernoulli com probabilidade `min(1, q(d)/p(d))`, preserva exatamente a distribuição do verificador quando você amostra do resíduo na rejeição |
| Distribuição residual | "(q menos p) positivo, normalizado" | `(q - p)_+` limitado a zero e renormalizado — a distribuição correta para amostrar na rejeição |
| Taxa de aceitação α | "com que frequência o rascunho acerta" | Probabilidade esperada de sucesso de Bernoulli por token sob a regra de rejeição; governa toda a matemática de aceleração |
| EAGLE-1 | "rascunho de estado oculto" | Rascunho transformer minúsculo condicionado no estado oculto da última camada do verificador (Li et al., 2024) |
| EAGLE-2 | "árvore dinâmica de rascunho" | EAGLE-1 mais uma árvore de continuações candidatas pontuadas com atenção em árvore em uma passada do verificador |
| EAGLE-3 | "training-time test" | Remove a perda de predição de características, treina na predição direta de tokens com o rascunho recebendo suas próprias saídas durante o treinamento |
| Training-time test (TTT) | "correção de exposure bias" | Executa o rascunho autorregressivamente durante o treinamento para que as distribuições de entrada de treino e teste coincidam — o análogo direto de scheduled sampling |
| Rollback de KV | "desfazer rascunhos rejeitados" | Contabilidade que redefine o KV cache do verificador para o comprimento do prefixo aceito após uma rejeição |
| Token bônus | "o gratuito" | Quando todos os `N` rascunhos são aceitos, amostra um extra de `q_{N+1}` sem custo adicional do verificador |
| Atenção em árvore (Tree attention) | "verificar muitos candidatos de uma vez" | Atenção com uma máscara não-causal que respeita a topologia de uma árvore de rascunho; calcula `q_i` para cada nó na árvore em um forward pass |

## Leitura complementar

- [Leviathan, Kalman, Matias — Fast Inference from Transformers via Speculative Decoding (arXiv:2211.17192, ICML 2023)](https://arxiv.org/abs/2211.17192) — o paper fundamental e o teorema de equivalência
- [Chen et al. — Accelerating Large Language Model Decoding with Speculative Sampling (arXiv:2302.01318)](https://arxiv.org/abs/2302.01318) — introdução independente simultânea com uma prova limpa
- [Li et al. — EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty (arXiv:2401.15077)](https://arxiv.org/abs/2401.15077) — EAGLE-1, rascunho condicionado em estado oculto
- [Li et al. — EAGLE-2: Faster Inference of Language Models with Dynamic Draft Trees (arXiv:2406.16858)](https://arxiv.org/abs/2406.16858) — busca dinâmica em árvore
- [Li et al. — EAGLE-3: Scaling up Inference Acceleration via Training-Time Test (arXiv:2503.01840, NeurIPS 2025)](https://arxiv.org/abs/2503.01840) — o padrão de produção de 2026
- [Cai et al. — Medusa: Multiple Decoding Heads (arXiv:2401.10774)](https://arxiv.org/abs/2401.10774) — abordagem alternativa sem rascunho
- [vLLM Speculative Decoding documentation](https://docs.vllm.ai/en/latest/features/spec_decode.html) — referência canônica de produção com todas as estratégias conectadas
