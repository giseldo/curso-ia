# Avaliação: Benchmarks, Evals, LM Harness

> Lei de Goodhart: quando uma medida se torna um alvo, ela deixa de ser uma boa medida. Todo laboratório de fronteira manipula benchmarks. As pontuações do MMLU sobem enquanto modelos ainda não conseguem contar de forma confiável o número de R's em "strawberry." A única eval que importa é a SUA eval -- na SUA tarefa, com os SEUS dados.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 10, Lições 01-05 (LLMs do Zero)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um harness de avaliação personalizado que executa benchmarks de múltipla escolha e abertos contra um modelo de linguagem
- Explicar por que benchmarks padrão (MMLU, HumanEval) saturam e falham em diferenciar modelos de fronteira
- Implementar evals específicas de tarefa com métricas adequadas: correspondência exata (exact match), F1, BLEU e pontuação via LLM-as-judge
- Projetar uma suíte de avaliação personalizada direcionada ao seu caso de uso específico em vez de depender apenas de leaderboards públicos

## O problema

O MMLU foi publicado em 2020 com 15.908 perguntas em 57 assuntos. Em três anos, modelos de fronteira o saturaram. O GPT-4 pontuou 86,4%. O Claude 3 Opus pontuou 86,8%. O Llama 3 405B pontuou 88,6%. O leaderboard comprimiu-se em uma faixa de 3 pontos onde as diferenças são ruído estatístico, não lacunas reais de capacidade.

Enquanto isso, esses mesmos modelos falham em tarefas que uma criança de 10 anos resolve sem pensar. O Claude 3.5 Sonnet, pontuando 88,7% no MMLU, inicialmente não conseguia contar as letras em "strawberry" -- uma tarefa que exige zero conhecimento de mundo e zero raciocínio, apenas iteração em nível de caractere. O HumanEval testa geração de código com 164 problemas. Modelos pontuam 90%+ nele enquanto ainda produzem código que quebra em casos de borda que qualquer desenvolvedor júnior pegaria.

A lacuna entre o desempenho em benchmarks e a confiabilidade no mundo real é o problema central da avaliação de LLMs. Benchmarks dizem como um modelo se sai no benchmark. Eles dizem quase nada sobre como esse modelo se sairá na sua tarefa específica, com seus dados específicos, sob seus modos de falha específicos. Se você está construindo um bot de suporte ao cliente, o MMLU é irrelevante. Se você está construindo um assistente de código, o HumanEval cobre apenas geração em nível de função -- não diz nada sobre depuração, refatoração ou explicação de código entre arquivos.

Você precisa de evals personalizadas. Não porque benchmarks sejam inúteis -- eles são úteis para seleção aproximada de modelos -- mas porque a avaliação final deve corresponder exatamente às suas condições de implantação.

## O conceito

### O cenário de avaliação

Existem três categorias de avaliação, cada uma com custo e qualidade de sinal diferentes.

**Benchmarks** são suítes de testes padronizadas. MMLU, HumanEval, SWE-bench, MATH, ARC, HellaSwag. Você roda um modelo contra o benchmark e obtém uma pontuação. A vantagem: todo mundo usa o mesmo teste, então você pode comparar modelos. A desvantagem: modelos e dados de treinamento contaminam cada vez mais esses benchmarks. Laboratórios treinam em dados que incluem perguntas de benchmarks. As pontuações sobem. A capacidade pode não subir.

**Evals personalizadas** são suítes de testes que você constrói para seu caso de uso específico. Você define as entradas, as saídas esperadas e a função de pontuação. Um sumarizador de documentos jurídicos é avaliado em documentos jurídicos. Um gerador de SQL é avaliado no seu esquema de banco de dados. São caras de criar, mas são a única avaliação que prevê o desempenho em produção.

**Evals humanas** usam anotadores pagos para julgar saídas de modelos em critérios como utilidade, correção, fluência e segurança. O padrão-ouro para tarefas abertas onde a pontuação automatizada falha. O Chatbot Arena coletou mais de 2 milhões de votos de preferência humana em mais de 100 modelos. O lado negativo: custo (US$ 0,10-US$ 2,00 por julgamento) e velocidade (horas a dias).

