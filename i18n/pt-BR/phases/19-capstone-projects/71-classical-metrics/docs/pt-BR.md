# Métricas Clássicas

> BLEU, ROUGE-L, F1, exact-match, acurácia. Cinco métricas que ainda respondem pela maioria dos números publicados de avaliação de LLMs. Implemente cada uma a partir dos primeiros princípios para saber o que o número realmente significa.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fundamentos da Trilha B da Fase 19, lição 70
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Implementar exact-match, F1 e acurácia em nível de token com regras explícitas de tokenização.
- Implementar BLEU-4 do zero: precisão modificada de n-gramas, média geométrica para n de 1 a 4 e penalidade de brevidade.
- Implementar ROUGE-L usando a maior subsequência comum (LCS), com combinação F-beta de precisão e revocação (recall).
- Despachar pelo campo `metric_name` da lição 70 para que o executor (runner) permaneça agnóstico à métrica.
- Fixar o comportamento com vetores de referência extraídos de exemplos resolvidos, e não de uma biblioteca de terceiros.

```figure
cd-bleu-overlap
```

## Por que reimplementar

Você vai ler artigos que reportam BLEU 28.3 e outros que reportam BLEU 0.283. Vai encontrar pontuações de ROUGE-L que diferem em dez pontos entre duas bibliotecas porque uma converte para minúsculas e a outra não. A maneira mais rápida de parar de se confundir é escrever as métricas você mesmo e, então, apontar para a linha onde o tokenizador é decidido e a linha onde a suavização é aplicada. Depois disso, comparar números entre artigos passa a ser uma questão de ler a configuração da métrica, e não de discutir sobre bibliotecas.

A biblioteca padrão mais o numpy são suficientes. BLEU é contagem e um corte (clamp). ROUGE-L é programação dinâmica. F1 é uma interseção de conjuntos sobre tokens. A parte mais difícil é escolher um tokenizador e se comprometer com ele.

## Tokenização

O tokenizador é `re.findall(r"\w+", text.lower())`. Minúsculas, sequências de caracteres de palavra (letras, dígitos e sublinhado), descartando todo o resto. Toda métrica nesta lição usa exatamente este tokenizador. O executor não tem escolha. Se você trocar de tokenizador, estará rodando um benchmark diferente.

```python
TOKEN_RE = re.compile(r"\w+", re.UNICODE)
def tokenize(text):
    return TOKEN_RE.findall(text.lower())
```

Esta é uma simplificação deliberada. Configurações de produção vão se importar com CJK, contrações e identificadores de código. O ponto da lição é que o tokenizador é um contrato, não um ajuste arbitrário.

## Exact match

```python
def exact_match(pred, targets):
    return float(any(pred.strip() == t.strip() for t in targets))
```

Retorna 1.0 ou 0.0 por tarefa. O agregado sobre um conjunto de dados é a média. Este é o carro-chefe para tarefas de aritmética, múltipla escolha (MCQ) e classificação curta.

## F1 em nível de token

Monte o multiconjunto (multiset) de tokens para a predição e para o alvo. A precisão é a interseção dos multiconjuntos dividida pelo multiconjunto da predição. A revocação (recall) é a mesma interseção dividida pelo multiconjunto do alvo. F1 é a média harmônica. A implementação trata os casos extremos de predição vazia e alvo vazio.

```mermaid
flowchart LR
    A[pred text] -->|tokenize| P[pred tokens]
    B[target text] -->|tokenize| T[target tokens]
    P --> X[multiset intersection]
    T --> X
    X --> PR[precision = inter / pred]
    X --> RE[recall = inter / target]
    PR --> F[F1 = 2 P R / P + R]
    RE --> F
```

Para tarefas com múltiplos alvos, pegamos o maior F1 sobre a lista de alvos. Isso corresponde ao comportamento no estilo SQuAD amplamente reportado na literatura.

## BLEU-4

BLEU é a métrica canônica de tradução automática e ainda aparece em trabalhos de sumarização. A formulação que usamos é o BLEU-4 em nível de sentença, pontuado por par de predição e referência, com a penalidade de brevidade padrão e suavização aditiva de um (additive-one) nas contagens modificadas de n-gramas, para que um único 4-grama ausente não zere a pontuação.

Para cada par candidato-referência, contamos a precisão modificada de n-gramas para n igual a 1, 2, 3 e 4. A precisão modificada limita (clip) a contagem de n-gramas do candidato pela contagem máxima daquele n-grama em qualquer referência, de modo que um candidato não consiga inflar a pontuação repetindo uma mesma frase. A média geométrica entre as quatro precisões é multiplicada pela penalidade de brevidade.

