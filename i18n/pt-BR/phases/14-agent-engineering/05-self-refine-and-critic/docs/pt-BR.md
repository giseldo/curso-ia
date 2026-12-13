# Self-Refine e CRITIC: Melhoria Iterativa de Saídas

> O Self-Refine (Madaan et al., 2023) usa um único LLM em três papéis — gerar, dar feedback, refinar — em loop. Ganho médio: +20 pontos absolutos em 7 tarefas. O CRITIC (Gou et al., 2023) endurece a etapa de feedback roteando a verificação por ferramentas externas. Em 2026 esse padrão aparece em todo framework como "evaluator-optimizer" (Anthropic) ou um loop de guardrail (OpenAI Agents SDK).

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 03 (Reflexion)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enunciar os três prompts do Self-Refine (generate, feedback, refine) e explicar por que o histórico importa para o prompt de refino.
- Explicar a percepção crítica do CRITIC: LLMs não são confiáveis na autoverificação sem ancoragem externa.
- Implementar um loop Self-Refine em stdlib com histórico e um verificador externo opcional.
- Mapear esse padrão para o workflow "evaluator-optimizer" da Anthropic e para os guardrails de saída do OpenAI Agents SDK.

## O problema

Um agente produz uma resposta que está quase certa. Talvez uma linha de código tenha um erro de sintaxe. Talvez um resumo esteja longo demais. Talvez um plano deixe escapar um caso de borda. O que você quer é: o agente critica a própria saída e depois a corrige.

O Self-Refine mostra que isso funciona com um único modelo, sem dados de treinamento e sem RL. Mas há uma pegadinha: LLMs são ruins em autoverificação de fatos duros. O CRITIC nomeia a correção — rotear a etapa de verificação por ferramentas externas (busca, interpretador de código, calculadora, executor de testes).

Juntos, esses dois artigos definem o padrão de 2026 para melhoria iterativa: gerar, verificar (externamente quando possível), refinar, parar quando o verificador passar.

## O conceito

### Self-Refine (Madaan et al., NeurIPS 2023)

Um LLM, três papéis:

```
generate(task)            -> output_0
feedback(task, output_0)  -> critique_0
refine(task, output_0, critique_0, history) -> output_1
feedback(task, output_1)  -> critique_1
refine(task, output_1, critique_1, history) -> output_2
...
stop when feedback says "no issues" or budget exhausted.
```

Detalhe-chave: `refine` vê o histórico completo — todas as saídas e críticas anteriores — para não repetir erros. O artigo faz ablação disso: tire o histórico e a qualidade despenca.

Manchete: +20 pontos absolutos de melhoria média em 7 tarefas (matemática, código, acrônimos, diálogo) incluindo GPT-4. Sem treinamento, sem ferramentas externas, modelo único.

### CRITIC (Gou et al., arXiv:2305.11738, v4 fev/2024)

A fraqueza do Self-Refine: a etapa de feedback é um LLM pontuando a si mesmo. Para afirmações factuais isso não é confiável (uma alucinação frequentemente parece convincente para o modelo que a produziu). O CRITIC substitui `feedback(task, output)` por `verify(task, output, tools)`, onde `tools` inclui:

- Um motor de busca para afirmações factuais.
- Um interpretador de código para corretude de código.
- Uma calculadora para aritmética.
- Verificadores específicos de domínio (testes unitários, checadores de tipos, linters).

O verificador produz uma crítica estruturada ancorada nos resultados das ferramentas. O refinador então se condiciona nessa crítica.

Manchete: o CRITIC supera o Self-Refine em tarefas factuais porque a crítica é ancorada. Em tarefas sem verificadores externos (escrita criativa, formatação), o CRITIC se reduz ao Self-Refine.

### A condição de parada

Dois formatos comuns:

1. **Verificador passa.** Teste externo retorna sucesso. Preferido quando disponível (testes unitários, checador de tipos, asserção de guardrail).
2. **Nenhum feedback emitido.** O modelo diz "a saída está boa". Mais barato, mas menos confiável; combine com um limite máximo de iterações.

Padrão de 2026: combine os dois. "Pare se o verificador passar OU o modelo disser que está bom E iterations >= 2 OU iterations >= max_iterations."

### Evaluator-Optimizer (Anthropic, 2024)

O post da Anthropic de dez/2024 nomeia isso como um dos cinco padrões de workflow. Dois papéis:

- Evaluator: pontua a saída e produz uma crítica.
- Optimizer: revisa a saída dada a crítica.

Loop até o evaluator passar. Isso é Self-Refine/CRITIC no enquadramento da Anthropic. O detalhe crítico de engenharia que a Anthropic adiciona: os prompts de evaluator e optimizer devem ser substancialmente diferentes para que o modelo não apenas carimbe aprovação automática.

### Guardrails de saída do OpenAI Agents SDK