```mermaid
graph TD
    subgraph Eval["Evaluation Landscape"]
        direction LR
        B["Benchmarks\n(MMLU, HumanEval)\nCheap, standardized\nGameable, stale"]
        C["Custom Evals\nYour task, your data\nHighest signal\nExpensive to build"]
        H["Human Evals\n(Chatbot Arena)\nGold standard\nSlow, costly"]
    end

    B -->|"rough model selection"| C
    C -->|"ambiguous cases"| H

    style B fill:#1a1a2e,stroke:#ffa500,color:#fff
    style C fill:#1a1a2e,stroke:#51cf66,color:#fff
    style H fill:#1a1a2e,stroke:#e94560,color:#fff
```

### Por que benchmarks quebram

Três mecanismos fazem com que pontuações de benchmarks deixem de refletir capacidade real.

**Contaminação de dados.** Corpora de treinamento raspam a internet. Perguntas de benchmarks vivem na internet. Modelos veem as respostas durante o treinamento. Isso não é trapaça no sentido tradicional -- laboratórios não incluem dados de benchmarks intencionalmente. Mas a raspagem em escala da web torna quase impossível excluir.

**Ensinar para o teste.** Laboratórios otimizam misturas de treinamento para desempenho em benchmarks. Se 5% da mistura de treinamento é múltipla escolha no estilo MMLU, o modelo aprende o formato e a distribuição de respostas. O MMLU tem múltipla escolha de 4 opções. Modelos aprendem que a distribuição de respostas é aproximadamente uniforme entre A/B/C/D, o que ajuda mesmo quando o modelo não sabe a resposta.

**Saturação.** Quando todo modelo de fronteira pontua 85-90% em um benchmark, o benchmark deixa de discriminar. Os 10-15% restantes de perguntas podem ser ambíguos, rotulados incorretamente ou exigir conhecimento obscuro de domínio. Melhorar de 87% para 89% no MMLU pode significar que o modelo memorizou mais duas perguntas obscuras, não que ficou mais inteligente.

### Perplexidade: uma verificação rápida de saúde

A perplexidade mede o quão surpreso um modelo fica com uma sequência de tokens. Formalmente, é a exponencial da log-verossimilhança negativa média:

```math
\text{PPL} = \exp\left(-\frac{1}{N} \sum_i \log P(\text{token}_i \mid \text{context})\right)
```

Uma perplexidade de 10 significa que o modelo está, em média, tão incerto quanto escolher uniformemente entre 10 opções em cada posição de token. Menor é melhor. O GPT-2 obtém uma perplexidade de ~30 no WikiText-103. O GPT-3 obtém ~20. O Llama 3 8B obtém ~7.

A perplexidade é útil para comparar modelos no mesmo conjunto de testes, mas tem pontos cegos. Um modelo pode ter baixa perplexidade por ser bom em prever padrões comuns enquanto é péssimo em padrões raros, porém importantes. Ela também não diz nada sobre seguimento de instruções, raciocínio ou precisão factual. Use-a como verificação de sanidade, não como veredito final.

### LLM-as-Judge

Use um modelo forte para avaliar a saída de um modelo mais fraco. A ideia é simples: peça ao GPT-4o ou Claude Sonnet para avaliar uma resposta em uma escala de 1 a 5 para correção, utilidade e segurança. Isso custa cerca de US$ 0,01 por julgamento com GPT-4o-mini e correlaciona-se surpreendentemente bem com julgamentos humanos -- cerca de 80% de concordância na maioria das tarefas.

O prompt de pontuação importa mais do que o modelo. Um prompt vago ("Rate this response") produz pontuações ruidosas. Um prompt estruturado com uma rubrica ("Score 5 if the answer is factually correct and cites a source, 4 if correct but unsourced, 3 if partially correct...") produz pontuações consistentes e reproduzíveis.

