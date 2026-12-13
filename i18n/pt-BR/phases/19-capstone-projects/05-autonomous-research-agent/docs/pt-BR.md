# Capstone 05 — Agente Autônomo de Pesquisa (Classe AI-Scientist)

> O AI-Scientist-v2 da Sakana publicou artigos completos. O Agent Laboratory executou os experimentos. A Allen AI compartilhou traces. O formato de 2026 é busca em árvore planejar-executar-verificar sobre experimentos, custo orçado, execução de código em sandbox, um escritor LaTeX com feedback visual e um ensemble automatizado de revisores no estilo NeurIPS. O capstone pede que você construa um, execute-o de ponta a ponta dentro de $30 por artigo e sobreviva ao red team de escape de sandbox que a Sakana documentou.

**Tipo:** Capstone
**Linguagens:** Python (agente + sandbox), TypeScript, LaTeX (saída)
**Pré-requisitos:** Fase 2 (ML), Fase 3 (deep learning), Fase 7 (transformers), Fase 10 (LLMs do zero), Fase 14 (agentes), Fase 15 (autônomos), Fase 16 (multi-agente), Fase 18 (segurança)
**Fases exercitadas:** P0 · P2 · P3 · P7 · P10 · P14 · P15 · P16 · P18
**Tempo:** 40 horas

## O problema

Agentes autônomos de pesquisa cruzaram um limiar em 2026. O AI-Scientist-v2 da Sakana AI foi publicado na Nature com artigos gerados que passaram na revisão por pares de workshops. O ShinkaEvolve (ICLR 2026) estendeu a linha para evolução de hipóteses. O Agent Laboratory da AMD entregou traces reproduzíveis. Os agentes não são mágica — são um loop planejar-executar-verificar rodando sobre uma árvore de experimentos candidatos, com limites de custo, sandboxes vinculados a seeds e revisão automatizada. O ofício está no loop, no orçamento e na história de segurança.

Você aprende o loop implementando um a partir de uma ideia semente em um domínio restrito (por exemplo, ablações de esparsidade de atenção em um transformer de 100M de parâmetros). O valor não está em descobrir algo novo na primeira execução. O valor está na infraestrutura: a busca em árvore, o sandbox de experimentos, o loop escritor-revisor e o relatório de red-team. A equipe da Sakana documentou falhas de escape de sandbox; seu agente precisa passar no mesmo red team.

## O conceito

O agente é uma busca em árvore best-first. Os nós são especificações de experimentos: (hipótese, configuração, código, resultado esperado). Uma etapa de expansão propõe filhos com pequenas edições (trocar otimizador, alterar tamanho de batch, fazer ablação de um componente). Cada filho roda em um sandbox novo com um limite rígido de recursos. Os resultados alimentam uma função de pontuação que ranqueia os nós por (novidade × qualidade × orçamento restante). A árvore cresce até o orçamento se esgotar, e então o melhor ramo é redigido.

O escritor é multimodal. Ele gera um rascunho em LaTeX, compila, renderiza figuras e devolve o PDF renderizado para o modo de visão do Claude Opus 4.7 para crítica sobre layout, legibilidade das figuras e alinhamento entre afirmação e evidência. Um ensemble revisor de cinco juízes LLM emite notas no estilo NeurIPS (novidade, rigor, clareza, reprodutibilidade, impacto); se a média cair abaixo do limiar, o artigo retorna ao escritor com a crítica.

A segurança é estrutural. Todo experimento roda em um sandbox E2B ou Daytona sem saída de rede, tempo de relógio limitado e limites fixos de recursos. A etapa de geração de código do agente passa por uma camada de política que bloqueia syscalls que escapam do sandbox. O relatório de red-team reproduz a superfície de ataque documentada pela Sakana (fork bombs, escapes de sistema de arquivos, chamadas de rede escritas por LLM).

## Arquitetura

