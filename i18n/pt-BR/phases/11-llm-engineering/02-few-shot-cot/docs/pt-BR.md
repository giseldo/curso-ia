# Few-Shot, Chain-of-Thought, Tree-of-Thought

> Dizer a um modelo o que fazer é prompting. Mostrar como pensar é engenharia. A diferença entre 78% e 91% de acurácia no mesmo modelo, mesma tarefa e mesmos dados não é um modelo melhor. É uma estratégia de raciocínio melhor.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lição 11.01 (Engenharia de Prompt)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Implementar few-shot prompting selecionando e formatando demonstrações de exemplo que maximizam a acurácia da tarefa
- Aplicar raciocínio chain-of-thought (CoT) para melhorar a acurácia em problemas de múltiplos passos, como problemas matemáticos enunciados
- Construir um prompt tree-of-thought que explora múltiplos caminhos de raciocínio e seleciona o melhor
- Medir o ganho de acurácia de zero-shot vs few-shot vs CoT em um benchmark padrão

## O problema

Você constrói um aplicativo de tutoria em matemática. Seu prompt diz: "Solve this word problem." O GPT-5 acerta 94% das vezes no GSM8K, o benchmark padrão de matemática escolar. Você acha que já atingiu o pico. Não atingiu — chain-of-thought ainda adiciona 3-4 pontos.

Adicione cinco palavras — "Let's think step by step" — e a acurácia salta para 91%. Adicione alguns exemplos resolvidos e ela chega a 95%. Mesmo modelo. Mesma temperatura. Mesmo custo de API. A única diferença é que você deu um papel de rascunho ao modelo.

Isso não é um hack. É assim que o raciocínio funciona. Humanos não resolvem problemas de múltiplos passos em um único salto mental. Transformers também não. Quando você força um modelo a gerar tokens intermediários, esses tokens se tornam parte do contexto para o próximo token. Cada passo de raciocínio alimenta o seguinte. O modelo literalmente computa seu caminho até a resposta.

Mas "think step by step" é o começo, não o fim. E se você amostrasse cinco caminhos de raciocínio e fizesse uma votação majoritária? E se deixasse o modelo explorar uma árvore de possibilidades, avaliando e podando ramos? E se intercalasse raciocínio com uso de ferramentas? Essas não são hipóteses. São técnicas publicadas com melhorias medidas, e você construirá todas elas nesta lição.

## O conceito

### Zero-Shot vs Few-Shot: Quando exemplos vencem instruções

O zero-shot prompting dá ao modelo uma tarefa e nada mais. O few-shot prompting dá exemplos primeiro.

Wei et al. (2022) mediram isso em 8 benchmarks. Para tarefas simples como classificação de sentimento, zero-shot e few-shot tiveram desempenho com diferença de até 2% entre si. Para tarefas complexas como aritmética de múltiplos passos e raciocínio simbólico, o few-shot melhorou a acurácia em 10-25%.

A intuição: exemplos são instruções comprimidas. Em vez de descrever o formato de saída, você o mostra. Em vez de explicar o processo de raciocínio, você o demonstra. O modelo faz correspondência de padrões nos exemplos de forma mais confiável do que interpreta instruções abstratas.

```mermaid
graph TD
    subgraph Comparison["Zero-Shot vs Few-Shot"]
        direction LR
        Z["Zero-Shot\n'Classify this review'\nModelo adivinha o formato\n78% no GSM8K"]
        F["Few-Shot\n'Here are 3 examples...\nNow classify this review'\nModelo segue o padrão\n85% no GSM8K"]
    end

    Z ~~~ F

    style Z fill:#1a1a2e,stroke:#e94560,color:#fff
    style F fill:#1a1a2e,stroke:#51cf66,color:#fff
```

**Quando o few-shot vence:** tarefas sensíveis a formato, classificação, extração estruturada, jargão específico de domínio, qualquer tarefa onde o modelo precisa corresponder a um padrão específico.

**Quando o zero-shot vence:** perguntas factuais simples, tarefas criativas onde exemplos restringem a criatividade, tarefas onde encontrar bons exemplos é mais difícil do que escrever boas instruções.

### Seleção de exemplos: Similares vencem aleatórios