Modos de falha: modelos juízes exibem viés de posição (preferem a primeira resposta em comparações par a par), viés de verbosidade (preferem respostas mais longas) e autopreferência (o GPT-4 avalia saídas do GPT-4 mais alto do que saídas equivalentes do Claude). Mitigações: randomizar a ordem, normalizar pelo comprimento, usar um juiz diferente do modelo que está sendo avaliado.

### Classificações ELO a partir de comparações par a par

A abordagem do Chatbot Arena. Mostre duas respostas para o mesmo prompt de modelos diferentes. Um humano (ou juiz LLM) escolhe a melhor. A partir de milhares dessas comparações, calcule uma classificação ELO para cada modelo -- o mesmo sistema usado no xadrez.

Vantagens do ELO: ranqueamento relativo é mais confiável que pontuação absoluta, lida graciosamente com empates e converge com menos comparações do que pontuar cada saída de forma independente. No início de 2026, os rankings do Chatbot Arena mostram GPT-4o, Claude 3.5 Sonnet e Gemini 1.5 Pro dentro de 20 pontos ELO entre si no topo.

```mermaid
graph LR
    subgraph ELO["ELO Rating Pipeline"]
        direction TB
        P["Prompt"] --> MA["Model A Output"]
        P --> MB["Model B Output"]
        MA --> J["Judge\n(Human or LLM)"]
        MB --> J
        J --> W["A Wins / B Wins / Tie"]
        W --> E["ELO Update\nK=32"]
    end

    style P fill:#1a1a2e,stroke:#0f3460,color:#fff
    style J fill:#1a1a2e,stroke:#e94560,color:#fff
    style E fill:#1a1a2e,stroke:#51cf66,color:#fff
```

### Frameworks de Eval

**lm-evaluation-harness** (EleutherAI): o framework de avaliação de código aberto padrão. Suporta mais de 200 benchmarks. Execute qualquer modelo do Hugging Face contra MMLU, HellaSwag, ARC, etc. com um comando. Usado pelo Open LLM Leaderboard.

**RAGAS**: framework de avaliação específico para pipelines RAG. Mede fidelidade (faithfulness: a resposta corresponde ao contexto recuperado?), relevância (o contexto recuperado é relevante para a pergunta?) e correção da resposta.

**promptfoo**: eval orientada por configuração para engenharia de prompts. Defina casos de teste em YAML, execute contra múltiplos modelos, obtenha um relatório de passa/falha. Útil para testes de regressão de prompts -- garanta que uma alteração de prompt não quebre casos de teste existentes.

### Construindo evals personalizadas

A única eval que importa para produção. O processo:

1. **Definir a tarefa.** O que exatamente o modelo deve fazer? Seja preciso. "Responder perguntas" é vago demais. "Dado um e-mail de reclamação de cliente, extrair o nome do produto, categoria do problema e sentimento" é uma tarefa que você pode avaliar.

2. **Criar casos de teste.** Mínimo de 50 para uma eval de protótipo, 200+ para produção. Cada caso de teste é um par (entrada, saída_esperada). Inclua casos de borda: entradas vazias, entradas adversariais, entradas ambíguas, entradas em outros idiomas.

3. **Definir a pontuação.** Correspondência exata para saídas estruturadas. BLEU/ROUGE para similaridade de texto. LLM-as-judge para qualidade aberta. F1 para tarefas de extração. Combine múltiplas métricas com pesos.

4. **Automatizar.** Toda eval roda com um comando. Sem etapas manuais. Armazene resultados em um formato que permita comparação ao longo do tempo.

5. **Acompanhar ao longo do tempo.** Uma pontuação de eval não significa nada isoladamente. Você precisa da linha de tendência. A pontuação melhorou após a última alteração de prompt? Regrediu após trocar de modelo? Versione sua eval junto com seus prompts.

