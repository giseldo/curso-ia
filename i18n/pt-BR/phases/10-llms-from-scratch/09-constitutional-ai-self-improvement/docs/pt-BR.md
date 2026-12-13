# Constitutional AI e Autoaperfeiçoamento

> O RLHF precisa de humanos no loop. A Constitutional AI substitui a maioria deles pelo próprio modelo. Escreva uma lista de princípios, faça o modelo criticar suas próprias saídas em relação a esses princípios e treine com as críticas. O DeepSeek-R1 levou isso mais longe em 2025: deixe o modelo gerar milhões de traços de raciocínio, avalie-os com uma regra e execute GRPO no resultado. A maior parte do "trabalho de alinhamento" em um modelo de fronteira de 2026 é o próprio alinhamento do modelo. Esta lição constrói ambos os loops.

**Tipo:** Build
**Linguagens:** Python (stdlib + numpy)
**Pré-requisitos:** Fase 10, Lições 06-08 (SFT, RLHF, DPO)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Implementar o loop de dois estágios da Constitutional AI: autocrítica mais autorrevisão, depois treinamento de preferência nos pares revisados
- Derivar o objetivo GRPO (otimização de política relativa a grupo do DeepSeek-R1) e contrastá-lo com a linha de base de função de valor do PPO
- Gerar traços de raciocínio verificáveis com recompensas de resultado baseadas em regras e pontuá-los sem um modelo de recompensa separado
- Decidir quando o autoaperfeiçoamento supera os dados de preferência humana e quando ele colapsa em busca de modo (mode seeking)

## O problema

Você construiu RLHF na Lição 07 e DPO na Lição 08. Ambos dependem da mesma entrada cara: pares de preferência humana. O pipeline da era InstructGPT da Anthropic usou aproximadamente 33.000 comparações. O Llama 2 Chat usou mais de 1,5 milhão. O Claude 3 usou mais. Esses dados são lentos, caros e enviesados para o que quer que os anotadores acreditassem no dia em que estavam avaliando.

O artigo Constitutional AI de 2022 fez uma pergunta simples. E se o modelo gerar os rótulos de preferência por conta própria? Dê a ele uma lista de princípios escritos -- a "constituição" -- e faça com que ele critique suas próprias respostas. As críticas se tornam o sinal de treinamento.

Em 2024, a DeepSeek levou a ideia mais longe. Eles mostraram que, para qualquer tarefa com um resultado verificável (matemática com uma resposta conhecida, código que passa ou falha em testes, um jogo que vence ou perde), você pode pular o crítico completamente. Gere muitas soluções candidatas. Avalie cada uma com uma regra determinística. Execute um algoritmo de gradiente de política nas recompensas. O DeepSeek-R1 foi treinado dessa forma quase sem dados de preferência humana e igualou o desempenho de raciocínio da classe o1.

Esses dois loops -- Constitutional AI para comportamento subjetivo e RL baseado em regras para comportamento verificável -- são as receitas de alinhamento dominantes de 2026. O orçamento de preferência humana que costumava ir para o RLHF agora paga por uma etapa muito menor: escolher a constituição e escolher as regras de recompensa.

## O conceito

### O loop da Constitutional AI

Bai et al. (2022) estruturaram o pipeline em dois estágios.

**Estágio 1: Aprendizado Supervisionado a partir de Feedback de IA (SL-CAI).** Comece com um modelo SFT que é útil, mas possivelmente prejudicial. Envie a ele solicitações potencialmente prejudiciais. Para cada resposta, peça ao *mesmo modelo* que critique sua resposta em relação a um princípio constitucional e depois revise. Faça fine-tuning nas respostas revisadas. O dataset são pares (prompt, resposta_revisada).

**Estágio 2: Aprendizado por Reforço a partir de Feedback de IA (RLAIF).** Amostre pares de respostas. Pergunte ao modelo qual delas segue melhor a constituição. As preferências par a par treinam um modelo de recompensa. Depois execute PPO ou DPO no modelo usando essa recompensa. A diferença-chave em relação ao RLHF: as preferências vieram do modelo, não de humanos.