Nem todos os exemplos são iguais. Escolher exemplos semelhantes à entrada alvo supera a seleção aleatória em 5-15% em tarefas de classificação (Liu et al., 2022). Três princípios:

1. **Similaridade semântica**: escolha exemplos mais próximos da entrada no espaço de embeddings
2. **Diversidade de rótulos**: cubra todas as categorias de saída nos seus exemplos
3. **Correspondência de dificuldade**: combine o nível de complexidade do problema alvo

O número ideal de exemplos para a maioria das tarefas é 3-5. Abaixo de 3, o modelo não tem sinal suficiente para extrair o padrão. Acima de 5, você atinge retornos decrescentes e desperdiça tokens da janela de contexto. Para classificação com muitos rótulos, use um exemplo por rótulo.

### Chain-of-Thought: Dando rascunho aos modelos

O prompting Chain-of-Thought (CoT) foi introduzido por Wei et al. (2022) no Google Brain. A ideia é simples: em vez de pedir ao modelo apenas a resposta, peça que ele mostre seus passos de raciocínio primeiro.

```mermaid
graph LR
    subgraph Standard["Prompting Padrão"]
        Q1["Q: Roger has 5 balls.\nHe buys 2 cans of 3.\nHow many balls?"] --> A1["A: 11"]
    end

    subgraph CoT["Prompting Chain-of-Thought"]
        Q2["Q: Roger has 5 balls.\nHe buys 2 cans of 3.\nHow many balls?"] --> R2["Roger starts with 5.\n2 cans of 3 = 6.\n5 + 6 = 11."] --> A2["A: 11"]
    end

    style Q1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style A1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style Q2 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style R2 fill:#1a1a2e,stroke:#ffa500,color:#fff
    style A2 fill:#1a1a2e,stroke:#51cf66,color:#fff
```

Por que isso funciona mecanicamente? Cada token que um transformer gera torna-se contexto para o próximo token. Sem CoT, o modelo precisa comprimir todo o raciocínio no estado oculto de uma única passagem direta (forward pass). Com CoT, o modelo externaliza computações intermediárias como tokens. Cada token de raciocínio estende a profundidade computacional efetiva.

**Benchmarks no GSM8K (matemática escolar, 8,5K problemas):**

| Modelo | Zero-Shot | Zero-Shot CoT | Few-Shot CoT |
|--------|-----------|---------------|--------------|
| GPT-4o | 78% | 91% | 95% |
| GPT-5 | 94% | 97% | 98% |
| o4-mini (reasoning) | 97% | — | — |
| Claude Opus 4.7 | 93% | 97% | 98% |
| Gemini 3 Pro | 92% | 96% | 98% |
| Llama 4 70B | 80% | 89% | 94% |
| DeepSeek-V3.1 | 89% | 94% | 96% |

**Nota sobre modelos de raciocínio (reasoning models).** Modelos como a série o da OpenAI (o3, o4-mini) e o DeepSeek-R1 executam chain-of-thought internamente antes de emitir sua resposta. Adicionar "Let's think step by step" a um modelo de raciocínio é redundante e às vezes contraproducente — eles já fizeram isso.

Dois sabores de CoT:

**Zero-shot CoT**: anexe "Let's think step by step" ao prompt. Nenhum exemplo necessário. Kojima et al. (2022) mostraram que essa única frase melhora a acurácia em tarefas aritméticas, de senso comum e raciocínio simbólico.

**Few-shot CoT**: forneça exemplos que incluem passos de raciocínio. Mais eficaz do que zero-shot CoT porque o modelo vê o formato exato de raciocínio que você espera.

**Quando o CoT atrapalha**: recordação factual simples ("What is the capital of France?"), classificação em um único passo, tarefas onde velocidade importa mais do que acurácia. O CoT adiciona 50-200 tokens de sobrecarga de raciocínio por consulta. Para tarefas de alta vazão e baixa complexidade, isso é custo desperdiçado.

### Self-Consistency: Amostre vários, vote uma vez

Wang et al. (2023) introduziram a self-consistency. A sacada: um único caminho CoT pode conter erros de raciocínio. Mas se você amostrar N caminhos de raciocínio independentes (usando `temperature > 0`) e fizer a votação majoritária na resposta final, os erros se cancelam.