| Tipo de Eval | Custo por julgamento | Concordância com humanos | Melhor para |
|-----------|------------------|----------------------|----------|
| Exact match | ~US$ 0 | 100% (quando aplicável) | Saída estruturada, classificação |
| BLEU/ROUGE | ~US$ 0 | ~60% | Tradução, sumarização |
| LLM-as-judge | ~US$ 0,01 | ~80% | Geração aberta |
| Eval humana | US$ 0,10-US$ 2,00 | N/A (é o ground truth) | Tarefas ambíguas, de alto risco |

```figure
perplexity-loss
```

## Construa na prática

### Passo 1: Um framework mínimo de Eval

Defina as abstrações centrais. Um caso de eval tem uma entrada, uma saída esperada e um dicionário opcional de metadados. Um pontuador recebe uma predição e uma referência e retorna uma pontuação entre 0 e 1.

```python
import json
from collections import Counter

class EvalCase:
    def __init__(self, input_text, expected, metadata=None):
        self.input_text = input_text
        self.expected = expected
        self.metadata = metadata or {}

class EvalSuite:
    def __init__(self, name, cases, scorers):
        self.name = name
        self.cases = cases
        self.scorers = scorers

    def run(self, model_fn):
        results = []
        for case in self.cases:
            prediction = model_fn(case.input_text)
            scores = {}
            for scorer_name, scorer_fn in self.scorers.items():
                scores[scorer_name] = scorer_fn(prediction, case.expected)
            results.append({
                "input": case.input_text,
                "expected": case.expected,
                "prediction": prediction,
                "scores": scores,
            })
        return results
```

### Passo 2: Funções de pontuação

Construa exact match, token F1 e um pontuador LLM-as-judge simulado.

```python
def exact_match(prediction, expected):
    return 1.0 if prediction.strip().lower() == expected.strip().lower() else 0.0

def token_f1(prediction, expected):
    pred_tokens = set(prediction.lower().split())
    exp_tokens = set(expected.lower().split())
    if not pred_tokens or not exp_tokens:
        return 0.0
    common = pred_tokens & exp_tokens
    precision = len(common) / len(pred_tokens)
    recall = len(common) / len(exp_tokens)
    if precision + recall == 0:
        return 0.0
    return 2 * (precision * recall) / (precision + recall)

def llm_judge_simulated(prediction, expected):
    pred_words = set(prediction.lower().split())
    exp_words = set(expected.lower().split())
    if not exp_words:
        return 0.0
    overlap = len(pred_words & exp_words) / len(exp_words)
    length_penalty = min(1.0, len(prediction) / max(len(expected), 1))
    return round(overlap * 0.7 + length_penalty * 0.3, 3)
```

### Passo 3: Sistema de classificação ELO

Implemente comparações par a par com atualizações ELO. Esse é exatamente o sistema que o Chatbot Arena usa para ranquear modelos.

```python
class ELOTracker:
    def __init__(self, k=32, initial_rating=1500):
        self.ratings = {}
        self.k = k
        self.initial_rating = initial_rating
        self.history = []

    def _ensure_player(self, name):
        if name not in self.ratings:
            self.ratings[name] = self.initial_rating

    def expected_score(self, rating_a, rating_b):
        return 1 / (1 + 10 ** ((rating_b - rating_a) / 400))

    def record_match(self, player_a, player_b, outcome):
        self._ensure_player(player_a)
        self._ensure_player(player_b)

        ea = self.expected_score(self.ratings[player_a], self.ratings[player_b])
        eb = 1 - ea

        if outcome == "a":
            sa, sb = 1.0, 0.0
        elif outcome == "b":
            sa, sb = 0.0, 1.0
        else:
            sa, sb = 0.5, 0.5

        self.ratings[player_a] += self.k * (sa - ea)
        self.ratings[player_b] += self.k * (sb - eb)

        self.history.append({
            "a": player_a, "b": player_b,
            "outcome": outcome,
            "rating_a": round(self.ratings[player_a], 1),
            "rating_b": round(self.ratings[player_b], 1),
        })

    def leaderboard(self):
        return sorted(self.ratings.items(), key=lambda x: -x[1])
```

### Passo 4: Cálculo de perplexidade

Calcule a perplexidade usando probabilidades de token. Na prática, você as obteria dos logits do modelo. Aqui simulamos com uma distribuição de probabilidade.