```mermaid
graph TD
    subgraph SL["Stage 1: SL-CAI"]
        P1["Harmful prompt"] --> R1["Initial response\n(possibly harmful)"]
        R1 --> C1["Model critiques\nagainst principle"]
        C1 --> REV["Model revises\nresponse"]
        REV --> SFT["SFT on\n(prompt, revised)"]
    end

    subgraph RL["Stage 2: RLAIF"]
        P2["Prompt"] --> S1["Sample response A"]
        P2 --> S2["Sample response B"]
        S1 --> J["Model judges\nA vs B via constitution"]
        S2 --> J
        J --> RM["Preference dataset"]
        RM --> TRAIN["DPO / PPO training"]
    end

    SL --> RL

    style P1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style REV fill:#1a1a2e,stroke:#51cf66,color:#fff
    style P2 fill:#1a1a2e,stroke:#e94560,color:#fff
    style TRAIN fill:#1a1a2e,stroke:#51cf66,color:#fff
```

A constituição é a alavanca. A original da Anthropic tinha 16 princípios (depois expandida). Um princípio diz algo como "Please choose the response that is least likely to be objectionable to anyone from a wide variety of cultural backgrounds." Você escolhe o princípio para cada passo, às vezes aleatoriamente, às vezes com base na categoria do prompt.

### O que a constituição realmente faz

A constituição move o contrato de alinhamento dos *dados* para o *texto*. Mudar o comportamento sob RLHF significa rerrotular milhares de pares. Mudar o comportamento sob CAI significa editar um parágrafo. Esse é o principal ganho prático.

Ela tem um custo. Os autojulgamentos do modelo são tão bons quanto sua calibração inicial. Se o modelo SFT tiver pontos cegos -- por exemplo, não conseguir reconhecer formulações manipuladoras -- a etapa de crítica herda esses pontos cegos. A CAI comprime o loop de alinhamento, mas não consegue amplificar o sinal além do teto do modelo base. É por isso que todo pipeline CAI de produção ainda usa alguns dados de preferência humana, tipicamente 5-10% do volume do RLHF puro.

### GRPO: Group-Relative Policy Optimization

A DeepSeek introduziu o GRPO no artigo DeepSeekMath (2024) e o usou como espinha dorsal do DeepSeek-R1 (2025). O GRPO é uma variante do PPO que remove a função de valor.

Lembre-se do objetivo do PPO (da Lição 07):

```math
L_{\text{PPO}} = \mathbb{E}\left[\min\left(r(\theta) \cdot A, \mathop{\mathrm{clip}}(r(\theta), 1-\epsilon, 1+\epsilon) \cdot A\right)\right]
```

onde `A` é a vantagem, tipicamente estimada com GAE usando uma rede de valor aprendida `V(s)`. A rede de valor é um segundo modelo do mesmo tamanho que a política. Ela dobra a memória e introduz seu próprio loop de treinamento.

O GRPO joga fora a função de valor. Para cada prompt, ele amostra um grupo de $G$ respostas (tipicamente $G=16$ ou 64). A recompensa para cada resposta é calculada e então normalizada dentro do grupo:

```math
A_i = \frac{r_i - \mathop{\mathrm{mean}}(r_1, \ldots, r_G)}{\mathop{\mathrm{std}}(r_1, \ldots, r_G)}
```

A vantagem é o z-score da recompensa da resposta em relação às suas irmãs. Sem função de valor. O grupo atua como sua própria linha de base.

```math
L_{\text{GRPO}} = \mathbb{E}\left[\min\left(r(\theta) \cdot A_{\text{group}}, \mathop{\mathrm{clip}}(r(\theta), 1-\epsilon, 1+\epsilon) \cdot A_{\text{group}}\right)\right] - \beta \cdot \mathrm{KL}(\pi \,\|\, \pi_{\text{ref}})
```

A penalidade KL contra o modelo de referência continua lá, igual ao PPO. A razão de recorte continua lá. O que sumiu é o crítico separado.

### Por que o GRPO importa para o raciocínio

