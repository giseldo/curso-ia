# Modelagem de Recompensa e RLHF

> Humanos não conseguem escrever uma função de recompensa para "boa resposta de assistente", mas conseguem comparar duas respostas e escolher a melhor. Ajuste um modelo de recompensa a essas comparações e, em seguida, aplique RL ao modelo de linguagem contra ele. Christiano 2017. InstructGPT 2022. A receita que transformou o GPT-3 no ChatGPT. Em 2026 ela está sendo majoritariamente substituída pelo DPO — mas o modelo mental permanece.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 05 (Sentimento), Fase 9 · 08 (PPO)
**Tempo:** ~45 minutos

## O problema

Você treinou um modelo de linguagem no objetivo de predição do próximo token. Ele escreve inglês gramaticalmente correto. Também mente, divaga e se recusa a recusar. Você não consegue corrigir isso com mais pré-treinamento — o texto da web é o problema, não a cura.

Você quer uma *recompensa escalar* que diga "a resposta A é melhor que a resposta B para a instrução X". Escrever essa função de recompensa à mão é impossível. "Utilidade" (*helpfulness*) não é uma expressão em forma fechada sobre tokens. Mas humanos conseguem comparar duas saídas e marcar uma preferência. Isso é barato de coletar em escala.

O RLHF (Christiano et al. 2017; Ouyang et al. 2022) converte preferências em um modelo de recompensa e depois otimiza o LM via PPO contra essa recompensa. Em três passos: SFT → RM → PPO. É a receita que entregou ChatGPT, Claude, Gemini e todos os outros LLMs alinhados em 2023–2025.

Em 2026, o passo de PPO é majoritariamente substituído pelo DPO (Fase 10 · 08) porque é mais barato e quase tão bom quanto para ajuste de alinhamento. Mas a peça do *modelo de recompensa* ainda sustenta todo amostrador Best-of-N, todo pipeline de RL a partir de recompensas verificáveis e todo modelo de raciocínio que usa um modelo de recompensa de processo. Entenda RLHF e você entenderá toda a stack de alinhamento.

## O conceito

![RLHF em três estágios: SFT, treinamento do RM em preferências em pares, PPO com penalidade KL](../assets/rlhf.svg)

**Estágio 1: Fine-Tuning Supervisionado (SFT).** Comece a partir de um modelo base pré-treinado. Faça fine-tuning em demonstrações escritas por humanos do comportamento-alvo (respostas que seguem instruções, respostas úteis etc.). Resultado: um modelo $\pi_{\text{SFT}}$ que é *enviesado para um bom comportamento*, mas ainda tem um espaço de ações irrestrito.

**Estágio 2: Treinamento do Modelo de Recompensa (RM).**

- Colete pares de respostas $(y_+, y_-)$ para prompts $x$, rotulados por humanos como "$y_+$ é preferida em relação a $y_-$".
- Treine um modelo de recompensa $R_\phi(x, y)$ para atribuir pontuações mais altas a $y_+$.
- Perda: a **logística em pares de Bradley-Terry**:

  $L(\phi) = -\mathbb{E}[ \log \sigma(R_\phi(x, y_+) - R_\phi(x, y_-)) ]$

  $\sigma$ é a sigmoide. A diferença na recompensa implica um log-odds de preferência. BT tem sido o padrão desde 1952 (Bradley-Terry) e é a escolha dominante no RLHF moderno.

- $R_\phi$ geralmente é inicializado a partir do modelo SFT com uma cabeça escalar no topo. Mesmo backbone transformer; uma única camada linear gera a recompensa.

**Estágio 3: PPO contra o RM com penalidade KL.**

- Inicialize a política treinável $\pi_\theta$ a partir de $\pi_{\text{SFT}}$. Mantenha uma *referência* congelada $\pi_{\text{ref}} = \pi_{\text{SFT}}$.
- Recompensa ao final de uma resposta $y$:

  $r_{\text{total}}(x, y) = R_\phi(x, y) - \beta \cdot \mathrm{KL}(\pi_\theta(\cdot \mid x) \Vert \pi_{\text{ref}}(\cdot \mid x))$

  A penalidade KL impede que $\pi_\theta$ se afaste arbitrariamente de $\pi_{\text{SFT}}$ — é um *regularizador*, não uma região de confiança rígida. $\beta$ tipicamente em 0.01–0.05.
- Execute PPO (Lição 08) com essa recompensa. As vantagens são calculadas na trajetória em nível de token, mas o RM pontua apenas a resposta completa.

**Por que a KL?** Sem ela, o PPO encontrará felizmente estratégias de *reward hacking* — o RM só foi treinado em conclusões dentro da distribuição. Uma resposta fora da distribuição pode receber uma pontuação maior do que qualquer resposta escrita por humanos. A KL mantém $\pi_\theta$ perto da variedade (*manifold*) onde o RM foi treinado. É o botão mais importante do RLHF.

