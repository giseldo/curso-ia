# Executor de Experimentos

> O laço só é tão honesto quanto suas medições. Construa o executor que recebe uma especificação, a executa em um subprocesso isolado e emite um blob JSON de métricas em que o avaliador possa confiar.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 19 Trilha A lições 20-29
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Codificar um experimento como uma especificação tipada que o executor possa serializar para um subprocesso.
- Lançar um subprocesso com timeout rígido de relógio e limite flexível de memória, expondo ambos como condições terminais.
- Capturar stdout, stderr e o blob estruturado de métricas em um único registro de resultado.
- Construir uma tabela de ablação que varia um parâmetro de configuração por vez sobre uma especificação base fixa.
- Manter cada resultado determinístico dada uma semente para que o avaliador veja os mesmos números entre execuções.

## Por que um subprocesso

Um laço de pesquisa executa código não confiável. A hipótese veio de um amostrador, o script de experimento veio do mesmo caminho; tratar qualquer um deles como seguro dentro do mesmo processo é pedir uma falha que derrube o orquestrador. Subprocessos são o isolamento mais simples que a linguagem oferece: um processo separado, um espaço de endereçamento independente e um manipulador de sinal no lado do processo pai.

O executor aqui não implementa sandboxing completo. Não há cgroup, nem filtro seccomp, nem remapeamento de namespace. O que ele tem é um timeout de relógio, um laço de sondagem para crescimento de memória e um caminho de encerramento que mata o processo em qualquer um dos limites. Esse é o contrato de tempo de execução que toda sandbox mais elaborada estende. A lição mantém o contrato pequeno o bastante para ser lido de uma só vez.

## O formato do ExperimentSpec

```text
ExperimentSpec
  spec_id        : str            (stable id, "exp_001")
  hypothesis_id  : int            (link back to the queue from lesson 50)
  script_path    : str            (path to the python script to run)
  config         : dict           (passed to the script as one json arg)
  seed           : int            (deterministic seed for the experiment)
  wall_timeout_s : float          (hard timeout, killed on exceed)
  memory_cap_mb  : int            (soft cap, polled; killed on exceed)
  metric_keys    : list[str]      (which fields the evaluator will read)
```

O script vive em disco; o executor grava a configuração em um caminho de arquivo temporário que o script lê. Espera-se que o script imprima uma única linha JSON em stdout cujas chaves sejam um superconjunto de `metric_keys`. Qualquer outra coisa em stdout é capturada, mas ignorada pelo parser de métricas.

```figure
cg-runner-limits
```

## Arquitetura

```mermaid
flowchart TD
    A[ExperimentSpec] --> B[serialise config to temp file]
    B --> C[spawn subprocess]
    C --> D[stdout / stderr pipes]
    C --> E[wall clock timer]
    C --> F[memory poller]
    E -- exceeded --> K[kill process]
    F -- exceeded --> K
    D --> P[parse final json line]
    K --> R[result with terminal=timeout or oom]
    P --> R[result with metrics]
    R --> O[ExperimentResult]
```

O executor é uma classe com um método principal. O sondador (poller) é uma pequena thread que acorda uma vez por intervalo de sondagem e lê o equivalente a `psutil` do subprocesso a partir do sistema de arquivos proc quando disponível, recorrendo a no-op quando a plataforma não expõe isso.

## Por que um limite flexível de memória

Limites rígidos de memória precisam de `resource.setrlimit` e só funcionam em POSIX. A lição traz uma abordagem portável: sondar o resident set size (RSS) pela plataforma e matar o subprocesso se ele exceder o teto. O limite é flexível porque o sondador tem um intervalo diferente de zero; um processo pode dar um pico acima do teto entre sondagens e depois recuar. O executor registra o RSS máximo observado para que o avaliador veja o quão perto a execução chegou do limite.

Em sistemas sem suporte à inspeção de processos, o sondador registra um aviso único e se desabilita. O timeout de relógio continua valendo. Os testes da lição cobrem ambos os caminhos.

## Capturando stdout e stderr