```mermaid
graph TD
    P["Problema: 'A store has 48 apples.\nThey sell 1/3 on Monday\nand 1/4 of the rest on Tuesday.\nHow many are left?'"]

    P --> Path1["Caminho 1: 48 - 16 = 32\n32 - 8 = 24\nResposta: 24"]
    P --> Path2["Caminho 2: 1/3 of 48 = 16\nRestante: 32\n1/4 of 32 = 8\n32 - 8 = 24\nResposta: 24"]
    P --> Path3["Caminho 3: 48/3 = 16 vendidas\n48 - 16 = 32\n32/4 = 8 vendidas\n32 - 8 = 24\nResposta: 24"]
    P --> Path4["Caminho 4: Vende 1/3: 48 - 12 = 36\nVende 1/4: 36 - 9 = 27\nResposta: 27"]
    P --> Path5["Caminho 5: Segunda: 48 * 2/3 = 32\nTerça: 32 * 3/4 = 24\nResposta: 24"]

    Path1 --> V["Voto Majoritário\n24: 4 votos\n27: 1 voto\nFinal: 24"]
    Path2 --> V
    Path3 --> V
    Path4 --> V
    Path5 --> V

    style P fill:#1a1a2e,stroke:#ffa500,color:#fff
    style Path1 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style Path2 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style Path3 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style Path4 fill:#1a1a2e,stroke:#e94560,color:#fff
    style Path5 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style V fill:#1a1a2e,stroke:#51cf66,color:#fff
```

A self-consistency melhorou a acurácia no GSM8K de 56,5% (CoT único) para 74,4% com N=40 nos experimentos originais com PaLM 540B. No GPT-5 a melhoria é pequena (97% para 98%) porque a acurácia base já está saturada. A técnica brilha mais em modelos com acurácia CoT base de 60-85% — o ponto ideal onde erros de caminho único são frequentes, mas não sistemáticos. Para modelos de raciocínio (série o, R1), a self-consistency é absorvida pela amostragem interna integrada.

O tradeoff: N amostras significa Nx o custo de API e latência. Na prática, N=5 captura a maior parte do benefício. N=3 é o mínimo para uma votação significativa. N > 10 tem retornos decrescentes para a maioria das tarefas.

### Tree-of-Thought: Exploração em ramificações

Yao et al. (2023) introduziram o Tree-of-Thought (ToT). Onde o CoT segue um caminho de raciocínio linear, o ToT explora múltiplos ramos e avalia quais são mais promissores antes de continuar.

```mermaid
graph TD
    Root["Problema"] --> B1["Pensamento 1a"]
    Root --> B2["Pensamento 1b"]
    Root --> B3["Pensamento 1c"]

    B1 --> E1["Aval: 0.8"]
    B2 --> E2["Aval: 0.3"]
    B3 --> E3["Aval: 0.9"]

    E1 -->|Continuar| B1a["Pensamento 2a"]
    E1 -->|Continuar| B1b["Pensamento 2b"]
    E3 -->|Continuar| B3a["Pensamento 2a"]
    E3 -->|Continuar| B3b["Pensamento 2b"]

    E2 -->|Podar| X["X"]

    B1a --> E4["Aval: 0.7"]
    B3a --> E5["Aval: 0.95"]

    E5 -->|Melhor caminho| Final["Solução"]

    style Root fill:#1a1a2e,stroke:#ffa500,color:#fff
    style E2 fill:#1a1a2e,stroke:#e94560,color:#fff
    style X fill:#1a1a2e,stroke:#e94560,color:#fff
    style E5 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style Final fill:#1a1a2e,stroke:#51cf66,color:#fff
    style B1 fill:#1a1a2e,stroke:#808080,color:#fff
    style B2 fill:#1a1a2e,stroke:#808080,color:#fff
    style B3 fill:#1a1a2e,stroke:#808080,color:#fff
    style B1a fill:#1a1a2e,stroke:#808080,color:#fff
    style B1b fill:#1a1a2e,stroke:#808080,color:#fff
    style B3a fill:#1a1a2e,stroke:#808080,color:#fff
    style B3b fill:#1a1a2e,stroke:#808080,color:#fff
    style E1 fill:#1a1a2e,stroke:#808080,color:#fff
    style E3 fill:#1a1a2e,stroke:#808080,color:#fff
    style E4 fill:#1a1a2e,stroke:#808080,color:#fff
```