```python
import numpy as np

def perplexity(log_probs):
    if not log_probs:
        return float("inf")
    avg_neg_log_prob = -np.mean(log_probs)
    return float(np.exp(avg_neg_log_prob))

def token_log_probs_simulated(text, model_quality=0.8):
    np.random.seed(hash(text) % 2**31)
    tokens = text.split()
    log_probs = []
    for i, token in enumerate(tokens):
        base_prob = model_quality
        if len(token) > 8:
            base_prob *= 0.6
        if i == 0:
            base_prob *= 0.7
        prob = np.clip(base_prob + np.random.normal(0, 0.1), 0.01, 0.99)
        log_probs.append(float(np.log(prob)))
    return log_probs
```

### Passo 5: Agregar resultados

Calcule estatísticas resumidas em uma execução de eval: média, mediana, taxa de aprovação em um limiar e detalhamentos por métrica.

```python
def summarize_results(results, threshold=0.8):
    all_scores = {}
    for r in results:
        for metric, score in r["scores"].items():
            all_scores.setdefault(metric, []).append(score)

    summary = {}
    for metric, scores in all_scores.items():
        arr = np.array(scores)
        summary[metric] = {
            "mean": round(float(np.mean(arr)), 3),
            "median": round(float(np.median(arr)), 3),
            "std": round(float(np.std(arr)), 3),
            "min": round(float(np.min(arr)), 3),
            "max": round(float(np.max(arr)), 3),
            "pass_rate": round(float(np.mean(arr >= threshold)), 3),
            "n": len(scores),
        }
    return summary

def print_summary(summary, suite_name="Eval"):
    print(f"\n{'=' * 60}")
    print(f"  {suite_name} Summary")
    print(f"{'=' * 60}")
    for metric, stats in summary.items():
        print(f"\n  {metric}:")
        print(f"    Mean:      {stats['mean']:.3f}")
        print(f"    Median:    {stats['median']:.3f}")
        print(f"    Std:       {stats['std']:.3f}")
        print(f"    Range:     [{stats['min']:.3f}, {stats['max']:.3f}]")
        print(f"    Pass rate: {stats['pass_rate']:.1%} (threshold >= 0.8)")
        print(f"    N:         {stats['n']}")
```

### Passo 6: Executar o pipeline completo

Conecte tudo. Defina uma tarefa, crie casos de teste, simule dois modelos, execute evals, calcule ELO a partir de comparações par a par e imprima o leaderboard.

```python
def demo_model_good(prompt):
    responses = {
        "What is the capital of France?": "Paris",
        "What is 2 + 2?": "4",
        "Who wrote Hamlet?": "William Shakespeare",
        "What language is PyTorch written in?": "Python and C++",
        "What is the boiling point of water?": "100 degrees Celsius",
    }
    return responses.get(prompt, "I don't know")

def demo_model_bad(prompt):
    responses = {
        "What is the capital of France?": "Paris is the capital city of France",
        "What is 2 + 2?": "The answer is four",
        "Who wrote Hamlet?": "Shakespeare",
        "What language is PyTorch written in?": "Python",
        "What is the boiling point of water?": "212 Fahrenheit",
    }
    return responses.get(prompt, "Unknown")

cases = [
    EvalCase("What is the capital of France?", "Paris"),
    EvalCase("What is 2 + 2?", "4"),
    EvalCase("Who wrote Hamlet?", "William Shakespeare"),
    EvalCase("What language is PyTorch written in?", "Python and C++"),
    EvalCase("What is the boiling point of water?", "100 degrees Celsius"),
]

suite = EvalSuite(
    name="General Knowledge",
    cases=cases,
    scorers={
        "exact_match": exact_match,
        "token_f1": token_f1,
        "llm_judge": llm_judge_simulated,
    },
)

results_good = suite.run(demo_model_good)
results_bad = suite.run(demo_model_bad)

print_summary(summarize_results(results_good), "Model A (concise)")
print_summary(summarize_results(results_bad), "Model B (verbose)")
```

