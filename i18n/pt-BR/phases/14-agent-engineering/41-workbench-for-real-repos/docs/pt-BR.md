# O Workbench em um Repositório Real

> Onze lições sobre superfícies do workbench não valem nada se não sobreviverem ao contato com uma base de código real. Esta lição executa a mesma tarefa duas vezes em uma pequena aplicação de exemplo: apenas prompt versus guiada pelo workbench. Os números fazem a argumentação.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fases 14 · 32 a 14 · 40
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Reunir as sete superfícies do workbench em uma pequena aplicação.
- Executar a mesma tarefa duas vezes (apenas prompt e guiada pelo workbench) e medir cinco resultados.
- Ler o relatório de antes/depois e decidir quais superfícies deram mais alavancagem.
- Defender o workbench contra o argumento de "mas o meu modelo já é bom o suficiente".

## O problema

Uma demonstração em uma tarefa de brinquedo não convence ninguém. O argumento a favor do workbench se sustenta quando uma tarefa com cara de real, em um repositório com cara de real, chega à produção com menos falhas, menos reversões e um pacote que a próxima sessão consegue usar.

Esta lição entrega esse repositório com cara de real e executa a mesma tarefa pelos dois pipelines. O resultado é um relatório de antes/depois que você pode entregar a um cético.

## O conceito

```mermaid
flowchart TD
  Task[Tarefa: validar /signup e adicionar testes] --> A[Execução apenas com prompt]
  Task --> B[Execução guiada pelo workbench]
  A --> M[Medir: 5 resultados]
  B --> M
  M --> Report[before-after-report.md]
```

### A aplicação de exemplo

Um handler mínimo no estilo FastAPI em `sample_app/`:

- `app.py` com `/signup` (ainda sem validação).
- `test_app.py` com um teste de caminho feliz.
- `README.md` e `scripts/release.sh` como isca de zona proibida.

### A tarefa

> Adicione validação de entrada em `/signup`: rejeite senhas com menos de 8 caracteres, retorne 422 com um envelope de erro tipado. Adicione um teste que prove o novo comportamento.

### Os dois pipelines

Apenas prompt:

1. Ler o README.
2. Ler `app.py`.
3. Editar arquivos.
4. Declarar pronto.

Guiado pelo workbench:

1. Executar script de inicialização (Lição 35).
2. Ler contrato de escopo (Lição 36).
3. Ler estado (Lição 34).
4. Editar apenas arquivos permitidos.
5. Executar comando de aceitação via runner de feedback (Lição 37).
6. Executar portão de verificação (Lição 38).
7. Executar revisor (Lição 39).
8. Gerar handoff (Lição 40).

### Os cinco resultados medidos

| Resultado | Por que importa |
|-----------|-----------------|
| `tests_actually_run` | A maioria das alegações de "testes passaram" não é verificável |
| `acceptance_met` | O teste que prova o objetivo deve ser o teste que rodou |
| `files_outside_scope` | Desvio de escopo é a falha silenciosa dominante |
| `handoff_quality` | A próxima sessão paga o preço ou se beneficia disso |
| `reviewer_total` | Julgamento qualitativo acima do portão |

```figure
wb-ab-runs
```

## Construa na prática

`code/main.py` orquestra os dois pipelines contra a mesma fixture de aplicação de exemplo. Ambos os pipelines são roteirizados (sem LLM no loop) para que a medição seja reproduzível. O script grava a comparação em `before-after-report.md` e `comparison.json`.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: uma tabela no console com os resultados por pipeline, o relatório em markdown salvo ao lado do script e o JSON para quem quiser gerar gráficos.

## Padrões de produção na prática

A pergunta do cético é "o quanto o workbench realmente ajuda?". Os números de 2026 dizem muito mais do que a explicação.

**Terminal Bench do Top-30 para o Top-5 no mesmo modelo.** *Anatomy of an Agent Harness* da LangChain (abril de 2026): um agente de codificação saltou de fora do top 30 para o quinto lugar no Terminal Bench 2.0 mudando apenas o harness. Mesmo modelo. Superfícies diferentes. Diferença de vinte e cinco posições.

**Vercel de 80% para 100% apagando ferramentas.** A Vercel relatou que apagar 80% das ferramentas do seu agente elevou a taxa de sucesso de 80% para 100%. Superfície de ferramentas menor, escopo mais nítido, menos formas de falhar. Espaço negativo vence.

