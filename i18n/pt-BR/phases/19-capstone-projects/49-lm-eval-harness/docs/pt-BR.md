# Harness de Avaliação de Modelos de Linguagem

> Um harness de avaliação de modelos de linguagem é o código que executa um modelo contra um conjunto fixo de tarefas e reporta pontuações comparáveis: a definição da tarefa, a métrica, o executor (runner) e o ranking (leaderboard) em um formato curto e intercambiável. Nesta lição você constrói um pequeno harness de avaliação de LM do zero, no mesmo formato do lm-evaluation-harness da EleutherAI. Um modelo que vai bem em uma tarefa que você não consegue definir é um modelo que vai bem por acidente.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 19 lições 42 a 45
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Definir uma tarefa como um arquivo JSONL com `prompt`, `targets`, `metric` e `extras` opcionais por exemplo.
- Implementar cinco métricas: correspondência exata (`exact_match`), rouge-l F1, verificação executável (`code_exec`), múltipla escolha (`multiple_choice`) e contém substring (`substring_contains`).
- Construir um executor que agrupa exemplos por tarefa em lotes e despacha para um adaptador de modelo intercambiável.
- Emitir um JSON de ranking (`leaderboard.json`) com pontuações por tarefa, latência e uma média geral reproduzível.

## O problema

Um novo modelo de linguagem aparece toda semana. A promessa de marketing é que ele vai muito bem. A pergunta honesta é: vai bem em quê? A resposta honesta é o ranking que você mesmo escreveu, porque o ranking do fornecedor é aquele para o qual ele ajustou o modelo.

Sem um harness no seu repositório, você compara dois modelos por intuição. Com um harness, você os compara por pontuação em um conjunto fixo de tarefas com uma métrica fixa, em uma saída JSON que pode ser comparada via diff. O harness é o contrato entre a execução de ontem e a execução de hoje. Sem ele, regressões vão para produção.

A armadilha é ajustar demais o harness a um único modelo. A solução é manter toda escolha específica de modelo fora do harness: o harness é pequeno o bastante para ser lido em quinze minutos, as tarefas são pequenas o bastante para ficarem no repositório, as métricas são escritas do zero para que um colega possa auditá-las, e o adaptador é o único lugar onde vive código específico de modelo. Troque o adaptador, o ranking muda; troque as tarefas, o ranking muda. Nada mais deve mudar.

## O conceito

```mermaid
flowchart TD
  tasks[task JSONLs: prompt, targets, metric, extras] --> loader[load_all_tasks]
  loader --> runner[run_leaderboard]
  runner --> adapter[ModelAdapter.generate batch]
  adapter --> metrics[METRIC_FNS dispatch by name]
  metrics --> scores[per example score]
  scores --> board[Leaderboard: per task + overall]
  board --> out[leaderboard.json]
```

### Especificação da tarefa

Cada exemplo é uma linha JSONL:

```json
{"id": "arith-00", "prompt": "compute: 2 + 2", "targets": ["4"], "metric": "exact_match"}
```

Para métricas que precisam de auxiliares de pontuação, `extras` carrega a carga lateral:

```json
{
  "id": "code-00",
  "prompt": "python: write a function f that doubles its input",
  "targets": ["ok"],
  "metric": "code_exec",
  "extras": {"io_pairs": [[1, 2], [3, 6]]}
}
```

Uma tarefa é um arquivo `.jsonl` em `outputs/tasks/`. O nome do arquivo é o nome da tarefa. Todos os exemplos em um arquivo compartilham a mesma métrica.

### As cinco tarefas de referência

| Tarefa | Métrica | O que testa |
|--------|---------|-------------|
| arithmetic | exact_match | Correção em nível de token em uma resposta determinística |
| summary | rouge_l | F1 da maior subsequência comum contra um resumo de referência de uma linha |
| code-exec | code_exec | Teste executável: a função prevista deve satisfazer uma lista de pares entrada-saída |
| multiple-choice | multiple_choice | A primeira letra da previsão deve corresponder a uma letra permitida |
| generation | substring_contains | Texto livre deve conter pelo menos uma substring-alvo |

### O contrato de métrica

Toda métrica é uma função de `(prediction, targets, extras) -> float in [0.0, 1.0]`. O harness calcula a média das pontuações por exemplo para obter a pontuação da tarefa e, em seguida, calcula a média das pontuações das tarefas para obter a pontuação geral. As funções de métrica são minúsculas:

- `exact_match`: minúsculas, colapsar espaços em branco, igualdade.
- `substring_contains`: mesma normalização, teste de substring.
- `multiple_choice`: primeiro caractere em maiúscula.
- `rouge_l`: comprimento de LCS dividido pelos comprimentos da previsão e da referência, F1 de precisão e revocação.
- `code_exec`: executar a previsão em um namespace restrito, chamar `f(x)` em cada par entrada-saída, contar acertos.

A métrica `code_exec` executa a previsão em um namespace com builtins removidos. O teste da lição garante que `import os` falha porque `os` não está no namespace; não é possível acessar o sistema de arquivos a partir de uma previsão de código.

### O adaptador de modelo

```python
class ModelAdapter(Protocol):
    def generate(self, prompts: Sequence[str]) -> List[str]: ...
    @property
    def name(self) -> str: ...
```

O adaptador é a costura de extensão. A lição entrega o `ToyAdapter`, um comparador de padrões determinístico que retorna a resposta certa para cada prompt nas cinco tarefas de referência. Um adaptador real chama o modelo e retorna sua saída. O harness não se importa com qual deles está sendo usado.

### O executor