```mermaid
flowchart TD
    A[candidate tokens] --> B[count n-grams n=1..4]
    R[reference tokens] --> C[max count per n-gram]
    B --> D[clipped n-gram count]
    C --> D
    D --> E[modified precision p_n]
    A --> F[candidate length c]
    R --> G[reference length r]
    F --> BP[BP = 1 if c>=r else exp 1 - r/c]
    G --> BP
    E --> M[geometric mean of p_n]
    M --> S[BLEU = BP * geo mean]
    BP --> S
```

A regra de suavização é a que Lin e Och chamaram de método 1: somar um tanto ao numerador quanto ao denominador de cada precisão de n-grama antes de aplicar o logaritmo. Isso evita `log 0` quando uma referência não tem nenhum 4-grama correspondente e permanece próximo ao valor sem suavização em candidatos longos.

## ROUGE-L

ROUGE-L compara a maior subsequência comum (longest common subsequence — LCS) das sequências de tokens do candidato e da referência. A LCS captura a ordem das palavras sem forçar contiguidade, razão pela qual é a métrica padrão para sumarização. Calculamos o comprimento da LCS com uma tabela padrão de programação dinâmica, depois derivamos a revocação como `lcs / comprimento da referência`, a precisão como `lcs / comprimento do candidato`, e combinamos com F-beta onde beta é igual a um para a forma simétrica F1.

```python
def lcs_length(a, b):
    n, m = len(a), len(b)
    dp = numpy.zeros((n + 1, m + 1), dtype=int)
    for i in range(n):
        for j in range(m):
            if a[i] == b[j]:
                dp[i+1, j+1] = dp[i, j] + 1
            else:
                dp[i+1, j+1] = max(dp[i+1, j], dp[i, j+1])
    return int(dp[n, m])
```

A tabela numpy torna a implementação legível; listas puras em Python também funcionariam. Tarefas que optam por ROUGE-L pagam o custo $O(n m)$ por tarefa. Para comprimentos típicos de resumo, isso fica abaixo de um milissegundo.

## Acurácia

Para tarefas de classificação, a acurácia se reduz ao exact-match: a predição pontua 1 se corresponder a qualquer alvo normalizado na lista. Nós a expomos como uma função separada para que o despachante possa despachar por `metric_name` sem passar por comparações de strings dentro do executor.

## Contrato de despacho

O ponto de entrada único é `score(metric_name, prediction, targets)`. Ele retorna um float em `[0, 1]`. O executor não faz ramificações por nome de métrica. Ele repassa a chamada e grava o resultado. Essa é a superfície que a lição 75 vai conectar à especificação de tarefa da lição 70.

```python
def score(metric_name, pred, targets):
    if metric_name == "exact_match":
        return exact_match(pred, targets)
    if metric_name == "f1":
        return max(f1_score(pred, t) for t in targets)
    if metric_name == "bleu_4":
        return max(bleu4(pred, t) for t in targets)
    if metric_name == "rouge_l":
        return max(rouge_l(pred, t) for t in targets)
    if metric_name == "accuracy":
        return accuracy(pred, targets)
    raise ValueError(f"unknown metric_name: {metric_name}")
```

`code_exec` é tratado na lição 72 e encaixado no despachante lá.

## O que esta lição não faz

Ela não chama um modelo. Não normaliza gerações além do que as regras de pós-processamento da lição 70 já fizeram. Não calcula intervalos de confiança. Não faz BLEURT ou BERTScore (esses precisam de um modelo e vivem em outra lição). O ponto é a base: cinco métricas, um tokenizador, uma tabela de despacho.

## Como ler o código

`main.py` define cada métrica como uma função livre mais o despachante. Os vetores de referência ficam no bloco `_reference_examples` no final do arquivo. A demonstração executa o despachante contra oito exemplos e imprime as pontuações por métrica. Os testes em `code/tests/test_metrics.py` fixam os vetores de referência e estressam todos os casos extremos (predição vazia, referência vazia, nenhum token em comum, correspondência exata, corte de frase repetida).

Leia `main.py` de cima para baixo. As funções estão ordenadas por complexidade. `exact_match` e `accuracy` têm uma linha cada. `f1` tem seis linhas. BLEU e ROUGE-L são as partes pesadas e incluem comentários detalhados sobre a regra de suavização e a recorrência da LCS.

## Indo além

As métricas clássicas são necessárias, não suficientes. Elas recompensam sobreposição superficial e ignoram o significado. A solução é adicionar métricas baseadas em modelo por cima (BLEURT, BERTScore, GEval) assim que você confiar na base clássica. Isso é assunto de uma lição posterior. Por enquanto: faça essas cinco funcionarem, fixe-as com testes, e você terá uma pilha de métricas auditável, rápida e reproduzível.