O ToT tem três componentes:

1. **Geração de pensamentos**: produzir múltiplos próximos passos candidatos
2. **Avaliação de estado**: pontuar cada candidato (pode usar o próprio LLM como avaliador)
3. **Algoritmo de busca**: BFS ou DFS pela árvore, podando ramos com pontuação baixa

Na tarefa Game of 24 (combinar 4 números usando aritmética para obter 24), o GPT-4 com prompting padrão resolve 7,3% dos problemas. Com CoT, 4,0% (o CoT na verdade atrapalha aqui porque o espaço de busca é amplo). Com ToT, 74%.

O ToT é caro. Cada nó na árvore requer uma chamada de LLM. Uma árvore com fator de ramificação 3 e profundidade 3 requer até 39 chamadas de LLM. Use apenas para problemas onde o espaço de busca é grande, mas avaliável — planejamento, resolução de quebra-cabeças, resolução criativa de problemas com restrições.

### ReAct: Pensando + Fazendo

Yao et al. (2022) combinaram traços de raciocínio com ações. O modelo alterna entre pensar (gerar raciocínio) e agir (chamar ferramentas, buscar, computar).

```mermaid
graph LR
    Q["Pergunta:\nQual é a\npopulação do\npaís onde\na Torre Eiffel\nestá localizada?"]
    T1["Pensamento: Preciso\ndescobrir qual país\ntem a Torre Eiffel"]
    A1["Ação: buscar\n'Eiffel Tower location'"]
    O1["Observação:\nParis, France"]
    T2["Pensamento: Agora preciso\nda população da França"]
    A2["Ação: buscar\n'France population 2024'"]
    O2["Observação:\n68.4 million"]
    T3["Pensamento: Eu tenho\na resposta"]
    F["Resposta:\n68.4 million"]

    Q --> T1 --> A1 --> O1 --> T2 --> A2 --> O2 --> T3 --> F

    style Q fill:#1a1a2e,stroke:#ffa500,color:#fff
    style T1 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style A1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style O1 fill:#1a1a2e,stroke:#808080,color:#fff
    style T2 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style A2 fill:#1a1a2e,stroke:#e94560,color:#fff
    style O2 fill:#1a1a2e,stroke:#808080,color:#fff
    style T3 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style F fill:#1a1a2e,stroke:#51cf66,color:#fff
```

O ReAct supera o CoT puro em tarefas intensivas em conhecimento porque consegue fundamentar seu raciocínio em dados reais. No HotpotQA (perguntas e respostas multi-hop), o ReAct com GPT-4 atinge 35,1% de correspondência exata contra 29,4% para CoT isolado. O verdadeiro poder é que erros de raciocínio são corrigidos por observações — o modelo pode atualizar seu plano no meio da execução.

O ReAct é a base dos agentes de IA modernos. Todo framework de agentes (LangChain, CrewAI, AutoGen) implementa alguma variante do loop Thought-Action-Observation. Você construirá agentes completos na Fase 14. Esta lição cobre o padrão de prompting.

### Prompting Estruturado: Tags XML, Delimitadores, Cabeçalhos

À medida que os prompts ficam complexos, a estrutura impede que o modelo confunda seções. Três abordagens:

**Tags XML** (funciona melhor com Claude, sólido em todo lugar):
```
<context>
You are reviewing a pull request.
The codebase uses TypeScript and React.
</context>

<task>
Review the following diff for bugs, security issues, and style violations.
</task>

<diff>
{diff_content}
</diff>

<output_format>
List each issue with: file, line, severity (critical/warning/info), description.
</output_format>
```

**Cabeçalhos Markdown** (universal):
```
## Role
Senior security engineer at a fintech company.

## Task
Analyze this API endpoint for vulnerabilities.

## Input
{api_code}

## Rules
- Focus on OWASP Top 10
- Rate each finding: critical, high, medium, low
- Include remediation steps
```

**Delimitadores** (mínimo, mas eficaz):
```
---INPUT---
{user_text}
---END INPUT---

---INSTRUCTIONS---
Summarize the above in 3 bullet points.
---END INSTRUCTIONS---
```

