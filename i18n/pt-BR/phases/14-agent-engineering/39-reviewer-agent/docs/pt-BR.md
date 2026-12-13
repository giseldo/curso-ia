# Agente Revisor: Separe o Construtor do Avaliador

> O agente que escreveu o código não pode avaliá-lo. Um revisor é um segundo loop com um prompt de sistema diferente, um objetivo diferente e acesso somente leitura a tudo o que o construtor produziu. A lacuna entre construtor e revisor é onde vive a maior parte da confiabilidade.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 38 (Portão de Verificação)
**Tempo:** ~55 minutos

## Objetivos de aprendizagem

- Explicar por que o mesmo agente não consegue revisar com confiabilidade o próprio trabalho.
- Construir um loop de agente revisor que consome artefatos do construtor e emite um relatório de revisão estruturado.
- Elaborar uma rubrica de revisão que avalia dimensões específicas, não impressões vagas.
- Conectar o revisor ao workbench para que a etapa de revisão humana comece a partir de um artefato real.

## O problema

Você pede ao agente para corrigir um bug. Ele edita quatro arquivos, roda os testes e informa que terminou. O portão de verificação (Fase 14 · 38) confirma que a aceitação rodou e o escopo se manteve. O portão diz `passed: true`. Você faz o merge. Dois dias depois, descobre que a correção resolveu a metade errada do bug.

Aceitação é necessária, não suficiente. O revisor faz as perguntas que a aceitação não consegue fazer: isso resolveu o problema certo? Expandiu o escopo sem sinalizar? Documentou premissas que deveriam ter sido questionadas? Deixou o workbench em um estado que a próxima sessão consiga retomar?

## O conceito

```mermaid
flowchart LR
  Builder[Agente Construtor] --> Artifacts[diff + state + feedback + verdict]
  Artifacts --> Reviewer[Agente Revisor]
  Reviewer --> Rubric[reviewer_checklist.md]
  Reviewer --> Report[review_report.json]
  Report --> Human[Aprovação Humana]
```

### Rubrica do revisor

Cinco dimensões, cada uma pontuada de 0 a 2.

| Dimensão | Pergunta |
|----------|----------|
| Aderência ao problema | A mudança resolveu a tarefa como foi enunciada, e não uma tarefa parecida? |
| Disciplina de escopo | As edições ficaram confinadas ao contrato ou o contrato cresceu deliberadamente? |
| Premissas | Todas as premissas ocultas estão registradas em algum lugar revisável? |
| Qualidade da verificação | O comando de aceitação realmente prova o objetivo ou provou uma versão mais fraca? |
| Prontidão para handoff | A próxima sessão conseguiria retomar de forma limpa a partir do estado atual? |

Total de 0 a 10. Uma execução abaixo de 7 é uma reprovação branda (`soft_fail`); uma execução abaixo de 5, ou qualquer dimensão em 0, é uma reprovação dura (`hard_fail`).

### O revisor é um papel separado, não um modelo separado

Você pode rodar o revisor com o mesmo modelo do construtor. A disciplina está na separação de papéis: prompt de sistema diferente, entradas diferentes, sem acesso de escrita ao diff. A mudança de postura é a mudança de sinal.

### O revisor não pode editar o diff

O revisor lê o diff, o estado, o feedback e o veredito. Ele escreve um relatório. Ele não aplica patches no diff. Se o relatório disser "corrija isto", o próximo turno do construtor faz a correção; o revisor volta a revisar. Misturar papéis destrói a lacuna.

### Rubrica do revisor versus portão de verificação

O portão (Fase 14 · 38) verifica fatos determinísticos: a aceitação rodou, as regras passaram, o escopo se manteve. O revisor faz julgamentos qualitativos: esse foi o trabalho certo, está documentado, o handoff é utilizável? Ambos são obrigatórios.

```figure
wb-builder-marker
```

## Construa na prática

`code/main.py` implementa:

- Uma dataclass `ReviewerInputs` agrupando os artefatos que o revisor lê.
- Um avaliador de rubrica com uma função por dimensão. Cada função é determinística e em nível de stub para a lição; implementações reais chamariam um LLM.
- Um escritor de `review_report.json` com as cinco notas, o total e um veredito (`pass`, `soft_fail`, `hard_fail`).
- Dois casos de demonstração: uma mudança limpa e uma mudança "testes certos, problema errado".

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: dois relatórios de revisão gravados em disco e uma tabela no console com as notas por dimensão.

## Padrões de produção na prática

Os números reais: o sistema de AI Code Review da Cloudflare de abril de 2026 executou 131.246 revisões em 48.095 merge requests em 5.169 repositórios ao longo de 30 dias. A mediana de revisão terminou em 3 minutos e 39 segundos. Até sete revisores especialistas (segurança, desempenho, qualidade de código, documentação, gestão de releases, conformidade, Engineering Codex) rodaram em paralelo sob um Coordenador de Revisão que deduplicava achados e julgava severidade. O modelo de ponta foi reservado exclusivamente para o coordenador; especialistas rodaram em camadas mais baratas.

Quatro padrões fazem isso funcionar em escala.

**Pool de especialistas, não um revisor gigante.** Um revisor com rubrica de 5 dimensões funciona para repositórios individuais. Quando a base de código passa a ter superfícies críticas de segurança, desempenho e documentação, divida em especialistas com prompts menores. O coordenador faz a deduplicação; os especialistas nunca rodam a rubrica inteira. A separação por camadas de modelo surge naturalmente: especialistas baratos, coordenador caro.

