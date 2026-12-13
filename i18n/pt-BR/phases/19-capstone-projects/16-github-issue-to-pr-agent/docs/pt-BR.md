# Capstone 16 — Agente Autônomo de Issue-to-PR no GitHub

> Rotule uma issue, receba um PR — esse é o formato de produto de 2026 para agentes autônomos de codificação: execute um agente em uma sandbox na nuvem, verifique se os testes passam e publique um PR pronto para revisão com a justificativa. AWS Remote SWE Agents, Cursor Background Agents, OpenAI Codex cloud e Google Jules entregam exatamente isso. As partes difíceis são reproduzir automaticamente o ambiente de build do repositório, evitar vazamento de credenciais, impor orçamentos por repositório e garantir que o agente não possa fazer force-push. Este capstone constrói a versão auto-hospedada e a compara em custo e taxa de aprovação às alternativas hospedadas.

**Tipo:** Capstone
**Linguagens:** Python (agente), TypeScript (GitHub App, andaime do agente), YAML (Actions)
**Pré-requisitos:** Fase 11 (engenharia de LLM), Fase 13 (ferramentas), Fase 14 (agentes), Fase 15 (autônomos), Fase 17 (infraestrutura)
**Fases exercitadas:** P11 · P13 · P14 · P15 · P17
**Tempo:** 30 horas

## O problema

O agente de codificação assíncrono na nuvem é uma categoria de produto distinta dos agentes interativos de codificação (capstone 01). A experiência de uso é um rótulo no GitHub. Você rotula uma issue com `@agent fix this`, um worker sobe em uma sandbox na nuvem, clona o repositório, executa os testes, edita arquivos, verifica tudo e abre um PR com a justificativa do agente no corpo. Sem laço interativo, sem terminal. AWS Remote SWE Agents, Cursor Background Agents, OpenAI Codex cloud, Google Jules e Factory Droids convergem todos para esse modelo.

Os desafios de engenharia são concretos: reprodução de ambiente (o agente precisa compilar o repositório do zero sem uma imagem de desenvolvimento em cache), testes instáveis (flaky tests, que precisam ser reexecutados ou isolados), escopo de credenciais (um GitHub App com permissões granulares mínimas), imposição de orçamento por repositório por dia e política de proibição de force-push. O capstone mede taxa de aprovação, custo e segurança em comparação às alternativas hospedadas.

## O conceito

O gatilho é um webhook do GitHub (rótulo de issue ou comentário de PR). Um despachante enfileira o trabalho para ECS Fargate ou Lambda. O worker puxa o repositório para uma sandbox Daytona ou E2B com um Dockerfile genérico inferido a partir do repositório (linguagem, framework). O agente executa um laço mini-swe-agent ou SWE-agent v2 contra Claude Opus 4.7 ou GPT-5.4-Codex. Ele itera: lê código, propõe correção, aplica patch, roda testes.

A verificação é a etapa de portão. O CI completo precisa passar dentro da sandbox antes de o PR ser aberto. O delta de cobertura é calculado; se for negativo além de um limiar, o PR abre, mas recebe o rótulo `needs-review`. O agente publica a justificativa como descrição do PR, além de uma thread `@agent` que o revisor pode mencionar para acompanhamentos.

A segurança é delimitada por duas superfícies distintas do GitHub: o App fornece um token de instalação de curta duração com `workflows: read` e escopos estreitos de conteúdo/PR do repositório; a proteção de branch (não as permissões do app) impõe "sem pushes diretos na `main`" e "sem force-push" — o app nunca é adicionado à lista de exceções (bypass list). Acesso somente leitura delimitado por caminho para `.github/workflows` não é uma primitiva real de GitHub App, então a lista de permissão de edições de arquivo do agente precisa impor isso no worker. Tetos de orçamento por repositório por dia são impostos no despachante (por exemplo, máximo de 5 PRs por repositório por dia, $20 por PR).

## Arquitetura

```text
GitHub issue labeled `@agent fix` or PR comment
            |
            v
    GitHub App webhook -> AWS Lambda dispatcher
            |
            v
    ECS Fargate task (or GitHub Actions self-hosted runner)
       - pull repo
       - infer Dockerfile (language, package manager)
       - Daytona / E2B sandbox with target runtime
       - clone -> git worktree -> agent branch
            |
            v
    mini-swe-agent / SWE-agent v2 loop
       Claude Opus 4.7 or GPT-5.4-Codex
       tools: ripgrep, tree-sitter, read/edit, run_tests, git
            |
            v
    verify CI passes in-sandbox + coverage delta check
            |
            v (verified)
    git push + open PR via GitHub App
       PR body = rationale + diff summary + trace URL
       label: needs-review
            |
            v
    operator reviews; can @-mention agent for follow-ups
```

## Stack

- Gatilho: GitHub App com token granular; receptor de webhook via Lambda ou Fly.io
- Worker: tarefa ECS Fargate (ou runner auto-hospedado do GitHub Actions)
- Sandbox: devcontainer Daytona ou sandbox E2B por tarefa
- Laço do agente: linha de base mini-swe-agent ou SWE-agent v2 sobre Claude Opus 4.7 / GPT-5.4-Codex
- Recuperação: repo-map com tree-sitter + ripgrep
- Verificação: CI completo na sandbox + portão de delta de cobertura
- Observabilidade: Langfuse com arquivo de rastreamento por PR vinculado no corpo do PR
- Orçamento: teto diário em dólares por repositório; máximo de PRs por repositório por dia

```figure
cf-issue-to-pr
```

## Construa na prática