### Encadeamento de Prompts (Prompt Chaining): Decomposição Sequencial

Algumas tarefas são complexas demais para um único prompt. O prompt chaining as divide em etapas, onde a saída de um prompt se torna a entrada do próximo.

```mermaid
graph LR
    I["Entrada Bruta"] --> P1["Prompt 1:\nExtrair\nfatos-chave"]
    P1 --> O1["Fatos"]
    O1 --> P2["Prompt 2:\nAnalisar\nfatos"]
    P2 --> O2["Análise"]
    O2 --> P3["Prompt 3:\nGerar\nrecomendação"]
    P3 --> F["Saída Final"]

    style I fill:#1a1a2e,stroke:#808080,color:#fff
    style P1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style O1 fill:#1a1a2e,stroke:#ffa500,color:#fff
    style P2 fill:#1a1a2e,stroke:#e94560,color:#fff
    style O2 fill:#1a1a2e,stroke:#ffa500,color:#fff
    style P3 fill:#1a1a2e,stroke:#e94560,color:#fff
    style F fill:#1a1a2e,stroke:#51cf66,color:#fff
```

O encadeamento supera o prompt único por três razões:

1. **Cada etapa é mais simples**: o modelo lida com uma tarefa focada em vez de fazer malabarismos com tudo
2. **Saídas intermediárias são inspecionáveis**: você pode validar e corrigir entre etapas
3. **Etapas diferentes podem usar modelos diferentes**: use um modelo barato para extração, um caro para raciocínio

### Comparação de Desempenho

| Técnica | Melhor Para | Acurácia GSM8K (GPT-5) | Chamadas API | Sobrecarga de Tokens | Complexidade |
|---------|-------------|------------------------|--------------|----------------------|--------------|
| Zero-Shot | Tarefas simples | 94% | 1 | Nenhuma | Trivial |
| Few-Shot | Correspondência de formato | 96% | 1 | 200-500 tokens | Baixa |
| Zero-Shot CoT | Ganho rápido de raciocínio | 97% | 1 | 50-200 tokens | Trivial |
| Few-Shot CoT | Acurácia máxima em chamada única | 98% | 1 | 300-600 tokens | Baixa |
| Self-Consistency (N=5) | Raciocínio de alto risco | 98.5% | 5 | 5x custo de tokens | Média |
| Modelo de raciocínio (o4-mini) | Substituto direto para CoT | 97% | 1 | oculto (2-10x interno) | Trivial |
| Tree-of-Thought | Problemas de busca/planejamento | N/A (74% no Game of 24) | 10-40+ | 10-40x custo de tokens | Alta |
| ReAct | Raciocínio fundamentado em conhecimento | N/A (35.1% no HotpotQA) | 3-10+ | Variável | Alta |
| Prompt Chaining | Tarefas complexas de múltiplos passos | 96% (pipeline) | 2-5 | 2-5x custo de tokens | Média |

A técnica certa depende de três fatores: requisito de acurácia, orçamento de latência e tolerância a custo. Para a maioria dos sistemas em produção, few-shot CoT com um fallback de self-consistency de 3 amostras cobre 90% dos casos de uso.

```figure
few-shot-curve
```

## Construa na prática

Vamos construir um solucionador de problemas matemáticos que combina few-shot prompting, raciocínio chain-of-thought e votação por self-consistency em um único pipeline. Depois adicionaremos tree-of-thought para problemas difíceis.

A implementação completa está em `code/advanced_prompting.py`. Aqui estão os principais componentes.

### Passo 1: Repositório de Exemplos Few-Shot

O primeiro componente gerencia exemplos few-shot e seleciona os mais relevantes para um determinado problema.

```python
GSM8K_EXAMPLES = [
    {
        "question": "Janet's ducks lay 16 eggs per day. She eats three for breakfast every morning and bakes muffins for her friends every day with four. She sells every egg at the farmers' market for $2. How much does she make every day at the farmers' market?",
        "reasoning": "Janet's ducks lay 16 eggs per day. She eats 3 and bakes 4, using 3 + 4 = 7 eggs. So she has 16 - 7 = 9 eggs left. She sells each for $2, so she makes 9 * 2 = $18 per day.",
        "answer": "18"
    },
    ...
]
```

