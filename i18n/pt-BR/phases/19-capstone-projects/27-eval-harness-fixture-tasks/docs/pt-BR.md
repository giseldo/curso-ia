# Lição Capstone 27: Eval Harness com Tarefas de Fixture

> Um agente de codificação é tão bom quanto o conjunto de tarefas contra o qual você o mede. Esta lição constrói um harness de avaliação que recebe uma pasta de tarefas de fixture, executa cada uma através de um agente candidato, pontua aprovado ou reprovado através de um verificador determinístico e agrega os resultados em pass@1, pass@k, latência média e custo médio. O harness é a fonte da verdade que permite distinguir uma regressão de uma refatoração.

**Tipo:** Build
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 19 · 25 (verification gates), Fase 19 · 26 (runner de sandbox), Fase 14 · 30 (desenvolvimento de agentes orientado a eval), Fase 14 · 19 (benchmarks SWE-bench e GAIA)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Definir uma tarefa de fixture como uma tripla de objetivo (goal), configuração (setup) e verificador (verifier).
- Pontuar múltiplas execuções de amostra por tarefa e calcular pass@1 e pass@k.
- Agregar latência e custo em métricas de média e percentil 95.
- Conectar verificadores determinísticos (diff de arquivo, código de saída, correspondência de regex) em funções reutilizáveis.
- Emitir um relatório JSON estruturado que um script de rastreamento de regressão possa ingerir.

## O problema

Três modos de falha assolam benchmarks de agentes construídos sem um eval harness.

O primeiro é a aprovação não verificada. O agente diz que corrigiu o bug, o humano dá uma olhada rápida no diff, a suíte é marcada como verde e três semanas depois o teste de regressão traz o mesmo bug à tona. O agente raciocinou de forma plausível sem realmente corrigir nada.

O segundo é a regressão não detectada. Uma mudança no template de prompt deixa o agente 4% melhor na tarefa barulhenta e 14% pior na silenciosa. Sem um conjunto ouro e uma pontuação por tarefa, a regressão entra na branch main e só aparece quando um cliente reclama.

O terceiro é o desvio por tarefa. O eval foi rodado na segunda-feira com 100 tarefas e na sexta-feira com 95 delas, porque alguém renomeou cinco fixtures. A taxa de aprovação parece uma melhoria de 5%. Não é.

O harness é o programa que transforma essas falhas em fatos. Ele roda cada fixture, todas as vezes, em uma ordem reproduzível, contra um verificador que retorna verdadeiro ou falso em uma checagem determinística.

## O conceito

```mermaid
flowchart LR
  F1[fixtures/task_001/<br/>task.json + expected/] --> Harness
  F2[fixtures/task_002/<br/>...] --> Harness
  Harness[Harness<br/>for each task:<br/>setup / run agent k samples /<br/>verify each sample /<br/>record latency, cost]
  Harness --> Report[EvalReport<br/>pass@1 / pass@k<br/>mean ms / p95 ms<br/>mean cost]
```

Uma `FixtureTask` é um pequeno arquivo JSON mais um diretório opcional `expected/`. O JSON declara um `id`, um `goal` (o prompt entregue ao agente), um bloco `setup` (arquivos a colocar no diretório temporário) e um bloco `verifier`. O bloco verifier nomeia uma função no registro de verificadores do harness e fornece seus argumentos.

Três formatos de verificador cobrem a maioria das tarefas úteis.

O primeiro é `file_equals`. Depois que o agente roda, compara um arquivo nomeado contra um conteúdo esperado. Isso captura tarefas do tipo "corrija este bug exatamente desta forma".

O segundo é `regex_match`. O conteúdo do arquivo nomeado é comparado contra uma regex. Isso captura tarefas do tipo "a função deve existir e retornar X", onde há muitas soluções aceitáveis.

O terceiro é `shell_exit_zero`. O harness roda um comando shell (através do sandbox da lição 26) e aprova a tarefa apenas se o comando sair com zero. Isso captura tarefas do tipo "os testes devem passar".