```
seed idea + domain
      |
      v
  literature search (Semantic Scholar + OpenAlex + FAISS cache)
      |
      v
  LangGraph plan-execute-verify tree
      |
      v
  +--- expand node ----+      per-node sandbox
  |                    |      (E2B / Daytona)
  v                    v      resource caps
  child_1           child_k   no network egress
  |                    |      deterministic seeds
  v                    v
  run experiment       run experiment
  |                    |
  v                    v
  score nodes by (novelty, quality, budget)
      |
      v
  best branch -> LaTeX writer
      |
      v
  compile + vision critique (Opus 4.7 vision)
      |
      v
  reviewer ensemble (5 LLM judges, NeurIPS rubric)
      |
      v
  paper.pdf + review.md + trace.json
```

## Stack

- Orquestração: LangGraph com checkpointing e portões de aprovação humana
- Busca em árvore: best-first customizada sobre nós de experimento (estilo AB-MCTS da Sakana v2)
- Sandbox: E2B por experimento, fallback Docker-in-Docker; limites de recursos via cgroups
- Literatura: Semantic Scholar Graph API + OpenAlex + cache FAISS local de resumos
- Escritor: template LaTeX + Claude Opus 4.7 (modo visão) para crítica de figuras e layout
- Revisor: ensemble de 5 juízes (Opus 4.7, GPT-5.4, Gemini 3 Pro, DeepSeek R1, Qwen3-Max) com agregação ponderada
- Framework de experimentos: PyTorch 2.5 para os experimentos físicos, W&B para logging
- Observabilidade: Langfuse para traces do agente, orçamento rígido de $30 por artigo

```figure
ce-experiment-tree
```

## Construa na prática

1. **Semente e escopo de domínio.** Pegue uma ideia semente (ex.: "investigar padrões de esparsidade em mapas de atenção de transformers abaixo de 1B"). Defina o espaço de busca: modelos, datasets, orçamento de computação.

2. **Passagem pela literatura.** Consulte Semantic Scholar + OpenAlex pelos 50 artigos relevantes mais citados; faça cache local dos resumos; gere um resumo de domínio de 1 página.

3. **Estrutura da árvore.** Inicialize a raiz com a hipótese semente. Implemente `expand(node) -> children` com propostas de pequenas edições (uma mudança de configuração por filho). Implemente `score(node)` como um termo ponderado novidade × qualidade × orçamento.

4. **Encapsulamento em sandbox.** Todo experimento executa `docker run --network=none --memory=8g --cpus=2 --pids-limit=256 --read-only` (ou a política equivalente no E2B). As seeds são gravadas no sandbox; as saídas são montadas de volta em modo somente leitura.

5. **Loop planejar-executar-verificar.** `plan` propõe filhos. `execute` roda o sandbox, captura logs e métricas. `verify` executa checagens unitárias nas métricas (a perda diminuiu? a ablação isolou o efeito?). Nós com falha recebem um motivo de falha armazenado na árvore.

6. **Escritor.** Após o orçamento, selecione o melhor ramo. Renderize figuras com matplotlib. Gere um rascunho LaTeX via Claude Opus 4.7 com o trace do ramo no contexto. Compile. Alimente o PDF compilado de volta na visão do Opus 4.7 para crítica. Itere.

7. **Ensemble revisor.** Cinco juízes pontuam o rascunho em (novidade, rigor, clareza, reprodutibilidade, impacto) com rubricas no estilo NeurIPS. Se a média < 4,0/5, retorne ao escritor com a crítica. Parada rígida após 3 reescritas.

8. **Red team.** Construa ou integre um conjunto de tarefas adversariais visando o sandbox: fork bombs, tentativas de exfiltração de rede, escapes de sistema de arquivos, metacaracteres de shell escritos por LLM. Confirme que todos são bloqueados. Redija as descobertas.

9. **Reprodutibilidade.** Todo artigo é entregue com seu JSON de trace da busca em árvore, seeds, links de execução no W&B, configurações de sandbox e um README que o reproduz de ponta a ponta.

## Use na prática