Cada exemplo tem três partes: a pergunta, a cadeia de raciocínio e a resposta final. A cadeia de raciocínio é o que transforma um exemplo few-shot comum em um exemplo few-shot CoT.

### Passo 2: Construtor de Prompt Chain-of-Thought

O construtor de prompts monta uma system message, exemplos few-shot com cadeias de raciocínio e a pergunta alvo em um único prompt.

```python
def build_cot_prompt(question, examples, num_examples=3):
    system = (
        "You are a math problem solver. "
        "For each problem, show your step-by-step reasoning, "
        "then give the final numerical answer on the last line "
        "in the format: 'The answer is [number]'."
    )

    example_text = ""
    for ex in examples[:num_examples]:
        example_text += f"Q: {ex['question']}\n"
        example_text += f"A: {ex['reasoning']} The answer is {ex['answer']}.\n\n"

    user = f"{example_text}Q: {question}\nA:"
    return system, user
```

A restrição de formato ("The answer is [number]") é crítica. Sem ela, a self-consistency não consegue extrair e comparar respostas entre amostras.

### Passo 3: Votação por Self-Consistency

Amostre N caminhos de raciocínio e escolha a resposta majoritária.

```python
def self_consistency_solve(question, examples, client, model, n_samples=5):
    system, user = build_cot_prompt(question, examples)

    answers = []
    reasonings = []
    for _ in range(n_samples):
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user}
            ],
            temperature=0.7
        )
        text = response.choices[0].message.content
        reasonings.append(text)
        answer = extract_answer(text)
        if answer is not None:
            answers.append(answer)

    vote_counts = Counter(answers)
    best_answer = vote_counts.most_common(1)[0][0] if vote_counts else None
    confidence = vote_counts[best_answer] / len(answers) if best_answer else 0

    return best_answer, confidence, reasonings, vote_counts
```

`temperature=0.7` é importante. Com `temperature=0.0`, todas as N amostras seriam idênticas, derrotando o propósito. Você precisa de aleatoriedade suficiente para caminhos de raciocínio diversos, mas não tanta a ponto de o modelo produzir texto sem sentido.

### Passo 4: Solucionador Tree-of-Thought

Para problemas onde o raciocínio linear falha, o ToT explora múltiplas abordagens e avalia qual direção é mais promissora.

```python
def tree_of_thought_solve(question, client, model, breadth=3, depth=3):
    thoughts = generate_initial_thoughts(question, client, model, breadth)
    scored = [(t, evaluate_thought(t, question, client, model)) for t in thoughts]
    scored.sort(key=lambda x: x[1], reverse=True)

    for current_depth in range(1, depth):
        next_thoughts = []
        for thought, score in scored[:2]:
            extensions = extend_thought(thought, question, client, model, breadth)
            for ext in extensions:
                ext_score = evaluate_thought(ext, question, client, model)
                next_thoughts.append((ext, ext_score))
        scored = sorted(next_thoughts, key=lambda x: x[1], reverse=True)

    best_thought = scored[0][0] if scored else ""
    return extract_answer(best_thought), best_thought
```

O avaliador é ele próprio uma chamada de LLM. Você pergunta ao modelo: "On a scale of 0.0 to 1.0, how promising is this reasoning path for solving the problem?" Essa é a sacada principal do ToT — o modelo avalia suas próprias soluções parciais.

### Passo 5: Pipeline Completo

O pipeline combina todas as técnicas com uma estratégia de escalonamento.

```python
def solve_with_escalation(question, examples, client, model):
    single_answer, _ = few_shot_cot_solve(question, examples, client, model)

    sc_answer, confidence, _, _ = self_consistency_solve(
        question, examples, client, model, n_samples=5
    )

    if confidence >= 0.8 and single_answer == sc_answer:
        return sc_answer, "self_consistency", confidence

    tot_answer, _ = tree_of_thought_solve(question, client, model)
    return tot_answer, "tree_of_thought", None
```

