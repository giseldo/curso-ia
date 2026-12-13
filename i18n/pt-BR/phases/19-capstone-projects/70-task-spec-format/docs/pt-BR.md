# Formato de especificação de tarefas

> Um harness de avaliação é tão bom quanto o contrato que suas tarefas respeitam. Congele o formato JSONL e o vocabulário de métricas antes de escrever uma única função de pontuação.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fundamentos da Phase 19 Track B
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Definir um esquema de registro de tarefa em JSONL que cubra aritmética, múltipla escolha, execução de código, classificação e sumarização de texto livre em um único formato.
- Fixar um vocabulário fechado de nomes de métricas para que as lições seguintes (71-73) possam despachar a partir de um único campo.
- Especificar exemplos few-shot e regras de pós-processamento como parte da tarefa, e não do runner, para que o mesmo prompt produza o mesmo alvo entre modelos.
- Implementar um validador estrito que rejeite registros malformados antes que cheguem ao runner.
- Entregar um conjunto de fixture com 10 tarefas que exercite cada ramo da especificação, para que o validador tenha algo real para processar.

```figure
ci-task-spec-gate
```

## Por que uma especificação congelada

Uma base de código de pesquisa acumula scripts de avaliação mais rápido do que acumula testes. Seis meses depois, cada notebook tem seu próprio formato JSON, cada métrica foi reimplementada duas vezes e nada pode ser comparado entre execuções. A correção é entediante. Escolha um esquema. Escreva um validador. Rejeite todo o resto. É isso que esta lição faz.

O formato toma emprestadas ideias de harnesses no estilo BIG-bench, HELM e lm-eval, mas os nomes dos campos são nossos. Cada campo tem um único dono. O runner lê a tarefa. A métrica lê os alvos. A etapa de pós-processamento normaliza a geração. Nenhum campo é mutável no meio do pipeline.

## O formato do registro

Uma tarefa é um objeto JSON em uma única linha. O harness lê `tasks.jsonl` e valida cada linha de forma independente. Uma linha ruim aborta aquele registro, não a execução.

```json
{
  "task_id": "arith_001",
  "category": "arithmetic",
  "prompt": "Compute the result. Question: 17 + 24\nAnswer:",
  "targets": ["41"],
  "metric_name": "exact_match",
  "few_shot_examples": [
    {"prompt": "Question: 2 + 2\nAnswer:", "completion": "4"}
  ],
  "post_process": "strip_whitespace",
  "metadata": {"difficulty": "easy"}
}
```

Os campos obrigatórios são `task_id`, `category`, `prompt`, `targets`, `metric_name`, `post_process`. `few_shot_examples` e `metadata` são opcionais. Campos desconhecidos no nível superior fazem a validação falhar.

## Regras dos campos

`task_id` é uma string sem espaços em branco. O validador exige unicidade ao longo do arquivo.

`category` é uma entre `arithmetic`, `mcq`, `code_exec`, `classification`, `summary`. A categoria restringe quais pares de métrica e pós-processamento são válidos. Uma tarefa `code_exec` deve usar `metric_name = code_exec` e uma tarefa `mcq` deve usar `metric_name = exact_match` contra um alvo de uma única letra.

`prompt` é uma string não vazia. O validador proíbe espaços em branco no final e rejeita registros que já contenham um bloco few-shot no corpo do prompt. A renderização do few-shot acontece no runner, não no autor.

`targets` é uma lista não vazia de strings. Para `exact_match`, qualquer elemento que coincida conta. Para `f1` e `rouge_l`, vence o alvo de maior pontuação. Para `mcq`, a lista tem exatamente um elemento.

`metric_name` é um entre `exact_match`, `f1`, `bleu_4`, `rouge_l`, `accuracy`, `code_exec`. O vocabulário é fechado. Uma nova métrica exige uma nova lição e uma nova entrada aqui.

`few_shot_examples` é uma lista de pares `{prompt, completion}`. O validador limita a lista a oito entradas para manter os prompts limitados.

`post_process` é um entre `none`, `strip_whitespace`, `lower`, `extract_letter`, `extract_code_block`, `extract_first_line`. Cada regra tem um único comportamento determinístico. O validador proíbe combinar regras.

## Comportamento do validador

```mermaid
flowchart TD
    A[read tasks.jsonl] --> B[parse line as JSON]
    B -->|error| Z[record error, continue]
    B --> C[check required fields]
    C -->|missing| Z
    C --> D[check field types]
    D -->|bad type| Z
    D --> E[check category-metric pair]
    E -->|illegal| Z
    E --> F[check task_id uniqueness]
    F -->|dup| Z
    F --> G[append to validated set]
    Z --> H{more lines?}
    G --> H
    H -->|yes| B
    H -->|no| I[return validated, errors]
```

O validador retorna duas listas: registros validados e registros de erro com a linha infratora, a regra violada e o campo em falta. O runner se recusa a iniciar se a lista de erros não estiver vazia, a menos que a flag explícita `--allow-bad-tasks` esteja definida.

## Renderização do few-shot

O runner concatena os exemplos few-shot à frente do prompt, com uma linha em branco como separador. O mesmo caminho de código roda para todo modelo, então a única fonte de variância é o próprio modelo. Os autores escrevem os exemplos uma vez, não uma vez por provedor.

```python
def render(task):
    parts = []
    for ex in task.get("few_shot_examples", []):
        parts.append(ex["prompt"] + " " + ex["completion"])
    parts.append(task["prompt"])
    return "\n\n".join(parts)
```

## Regras de pós-processamento

A etapa de pós-processamento roda depois da geração e antes da métrica. É determinística e sem estado.

- `none` retorna a string inalterada.
- `strip_whitespace` remove espaços em branco no início e no fim.
- `lower` converte a string para minúsculas.
- `extract_letter` retorna o primeiro caractere que casa com `[A-E]`, usado em MCQ.
- `extract_code_block` retorna o corpo do primeiro bloco cercado por três crases, usado em code-exec.
- `extract_first_line` retorna a primeira linha não vazia, usado na classificação de sumários.

Uma tarefa que precise de uma regra fora desta lista pertence a uma nova lição.

## O que esta lição não faz

Ela não pontua. Não chama um modelo. Não executa código. Isso vem nas lições 71, 72 e 75. Esta lição congela o contrato que todas elas respeitam.

A fixture de 10 tarefas cobre dois itens de aritmética, dois de MCQ, dois de code-exec, dois de classificação e dois de sumarização. O validador passa em todos os 10. Uma fixture separada (`tasks_bad.jsonl`) viola todas as regras e o validador retorna exatamente essa quantidade de erros.

## Como ler o código

`main.py` define `TaskSpec`, `validate_task`, `validate_file` e um ponto de entrada de CLI. O carregador de fixtures é `load_fixtures`. Os auxiliares de renderização e pós-processamento ficam ao lado da validação para que o runner da lição 75 importe um único módulo.

Leia `main.py` de cima a baixo. Depois leia `code/tests/test_spec.py`. Os testes fixam cada regra de validação e cada comportamento de pós-processamento. A demo no final de `main.py` valida a fixture incluída e imprime um resumo.

## Indo além

Suítes de avaliação reais ganham categorias do jeito que esquemas ganham colunas. O movimento sóbrio é recusar-se a adicionar uma categoria sem adicionar também uma métrica, uma regra de pós-processamento e pelo menos uma tarefa de fixture. Trate a especificação como uma migração de banco de dados. Toda mudança é revisada, versionada e acompanhada de testes. O validador desta lição é o portão.