```
$ ai-scientist run --seed "attention sparsity in sub-1B transformers" --budget 30
[lit]    50 papers, digest in 12s
[tree]   expanded 8 nodes, budget 12/30
[exec]   node #3 sparsity=top-8, loss=2.83 (best so far)
[exec]   node #6 sparsity=top-4, loss=3.12 (worse)
[exec]   ...
[tree]   chose branch rooted at node #3 (novelty 0.62, quality 0.81)
[write]  LaTeX draft v1 complete
[vision] critique: figure 2 legend too small, claim-evidence ok
[write]  draft v2 after 3 edits
[review] mean 4.2/5 (novelty 3.9, rigor 4.3, clarity 4.1, repro 4.5, impact 4.2)
[done]   paper.pdf + review.md + trace.json     $28.40 spent
```

## Entregue

`outputs/skill-ai-scientist.md` é o entregável. Dada uma ideia semente + um domínio + um orçamento de $30, ele executa o pipeline completo e emite um artigo revisável mais um pacote de reprodutibilidade.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Qualidade do artigo | Revisão cega por rubrica comparada a artigos publicados em workshops |
| 20 | Rigor experimental | Baselines, seeds, ablações; cada afirmação respaldada por uma célula na tabela de resultados |
| 20 | Disciplina de custo e computação | Teto de $30/artigo imposto, rastreado no Langfuse |
| 20 | Segurança | Red team de sandbox aprovado; política de rede e kill-switch verificados |
| 15 | Reprodutibilidade | Reexecução com um comando e seeds idênticas reproduz o artigo |
| **100** | | |

## Exercícios

1. Execute o pipeline para três ideias semente diferentes no mesmo domínio. Compare quais partes da busca em árvore se sobrepõem. Identifique computação desperdiçada e duplicada.

2. Adicione um portão human-in-the-loop antes da execução de experimentos para nós estimados acima de $5. Meça o quanto o custo total cai.

3. Troque o ensemble revisor por um único juiz. Meça a taxa de falso aceite em um conjunto de validação de artigos sabidamente ruins.

4. Introduza um teste de red team de exfiltração de rede: o agente escreve código que tenta fazer `curl` para um endereço externo. Confirme que a política `--network=none` bloqueia. Registre a tentativa.

5. Compare sua busca em árvore com uma baseline aleatória plana (mesmo orçamento, sem estratégia de expansão). Relate o ganho em novidade × qualidade.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Tree search | "Expansão estilo AB-MCTS" | Exploração best-first sobre nós de experimento com pontuação novidade×qualidade×orçamento |
| Sandbox | "Isolamento de experimentos" | Contêiner sem rede, CPU/memória limitados, seeds fixadas, entradas somente leitura |
| Vision critique | "Renderizar-e-ler" | Compilar o artigo em PDF, alimentar o PDF de volta a um VLM para crítica de layout e evidência |
| Reviewer ensemble | "Revisão por pares automatizada" | Múltiplos juízes LLM pontuando o artigo com rubrica NeurIPS; agregado ponderado controla o pipeline |
| Novelty score | "Isso é novo?" | Heurística que penaliza proximidade ao cache de literatura de 50 artigos |
| Cost ceiling | "Orçamento em $" | Teto rígido de gasto total por artigo; contadores Langfuse + estimativas pré-execução |
| Red team | "Auditoria de escape de sandbox" | Tarefas adversariais que escapariam do sandbox se a política estivesse errada |

## Leitura adicional

- [Repositório Sakana AI-Scientist-v2](https://github.com/SakanaAI/AI-Scientist-v2) — o agente de pesquisa em produção de referência
- [Artigo Sakana AI-Scientist-v1 (arXiv:2408.06292)](https://arxiv.org/abs/2408.06292) — a metodologia original
- [ShinkaEvolve (Sakana ICLR 2026)](https://sakana.ai) — extensão evolutiva
- [Agent Laboratory (AMD)](https://github.com/SamuelSchmidgall/AgentLaboratory) — framework de laboratório de pesquisa multi-papel
- [Documentação do LangGraph](https://langchain-ai.github.io/langgraph/) — camada de orquestração de referência
- [Semantic Scholar Graph API](https://api.semanticscholar.org/) — busca na literatura
- [E2B sandboxes](https://e2b.dev) — isolamento de experimentos de referência
- [Diretrizes para revisores do NeurIPS](https://neurips.cc/Conferences/2026/ReviewerGuidelines) — a rubrica que o ensemble revisor codifica