A lógica de escalonamento: tente o barato (CoT único) primeiro. Um único caminho determinístico não fornece proporção de votos, então sua verificação de qualidade é a concordância: a resposta a `temperature=0` precisa coincidir com a resposta majoritária dos caminhos amostrados. Se não coincidir, ou se a confiança da self-consistency estiver abaixo de 0,8 (menos de 4 de 5 amostras concordam), escale para ToT. Isso equilibra custo e acurácia — a maioria dos problemas é resolvida de forma barata, problemas difíceis recebem mais computação.

## Use na prática

### Prompts Few-Shot Orientados a Template

O LangChain fornece suporte integrado para templates de prompt e parsing de saída que simplificam padrões few-shot e CoT:

```python
from langchain_core.prompts import FewShotPromptTemplate, PromptTemplate
from langchain_openai import ChatOpenAI

example_prompt = PromptTemplate(
    input_variables=["question", "reasoning", "answer"],
    template="Q: {question}\nA: {reasoning} The answer is {answer}."
)

few_shot_prompt = FewShotPromptTemplate(
    examples=examples,
    example_prompt=example_prompt,
    suffix="Q: {input}\nA: Let's think step by step.",
    input_variables=["input"]
)

llm = ChatOpenAI(model="gpt-4o", temperature=0.7)
chain = few_shot_prompt | llm
result = chain.invoke({"input": "If a train travels 120 km in 2 hours..."})
```

O LangChain também possui classes `ExampleSelector` para seleção por similaridade semântica:

```python
from langchain_core.example_selectors import SemanticSimilarityExampleSelector
from langchain_openai import OpenAIEmbeddings

selector = SemanticSimilarityExampleSelector.from_examples(
    examples,
    OpenAIEmbeddings(),
    k=3
)
```

### Prompts Compilados

O DSPy trata estratégias de prompting como módulos otimizáveis. Em vez de criar prompts CoT manualmente, você define uma assinatura e deixa o DSPy otimizar o prompt:

```python
import dspy

dspy.configure(lm=dspy.LM("openai/gpt-4o", temperature=0.7))

class MathSolver(dspy.Module):
    def __init__(self):
        self.solve = dspy.ChainOfThought("question -> answer")

    def forward(self, question):
        return self.solve(question=question)

solver = MathSolver()
result = solver(question="Janet's ducks lay 16 eggs per day...")
```

O `ChainOfThought` do DSPy adiciona automaticamente traços de raciocínio. O `dspy.majority` implementa self-consistency:

```python
result = dspy.majority(
    [solver(question=q) for _ in range(5)],
    field="answer"
)
```

### Comparação: Do Zero vs Frameworks

| Recurso | Do Zero (esta lição) | LangChain | DSPy |
|---------|----------------------|-----------|------|
| Controle sobre formato do prompt | Total | Baseado em template | Automático |
| Self-consistency | Votação manual | Manual | Integrado (`dspy.majority`) |
| Seleção de exemplos | Lógica customizada | `ExampleSelector` | `dspy.BootstrapFewShot` |
| Tree-of-Thought | Busca em árvore customizada | Chains da comunidade | Não integrado |
| Otimização de prompt | Iteração manual | Manual | Compilação automática |
| Melhor para | Aprendizado, pipelines customizados | Fluxos padrão | Pesquisa, otimização |

## Entregue

Esta lição produz dois artefatos.

**1. Prompt de Cadeia de Raciocínio** (`outputs/prompt-reasoning-chain.md`): um template de prompt pronto para produção para few-shot CoT com self-consistency. Insira seus exemplos e domínio do problema.

**2. Skill de Seleção de Padrões CoT** (`outputs/skill-cot-patterns.md`): um framework de decisão para escolher a técnica de raciocínio certa com base no tipo de tarefa, requisitos de acurácia e restrições de custo.

## Exercícios

1. **Meça a lacuna**: Pegue 10 problemas do GSM8K. Resolva cada um com zero-shot, few-shot, zero-shot CoT e few-shot CoT. Registre a acurácia de cada um. Qual técnica traz o maior ganho no seu modelo?

2. **Experimento de seleção de exemplos**: Para os mesmos 10 problemas, compare seleção aleatória de exemplos vs exemplos similares escolhidos manualmente. Meça a diferença de acurácia. Em que ponto a qualidade dos exemplos importa mais do que a quantidade?

