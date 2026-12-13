# Lição Capstone 29: Agente de Codificação Ponta a Ponta no Harness

> A recompensa da Trilha A. Esta lição costura a cadeia de gates, o sandbox, o eval harness e os spans OTel em um agente de codificação funcional que corrige um bug real (pequeno, em escala de fixture) em um projeto Python de múltiplos arquivos. O agente é uma política determinística, não um LLM; a substituição torna a lição reproduzível e mostra que o harness era a parte interessante o tempo todo. O contrato é idêntico: um modelo real se conecta na costura da política.

**Tipo:** Build
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 19 · 25 (verification gates), Fase 19 · 26 (sandbox), Fase 19 · 27 (eval harness), Fase 19 · 28 (observabilidade), Fase 14 · 38 (verification gates), Fase 14 · 41 (bancada para repositórios reais), Fase 14 · 42 (capstone da bancada de agente)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Compor a cadeia de gates, o sandbox, o eval harness e o construtor de spans em um único loop de agente.
- Implementar uma política determinística que usa read_file, run_tests e write_file para corrigir um bug de fixture.
- Aplicar um orçamento global de passos mais um orçamento de tokens de observação em uma execução ponta a ponta.
- Emitir traces OTel GenAI completos e métricas Prometheus para toda a execução.
- Verificar se o agente resolve a fixture em menos de 12 passos com zero disparos de gate em ferramentas legais.

## O problema

A maioria das demos de agentes funciona isoladamente: um sandbox sozinho, um eval harness sozinho, um emissor de spans sozinho. Elas parecem ótimas. Componha-as e as costuras aparecem.

A cadeia de gates diz ALLOW, mas o sandbox recusa por um motivo que a cadeia não antecipou. O eval harness registra uma aprovação, mas os spans OTel dizem que o gate recusou uma ferramenta que o agente afirma ter usado. O contador Prometheus é incrementado duas vezes quando deveria ser incrementado uma vez. O orçamento de observação é excedido, mas o agente continuou porque o orçamento era rastreado na cadeia e o sandbox não sabia.

Esta lição é o teste de integração para toda a trilha. O agente precisa fazer seis coisas em ordem: ler o projeto, rodar os testes, identificar o bug a partir da falha do teste, escrever a correção, rodar novamente os testes e parar. Cada operação passa pela cadeia de gates. Cada execução de ferramenta passa pelo sandbox. Cada passo é envolvido em um span. O eval harness pontua tudo no final.

## O conceito

```mermaid
flowchart TD
  Repo[Repo fixture<br/>src/fizz.py buggy<br/>tests/test_fizz.py] --> Harness
  Policy[Policy<br/>deterministic stand-in<br/>for the model] -->|tool call| Harness
  Harness[Harness<br/>gate chain / sandbox<br/>span builder / observation ledger] -->|observation| Policy
  Harness --> Out[EvalReport + JSONL<br/>+ Prometheus exposition]
```

A política do agente é uma máquina de estados. Cinco estados.

`SURVEY`: o agente lê a listagem do projeto. O próximo estado é RUN_TESTS.

`RUN_TESTS`: o agente roda o comando de teste. Se os testes passarem, a máquina de estados para com sucesso. Caso contrário, o próximo estado é INSPECT.

`INSPECT`: o agente lê o arquivo-fonte com falha. O próximo estado é FIX.

`FIX`: o agente escreve o arquivo corrigido. O próximo estado é VERIFY.

`VERIFY`: o agente roda o comando de teste novamente. Se os testes passarem, para com sucesso. Caso contrário, para com falha.

Cada estado corresponde a uma chamada de ferramenta. Cada chamada de ferramenta passa pela cadeia de gates. Se uma chamada de ferramenta for negada, o agente relata a recusa no trace e para.

O bug da fixture é um off-by-one em `fizz.py`. A política determinística detecta o bug a partir da mensagem de falha do teste via regex e emite o arquivo corrigido. Substituir a política por um LLM não altera o contrato do harness.

```figure
cg-harness-weave
```

## Arquitetura