**Mitigação de viés como requisito de design, não otimização.** Juízes LLM apresentam quatro vieses confiáveis (Adnan Masood, abril de 2026): viés de posição (GPT-4 ~40% inconsistente na ordenação (A,B) vs (B,A)), viés de verbosidade (~15% de inflação de nota para saídas mais longas), autopreferência (juízes preferem saídas da mesma família de modelo) e autoridade (juízes supervalorizam referências a autores conhecidos). Mitigações: avalie ambas as ordenações e conte apenas vitórias consistentes; use escalas de 1 a 4 que recompensem explicitamente a concisão; alterne juízes entre famílias de modelos; remova nomes de autores antes de pontuar.

**Conjunto de calibração, não impressões.** Um conjunto histórico de 10 a 20 tarefas com vereditos corretos conhecidos. Rode o revisor sobre ele a cada mudança de prompt. Se a concordância com o registro histórico cair abaixo de 80%, a rubrica precisa de revisão antes de o revisor ir para produção. É isso que toda equipe acaba redescobrindo; melhor começar com isso.

**Norma híbrida com o portão.** O portão de verificação (Fase 14 · 38) cuida das checagens determinísticas (a aceitação rodou, os testes passaram, o escopo se manteve). O revisor cuida das checagens semânticas (esse foi o trabalho certo, as premissas estão documentadas, o handoff é utilizável). A orientação de 2026 da Anthropic é explícita nessa divisão: não peça ao revisor para refazer o que o portão já prova.

## Use na prática

Padrões de produção:

- **Subagentes do Claude Code.** Um subagente revisor roda depois que o construtor encerra uma tarefa. Ele publica um comentário no PR com as notas da rubrica.
- **Handoffs do OpenAI Agents SDK.** O construtor passa o bastão para o revisor ao concluir a tarefa. O revisor pode devolver com uma lista de achados ou escalar para um humano.
- **Pareamento de dois modelos.** O construtor roda em um modelo mais rápido e barato. O revisor roda em um modelo mais forte, com contexto menor, focado em julgamento.

O revisor é o segundo par de olhos que o workbench desenvolve quando humanos não conseguem fazer todas as revisões sozinhos.

## Entregue

`outputs/skill-reviewer-agent.md` gera uma rubrica de revisão específica do projeto, um stub de agente revisor conectado aos artefatos do construtor e uma integração com o portão de verificação para que a revisão humana comece a partir de um relatório escrito em vez de uma página em branco.

## Exercícios

1. Adicione uma sexta dimensão específica para o domínio do seu produto. Defenda por que ela não é absorvida pelas cinco existentes.
2. Rode o revisor com dois prompts de sistema diferentes (conciso, verboso). Qual produz um relatório que um humano tem mais chance de ler?
3. Adicione um campo `confidence` por dimensão. Recuse entregar o relatório quando a confiança na menor dimensão estiver abaixo de 0,6.
4. Construa um conjunto de calibração: 10 encerramentos históricos de tarefas com vereditos corretos conhecidos. Rode o revisor sobre eles. Onde ele discorda do registro histórico?
5. Adicione uma capacidade de "solicitar mais evidências": o revisor pode pedir ao construtor uma execução de teste específica antes de pontuar. Qual é o backoff adequado para isso não entrar em loop?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Rubrica do revisor | "Checklist" | Pontuação de 0 a 2 em cinco dimensões com uma pergunta escrita por dimensão |
| Reprovação branda (`soft_fail`) | "Precisa de revisões" | Total abaixo de 7; o construtor recebe achados para endereçar |
| Reprovação dura (`hard_fail`) | "Rejeitar" | Total abaixo de 5 ou qualquer dimensão em 0; parar e expor ao humano |
| Separação de papéis | "Prompt diferente" | O mesmo modelo pode exercer ambos os papéis; a disciplina está nas entradas e na postura |
| Piso de confiança | "Não enviar relatórios de sinal fraco" | Recusar emitir veredito quando a rubrica estiver incerta |

## Leitura complementar

- [OpenAI Agents SDK handoffs](https://openai.github.io/openai-agents-python/handoffs/)
- [Anthropic Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- [Cloudflare, Orchestrating AI Code Review at Scale](https://blog.cloudflare.com/ai-code-review/) — arquitetura com 7 especialistas + coordenador, 131 mil execuções / 30 dias
- [Agent-as-a-Judge: Evaluating Agents with Agents (OpenReview / ICLR)](https://openreview.net/forum?id=DeVm3YUnpj) — benchmark DevAI, 366 requisitos hierárquicos de solução
- [Adnan Masood, Rubric-Based Evaluations and LLM-as-a-Judge: Methodologies, Biases, Empirical Validation](https://medium.com/@adnanmasood/rubric-based-evals-llm-as-a-judge-methodologies-and-empirical-validation-in-domain-context-71936b989e80) — os 4 vieses e mitigações
- [MLflow, LLM-as-a-Judge Evaluation](https://mlflow.org/llm-as-a-judge) — ferramentas de produção para construtor/avaliador separados
- [LangChain, How to Calibrate LLM-as-a-Judge with Human Corrections](https://www.langchain.com/articles/llm-as-a-judge) — fluxo de conjunto de calibração
- [Evidently AI, LLM-as-a-judge: a complete guide](https://www.evidentlyai.com/llm-guide/llm-as-a-judge)
- [Arize, LLM as a Judge — Primer and Pre-Built Evaluators](https://arize.com/llm-as-a-judge/)
- Fase 14 · 05 — Self-Refine e CRITIC (linha de base de autorrevisão com agente único)
- Fase 14 · 30 — Desenvolvimento de agentes orientado a evals (gerador de conjunto de calibração)
- Fase 14 · 38 — o portão de verificação que o revisor lê
- Fase 14 · 40 — o pacote de handoff alimentado pelo relatório do revisor