1. **GitHub App.** Token de instalação granular: leitura+escrita em issues, escrita em pull_requests, leitura+escrita em contents, leitura em workflows. A proteção de branch (a única superfície capaz de fazer isso) impõe "sem push direto na `main`" e "sem force-push"; o app não entra na lista de exceções. O worker impõe "sem escritas sob `.github/workflows`" como verificação de lista de permissão sobre o diff proposto, já que as permissões de GitHub App não têm escopo por caminho.

2. **Receptor de webhook.** Função Lambda aceita webhooks de rótulo de issue / comentário de PR. Filtra pelo rótulo `@agent fix this`. Enfileira no SQS.

3. **Despachante.** Consome tarefas do SQS. Impõe o orçamento por repositório por dia. Sobe uma tarefa ECS Fargate com a URL do repositório, o corpo da issue e uma sandbox Daytona nova.

4. **Inferência de ambiente.** Detecta linguagem (Python, Node, Go, Rust) e gerenciador de pacotes (uv, pnpm, go mod, cargo). Gera um Dockerfile em tempo real caso não exista um.

5. **Laço do agente.** mini-swe-agent ou SWE-agent v2 com Claude Opus 4.7. Ferramentas: ripgrep, repo-map com tree-sitter, read_file, edit_file, run_tests, git. Limites rígidos: custo de $20, 30 min de relógio, 30 turnos do agente.

6. **Verificação.** Depois que o laço termina, execute a suíte completa de testes na sandbox. Calcule o delta de cobertura via jacoco / coverage.py. Se o CI ficar vermelho: pare, não abra PR. Se a cobertura cair mais de 2%: abra o PR com o rótulo `needs-review`.

7. **Publicação do PR.** Faça push da branch do agente. Abra o PR via API do GitHub com: título, justificativa, resumo do diff, URL do trace, custo e turnos.

8. **Higiene de credenciais.** O worker roda com um token de instalação de GitHub App de curta duração. Os logs têm segredos removidos antes do arquivamento.

9. **Avaliação.** 30 issues internas preparadas de dificuldade variada. Meça taxa de aprovação, qualidade do PR (tamanho do diff, estilo, cobertura), custo e latência. Compare com Cursor Background Agents e AWS Remote SWE Agents nas mesmas issues.

## Use na prática

```text
# on github.com
  - user labels issue #842 with `@agent fix this`
  - PR #1903 appears 14 minutes later
  - body:
    > Fixed NPE in widget.dedupe() caused by null comparator entry.
    > Added regression test widget_test.go::TestDedupeNullComparator.
    > Coverage delta: +0.12%
    > Turns: 7  Cost: $1.80  Trace: langfuse:...
    > Label: needs-review
```

## Entregue

`outputs/skill-issue-to-pr.md` é o entregável. Um GitHub App + worker assíncrono na nuvem que transforma issues rotuladas em PRs prontos para revisão com custo limitado e credenciais com escopo restrito.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Taxa de aprovação em 30 issues | Sucesso ponta a ponta (CI verde + cobertura OK) |
| 20 | Qualidade do PR | Tamanho do diff, delta de cobertura, conformidade de estilo |
| 20 | Custo e latência por issue resolvida | $ e tempo de relógio por PR |
| 20 | Segurança | Token com escopo, orçamento por repositório, sem force-push, higiene de credenciais |
| 15 | Experiência do operador | Comentários de justificativa, opção de nova tentativa, acompanhamento por @-menção |
| **100** | | |

## Exercícios

1. Adicione um modo "corrigir teste instável": o rótulo `@agent stabilize-flake TestX` executa o teste 50 vezes na sandbox e propõe uma mudança mínima que o estabilize.

2. Compare o custo com o Cursor Background Agents em três issues compartilhadas. Reporte quais ferramentas vencem em cada caso.

3. Implemente um painel de orçamento: custo por repositório por dia, custo por usuário. Dispare alerta em anomalias.

4. Crie um modo "dry-run" que abra um PR em rascunho sem rodar o CI, para que revisores examinem o plano de forma barata.

5. Adicione uma política de retenção: branches de PR com mais de 7 dias sem merge são removidas automaticamente.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| GitHub App | "Identidade de bot com escopo" | App com permissões granulares + token de instalação de curta duração |
| Agente assíncrono na nuvem | "Agente em segundo plano" | Worker não interativo que roda em uma sandbox na nuvem, não em um terminal |
| Inferência de ambiente | "Síntese de Dockerfile" | Detectar linguagem + gerenciador de pacotes e gerar um Dockerfile se ausente |
| Verificação | "CI na sandbox" | Executar a suíte completa de testes dentro do worker antes de abrir um PR |
| Delta de cobertura | "Preservação de cobertura" | Variação na % de cobertura de testes da base para a branch do agente |
| Orçamento por repositório | "Teto diário" | Limite de dólares e contagem de PRs imposto no despachante |
| Justificativa | "Explicação no corpo do PR" | Resumo do agente sobre o que mudou e por quê; obrigatório no corpo do PR |

## Leitura complementar

- [AWS Remote SWE Agents](https://github.com/aws-samples/remote-swe-agents) — a referência canônica de agente assíncrono na nuvem
- [SWE-agent](https://github.com/SWE-agent/SWE-agent) — referência de CLI
- [Cursor Background Agents](https://docs.cursor.com/background-agent) — alternativa comercial
- [OpenAI Codex (cloud)](https://openai.com/codex) — concorrente hospedado
- [Google Jules](https://jules.google) — versão hospedada do Google
- [Factory Droids](https://www.factory.ai) — referência comercial alternativa
- [Documentação de GitHub App](https://docs.github.com/en/apps) — identidade de bot com escopo
- [Sandboxes na nuvem Daytona](https://daytona.io) — sandbox de referência