```mermaid
flowchart TD
  Policy -->|step| Dispatcher[StepDispatcher]
  Dispatcher --> Gate[GateChain.evaluate]
  Gate -->|ALLOW| Sandbox
  Gate -->|DENY| Refuse[refuse note]
  Sandbox --> Obs[Observation<br/>append to ledger]
  Obs --> Span
  Refuse --> SpanErr[Span ERROR]
  Span --> Back[back to Policy]
  SpanErr --> Back
  Back --> Policy
```

A lição é autocontida. Cada primitiva de lição anterior é reimplementada em escala mínima em `main.py` (gate, sandbox, livro-razão, span) para que a lição execute sem importar irmãs. Os nomes correspondem exatamente às lições 25-28 para que o mapeamento conceitual seja inequívoco.

## O que você vai construir

`main.py` entrega:

1. As primitivas mínimas do harness, copiadas com os mesmos nomes das lições 25-28: `GateChain`, `Sandbox`, `ObservationLedger`, `SpanBuilder`, `MetricsRegistry`.
2. Classe `CodingAgentPolicy`: máquina de estados com cinco estados.
3. Auxiliar `Repo`: prepara um diretório temporário com a fixture com bug empacotada.
4. Classe `AgentRun`: conduz a política, despacha pelo harness, retorna um `AgentRunReport`.
5. Uma fixture empacotada (`fixture_repo/`) com src/fizz.py, tests/test_fizz.py e uma árvore expected/ para o eval harness.
6. Demo: roda a política de ponta a ponta, imprime o trace passo a passo, afirma aprovação, imprime métricas.

A fixture empacotada tem o mesmo formato da estrutura de tarefas da lição 27: um arquivo com bug e um arquivo de testes. A mensagem de falha do teste contém informação suficiente para a política determinística identificar a correção. Um LLM real faria o mesmo trabalho, mais devagar e com recall mais amplo, mas não alteraria as expectativas do harness.

## Por que a política não é um LLM

Um LLM real exige uma chave de API, uma chamada de rede e estocasticidade não verificável. O harness é a parte com a qual a lição se importa. Substituir por uma política determinística permite que a lição rode em qualquer laptop de desenvolvedor com zero dependências externas e permite que a suíte de testes afirme contagens exatas de passos.

A política da lição é um subconjunto estrito do que um agente LLM faz. A política lê o repositório, vê o teste falhando, identifica a linha e emite uma correção. Um LLM passa pelo mesmo loop com o mesmo contrato de harness; a contabilidade é idêntica.

## O que a demo afirma

A demo ponta a ponta afirma cinco coisas na saída, e a suíte de testes reafirma programaticamente.

A política resolveu a fixture em menos de 12 passos.

O orçamento de observação nunca foi excedido.

Zero negações de gate dispararam em ferramentas legais. (O agente nunca inventou um nome de ferramenta negado.)

Cada passo tem um span correspondente no traces.jsonl.

A exposição do Prometheus contém uma entrada `tools_called_total{tool="read_file"}` e um histograma `tool_latency_ms`.

## Como isso se compõe com o resto da Trilha A

Esta lição é a integração. A Lição 25 escreveu a cadeia de gates. A Lição 26 escreveu o sandbox. A Lição 27 escreveu o eval harness. A Lição 28 escreveu a observabilidade. A Lição 29 prova que eles funcionam como um sistema. Um harness de agente real se estende a partir daqui: troque a política determinística por um modelo, troque a fixture empacotada por uma tarefa de repositório real, troque o exportador JSONL por OTLP.

## Executando

```bash
cd phases/19-capstone-projects/29-end-to-end-coding-task-demo
python3 code/main.py
npx tsx code/main.ts
python3 -m pytest code/tests/ -v
```

A demo imprime um trace por passo, o relatório de avaliação final e a exposição do Prometheus. O código de saída é zero. Os testes cobrem as transições de estado da política, as recusas de gate em chamadas de ferramentas sintéticas, a execução ponta a ponta na fixture empacotada e as invariantes do orçamento de passos.