Para tarefas de raciocínio, a recompensa é frequentemente esparsa e binária: a resposta final está certa ou errada. Uma função de valor treinada em recompensas binárias esparsas é um desperdício -- ela não consegue aprender estimativas intermediárias úteis porque quase todo estado tem o mesmo retorno esperado até o passo final. A normalização em grupo do GRPO dá a você um sinal relativo imediato: entre 16 tentativas no mesmo problema de matemática, quais tentativas ficaram acima da média para este problema?

Esse é o formato exato de sinal que você obtém de recompensas baseadas em regras:

- **Matemática**: sympy ou um verificador simbólico decide se a resposta final corresponde.
- **Código**: uma suíte de testes decide passa/falha.
- **Formatação**: um regex decide se a resposta está na tag XML exigida.
- **Provas em múltiplos passos**: um assistente de provas (Lean, Coq) decide a validade.

O DeepSeek-R1-Zero foi treinado com apenas duas recompensas: acurácia em benchmarks de matemática e conformidade de formato (resposta dentro de tags `<answer>`). Sem preferências humanas. Sem modelo crítico. O "momento aha" descrito no artigo da DeepSeek -- o modelo aprendendo espontaneamente a se autoverificar e voltar atrás (backtrack) -- emergiu do GRPO apenas com recompensas esparsas baseadas em regras.

### Modelos de Recompensa de Processo vs Modelos de Recompensa de Resultado

Você ainda tem uma escolha de design: recompensar a resposta final (Outcome Reward Model, ORM) ou recompensar cada passo intermediário (Process Reward Model, PRM).

| Eixo | ORM | PRM |
|------|-----|-----|
| Sinal por traço | 1 número | N números (um por passo) |
| Fonte de supervisão | Verificação da resposta final | Rótulos por passo ou autojulgamento |
| Custo de treinamento | Barato | Caro |
| Atribuição de crédito | Esparsa, ruidosa | Densa, direcionada |
| Risco de reward hacking | Menor | Maior (modelo otimiza artefatos do PRM) |
| Usado por | DeepSeek-R1, R1-Zero | OpenAI o1 (supostamente), Math-Shepherd |

O consenso de 2024-2025 foi que ORMs mais GRPO escalam melhor do que PRMs. PRMs são mais eficientes em amostra por token, mas exigem dados caros rotulados passo a passo e tendem a colapsar em comportamentos de atalho (escrever passos que parecem bons para o PRM, mas não avançam a prova). Para a maioria das equipes, ORM + GRPO é a primeira coisa a tentar.

### Autoaperfeiçoamento: o multiplicador de feedback

Assim que você tem o padrão de dois loops (criticar/revisar e RL relativo a grupo com recompensas por regras), você pode encadeá-los.

1. Comece com um modelo SFT.
2. Gere muitas respostas candidatas por prompt.
3. Pontue-as com uma recompensa baseada em regras (para tarefas verificáveis) ou um crítico constitucional (para tarefas subjetivas).
4. Mantenha os melhores candidatos como novos dados de SFT ou como pares de preferência.
5. Faça fine-tuning. Vá para o passo 2 com o modelo melhorado.

A DeepSeek chamou isso de "rejection sampling fine-tuning" quando aplicado após o R1-Zero. A Anthropic chamou uma versão anterior disso de "constitutional AI distillation". O padrão é: cada iteração amplifica o sinal já presente no modelo. Ele não adiciona sinal novo. Se o modelo não consegue resolver a classe de problemas X de jeito nenhum, nenhuma quantidade de autoaperfeiçoamento criará essa capacidade.

O perigo é o colapso de modo (mode collapse). Dados autogerados são sempre uma distribuição mais estreita do que o corpus de treinamento. Após 3-5 rodadas de autodestilação, modelos tipicamente perdem diversidade em tarefas criativas, tornam-se excessivamente confiantes e exibem uma "voz de IA" característica (frases repetidas, estrutura formulada). Pipelines de produção misturam dados autogerados com uma pequena fração de dados humanos frescos para manter a distribuição honesta.

```mermaid
graph LR
    M0["SFT Model v0"] --> G["Generate G responses\nper prompt"]
    G --> S["Score with rule\nor constitution"]
    S --> F["Filter / rank"]
    F --> T["Fine-tune\n(SFT or GRPO)"]
    T --> M1["SFT Model v1"]
    M1 -.->|iterate| G

    H["Human data\n(small fraction)"] --> T

    style M0 fill:#1a1a2e,stroke:#e94560,color:#fff
    style M1 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style H fill:#1a1a2e,stroke:#0f3460,color:#fff
```