O OpenAI Agents SDK entrega esse padrão como "output guardrails". Um guardrail é um validador que roda na saída final de um agente. Se o guardrail disparar (lançar `OutputGuardrailTripwireTriggered`), a saída é rejeitada e o agente pode tentar novamente. Guardrails podem chamar ferramentas (estilo CRITIC) ou ser funções puras (estilo Self-Refine).

### Armadilhas de 2026

- **Loops de carimbo automático (rubber-stamp).** O mesmo modelo fazendo geração e crítica com o mesmo estilo de prompt converge para "parece bom para mim". Use prompts estruturalmente diferentes ou um modelo menor e barato para a crítica.
- **Super-refinamento.** Cada passada de refino adiciona latência e tokens. Orce 1–3 passadas; depois disso, escale para revisão humana.
- **CRITIC em tarefas triviais.** Se não há verificador externo, o CRITIC degenera para Self-Refine; não pague a latência por um verificador fictício.

```figure
self-refine
```

## Construa na prática

`code/main.py` implementa Self-Refine e CRITIC em uma tarefa de brinquedo: produzir uma lista curta de tópicos dado um assunto. O verificador checa o formato (3 tópicos, cada um com menos de 60 caracteres). O CRITIC adiciona um "verificador de fatos" externo que penaliza alucinações conhecidas.

Componentes:

- `generate` — produtor roteirizado.
- `feedback` — autocrítica no estilo LLM.
- `verify_external` — verificador ancorado no estilo CRITIC.
- `refine` — reescreve a saída dado o histórico.
- Condição de parada — verificador passa ou máximo de 4 iterações.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Compare as execuções de Self-Refine vs CRITIC. O CRITIC captura um erro factual que o Self-Refine deixou passar porque o verificador externo tem ancoragem que o autocrítico não tem.

## Use na prática

O evaluator-optimizer da Anthropic é esse padrão em linguagem amigável ao Claude. Os guardrails de saída do OpenAI Agents SDK têm formato CRITIC (guardrails podem chamar ferramentas). O LangGraph traz um nó de reflexão que se lê como Self-Refine. O Gemini 2.5 Computer Use do Google adiciona um avaliador de segurança por passo que é uma variante CRITIC: toda ação é verificada antes do commit.

## Entregue

`outputs/skill-refine-loop.md` configura um loop evaluator-optimizer dados o formato da tarefa, disponibilidade de verificador e orçamento de iterações. Emite prompts para generator, evaluator/verifier e optimizer, além de uma política de parada.

## Exercícios

1. Rode o exemplo de brinquedo com max_iterations=1. O CRITIC ainda ajuda?
2. Substitua o verificador externo por um ruidoso (30% de falsos positivos aleatórios). O que o loop faz? Essa é a realidade de 2026 da maioria das stacks de guardrails.
3. Implemente uma variante "gerador-crítico em modelos diferentes": modelo grande gera, modelo pequeno critica. Ele vence o mesmo modelo?
4. Leia a Seção 3 do CRITIC (arXiv:2305.11738 v4). Nomeie as três categorias de ferramentas de verificação e dê um exemplo para cada.
5. Mapeie `output_guardrails` do OpenAI Agents SDK para o papel de verificador do CRITIC. O que o SDK erra e o que acerta?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Self-Refine | "LLM que se corrige" | Loop generate -> feedback -> refine em um modelo, com histórico |
| CRITIC | "Verificação ancorada em ferramentas" | Substitui feedback por um verificador externo (busca, código, calc, testes) |
| Evaluator-Optimizer | "Padrão de workflow da Anthropic" | Dois papéis — evaluator pontua, optimizer revisa — em loop até convergir |
| Output guardrail | "Checagem pós-execução" | Validador do OpenAI Agents SDK que roda após um agente produzir saída |
| Etapa de verificação | "Fase de crítica" | A decisão estrutural: ancorada ou autoavaliada |
| Histórico de refino | "O que o modelo já tentou" | Saídas e críticas anteriores prefixadas ao prompt de refino; se remover, a qualidade colapsa |
| Loop de rubber-stamp | "Falha de autoconcordância" | Crítica com o mesmo prompt retorna "parece bom"; corrija com prompts estruturalmente diferentes |
| Condição de parada | "Teste de convergência" | Verificador passa OU sem feedback E limite de iterações; nunca condição única |

## Leitura adicional

- [Madaan et al., Self-Refine (arXiv:2303.17651)](https://arxiv.org/abs/2303.17651) — o artigo canônico
- [Gou et al., CRITIC (arXiv:2305.11738)](https://arxiv.org/abs/2305.11738) — verificação ancorada em ferramentas
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — padrão de workflow evaluator-optimizer
- [OpenAI Agents SDK docs](https://openai.github.io/openai-agents-python/) — guardrails de saída como verificadores estilo CRITIC