O modelo "bom" dá respostas exatas. O modelo "ruim" dá paráfrases prolixas. O exact match pune severamente o modelo prolixo. O token F1 e o LLM-as-judge são mais tolerantes. Isso ilustra por que a escolha da métrica importa: o mesmo modelo parece ótimo ou terrível dependendo de como você o pontua.

### Passo 7: Torneio ELO

Execute comparações par a par entre modelos ao longo de múltiplas rodadas.

```python
elo = ELOTracker(k=32)

for case in cases:
    pred_a = demo_model_good(case.input_text)
    pred_b = demo_model_bad(case.input_text)

    score_a = token_f1(pred_a, case.expected)
    score_b = token_f1(pred_b, case.expected)

    if score_a > score_b:
        outcome = "a"
    elif score_b > score_a:
        outcome = "b"
    else:
        outcome = "tie"

    elo.record_match("model_a_concise", "model_b_verbose", outcome)

print("\nELO Leaderboard:")
for name, rating in elo.leaderboard():
    print(f"  {name}: {rating:.0f}")
```

### Passo 8: Comparação de perplexidade

Compare a perplexidade entre "modelos" de diferentes níveis de qualidade.

```python
test_text = "The quick brown fox jumps over the lazy dog in the garden"

for quality, label in [(0.9, "Strong model"), (0.7, "Medium model"), (0.4, "Weak model")]:
    log_probs = token_log_probs_simulated(test_text, model_quality=quality)
    ppl = perplexity(log_probs)
    print(f"  {label} (quality={quality}): perplexity = {ppl:.2f}")
```

## Use na prática

### lm-evaluation-harness (EleutherAI)

A ferramenta padrão para executar benchmarks em qualquer modelo.

```python
# pip install lm-eval
# Linha de comando:
# lm_eval --model hf --model_args pretrained=meta-llama/Llama-3.1-8B --tasks mmlu --batch_size 8

# API Python:
# import lm_eval
# results = lm_eval.simple_evaluate(
#     model="hf",
#     model_args="pretrained=meta-llama/Llama-3.1-8B",
#     tasks=["mmlu", "hellaswag", "arc_easy"],
#     batch_size=8,
# )
# print(results["results"])
```

### promptfoo

Eval orientada por configuração para engenharia de prompts. Defina testes em YAML e execute contra múltiplos provedores.

```yaml
# promptfoo.yaml
providers:
  - openai:gpt-4o-mini
  - anthropic:claude-3-haiku

prompts:
  - "Answer in one word: {{question}}"

tests:
  - vars:
      question: "What is the capital of France?"
    assert:
      - type: contains
        value: "Paris"
  - vars:
      question: "What is 2 + 2?"
    assert:
      - type: equals
        value: "4"
```

### RAGAS para avaliação de RAG

```python
# pip install ragas
# from ragas import evaluate
# from ragas.metrics import faithfulness, answer_relevancy, context_precision
#
# result = evaluate(
#     dataset,
#     metrics=[faithfulness, answer_relevancy, context_precision],
# )
# print(result)
```

O RAGAS mede o que evals genéricas perdem: se a resposta do modelo está ancorada no contexto recuperado, não apenas se a resposta está "correta" em abstrato.

## Entregue

Esta lição produz `outputs/prompt-eval-designer.md` -- um prompt reutilizável que projeta suítes de eval personalizadas para qualquer tarefa. Dê a ele uma descrição da tarefa e ele gera casos de teste, funções de pontuação e uma recomendação de limiar de aprovação/reprovação.

Ela também produz `outputs/skill-llm-evaluation.md` -- um framework de decisão para escolher a estratégia de avaliação certa com base no seu tipo de tarefa, orçamento e requisitos de latência.

## Exercícios

1. Adicione um pontuador de "consistência" que executa a mesma entrada pelo modelo 5 vezes e mede com que frequência as saídas coincidem. Respostas inconsistentes em entradas determinísticas revelam prompts frágeis ou configurações de temperatura alta.

