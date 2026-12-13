# Instruções de Agente como Restrições Executáveis

> Instruções escritas como prosa são desejos. Instruções escritas como restrições são testes. O workbench transforma cada regra em algo que um agente pode verificar em tempo de execução e um revisor pode conferir depois.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 32 (Workbench Mínimo)
**Tempo:** ~50 minutos

## Objetivos de aprendizagem

- Separar prosa de roteamento de regras operacionais.
- Expressar regras de inicialização, ações proibidas, definição de pronto, tratamento de incerteza e fronteiras de aprovação como restrições verificáveis por máquina.
- Implementar um verificador de regras (rule checker) que pontua uma execução contra o conjunto de regras.
- Tornar o conjunto de regras amigável a diffs para que a revisão veja o que mudou.

## O problema

Um `AGENTS.md` típico parece documentação de onboarding. Ele diz ao agente para "ter cuidado", "testar completamente" e "perguntar se tiver dúvida". Três dias depois, o agente entrega uma mudança sem testes, escreve em um diretório proibido e nunca pergunta porque nunca soube onde ficava o limite.

Instruções são poderosas quando são operacionais e fracas quando são aspiracionais. A solução é escrever regras que o workbench consiga interpretar e o revisor consiga pontuar.

## O conceito

As regras pertencem a `docs/agent-rules.md`, longe do roteador raiz curto. Cada regra tem um nome, uma categoria e uma checagem (`check`).

```mermaid
flowchart LR
  Router[AGENTS.md] --> Rules[docs/agent-rules.md]
  Rules --> Checker[rule_checker.py]
  Checker --> Report[rule_report.json]
  Report --> Reviewer[Reviewer]
```

### Cinco categorias que cobrem a maioria das regras

| Categoria | Pergunta que a regra responde | Exemplo |
|-----------|-------------------------------|---------|
| Inicialização (Startup) | O que precisa ser verdade antes do trabalho começar? | "arquivo de estado existe e está atualizado" |
| Proibido (Forbidden) | O que nunca pode acontecer? | "não edite `scripts/release.sh`" |
| Definição de pronto (Definition of done) | O que prova que a tarefa está completa? | "pytest sai com 0 e linha de aceitação passa" |
| Incerteza (Uncertainty) | O que o agente faz quando está em dúvida? | "abra uma nota de dúvida em vez de adivinhar" |
| Aprovação (Approval) | O que exige aprovação humana? | "qualquer nova dependência, qualquer escrita em prod" |

Uma regra que não cabe em uma dessas cinco normalmente quer ser duas regras. Force a divisão.

### Regras são legíveis por máquina

Cada regra tem um slug, uma categoria, uma descrição de uma linha e um campo `check` que nomeia uma função em `rule_checker.py`. Adicionar uma regra significa adicionar uma checagem; o verificador cresce junto com o workbench.

### Regras são amigáveis a diffs

As regras vivem uma por cabeçalho em um único arquivo markdown. Renomeações ficam visíveis nos diffs. Novas regras entram no topo de sua categoria. Regras obsoletas são deletadas, não comentadas, porque o workbench é a fonte da verdade, não o histórico de chat de como a equipe se sentia no trimestre passado.

### Regras versus guardrails de framework

Guardrails de framework (guardrails do OpenAI Agents SDK, interrupções do LangGraph) aplicam regras no nível de runtime. O conjunto de regras desta lição é o contrato legível por humanos e revisável que esses guardrails implementam. Você precisa dos dois: o runtime captura violações durante um turno, o conjunto de regras prova que o runtime está fazendo a coisa certa.

### Divulgação progressiva: um mapa, não uma enciclopédia

O motivo pelo qual o `AGENTS.md` continua crescendo é que todo incidente adiciona uma regra e nenhum incidente remove uma. Um ano depois, o arquivo tem duas mil linhas, e o agente lê a primeira tela, fica sem orçamento de atenção e age sobre uma fração do que lhe foi dito. Um arquivo de instruções gigante falha pelo mesmo motivo que um documento de onboarding de quarenta páginas falha: o leitor passa os olhos uma vez e nunca volta à parte que importava.