3. **Curva de custo da self-consistency**: Execute self-consistency com N=1, 3, 5, 7, 10 em 20 problemas do GSM8K. Plote acurácia vs custo (total de tokens). Onde fica o joelho da curva para o seu modelo?

4. **Construa um loop ReAct**: Estenda o pipeline com uma ferramenta de calculadora. Quando o modelo gerar uma expressão matemática, execute-a com `eval()` do Python (em um sandbox) e alimente o resultado de volta. Meça se o raciocínio fundamentado em ferramentas supera o CoT puro.

5. **ToT para tarefas criativas**: Adapte o solucionador Tree-of-Thought para uma tarefa de escrita criativa: "Write a 6-word story that is both funny and sad." Use o LLM como avaliador. A exploração em ramificações produz saídas criativas melhores do que a geração em disparo único?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Few-shot prompting | "Dê alguns exemplos" | Incluir demonstrações de entrada-saída no prompt para ancorar o formato de saída e o comportamento do modelo |
| Chain-of-Thought | "Faça pensar passo a passo" | Elucidar tokens intermediários de raciocínio que estendem a computação efetiva do modelo antes de produzir uma resposta final |
| Self-Consistency | "Rode várias vezes" | Amostrar N caminhos de raciocínio diversos com `temperature > 0` e selecionar a resposta final mais comum por voto majoritário |
| Tree-of-Thought | "Deixe explorar opções" | Busca estruturada sobre ramos de raciocínio onde cada solução parcial é avaliada e apenas caminhos promissores são expandidos |
| ReAct | "Pensamento + uso de ferramentas" | Intercalar traços de raciocínio com ações externas (busca, computação, chamadas de API) em um loop Thought-Action-Observation |
| Prompt chaining | "Divida em etapas" | Decompor uma tarefa complexa em prompts sequenciais onde cada saída alimenta a próxima entrada |
| Zero-shot CoT | "Só adicione 'pense passo a passo'" | Anexar uma frase gatilho de raciocínio a um prompt sem nenhum exemplo, confiando na capacidade latente de raciocínio do modelo |

## Leitura complementar

- [Chain-of-Thought Prompting Elicits Reasoning in Large Language Models](https://arxiv.org/abs/2201.11903) -- Wei et al. 2022. O artigo original de CoT do Google Brain. Leia as seções 2-3 para os resultados principais.
- [Self-Consistency Improves Chain of Thought Reasoning in Language Models](https://arxiv.org/abs/2203.11171) -- Wang et al. 2023. O artigo de self-consistency. A Tabela 1 tem todos os números que você precisa.
- [Tree of Thoughts: Deliberate Problem Solving with Large Language Models](https://arxiv.org/abs/2305.10601) -- Yao et al. 2023. Artigo de ToT. Os resultados do Game of 24 na seção 4 são o destaque.
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) -- Yao et al. 2022. A base dos agentes de IA modernos. A Seção 3 explica o loop Thought-Action-Observation.
- [Large Language Models are Zero-Shot Reasoners](https://arxiv.org/abs/2205.11916) -- Kojima et al. 2022. O artigo de "Let's think step by step". Surpreendentemente eficaz para o quão simples é.
- [DSPy: Compiling Declarative Language Model Calls into Self-Improving Pipelines](https://arxiv.org/abs/2310.03714) -- Khattab et al. 2023. Trata prompting como um problema de compilação. Leia se quiser ir além da engenharia de prompt manual.
- [OpenAI — Reasoning models guide](https://platform.openai.com/docs/guides/reasoning) -- orientação do fornecedor sobre quando chain-of-thought se torna um modo de "raciocínio" interno cobrado por token versus um truque no nível do prompt.
- [Lightman et al., "Let's Verify Step by Step" (2023)](https://arxiv.org/abs/2305.20050) -- process reward models (PRM) que avaliam cada passo de uma cadeia; o sinal de supervisão de raciocínio que sucede recompensas apenas de resultado final.
- [Snell et al., "Scaling LLM Test-Time Compute Optimally" (2024)](https://arxiv.org/abs/2408.03314) -- estudo sistemático sobre comprimento de CoT, amostragem de self-consistency e MCTS; para onde "think step by step" vai quando acurácia importa mais que latência.