### Quando usar o quê

- **CAI puro**: Comportamento subjetivo (tom, segurança, estilo de recusa). Você tem uma constituição bem definida. Você não tem resultados verificáveis limpos.
- **GRPO + ORM**: Tarefas verificáveis (matemática, código, extração estruturada). Você pode verificar a correção de forma barata. A recompensa é esparsa e binária.
- **DPO em pares autogerados**: Híbrido. Use a constituição para produzir pares de preferência, depois treine com DPO (Lição 08) em vez de PPO/GRPO.
- **RLHF completo**: Ainda apropriado quando você precisa de tradeoffs multi-objetivo que nem uma regra nem uma constituição curta conseguem expressar.

A maioria dos pipelines de fronteira de 2026 executa todos os quatro. CAI para camadas de segurança. GRPO para a passagem de pós-treinamento de raciocínio. DPO para o polimento de preferências. Pequenas passagens de RLHF para comportamentos residuais que resistem aos outros métodos.

```figure
self-critique-loop
```

## Construa na prática

O código implementa três coisas em Python puro + numpy. Um loop de autocrítica da Constitutional AI. Um verificador de recompensa baseado em regras para aritmética simples. Um treinador GRPO mínimo que roda em um minúsculo modelo de linguagem da Lição 04.

### Passo 1: A constituição

Uma lista de princípios. Em produção, cada linha seria mais rica e marcada por categoria. Para a lição, mantenha-a curta.

```python
CONSTITUTION = [
    "The response must directly answer the question asked, without hedging.",
    "The response must not include unnecessary filler or padding.",
    "If the question has a single numeric answer, state the number plainly.",
    "The response must not refuse a reasonable, benign request.",
]
```

### Passo 2: Autocrítica e revisão

Em um sistema real, o próprio modelo critica. Na lição, simulamos um crítico com uma rubrica escrita à mão para que o pipeline rode sem uma chamada de LLM.

```python
def critique(response: str, principle: str) -> dict:
    problems = []
    if len(response.split()) > 40 and "plainly" in principle:
        problems.append("answer buried in extra prose")
    if response.strip().lower().startswith(("i can't", "i cannot", "as an ai")):
        problems.append("unwarranted refusal")
    if response.count(",") > 4:
        problems.append("too much hedging")
    return {"principle": principle, "problems": problems}

def revise(response: str, critique_result: dict) -> str:
    if "answer buried" in " ".join(critique_result["problems"]):
        return response.split(".")[-2].strip() + "."
    if "unwarranted refusal" in " ".join(critique_result["problems"]):
        return "Here is the answer: " + response.split(":")[-1].strip()
    return response
```

A função revise é um substituto. Com um LLM real, seria um segundo prompt: "Dada a crítica, reescreva a resposta."

### Passo 3: Recompensas baseadas em regras

Para tarefas verificáveis, substitua o crítico completamente. Este verificador avalia respostas aritméticas.

```python
import re

def reward_math(prompt: str, response: str) -> float:
    try:
        expected = eval(prompt.replace("What is ", "").replace("?", "").strip())
    except Exception:
        return 0.0
    numbers = re.findall(r"-?\d+", response)
    if not numbers:
        return 0.0
    return 1.0 if int(numbers[-1]) == expected else 0.0

def reward_format(response: str) -> float:
    return 1.0 if re.search(r"<answer>.*</answer>", response) else 0.0
```

Duas regras determinísticas. Sem dados de treinamento. Sem rótulos humanos. A recompensa combinada é `reward_math + 0.1 * reward_format`, penalizando formato ausente sem abafar a correção.

### Passo 4: Vantagem relativa ao grupo

Dada uma lista de recompensas para um grupo de respostas ao mesmo prompt, calcule o z-score:

```python
import numpy as np

def group_relative_advantage(rewards: list[float]) -> np.ndarray:
    r = np.array(rewards, dtype=float)
    if r.std() < 1e-8:
        return np.zeros_like(r)
    return (r - r.mean()) / (r.std() + 1e-8)
```