**Status em 2026:**

- **DPO** (Rafailov 2023): álgebra em forma fechada colapsa os Estágios 2+3 em uma única perda supervisionada sobre dados de preferência. Sem RM, sem PPO. Mesma qualidade em benchmarks de alinhamento por uma fração do custo computacional. Coberto na Fase 10 · 08.
- **GRPO** (DeepSeek 2024–2025): PPO com um baseline relativo ao grupo em vez de um crítico, recompensa vinda de um *verificador* (código executa / resposta matemática bate) em vez de um RM treinado por humanos. Dominante para modelos de raciocínio. Coberto na Fase 9 · 12.
- **Process reward models (PRMs):** pontuam soluções parciais (cada passo de raciocínio), usados em variantes de RLHF e GRPO para raciocínio.
- **Constitutional AI / RLAIF:** usa um LLM alinhado para gerar preferências em vez de humanos. Escala o orçamento de preferências.

```figure
reward-model
```

## Construa na prática

Esta lição usa pequenos "prompts" e "respostas" sintéticos representados como strings. O RM é um pontuador linear sobre uma representação *bag-of-tokens*. Sem LLM real — o *formato* do pipeline é o que importa, não a escala. Veja `code/main.py`.

### Passo 1: dados sintéticos de preferência

```python
PROMPTS = ["help me", "answer me", "explain this"]
GOOD_WORDS = {"clear", "specific", "kind", "thorough"}
BAD_WORDS = {"vague", "rude", "wrong", "short"}

def make_pair(rng):
    x = rng.choice(PROMPTS)
    y_good = rng.choice(list(GOOD_WORDS)) + " " + rng.choice(list(GOOD_WORDS))
    y_bad = rng.choice(list(BAD_WORDS)) + " " + rng.choice(list(BAD_WORDS))
    return (x, y_good, y_bad)
```

No RLHF real, isso é substituído por rotuladores humanos. O formato — `(prompt, preferred_response, rejected_response)` — é idêntico.

### Passo 2: modelo de recompensa Bradley-Terry

Pontuação linear: `R(x, y) = w · bag(y)`. Treine para minimizar a perda logarítmica em pares de BT:

```python
def rm_train_step(w, x, y_pos, y_neg, lr):
    r_pos = dot(w, bag(y_pos))
    r_neg = dot(w, bag(y_neg))
    p = sigmoid(r_pos - r_neg)
    for tok, cnt in bag(y_pos).items():
        w[tok] += lr * (1 - p) * cnt
    for tok, cnt in bag(y_neg).items():
        w[tok] -= lr * (1 - p) * cnt
```

Após algumas centenas de atualizações, `w` atribui pesos positivos aos tokens de boas palavras e negativos aos de más palavras.

### Passo 3: política estilo PPO sobre o RM

Nossa política didática produz um único token de um vocabulário. Pontuamos o token sob o RM, calculamos $\log \pi_\theta(\text{token} \mid \text{prompt})$, adicionamos uma penalidade KL em relação à referência e aplicamos o substituto recortado do PPO.

```python
def rlhf_step(theta, ref, w, prompt, rng, eps=0.2, beta=0.1, lr=0.05):
    logits_theta = policy_logits(theta, prompt)
    probs = softmax(logits_theta)
    token = sample(probs, rng)
    logits_ref = policy_logits(ref, prompt)
    probs_ref = softmax(logits_ref)
    reward = dot(w, bag([token])) - beta * kl(probs, probs_ref)
    # atualização estilo ppo em theta, tratando reward como o retorno
    ...
```

### Passo 4: monitorar a KL

Acompanhe a $\mathrm{KL}(\pi_\theta \Vert \pi_{\text{ref}})$ média a cada atualização. Se ela passar de `~5-10` (KL por resposta em nats, somada sobre os tokens, a unidade que a TRL registra), a política se afastou muito de $\pi_{\text{SFT}}$: ou $\beta$ está baixo demais (aumente-o para puxar a política de volta) ou o reward hacking está começando. Esse é o principal diagnóstico no RLHF real.

### Passo 5: a receita de produção com TRL