O executor lê ambos os pipes drenados ao concluir. O stdout é varrido linha por linha; a última linha que faz parse como JSON com todas as `metric_keys` exigidas é tomada como o blob de métricas. Linhas JSON anteriores são mantidas no resultado como `intermediate_metrics`; o avaliador pode usá-las para curvas de aprendizado.

O stderr é capturado literalmente no resultado. O executor nunca lança exceção em código de saída diferente de zero; em vez disso, registra o código no resultado. Qualquer saída diferente de zero recebe o rótulo `"crash"` mesmo quando o script imprimiu métricas, para que o avaliador trate execuções parciais como falhas por padrão.

## Tabela de ablação

```python
def ablate(base: ExperimentSpec, knob: str, values: list[Any]) -> list[ExperimentSpec]:
    ...
```

Dado um spec base e o nome de um parâmetro (`knob`), o auxiliar retorna um spec por valor com `config[knob]` sobrescrito. Cada spec recebe um `spec_id` derivado (`f"{base.spec_id}_{knob}_{value}"`). O executor entrega um `AblationRunner` que executa todos em ordem e retorna uma `AblationTable` indexada pelo valor do parâmetro.

Por que um parâmetro por vez? Varreduras fatoriais completas explodem exponencialmente e produzem resultados que o avaliador não consegue interpretar. Um parâmetro por vez produz um eixo limpo que o avaliador pode plotar. A lição suporta varreduras de múltiplos parâmetros apenas como ablações repetidas de um único parâmetro, compostas pelo chamador.

## Determinismo

Cada spec carrega uma semente. O executor encaminha a semente para o script via dicionário de configuração (`config["__seed"] = spec.seed`). Os scripts de experimento simulados em `code/experiments/` respeitam a semente e produzem métricas idênticas entre execuções. O avaliador da lição cinquenta e três depende disso; sem determinismo, uma "regressão" poderia ser apenas uma inicialização aleatória diferente.

## O script de experimento simulado

A lição entrega um script de experimento: `code/experiments/sparsity_experiment.py`. É um script real que lê seu arquivo de configuração, simula uma pequena execução de treinamento com uma passagem aleatória em numpy e imprime um blob JSON de métricas. O script respeita um parâmetro `sleep_s` para testar timeouts e um parâmetro `allocate_mb` para testar o sondador de memória.

A simulação não está treinando nada real. É uma computação numérica que imita o formato de um laço de treinamento: uma curva de perda, uma perplexidade final e um tempo de relógio. O foco da lição é o executor, não a simulação. Um script de experimento real importaria um modelo.

## Formato do resultado

```text
ExperimentResult
  spec_id              : str
  hypothesis_id        : int
  exit_code            : int
  terminal             : "ok" | "timeout" | "oom" | "crash"
  wall_time_s          : float
  peak_rss_mb          : float | None
  metrics              : dict
  intermediate_metrics : list[dict]
  stdout_tail          : str
  stderr_tail          : str
```

O avaliador lê `metrics` e `terminal` primeiro. Se `terminal` for qualquer coisa diferente de `"ok"`, o experimento conta como uma execução com falha e o veredito do avaliador é automático. Caso contrário, as métricas passam pelo teste de significância.

## Como ler o código

`code/main.py` define `ExperimentSpec`, `ExperimentResult`, `ExperimentRunner`, `AblationRunner` e uma demonstração determinística. O gerenciamento de subprocessos é uma classe. O sondador de memória é uma pequena thread. O auxiliar de ablação é uma única função.

`code/experiments/sparsity_experiment.py` é o experimento simulado usado nos testes. Ele lê o caminho do arquivo de configuração a partir de argv e escreve uma única linha JSON de métricas ao concluir.

`code/tests/test_runner.py` cobre o caminho de sucesso, o caminho de timeout, o caminho de crash, a tabela de ablação e a verificação de determinismo entre duas execuções.

## Onde isso se encaixa

A lição cinquenta gera a hipótese. A lição cinquenta e um filtra qualquer coisa que a literatura já resolveu. A lição cinquenta e dois executa o experimento para o que sobrou. A lição cinquenta e três lê o resultado, executa o teste de significância e grava o veredito que o orquestrador armazena associado ao id da hipótese.