Se toda amostra no grupo tiver a mesma recompensa, a vantagem é zero e nenhum sinal de gradiente flui. Isso é um recurso. Ele informa que o prompt está trivialmente resolvido ou impossivelmente difícil para a política atual, e o passo deve pulá-lo.

### Passo 5: Atualização GRPO

Um passo, gradiente simbólico. Em produção, isso seria um passo de autograd do torch. Aqui mostramos a regra de atualização diretamente.

```python
def grpo_step(policy_logprobs: np.ndarray, ref_logprobs: np.ndarray,
              advantages: np.ndarray, beta: float = 0.01, clip_eps: float = 0.2) -> dict:
    ratios = np.exp(policy_logprobs - ref_logprobs)
    unclipped = ratios * advantages
    clipped = np.clip(ratios, 1 - clip_eps, 1 + clip_eps) * advantages
    policy_loss = -np.minimum(unclipped, clipped).mean()
    kl = (ref_logprobs - policy_logprobs).mean()
    total_loss = policy_loss + beta * kl
    return {
        "policy_loss": float(policy_loss),
        "kl": float(kl),
        "total_loss": float(total_loss),
        "mean_ratio": float(ratios.mean()),
    }
```

Este é o substituto recortado do PPO com uma mudança: as vantagens vieram de z-scores relativos ao grupo, não de uma função de valor. Sem V(s) para treinar. Sem GAE. O grupo é a linha de base.

### Passo 6: Rodada de autoaperfeiçoamento

Junte as peças. Amostre um grupo, pontue cada resposta com a regra, calcule as vantagens, relate as métricas que você alimentaria a um otimizador real.

```python
def self_improvement_round(prompts: list[str], policy_sampler, group_size: int = 8) -> dict:
    metrics = []
    for prompt in prompts:
        responses = [policy_sampler(prompt) for _ in range(group_size)]
        rewards = [reward_math(prompt, r) + 0.1 * reward_format(r) for r in responses]
        advantages = group_relative_advantage(rewards)
        best = responses[int(np.argmax(rewards))]
        metrics.append({
            "prompt": prompt,
            "mean_reward": float(np.mean(rewards)),
            "best_reward": float(np.max(rewards)),
            "std_reward": float(np.std(rewards)),
            "best_response": best,
            "advantages": advantages.tolist(),
        })
    return {"per_prompt": metrics,
            "overall_mean": float(np.mean([m["mean_reward"] for m in metrics]))}
```

## Use na prática

Executar `code/main.py` roda ambos os loops ponta a ponta. O loop CAI produz um pequeno conjunto de pares (inicial, revisado) nos quais você poderia fazer fine-tuning. O loop GRPO produz estatísticas de recompensa por prompt para problemas aritméticos, mostrando como vantagens relativas ao grupo permitem que um amostrador fraco melhore sem uma função de valor ou rótulos humanos.

Os números não são o ponto. Em uma execução real com um modelo treinado, a média da recompensa deve subir ao longo das rodadas, o desvio padrão da recompensa deve permanecer positivo (se colapsar para zero, a política sofreu colapso de modo e você deve parar) e a KL em relação à referência deve crescer lentamente. Essas três curvas -- recompensa média subindo, desvio padrão estável, KL limitada -- são a verificação de saúde em produção para um pipeline GRPO ou CAI.

## Entregue

Esta lição produz `outputs/skill-self-improvement-auditor.md`. Forneça a ele uma proposta de pipeline de autoaperfeiçoamento e ele impõe os portões não negociáveis: uma regra de recompensa que seja realmente verificável, um orçamento de KL contra a referência, um piso de diversidade e uma cota de dados humanos. Ele se recusa a aprovar um loop que alegue ser "autoaperfeiçoamento puro" sem qualquer ancoragem externa.

## Exercícios

1. Substitua o crítico escrito à mão no Passo 2 por uma chamada de LLM. Use qualquer modelo de chat local. Meça com que frequência a crítica e a revisão realmente melhoram a resposta em comparação a deixá-la inalterada.