O harness roda cada tarefa `k` vezes. Pass@k é `1 - (1 - p)^k` onde p é a taxa empírica de aprovação; o harness também relata contagens brutas para que você possa identificar variância. Esta é a estimativa plug-in: ela usa a taxa medida p como se fosse a taxa verdadeira. A Lição 72 usa o estimador não viesado `1 - C(n - c, k) / C(n, k)` para `n` amostras com `c` aprovações. A estimativa plug-in tem viés para baixo. Com `n = k` amostras, como neste harness, o estimador não viesado é 1 quando qualquer amostra passa e 0 quando nenhuma passa, então ele apenas mostra se alguma amostra passou. Para publicar um número pass@k, sorteie `n > k` amostras e use o estimador da lição 72. Latência é tempo de relógio por amostra. Custo é o que o agente auto-relatar (contagem de tokens, USD ou ambos); o harness soma entre amostras e apresenta os números por tarefa e agregados.

```figure
pass-at-k
```

## Arquitetura

```mermaid
flowchart TD
  Harness[EvalHarness] -->|load| Task[FixtureTask<br/>goal / setup / verifier]
  Harness --> Loop[for each task:<br/>prepare scratch dir from setup<br/>for sample in range k:<br/>run candidate task, scratch_dir -> SampleResult<br/>verify sample, task -> bool<br/>record per-task aggregate]
  Loop --> TaskReport[TaskReport<br/>task_id / k / passes / pass_rate<br/>mean_latency / mean_cost]
  TaskReport -->|aggregate| EvalReport[EvalReport<br/>total tasks / pass@1 / pass@k / p95 latency]
```

O candidato é um chamável: `Callable[[FixtureTask, str], SampleResult]`. O harness cria o diretório temporário via `tempfile.mkdtemp()` e passa seu caminho como uma string simples. O harness não se importa com como o candidato funciona. O candidato pode ser um aplicador de patches determinístico (útil para autotestes do harness), um agente LLM real ou um fuzzer. O contrato é o SampleResult.

## O que você vai construir

`main.py` entrega:

1. Dataclass `FixtureTask`.
2. Dataclass `SampleResult`: success_self_reported, latency_ms, cost_units, edits.
3. Dataclasses `TaskReport`, `EvalReport` com `to_dict()`.
4. `VerifierRegistry` mapeando nome do verificador para função. Verificadores embutidos: file_equals, regex_match, shell_exit_zero.
5. Classe `EvalHarness`. Roda um diretório de tarefas contra um candidato. Retorna EvalReport.
6. Cinco tarefas de fixture empacotadas em `tasks/`:
   - off-by-one em `fizzbuzz`
   - retorno ausente em `factorial`
   - erro de digitação em mensagem de erro
   - corpo de função vazio
   - off-by-one em travessia de lista ligada
7. Um candidato de referência determinístico (`apply_known_fixes`) que o harness usa para demonstrar um pass@1 limpo de 1.0.
8. A demo imprime o JSON de EvalReport e termina com código zero.

As tarefas de fixture são empacotadas como arquivos JSON em `tasks/` mais arquivos-fonte pareados em `tasks/<id>/buggy/` e `tasks/<id>/expected/`. O harness copia buggy para um diretório temporário, entrega ao candidato e verifica contra expected.

## Por que pass@k e não apenas pass@1

Agentes LLM reais são estocásticos. Um pass@1 de 0.6 parece uma falha. Um pass@5 de 0.95 diz que o agente acerta na maior parte do tempo, mas está escolhendo errado nas amostras iniciais. A correção é amostragem e ranqueamento, nem sempre mais treinamento. Pass@k torna isso visível.

Pass@k é relatado junto com pass@1 porque pass@k encobre uma falha real: se o modelo acerta uma vez em vinte tentativas, você não tem um agente útil. O harness mostra ambos.

## Como isso se compõe com o resto da Trilha A

A Lição 25 produziu a cadeia de gates. A Lição 26 produziu o sandbox. O harness usa o sandbox para qualquer verificador `shell_exit_zero`. A Lição 28 envolve cada execução do harness em um trace OTel. A Lição 29 executa a demo ponta a ponta contra uma das fixtures empacotadas e afirma pass@1 = 1.0 para o candidato de referência.

## Executando

```bash
cd phases/19-capstone-projects/27-eval-harness-fixture-tasks
python3 code/main.py
npx tsx code/main.ts
python3 -m pytest code/tests/ -v
```

A demo imprime o EvalReport em JSON, incluindo pass@1, pass@5, latência média e detalhamento por tarefa. O código de saída é zero. Os testes cobrem as funções verificadoras, a matemática de pass@k, o carregamento de fixtures e o harness de ponta a ponta contra o candidato de referência empacotado.