Depois que você entende o pipeline didático, aqui está o mesmo loop como um usuário de biblioteca real escreve. A biblioteca [TRL](https://huggingface.co/docs/trl) da Hugging Face é a implementação de referência — `RewardTrainer` para o Estágio 2 e `PPOTrainer` (com KL em relação à referência embutida) para o Estágio 3.

```python
# Estágio 2: modelo de recompensa a partir de preferências em pares
from trl import RewardTrainer, RewardConfig
from transformers import AutoModelForSequenceClassification, AutoTokenizer

tok = AutoTokenizer.from_pretrained("meta-llama/Llama-3.1-8B-Instruct")
rm = AutoModelForSequenceClassification.from_pretrained(
    "meta-llama/Llama-3.1-8B-Instruct", num_labels=1
)

# linhas do dataset: {"prompt", "chosen", "rejected"} — formato Bradley-Terry
trainer = RewardTrainer(
    model=rm,
    tokenizer=tok,
    train_dataset=preference_data,
    args=RewardConfig(output_dir="./rm", num_train_epochs=1, learning_rate=1e-5),
)
trainer.train()
```

```python
# Estágio 3: PPO contra o RM com penalidade KL em relação à referência SFT
from trl import PPOTrainer, PPOConfig, AutoModelForCausalLMWithValueHead

policy = AutoModelForCausalLMWithValueHead.from_pretrained("./sft-checkpoint")
ref    = AutoModelForCausalLMWithValueHead.from_pretrained("./sft-checkpoint")  # congelada

ppo = PPOTrainer(
    config=PPOConfig(learning_rate=1.41e-5, batch_size=64, init_kl_coef=0.05,
                     target_kl=6.0, adap_kl_ctrl=True),
    model=policy, ref_model=ref, tokenizer=tok,
)

for batch in dataloader:
    responses = ppo.generate(batch["query_ids"], max_new_tokens=128)
    rewards   = rm(torch.cat([batch["query_ids"], responses], dim=-1)).logits[:, 0]
    stats     = ppo.step(batch["query_ids"], responses, rewards)
    # stats inclui: mean_kl, clip_frac, value_loss — os três diagnósticos do PPO
```

Três coisas que a biblioteca faz por você. `adap_kl_ctrl=True` implementa a agenda adaptativa de β: se a KL observada excede `target_kl`, β dobra; se fica abaixo da metade, β cai pela metade. O modelo de referência é congelado por convenção — você não deve compartilhar parâmetros acidentalmente com `policy`. E a cabeça de valor vive no mesmo backbone da política (`AutoModelForCausalLMWithValueHead` anexa uma cabeça MLP escalar), razão pela qual a TRL reporta `policy/kl` e `value/loss` separadamente.

## Armadilhas

- **Superotimização / reward hacking.** O RM é imperfeito; $\pi_\theta$ encontra conclusões adversariais que pontuam alto, mas são ruins. Sintomas: a recompensa sobe indefinidamente enquanto a avaliação humana estagna ou cai. Correção: pare mais cedo, aumente $\beta$, amplie os dados de treinamento do RM.
- **Viés de comprimento (*length hacking*).** RMs treinados em respostas úteis frequentemente recompensam o comprimento de forma implícita. A política aprende a alongar respostas. Remediação: recompensa normalizada pelo comprimento, ou RLAIF com um RM ciente do comprimento.
- **RM pequeno demais.** O RM precisa ser pelo menos tão grande quanto a política. Um RM minúsculo não consegue pontuar fielmente as saídas da política.
- **Ajuste da KL.** β baixo demais → deriva e reward hacking. β alto demais → a política mal muda. O truque padrão é um β *adaptativo* que mira uma KL fixa por passo.
- **Ruído nos dados de preferência.** ~30% dos rótulos humanos são ruidosos ou ambíguos. Calibre treinando o RM em dados filtrados por concordância ou use uma temperatura na perda BT.
- **Problemas de off-policy.** Os dados do PPO ficam levemente off-policy após a primeira época. Monitore a fração de recorte como na Lição 08.

## Use na prática

O RLHF em 2026 é em camadas:

| Camada | Alvo | Método |
|--------|------|--------|
| Seguimento de instruções, utilidade, inocuidade | Alinhamento | DPO (Fase 10 · 08) preferido em relação ao RLHF-PPO. |
| Corretude de raciocínio (matemática, código) | Capacidade | GRPO com recompensa de verificador (Fase 9 · 12). |
| Tarefas multipasso de longo horizonte | Agêntico | PPO / GRPO com modelos de recompensa de processo sobre os passos. |
| Segurança / comportamento de recusa | Segurança | RLHF-PPO com RM de segurança separado, ou Constitutional AI. |
| Best-of-N na inferência | Alinhamento rápido | Usar RM no momento da decodificação; sem treinamento de política necessário. |
| Destilação de recompensa | Custo de inferência | Treinar uma pequena "cabeça de recompensa" sobre um LM congelado. |

O RLHF foi *o* método em 2022–2024. Em 2026, pipelines de alinhamento em produção são DPO-first, deixando o PPO apenas para etapas intensivas em RM ou críticas para segurança.

## Entregue

Salve como `outputs/skill-rlhf-architect.md`:

```markdown
---
name: rlhf-architect
description: Design an RLHF / DPO / GRPO alignment pipeline for a language model, including RM, KL, and data strategy.
version: 1.0.0
phase: 9
lesson: 9
tags: [rl, rlhf, alignment, llm]
---

Given a base LM, a target behavior (alignment / reasoning / refusal / agent), and a preference or verifier budget, output:

1. Stage. SFT? RM? DPO? GRPO? With justification.
2. Preference or verifier source. Humans, AI feedback, rule-based, unit-test-pass, or reward distillation.
3. KL strategy. Fixed β, adaptive β, or DPO (implicit KL).
4. Diagnostics. Mean KL, reward stability, over-optimization guard (holdout human eval).
5. Safety gate. Red-team set, refusal rate, safety RM separate from helpfulness RM.

Refuse to ship RLHF-PPO without a KL monitor. Refuse to use an RM smaller than the target policy. Refuse length-only rewards. Flag any pipeline that does not hold back a blind human-eval set as lacking over-optimization protection.
```

## Exercícios

1. **Fácil.** Treine o modelo de recompensa Bradley-Terry em `code/main.py` com 500 pares sintéticos de preferência. Meça a acurácia em pares em um conjunto retido de 100 pares. Deve ultrapassar 90%.
2. **Médio.** Execute o loop didático de PPO-RLHF com $\beta \in \lbrace 0.0, 0.1, 1.0 \rbrace$. Para cada valor, plote a pontuação do RM vs KL em relação à referência ao longo das atualizações. Quais execuções sofrem reward hacking?
3. **Difícil.** Implemente DPO (perda de verossimilhança de preferência em forma fechada) nos mesmos dados de preferência e compare com o pipeline RLHF-PPO em custo computacional usado e pontuação final do RM alcançada.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| RLHF | "RL de alinhamento" | Pipeline de três estágios SFT + RM + PPO (Christiano 2017, Ouyang 2022). |
| Modelo de Recompensa (RM) | "A rede pontuadora" | Função escalar aprendida ajustada a preferências em pares via Bradley-Terry. |
| Bradley-Terry | "Perda logística em pares" | $P(y_+ \succ y_-) = \sigma(R(y_+) - R(y_-))$; o objetivo padrão do RM. |
| Penalidade KL | "Ficar perto da referência" | $\beta \cdot \mathrm{KL}(\pi_\theta \Vert \pi_{\text{ref}})$ na recompensa; o regularizador anti-reward-hacking. |
| Reward hacking | "Lei de Goodhart" | A política explora falhas do RM; sintomas: recompensa sobe, avaliação humana estagna. |
| RLAIF | "Preferências rotuladas por IA" | RLHF em que os rótulos vêm de outro LM em vez de humanos. |
| PRM | "Process Reward Model" | Pontua passos parciais de raciocínio; usado em pipelines de raciocínio. |
| Constitutional AI | "Método da Anthropic" | Preferências geradas por IA guiadas por regras explícitas. |

## Leitura adicional

- [Christiano et al. (2017). Deep Reinforcement Learning from Human Preferences](https://arxiv.org/abs/1706.03741) — o artigo que iniciou o RLHF.
- [Ouyang et al. (2022). InstructGPT — Training language models to follow instructions with human feedback](https://arxiv.org/abs/2203.02155) — a receita por trás do ChatGPT.
- [Stiennon et al. (2020). Learning to summarize with human feedback](https://arxiv.org/abs/2009.01325) — RLHF anterior para sumarização.
- [Rafailov et al. (2023). Direct Preference Optimization](https://arxiv.org/abs/2305.18290) — DPO; o padrão pós-RLHF em 2026.
- [Bai et al. (2022). Constitutional AI: Harmlessness from AI Feedback](https://arxiv.org/abs/2212.08073) — RLAIF e loop de autocrítica.
- [Anthropic RLHF paper (Bai et al. 2022). Training a Helpful and Harmless Assistant](https://arxiv.org/abs/2204.05862) — o artigo HH.
- [Hugging Face TRL library](https://huggingface.co/docs/trl) — `RewardTrainer` e `PPOTrainer` de produção. Leia o código-fonte do trainer para os detalhes de KL adaptativa e cabeça de valor.
- [Hugging Face — Illustrating Reinforcement Learning from Human Feedback](https://huggingface.co/blog/rlhf) por Lambert, Castricato, von Werra, Havrilla — o guia canônico passo a passo do pipeline de três estágios com diagramas.
- [von Werra et al. (2020). TRL: Transformer Reinforcement Learning](https://github.com/huggingface/trl) — a biblioteca; `examples/` tem scripts de RLHF de ponta a ponta para Llama, Mistral e Qwen.
- [Sutton & Barto (2018). Ch. 17.4 — Designing Reward Signals](http://incompleteideas.net/book/RLbook2020.pdf) — a visão da hipótese da recompensa; pré-requisito essencial para pensar sobre reward hacking.
