# Capstone 09 — Agente de migração de código (upgrade de linguagem / runtime em nível de repositório)

> O MigrationBench da Amazon (Java 8 para 17) e o migrador Py2-para-Py3 do App Engine do Google definiram a régua de 2026. O OpenRewrite da Moderne faz reescritas determinísticas de AST em escala. O Grit ataca o mesmo problema com uma DSL no estilo codemod. O padrão de produção combina os dois: um substrato determinístico para reescritas seguras mais uma camada de agente para os casos ambíguos, um sandbox para builds por branch e uma bateria de testes que fica verde antes de o PR abrir. O capstone é migrar 50 repositórios reais e publicar a taxa de aprovação com uma taxonomia de falhas.

**Tipo:** Capstone
**Linguagens:** Python (agente), Java / Python (alvos), TypeScript (dashboard, scaffold do agente)
**Pré-requisitos:** Fase 5 (NLP), Fase 7 (transformers), Fase 11 (engenharia de LLMs), Fase 13 (ferramentas), Fase 14 (agentes), Fase 15 (autônomos), Fase 17 (infraestrutura)
**Fases exercitadas:** P5 · P7 · P11 · P13 · P14 · P15 · P17
**Tempo:** 30 horas

## O problema

A migração de código em larga escala é uma das aplicações de produção mais limpas dos agentes de código de 2026. A verdade de referência é óbvia (a suíte de testes passa depois da migração?), as recompensas são reais (migrar uma frota Java 8 é um projeto na escala de headcount) e os benchmarks são públicos (subconjunto de 50 repositórios do MigrationBench). O OpenRewrite da Moderne cuida do lado determinístico. A camada de agente cuida de tudo que as receitas do OpenRewrite não conseguem: reescritas ambíguas, deriva do sistema de build, sintaxe de cauda longa, quebras de dependências transitivas.

Você vai construir um agente que recebe um repositório Java 8 (ou Python 2) e produz um branch migrado com CI verde. Vai medir taxa de aprovação, preservação da cobertura de testes e custo por repositório, e construir uma taxonomia de falhas. A comparação lado a lado com um baseline só determinístico mostra onde o valor do agente realmente está.

## O conceito

O pipeline tem duas camadas. O **substrato determinístico** (OpenRewrite para Java, libcst para Python) executa com segurança a maior parte das reescritas mecânicas: imports, assinaturas de métodos, edições de null-safety, try-with-resources, substituições de APIs obsoletas. É rápido e produz diffs auditáveis. A **camada de agente** (OpenAI Agents SDK ou LangGraph sobre Claude Opus 4.7 e GPT-5.4-Codex) cuida dos casos que as receitas não alcançam: upgrades de arquivos de build (Maven/Gradle/pyproject), conflitos de dependências transitivas, testes instáveis (flakes), anotações customizadas.

Cada repositório recebe um sandbox Daytona com o runtime alvo pré-instalado. O agente itera: roda o build, classifica as falhas, aplica a correção, roda de novo. Limites rígidos: 30 minutos por repositório, US$ 8 por repositório, 20 turnos do agente. Se todos os testes passam e a cobertura cai no máximo 2 pontos percentuais, o branch abre um PR. Caso contrário, o repositório é arquivado em uma classe de falha com evidências.

A taxonomia de falhas é o entregável. Em 50 repositórios, o que quebrou? Dependências transitivas? Anotações customizadas? Versão da ferramenta de build? Flakes de teste não relacionados à migração? Cada classe recebe uma contagem e um diff exemplar. Futuros autores de receitas podem mirar as três principais.

## Arquitetura

```
target repo
      |
      v
OpenRewrite / libcst deterministic recipes
   (safe, fast, auditable, ~70-80% of fixes)
      |
      v
Daytona sandbox per branch
      |
      v
agent loop (Claude Opus 4.7 / GPT-5.4-Codex):
   - run build -> capture failures
   - classify failures (build, test, lint)
   - apply fix (patch or retry recipe)
   - rerun
   - budget: 30 min, $8, 20 turns
      |
      v
test + coverage delta gate
      |
      v (passed)
open PR
      |
      v (failed)
file under failure class + attach repro
```

## Stack

- Substrato determinístico: OpenRewrite (Java) ou libcst (Python)
- Agente: OpenAI Agents SDK ou LangGraph sobre Claude Opus 4.7 + GPT-5.4-Codex
- Sandbox: devcontainers Daytona por branch, com runtime alvo pré-instalado (Java 17 / Python 3.12)
- Sistemas de build: Maven, Gradle, uv (Python)
- Benchmarks: subconjunto de 50 repositórios do Amazon MigrationBench (Java 8 para 17), repositórios Py2-para-Py3 do Google App Engine
- Bateria de testes: executor paralelo, cobertura via Jacoco (Java) ou coverage.py (Python)
- Observabilidade: Langfuse + bundle de traces por repositório com cada trecho de diff
- Dashboard: dashboard de taxonomia de falhas com contagens por classe e diffs exemplares

```figure
ce-migration-funnel
```

## Construa na prática

1. **Passe de receitas.** Rode primeiro as receitas do OpenRewrite (Java) ou libcst (Python). Capture os 70-80% de migrações que são mecânicas. Faça commit como commit "recipe".

2. **Tentativa de build.** Sandbox Daytona: instale o runtime alvo, rode o build. Se passar, vá para os testes. Se falhar, passe para o agente.