`run_task` agrupa `batch_size` prompts por vez e despacha para a função de métrica. `run_leaderboard` percorre todas as tarefas e calcula a média. `write_leaderboard` emite JSON com uma string de esquema para que mudanças futuras de formato não quebrem painéis silenciosamente.

```mermaid
flowchart LR
  examples[N examples] --> batches[B-sized batches]
  batches --> adapter[adapter.generate]
  adapter --> per[per example score 0..1]
  per --> avg[task score]
  avg --> over[overall = mean of task scores]
```

```figure
eval-harness-matrix
```

## Construa na prática

`code/main.py` é o artefato executável.

### Passo 1: semear tarefas de referência

`seed_fixture_tasks(target_dir)` grava os cinco arquivos `.jsonl`. A primeira execução de `main.py` os cria quando o diretório está vazio.

### Passo 2: carregar tarefas

`load_all_tasks(task_dir)` lê cada `.jsonl` e retorna um dicionário do nome da tarefa para uma lista de registros `Example`. Linhas de comentário iniciadas com `#` e linhas em branco são ignoradas para que colaboradores possam anotar os arquivos.

### Passo 3: implementar métricas

Cada métrica é uma função pequena com um teste unitário. A suíte de testes da lição inclui 13 casos cobrindo normalização, sobreposição parcial, execução de código e rejeição de código inseguro.

### Passo 4: escrever o executor

`run_task` itera sobre lotes e produz um `TaskResult` com pontuação, contagem de acertos, contagem total e latência. `run_leaderboard` percorre todas as tarefas e produz um `Leaderboard` com a média geral.

### Passo 5: emitir JSON

`write_leaderboard` serializa o ranking. A flag `--include-per-example` exporta os registros por exemplo para que você possa comparar previsões com a execução anterior quando as pontuações mudarem.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

O script cria os arquivos de referência na primeira execução, pontua com o adaptador de brinquedo (que acerta todos os exemplos de referência) e grava `outputs/leaderboard.json`. A pontuação geral é 1.0 com o adaptador de brinquedo; o teste com adaptador stub em `test_main.py` mostra que o mesmo harness produz 0.0 quando o adaptador não sabe responder.

## Use na prática

Para conectar um modelo real, escreva um adaptador. O formato:

```python
class HttpAdapter:
    name = "vendor.v1"

    def __init__(self, endpoint, api_key):
        self.endpoint = endpoint
        self.api_key = api_key

    def generate(self, prompts):
        out = []
        for prompt in prompts:
            response = http_post(self.endpoint, prompt, self.api_key)
            out.append(response["text"])
        return out
```

Troque `ToyAdapter` por `HttpAdapter` no topo de `main()`. O harness, as tarefas, as métricas e o ranking permanecem idênticos.

Três padrões para impor ao colocar o harness em produção em um projeto real:

- **Fixe os arquivos de tarefa.** O `leaderboard.json` carrega o conteúdo das tarefas fixado por hash ou acompanha os JSONLs junto; caso contrário a pontuação muda quando o arquivo de tarefa muda, e você não sabe dizer qual dos dois mudou.
- **Compare previsões, não apenas pontuações.** A flag `--include-per-example` permite ver o que o modelo disse no dia em que a pontuação caiu.
- **Limite o tamanho do lote.** Adaptadores reais têm limites de taxa (rate limits). Um tamanho de lote pequeno mantém o harness compatível entre fornecedores.

## Entregue

`outputs/skill-lm-eval-harness.md` traz a receita: especificação de tarefa em JSONL, cinco métricas, adaptador intercambiável, executor em lotes e JSON de ranking com string de esquema. Os arquivos de tarefa em `outputs/tasks/` são os exemplos de referência; copie-os para um projeto real como ponto de partida.

## Exercícios

1. Adicione uma sexta tarefa com uma métrica personalizada escrita do zero (sobreposição estilo BLEU, pontuação por referência estilo BLEURT ou qualquer outra com contrato claro).
2. Estenda `code_exec` para capturar stdout e aceitar uma lista de stdouts esperados como alvos.
3. Adicione um comando de diff de ranking: dados dois arquivos `leaderboard.json`, imprima quais tarefas mudaram e de quanto.
4. Limite a latência por exemplo. Envolva a chamada ao adaptador em um timeout; exponha uma coluna `timeouts` separada no ranking.
5. Fixe o conteúdo das tarefas com um sha256 no ranking para que um leitor futuro possa verificar se pontuou as mesmas tarefas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Especificação de tarefa | "O formato da eval" | Arquivo JSONL com prompt, targets, metric e extras opcionais por exemplo |
| Métrica | "Como você pontua" | Função de (prediction, targets, extras) para um float em [0, 1] |
| Adaptador | "O cliente do modelo" | Objeto com método generate(prompts) -> list[str]; o único código específico do modelo |
| Ranking (Leaderboard) | "O placar" | JSON com pontuações por tarefa, contagens totais, latência e uma média geral |
| Métrica code exec | "Executa e confere" | Executa a previsão em um namespace restrito e compara com pares entrada-saída |

## Leitura complementar

- O lm-evaluation-harness original como referência de produção, muito maior, mas com o mesmo formato.
- O lighteval da HuggingFace para uma implementação alternativa do mesmo contrato.
- A lição 46 da Fase 19 cobre os padrões de acumulação de gradientes usados na stack de treinamento que o harness avalia.
- A lição 47 da Fase 19 cobre o formato de checkpoint contra o qual você pontua; fixe o hash do checkpoint no ranking.
- A lição 48 da Fase 19 cobre a stack de treinamento distribuído que produziu o modelo sob teste.