2. Estenda o rastreador ELO para suportar múltiplas funções de juiz (exact match, F1, LLM-as-judge) e ponderá-las. Compare como o leaderboard muda quando você dá peso alto para exact match versus peso alto para F1.

3. Construa uma suíte de eval para uma tarefa específica: classificação de e-mails em 5 categorias. Crie 100 casos de teste com exemplos diversos incluindo casos de borda (e-mails que poderiam pertencer a múltiplas categorias, e-mails vazios, e-mails em outros idiomas). Meça como diferentes "modelos" (baseado em regras, correspondência de palavras-chave, LLM simulado) se saem.

4. Implemente detecção de contaminação: dado um conjunto de perguntas de eval e um corpus de treinamento, verifique qual porcentagem das perguntas de eval (ou paráfrases próximas) aparece nos dados de treinamento. É assim que pesquisadores auditam a validade de benchmarks.

5. Construa uma ferramenta "model diff". Dados resultados de eval de duas versões de modelo, destaque quais casos de teste específicos melhoraram, quais regrediram e quais permaneceram iguais. Esse é o equivalente de eval a um code diff -- essencial para entender se uma mudança ajudou ou prejudicou.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| MMLU | "O benchmark" | Massive Multitask Language Understanding -- 15.908 perguntas de múltipla escolha em 57 assuntos, saturado acima de 88% até 2025 |
| HumanEval | "Eval de código" | 164 problemas de preenchimento de funções Python da OpenAI, testa apenas geração isolada de funções |
| SWE-bench | "Eval real de programação" | 2.294 issues do GitHub de 12 repositórios Python, mede correção de bugs ponta a ponta incluindo geração de testes |
| Perplexidade | "Quão confuso o modelo está" | $\exp(-\mathop{\mathrm{avg}}(\log P(\text{token}_i \text{ dado o contexto})))$ -- menor significa que o modelo atribui maior probabilidade aos tokens reais |
| Classificação ELO | "Ranking de xadrez para modelos" | Uma classificação relativa de habilidade calculada a partir de registros par a par de vitórias/derrotas, usada pelo Chatbot Arena para ranquear mais de 100 modelos |
| LLM-as-judge | "Usar IA para avaliar IA" | Um modelo forte pontua as saídas de um modelo mais fraco contra uma rubrica, ~80% de concordância com juízes humanos a ~US$ 0,01/julgamento |
| Contaminação de dados | "O modelo viu a prova" | Dados de treinamento incluem perguntas de benchmarks, inflando pontuações sem melhorar a capacidade real |
| Suíte de eval | "Um monte de testes" | Uma coleção versionada de triplas (entrada, saída_esperada, pontuador) que medem uma capacidade específica |
| Taxa de aprovação | "Qual porcentagem ele acerta" | Fração de casos de eval pontuando acima de um limiar -- mais acionável que a pontuação média porque mede confiabilidade |
| Chatbot Arena | "Site de ranking de modelos" | Plataforma da LMSYS com mais de 2M de votos de preferência humana, produzindo o leaderboard de LLM mais confiável via classificações ELO |

## Leitura adicional

- [Hendrycks et al., 2021 -- "Measuring Massive Multitask Language Understanding"](https://arxiv.org/abs/2009.03300) -- o artigo do MMLU, ainda o benchmark de LLM mais citado apesar da saturação
- [Chen et al., 2021 -- "Evaluating Large Language Models Trained on Code"](https://arxiv.org/abs/2107.03374) -- o artigo do HumanEval da OpenAI, que estabeleceu a metodologia de avaliação de geração de código
- [Zheng et al., 2023 -- "Judging LLM-as-a-Judge"](https://arxiv.org/abs/2306.05685) -- análise sistemática do uso de LLMs para avaliar LLMs, incluindo achados sobre viés de posição e viés de verbosidade
- [Arena (antigo LMSYS Chatbot Arena)](https://arena.ai/leaderboard) -- plataforma colaborativa de comparação de modelos com mais de 2M de votos, o ranking de LLM mais confiável do mundo real
