# Executor de Avaliação Ponta a Ponta

> Cinco lições de infraestrutura, uma lição para uni-las. O executor lê a especificação de tarefa da lição 70, chama um modelo por meio de um adaptador, pontua com as lições 71 e 72, anexa o relatório de calibração da lição 73 e emite o leaderboard da lição 74. A demonstração se encerra automaticamente.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fundamentos da Trilha B da Fase 19, lições 70 a 74
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Definir uma interface `ModelAdapter` que qualquer modelo (mock, local, API) possa satisfazer com uma superfície pequena de métodos.
- Executar a avaliação sobre um arquivo JSONL de fixture com execução paralela de tarefas em um pool de workers.
- Compor a camada de métricas (`exact_match`, F1, BLEU-4, ROUGE-L, `code_exec`) com a camada de calibração em uma única passada.
- Emitir registros `EvalRun` por modelo e alimentá-los diretamente no agregador de leaderboard.
- Gerar tanto um relatório JSON quanto uma tabela markdown; encerrar automaticamente com código de saída zero em uma execução limpa, e diferente de zero em falha de validação ou de tempo de execução.

```figure
eval-grid
```

## O pipeline

```mermaid
flowchart TD
    A[tasks.jsonl from lesson 70] --> B[validate]
    B --> C[render prompts]
    C --> D[model adapter generate]
    D --> E[post_process]
    E --> F{metric_name}
    F -->|exact_match/f1/bleu_4/rouge_l/accuracy| G[score from lesson 71]
    F -->|code_exec| H[run_candidate from lesson 72]
    G --> R[EvalRun record]
    H --> R
    D --> S[confidence and per-token nll]
    S --> T[CalibrationReport from lesson 73]
    R --> U[aggregate from lesson 74]
    T --> V[per-model calibration block]
    U --> W[leaderboard JSON + markdown]
    V --> W
```

O executor é o ponto de integração. Cada lição de 70 a 74 é dona de um módulo que o executor compõe. O executor não duplica nenhuma lógica desses módulos: ele os importa.

## A interface do adaptador

O adaptador é a costura entre o executor e qualquer modelo. A interface é intencionalmente pequena.

```python
class ModelAdapter:
    model_id: str

    def generate(self, prompt: str, task: TaskSpec) -> Generation: ...
```

`Generation` é uma dataclass com:

- `text`: a saída em texto livre do modelo
- `confidence`: um float em `[0, 1]` representando a probabilidade autorreportada pelo modelo para a resposta
- `token_nll`: soma opcional de log-verossimilhanças negativas sobre os tokens gerados
- `token_count`: número opcional de tokens gerados

Adaptadores mock no executor fornecem três variantes: `RuleBasedAdapter` (determinístico, quase perfeito), `NoisyAdapter` (superconfiante, frequentemente errado) e `BiasedAdapter` (bom em uma categoria, terrível em outra). A demonstração executa todos os três sobre a fixture da lição 70.

## Execução paralela

O executor usa `concurrent.futures.ThreadPoolExecutor` para executar tarefas em paralelo por modelo. A contagem de workers tem como padrão o menor valor entre oito e a contagem de tarefas. Threads são suficientes porque o gargalo para chamadas reais de modelo é E/S de rede. O caminho `code_exec` inicia seu próprio subprocesso dentro da tarefa e o executor apenas agenda a espera.

Para testes determinísticos, o executor expõe `run_eval(adapters, tasks, parallel=False)` para que os testes possam fixar a ordem de execução.

## O loop de pontuação em passada única

Para cada tarefa:

1. Renderiza o prompt (prefixo few-shot mais o corpo do prompt).
2. Chama o adaptador e cronometra a chamada.
3. Pós-processa a geração conforme a regra da tarefa.
4. Despacha para a camada de métricas.
5. Constrói um registro `EvalRun` com a pontuação e os metadados da métrica.
6. Anexa o par `(confidence, correct)` ao buffer de calibração.

O sinal `correct` é `score >= 1.0` para métricas no estilo `exact_match` (`exact_match`, `accuracy`, `code_exec`) e `score >= 0.5` para métricas graduais. O limiar mora em `_correct_from_score` e o executor não expõe uma sobrescrita pública.

## Agregação

Depois que toda tarefa tem um resultado, o executor chama `aggregate` e `pairwise_diffs` da lição 74 e `CalibrationReport.from_predictions` da lição 73. A saída é um único envelope JSON:

```json
{
  "leaderboard": [...],
  "pairwise": [...],
  "calibration": {
    "model_id_a": {"ece": 0.04, "brier": 0.10, "populated_bins": 8, ...},
    ...
  },
  "summary": {
    "tasks": 10,
    "models": 3,
    "wall_seconds": 1.2
  }
}
```

O executor também escreve uma tabela markdown no stdout para que o usuário possa colar o resultado em uma revisão de PR.

## Demonstração com encerramento automático

A demonstração executa três adaptadores mock sobre as dez tarefas de fixture da lição 70. O tempo de relógio deve ficar abaixo de dez segundos. O código de saída é zero em uma execução limpa.

Os critérios de execução limpa são:

- Toda tarefa validada segundo a lição 70.
- Toda tarefa pontuada segundo as lições 71 e 72.
- O relatório de calibração agregado segundo a lição 73 sem erros.
- O leaderboard ranqueou o adaptador baseado em regras estritamente acima do adaptador aleatório.

Se qualquer um desses critérios quebrar, o executor encerra com código diferente de zero e um erro estruturado no envelope JSON.

## O que esta lição não faz

Ela não chama um modelo real. Não implementa fluxo de chave de API ou tratamento de limite de taxa (rate-limit). Não implementa streaming ou geração parcial; o adaptador retorna uma geração por chamada. Não faz retentativas (retries) ou cache. Essas preocupações moram na camada do adaptador; o executor é agnóstico à métrica e agnóstico ao provedor.

## Como ler o código

`main.py` é a integração. Ele importa dos outros cinco módulos de lição por meio de um pequeno auxiliar `_load_sibling` que os resolve por caminho relativo. As dataclasses `Generation`, `EvalReport` e `ModelAdapter` são definidas localmente. Os adaptadores mock ficam no final do arquivo.

Leia `main.py` de cima para baixo. Passe os olhos pelos imports, depois olhe `run_eval`, depois `_score_one`, e então os adaptadores. A demonstração no final é o ponto de entrada.

Os testes em `code/tests/test_runner.py` fixam a interface do adaptador, o loop em passada única, a equivalência entre paralelo e sequencial, o buffer de calibração e o formato do envelope JSON.

## Indo além

Este executor é a base. Um sistema de avaliação em produção adiciona: um cache de resultados indexado por `(task_id, model_id, model_version)`, um livro-razão de custos que rastreia dólares e tokens por execução, uma camada de retentativa com recuo (backoff) em limites de taxa, uma política de amostragem para tarefas pass-at-k e um formato de saída em streaming para suítes longas. Cada um desses é uma preocupação única que envolve o executor sem alterar as camadas de métrica ou agregação. Essa separação é o ponto do contrato.

Adicione um adaptador para um provedor real depois de ter os mocks funcionando. Escolha um com camada gratuita, escreva trinta linhas de cola e veja o leaderboard ganhar vida. Depois adicione o segundo provedor e deixe o harness fazer o trabalho.