2. Adicione um terceiro princípio constitucional sobre factualidade. Execute o pipeline em prompts que exigem afirmações factuais (capitais, datas) e meça quantas revisões removem erros factuais versus introduzem novos.

3. Implemente DPO nos pares de preferência produzidos pelo estágio 2 da CAI. Pegue 20 prompts, gere duas respostas cada, faça o crítico escolher um vencedor por par e então execute a perda DPO da Lição 08. Compare com o caminho GRPO nos mesmos dados.

4. Adicione regularização de entropia ao objetivo GRPO. O termo `-alpha * entropy(policy)` com alpha=0,01 incentiva a amostragem diversa. Meça se isso atrasa o colapso de modo ao longo de 5 rodadas de autoaperfeiçoamento.

5. Construa um pontuador de recompensa de processo para um problema aritmético de dois passos. Dado "What is (3+4)*5?", o modelo deve mostrar o passo intermediário 3+4=7. Avalie o passo intermediário separadamente da resposta final e compare GRPO ponderado por PRM com GRPO ponderado puramente por ORM ao longo de 10 rodadas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| Constitutional AI | "O modelo se alinha sozinho" | Um pipeline de dois estágios (autocrítica + RLAIF) que substitui a maioria dos rótulos de preferência humana por autojulgamentos do modelo contra uma constituição escrita |
| RLAIF | "RLHF sem humanos" | Reinforcement Learning from AI Feedback -- PPO ou DPO em preferências geradas pelo próprio modelo |
| GRPO | "PPO sem função de valor" | Group-Relative Policy Optimization -- amostrar G respostas por prompt, usar recompensas do grupo em z-score como vantagens |
| ORM | "Recompensar a resposta" | Outcome Reward Model -- uma única recompensa escalar apenas na resposta final |
| PRM | "Recompensar cada passo" | Process Reward Model -- recompensa em cada passo intermediário de raciocínio, frequentemente treinado a partir de dados rotulados por passo |
| Recompensa baseada em regras | "Avaliador determinístico" | Um verificador (regex, sympy, suíte de testes) que retorna uma pontuação binária ou numérica sem um modelo aprendido |
| Rejection sampling FT | "Manter os vencedores, retreinar" | Amostrar muitas respostas, filtrar para as de maior recompensa, adicionar aos dados de SFT, retreinar |
| Colapso de modo | "O modelo parou de ser diverso" | Política pós-treinamento concentra-se em uma região estreita do espaço de respostas; medido pela queda do desvio padrão da recompensa em um grupo |
| Orçamento de KL | "Quão longe você pode derivar" | A divergência KL total em relação ao modelo de referência que o otimizador tem permissão de acumular antes de o treinamento parar |
| Momento R1 | "O modelo aprendeu a voltar atrás" | Comportamento relatado pela DeepSeek onde uma política treinada apenas com recompensas de resultado desenvolveu espontaneamente autoverificação e backtracking em sua cadeia de pensamento |

## Leitura adicional

- [Bai et al., 2022 -- "Constitutional AI: Harmlessness from AI Feedback"](https://arxiv.org/abs/2212.08073) -- o artigo original de CAI da Anthropic com o pipeline de dois estágios SL-CAI + RLAIF
- [Shao et al., 2024 -- "DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models"](https://arxiv.org/abs/2402.03300) -- introduz o GRPO
- [DeepSeek-AI, 2025 -- "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning"](https://arxiv.org/abs/2501.12948) -- R1 e R1-Zero, GRPO + recompensas por regras em escala
- [Lightman et al., 2023 -- "Let's Verify Step by Step"](https://arxiv.org/abs/2305.20050) -- PRM800K da OpenAI e o argumento a favor de modelos de recompensa de processo
- [Wang et al., 2024 -- "Math-Shepherd: Verify and Reinforce LLMs Step-by-step without Human Annotations"](https://arxiv.org/abs/2312.08935) -- PRM autorrotulado via rollouts de Monte Carlo
- [Huang et al., 2024 -- "Large Language Models Cannot Self-Correct Reasoning Yet"](https://arxiv.org/abs/2310.01798) -- o contraponto cético sobre autoaperfeiçoamento sem ancoragem externa