A solução não é um arquivo mais curto. É um arquivo em camadas. O roteador raiz permanece pequeno o suficiente para ser lido a cada sessão e não contém nada além de ponteiros. A profundidade vive em arquivos de tópicos que o agente carrega apenas quando a tarefa os toca. Dê ao agente um mapa, não a enciclopédia inteira, e deixe-o caminhar até a página de que precisa.

```
AGENTS.md                  # roteador, < 50 linhas: o que é este repo, onde olhar, as 5 regras rígidas
docs/
  agent-rules.md           # o conjunto completo de regras (esta lição)
  architecture.md          # carregado quando a tarefa toca fronteiras de módulos
  testing.md               # carregado quando a tarefa escreve ou executa testes
  deploy.md                # carregado apenas para trabalho de release, protegido por regra de aprovação
feature_list.json          # o backlog (Fase 14 · 36)
```

| Camada | Vive em | Lido quando | Orçamento de tamanho |
|--------|---------|-------------|----------------------|
| Roteador | `AGENTS.md` | Toda sessão, sempre | Menos de ~50 linhas |
| Regras | `docs/agent-rules.md` | Toda sessão, na inicialização | Uma tela por categoria |
| Docs de tópico | `docs/<topic>.md` | Apenas quando a tarefa toca aquele tópico | Tão profundo quanto necessário |

Dois testes mantêm o empilhamento honesto. O teste de alcançabilidade: um agente deve alcançar qualquer regra em no máximo dois saltos a partir do roteador, então o roteador deve ligar cada doc de tópico por caminho, não descrevê-lo em prosa. O teste de frescor: o roteador é curto o suficiente para que um revisor o releia em todo PR, que é a única coisa que o impede de crescer silenciosamente de volta para a enciclopédia que substituiu. Um ponteiro que não resolve mais é uma falha pior do que uma regra ausente, então um link quebrado no roteador é em si uma violação da checagem de inicialização.

```figure
wb-rule-checkoff
```

## Construa na prática

`code/main.py` entrega:

- Parser de `agent-rules.md` que carrega regras em uma dataclass.
- Funções de checagem no estilo `rule_checker.py`, uma por referência `check`.
- Uma execução de demonstração de agente que viola duas regras e uma passagem de verificação que as captura.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: conjunto de regras parseado, trace da execução, aprovação/falha por regra e um `rule_report.json` salvo ao lado do script.

## Padrões de produção na prática

Três padrões separam um conjunto de regras que dura um trimestre de um que decai em uma semana.

**Marcação de severidade no momento da escrita.** Toda regra carrega `severity`: `block`, `warn` ou `info`. O verificador reporta os três; o runtime só recusa em `block`. A maioria das equipes exagera na severidade no início e depois a enfraquece silenciosamente sob pressão de prazo; marcar no momento da escrita força a calibração antecipada. Combine com a barreira de verificação (Fase 14 · 38), que assina qualquer exceção de uma regra `block` em um log de auditoria `overrides.jsonl`.

**Expiração de regras como função de força.** Toda regra carrega uma data `expires_at` (padrão 90 dias a partir da criação). O verificador emite um aviso quando uma regra não expirada teve zero violações por 60 dias consecutivos; a próxima revisão trimestral ou justifica mantê-la, ou a rebaixa para `info`, ou a deleta. Os dados de produção do AI Code Review da Cloudflare (abril de 2026, 131.246 execuções de revisão em 5.169 repositórios em 30 dias) mostraram que conjuntos de regras com expiração explícita permaneceram abaixo de 30 regras por repositório; conjuntos sem ela cresceram para 80+, com a maioria nunca disparando.