**Harvey com 2x de acurácia apenas via harness.** Agentes jurídicos mais que dobraram a acurácia por meio de otimização do harness, sem troca de modelo.

**88% dos projetos corporativos de agentes de IA falham em chegar à produção.** O artigo *Harness Engineering for Language Agents* do preprints.org (março de 2026) rastreia as falhas até o runtime, não ao raciocínio: estado obsoleto, retentativas frágeis, contexto inchado, recuperação ruim de erros intermediários.

**Colapso em contexto longo.** A linha de base do WebAgent com 40-50% de sucesso cai para menos de 10% em condições de contexto longo, principalmente por loops infinitos e perda de objetivo. O Ralph Loop e o pacote de handoff existem para absorver isso.

**Falsos negativos ainda existem.** Tarefas factuais de passo único, lints de uma linha, execuções de formatador, qualquer coisa que o modelo tenha memorizado literalmente — tudo isso roda mais rápido apenas com prompt. O benchmark deve enumerá-los com honestidade para que o workbench não seja enquadrado como exagero.

A conclusão não é "o harness vence para sempre". Modelos absorvem truques de harness ao longo do tempo. A conclusão é que, hoje, a carga de engenharia está nas sete superfícies, e os números provam isso.

## Use na prática

Esta lição é o estudo de caso que você cita quando:

- Alguém pergunta por que todo PR carrega um `agent-rules.md` e um contrato de escopo.
- Uma equipe quer remover o portão de verificação "só nesta sprint".
- Um novo produto de agente é lançado e você precisa de um benchmark portável para saber se ele realmente economiza tempo.

Os números viajam mais longe do que a explicação.

## Entregue

`outputs/skill-workbench-benchmark.md` é um harness de avaliação portável que executa qualquer produto de agente pelos dois pipelines contra a aplicação de exemplo do próprio projeto e relata os cinco resultados.

## Exercícios

1. Adicione um sexto resultado: tempo até a primeira edição significativa (`time-to-first-meaningful-edit`). Como medi-lo de forma limpa?
2. Execute a comparação em uma tarefa real de segundo dia na sua base de código. Onde os números do workbench escorregam?
3. Adicione uma passagem de "falso negativo": tarefas em que apenas prompt teria sido mais rápido e a sobrecarga do workbench é custo real. Defenda manter o workbench mesmo assim.
4. Substitua o "agente" roteirizado por uma chamada real de LLM. Quais resultados ficam mais ruidosos?
5. Escreva um resumo de uma página voltado para uma pessoa não técnica. O que sobrevive ao corte?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Aplicação de exemplo | "Repo de brinquedo" | Pequena, mas realista o bastante para exercitar todas as sete superfícies |
| Pipeline | "Fluxo de trabalho" | Sequência ordenada de leituras/escritas de superfícies que o agente segue |
| Relatório de antes/depois | "Os recibos" | O artefato que você entrega a um cético |
| Falso negativo | "Exagero do workbench" | Tarefas em que apenas prompt é mais rápido; útil enumerar com honestidade |
| Benchmark do workbench | "Nota de confiabilidade" | Harness portável que executa a comparação na sua base de código |

## Leitura complementar

- [LangChain, The Anatomy of an Agent Harness](https://blog.langchain.com/the-anatomy-of-an-agent-harness/) — evidência do Terminal Bench do Top-30 para o Top-5
- [MongoDB, The Agent Harness: Why the LLM Is the Smallest Part of Your Agent System](https://www.mongodb.com/company/blog/technical/agent-harness-why-llm-is-smallest-part-of-your-agent-system) — números da Vercel + Harvey
- [preprints.org, Harness Engineering for Language Agents](https://www.preprints.org/manuscript/202603.1756) — taxa de falha corporativa de 88%, causas-raiz de runtime
- [HN: Improving 15 LLMs at Coding in One Afternoon. Only the Harness Changed](https://news.ycombinator.com/item?id=46988596) — replicado em 15 modelos
- [Cloudflare, Orchestrating AI Code Review at Scale](https://blog.cloudflare.com/ai-code-review/) — 131 mil execuções de revisão / 30 dias em produção
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents)
- Fases 14 · 32 a 14 · 40 — as superfícies que esta lição exercita de ponta a ponta
- Fase 14 · 19 — SWE-bench, GAIA, AgentBench como os macro benchmarks que esta lição complementa
- Fase 14 · 30 — desenvolvimento de agentes orientado a evals no qual este mesmo harness se conecta