3. **Loop do agente.** LangGraph com ferramentas: `run_build`, `read_file`, `edit_file`, `run_test`, `git_diff`. O agente classifica a falha (dependência, sintaxe, teste, ferramenta de build) e aplica uma correção direcionada. Rode de novo.

4. **Limites de orçamento.** 30 minutos de relógio por repositório, US$ 8 de custo, 20 turnos do agente. Qualquer estouro interrompe e arquiva em "budget_exhausted" com o diff atual.

5. **Gate de testes + cobertura.** Depois que o build fica verde, rode a suíte de testes. Compare a cobertura com o repositório base. Se a cobertura caiu mais de 2 pontos percentuais, arquive em "coverage_regression".

6. **Abertura do PR.** Em caso de sucesso, faça push do branch e abra o PR com o diff e um resumo de quais receitas foram aplicadas e quais commits o agente escreveu.

7. **Taxonomia de falhas.** Para cada repositório que falhou, marque com uma classe: `dep_upgrade_required`, `build_tool_drift`, `custom_annotation`, `test_flake`, `syntax_edge_case`, `budget_exhausted`. Construa um dashboard.

8. **Execução em 50 repositórios.** Execute no subconjunto do MigrationBench. Reporte taxa de aprovação por classe, custo por repositório, preservação de cobertura e uma comparação com o baseline só determinístico.

## Use na prática

```
$ migrate legacy-java-service --target java17
[recipe]   27 rewrites applied (JUnit 4->5, HashMap initializer, try-with-resources)
[build]    FAIL: cannot find symbol sun.misc.BASE64Encoder
[agent]    turn 1 classify: removed_jdk_api
[agent]    turn 2 apply: sun.misc.BASE64Encoder -> java.util.Base64
[build]    OK
[tests]    412/412 passing; coverage 84.1% -> 84.3%
[pr]       opened #1841  cost=$3.20  turns=4
```

## Entregue

`outputs/skill-migration-agent.md` é o entregável. Dado um repositório, ele executa receitas determinísticas e depois um loop de agente para produzir um branch migrado verde, ou arquiva o repositório em uma classe da taxonomia.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Taxa de aprovação no MigrationBench | pass@1 no subconjunto de 50 repositórios |
| 20 | Preservação da cobertura de testes | Delta médio de cobertura vs. base |
| 20 | Custo por repositório migrado | $/repositório nas execuções aprovadas |
| 20 | Integração agente / ferramenta determinística | Fração de correções tratadas pelo OpenRewrite vs. escritas pelo agente |
| 15 | Relatório de análise de falhas | Completude da taxonomia com exemplos |
| **100** | | |

## Exercícios

1. Rode o pipeline de migração só com OpenRewrite (sem agente). Compare a taxa de aprovação com a do pipeline completo. Identifique os casos em que só o agente faz a diferença.

2. Implemente uma verificação "lint-clean": após a migração, rode um linter de estilo (spotless para Java, ruff para Python). Reprove o PR se surgirem novos erros de lint. Meça a taxa de cobertura preservada mas estilo regredido.

3. Adicione um otimizador de "diff mínimo": depois que o branch do agente passar nos testes, remova mudanças desnecessárias com uma segunda passada. Reporte a redução do tamanho do diff.

4. Estenda para uma terceira migração: Node 18 para Node 22. Reaproveite o encapsulamento do sandbox; troque a camada de receitas por um codemod customizado.

5. Meça o tempo até o primeiro build verde (TTFGB) como métrica de UX. Meta: p50 abaixo de 10 minutos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Substrato determinístico | "Motor de receitas" | OpenRewrite / libcst: reescritas declarativas de AST com garantias de segurança |
| Codemod | "Programa que modifica código" | Uma regra de reescrita que altera o código-fonte mecanicamente |
| Deriva de build | "Distorção de versão de ferramenta" | Mudanças sutis de comportamento do Maven / Gradle / uv entre versões maiores |
| Classe de falha | "Balde da taxonomia" | Um motivo rotulado pelo qual um repositório não migrou: dependência, sintaxe, teste, ferramenta de build, orçamento |
| Delta de cobertura | "Preservação de cobertura" | Variação da % de cobertura de testes do base para o branch migrado |
| Turno do agente | "Rodada de chamada de ferramenta" | Um ciclo planejar -> agir -> observar no loop do agente |
| Esgotamento de orçamento | "Bateu no teto" | O repositório consumiu seu limite de 30 min / US$ 8 / 20 turnos sem passar |

## Leitura complementar

- [Amazon MigrationBench](https://aws.amazon.com/blogs/devops/amazon-introduces-two-benchmark-datasets-for-evaluating-ai-agents-ability-on-code-migration/) — o benchmark canônico de 2026
- [Moderne.io OpenRewrite platform](https://www.moderne.io) — a referência de substrato determinístico
- [OpenRewrite documentation](https://docs.openrewrite.org) — criação de receitas
- [Grit.io](https://www.grit.io) — DSL de codemod alternativa
- [OpenAI sandboxed migration cookbook](https://developers.openai.com/cookbook/examples/agents_sdk/sandboxed-code-migration/sandboxed_code_migration_agent) — a referência do Agents SDK
- [Google App Engine Py2 to Py3 migrator](https://cloud.google.com/appengine) — benchmark de migração alternativo
- [libcst](https://github.com/Instagram/LibCST) — substrato determinístico para Python
- [Daytona sandboxes](https://daytona.io) — sandbox por branch de referência