**Markdown como fonte, JSON como cache.** `agent-rules.md` é o arquivo editado; `agent-rules.lock.json` é um cache que o verificador lê no caminho crítico. O lock é regenerado por um hook de pre-commit. Diffs em Markdown são revisáveis; o parsing de Markdown fica fora de cada turno, porque o verificador carrega apenas o pequeno JSON pré-construído. Mesmo formato que `package.json` / `package-lock.json` e `Cargo.toml` / `Cargo.lock`.

## Use na prática

Em produção:

- Claude Code, Codex e Cursor leem as regras no início da sessão e as citam ao recusar ações. O verificador as reexecuta no CI para capturar deriva silenciosa.
- Guardrails do OpenAI Agents SDK registram as mesmas checagens como guardrails de entrada e saída. O markdown é a superfície de documentação; o SDK é a superfície de runtime.
- Interrupções do LangGraph disparam quando um nó em execução viola uma regra. O handler de interrupção lê a regra, pergunta ao humano e retoma.

O conjunto de regras é portável entre todos os três porque é apenas markdown mais nomes de função.

## Entregue

`outputs/skill-rule-set-builder.md` entrevista o dono de um projeto, classifica suas instruções em prosa existentes nas cinco categorias e emite um `agent-rules.md` versionado mais um stub de verificador.

## Exercícios

1. Adicione uma sexta categoria se o seu produto genuinamente precisar dela. Defenda por que ela não se reduz a uma das cinco.
2. Estenda o verificador para que uma regra possa carregar uma severidade (`block`, `warn`, `info`) e o relatório agregue de acordo.
3. Conecte o verificador ao CI: falhe o build se uma regra de severidade `block` falhar na execução mais recente do agente.
4. Adicione um campo "expiry" por regra. Após 90 dias sem uma falha na checagem, a regra entra para revisão.
5. Encontre um `AGENTS.md` real e reescreva-o como regras em cinco categorias. Quantas linhas eram operacionais? Quantas eram aspiracionais?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Regra operacional | "Uma instrução real" | Uma regra que o workbench consegue verificar em tempo de execução |
| Regra aspiracional | "Tenha cuidado" | Uma regra sem checagem; delete ou promova |
| Definição de pronto | "Aceitação" | Uma prova objetiva baseada em arquivos de que a tarefa está completa |
| Severidade block | "Regra rígida" | Violação interrompe a execução; não pode ser silenciada sem um operador |
| Expiração de regra | "Limpeza de regras obsoletas" | Uma regra sem falhas em N dias entra para aposentadoria |

## Leitura complementar

- [OpenAI Agents SDK guardrails](https://openai.github.io/openai-agents-python/guardrails/)
- [LangGraph interrupts](https://langchain-ai.github.io/langgraph/how-tos/human_in_the_loop/breakpoints/)
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents)
- [Rick Hightower, Agent RuleZ: A Deterministic Policy Engine](https://medium.com/@richardhightower/agent-rulez-a-deterministic-policy-engine-for-ai-coding-agents-9489e0561edf) — severidade block/warn/info em produção
- [Cloudflare, Orchestrating AI Code Review at Scale](https://blog.cloudflare.com/ai-code-review/) — 131k execuções de revisão, lições de composição de regras
- [microservices.io, GenAI development platform — part 1: guardrails](https://microservices.io/post/architecture/2026/03/09/genai-development-platform-part-1-development-guardrails.html) — defesa em profundidade entre regras e CI
- [Type-Checked Compliance: Deterministic Guardrails (arXiv 2604.01483)](https://arxiv.org/pdf/2604.01483) — Lean 4 como limite superior de regra como checagem
- [logi-cmd/agent-guardrails](https://github.com/logi-cmd/agent-guardrails) — implementação de merge-gate: escopo, testes de mutação, orçamentos de violação
- Fase 14 · 32 — o workbench mínimo no qual este conjunto de regras se encaixa
- Fase 14 · 38 — a barreira de verificação que consome o relatório de regras
- Fase 14 · 39 — o agente revisor que pontua a conformidade com as regras
