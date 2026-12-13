# Desenvolvimento de Agentes Orientado a Avaliações

> A orientação da Anthropic: "comece com prompts simples, otimize-os com avaliação abrangente e adicione sistemas agênticos multi-passo apenas quando necessário." Avaliação não é o último passo. É o loop externo que guia todas as outras escolhas na Fase 14.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Toda a Fase 14.
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear as três camadas de avaliação — benchmarks estáticos, offline customizada, online em produção — e para que serve cada uma.
- Explicar o loop fechado avaliador-otimizador (evaluator-optimizer).
- Descrever a boa prática de 2026: avaliações vivem ao lado do código, rodam no CI e bloqueiam PRs.
- Conectar cada lição da Fase 14 ao caso de avaliação que ela gera.

## O problema

Agentes passam em demonstrações. Eles falham em produção de maneiras que demonstrações não conseguem prever. Benchmarks respondem "este modelo é amplamente capaz?", não "este agente está entregando os patches certos para o meu produto?". A resposta: avaliação em três camadas, rodando continuamente, com cada guardrail e regra aprendida mapeada para um caso de avaliação.

## O conceito

### Três camadas de avaliação

1. **Benchmarks estáticos** — SWE-bench Verified para código (Lição 19), WebArena/OSWorld para navegação / desktop (Lição 20), GAIA para generalista (Lição 19), BFCL V4 para uso de ferramentas (Lição 06). Use para comparação entre modelos e barreira de regressão. A contaminação é real: o SWE-bench+ encontrou 32,67% de vazamento de solução. Sempre reporte pontuações no SWE-bench Verified ou em um conjunto auditado contra vazamento, como o SWE-bench+.

2. **Avaliações offline customizadas** — o formato do seu produto:
   - LLM-as-judge (Langfuse, Phoenix, Opik — Lição 24).
   - Baseada em execução (aplicar o patch, checar testes).
   - Baseada em trajetória (comparar sequências de ações contra a referência; OSWorld-Human mostra os melhores agentes 1,4–2,7x acima da referência).

3. **Avaliações online** — produção:
   - Replays de sessão (Langfuse).
   - Alertas disparados por guardrails (Lições 16, 21).
   - Rastreamento de custo / latência por passo (spans OTel da Lição 23).

### Avaliador-otimizador (Anthropic)

O loop fechado:

1. O proponente gera a saída.
2. O avaliador julga.
3. Refina até o avaliador aprovar.

Isso é o Self-Refine (Lição 05) generalizado. Qualquer fluxo de agente importante para você pode ser envolvido em um avaliador-otimizador para ganhar confiabilidade.

### Boas práticas em 2026

- Avaliações vivem ao lado do código.
- Rodam no CI em todo PR.
- Bloqueiam merge com base nas pontuações de avaliação (ex.: "sem regressão > 5% vs main").
- Cada guardrail mapeia para um caso de avaliação.
- Cada regra aprendida (Reflexion, regra aprendida do pro-workflow) mapeia para um caso de falha.

### Conectando a Fase 14

A maioria das lições da Fase 14 gera casos de avaliação. A tabela lista as lições com o caso mais claro:

| Lição | Caso de avaliação que gera |
|-------|----------------------------|
| 01 Agent Loop | Orçamento esgotado, guarda contra loop infinito |
| 02 ReWOO | Planejador replaneja corretamente quando uma ferramenta falha |
| 03 Reflexion | Reflexões aprendidas se aplicam na nova tentativa |
| 05 Self-Refine/CRITIC | Juiz aprova a saída refinada |
| 06 Tool Use | Coerção de argumentos funciona; ferramentas desconhecidas rejeitadas |
| 07-10 Memória | Citações recuperadas correspondem às fontes; fatos obsoletos são invalidados |
| 12 Workflow Patterns | Cada padrão produz a saída correta |
| 13 LangGraph | Retomada reproduz o estado exatamente |
| 14 AutoGen Actors | DLQ captura handlers que quebraram |
| 16 OpenAI Agents SDK | Guardrail dispara nas entradas certas |
| 17 Claude Agent SDK | Resultados do subagente retornam ao orquestrador |
| 19-20 Benchmarks | Pontuação SWE-bench Verified, taxa de sucesso WebArena, eficiência OSWorld |
| 21 Computer Use | Segurança por passo captura DOM injetado |
| 23 OTel | Spans emitem os atributos obrigatórios |
| 26 Failure Modes | Detectores rotulam falhas conhecidas |
| 27 Prompt Injection | PVE recusa recuperações envenenadas |
| 28 Orchestration | Supervisor roteia para o especialista certo |
| 29 Runtime Shapes | DLQ lida com N% de falhas |

Se a sua suíte de avaliações tiver um caso para cada linha, você cobriu o núcleo da Fase 14.

### Onde o desenvolvimento orientado a avaliações falha

- **Sem linha de base.** Avaliações sem um último estado bom conhecido são ilegíveis. Armazene linhas de base.
- **LLM-judge sem grounding.** Juízes também alucinam. Padrão CRITIC (Lição 05) — o juiz se ancora em ferramentas externas.
- **Overfitting nas avaliações.** Otimizar para a avaliação diverge da utilidade em produção. Alterne os casos.
- **Avaliações instáveis (flaky).** Casos não determinísticos causam falsos alarmes. Fixe seeds, tire snapshots de estado.

```figure
ae-eval-three-layers
```

## Construa na prática

`code/main.py` é um harness de avaliação em stdlib:

- Registro de casos com categorias (benchmark, customizado, online).
- Um agente scriptado sob teste.
- Loop avaliador-otimizador: propor, julgar, refinar até passar ou atingir o máximo de rodadas.
- Barreira de CI: taxa de aprovação agregada + regressão contra a linha de base.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: aprovação/falha por caso, flag de regressão, veredito da barreira de CI.

## Use na prática

- Escreva casos de avaliação no mesmo repositório que o código do seu agente.
- Execute-os em todo PR via CI.
- Falhe o build em caso de regressão.
- Acompanhe a taxa de aprovação ao longo do tempo.
- Vincule toda falha de produção a um novo caso.

## Entregue

`outputs/skill-eval-suite.md` constrói uma suíte de avaliações em três camadas para um produto de agente com barreiras de CI e rastreamento de regressão.

## Exercícios

1. Pegue uma das suas falhas em produção. Escreva um caso de avaliação que a reproduza. Seu agente passa nele agora?
2. Construa uma rubrica de LLM-judge para o seu domínio com três dimensões (factual, tom, escopo). Pontue 50 sessões.
3. Conecte a suíte de avaliações ao CI. Falhe o build com >=5% de regressão.
4. Adicione uma métrica de eficiência de trajetória: quantos passos o agente deu vs uma trajetória de referência?
5. Mapeie cada lição da Fase 14 para um caso de avaliação na sua suíte. Faltou alguma? Essa é uma lacuna a fechar.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Benchmark estático | "Avaliação pronta" | SWE-bench, GAIA, AgentBench, WebArena, OSWorld |
| Avaliação offline customizada | "Avaliação de domínio" | LLM-as-judge / execução / trajetória no formato do seu produto |
| Avaliação online | "Avaliação em produção" | Replay de sessão, alertas de guardrail, rastreamento de custo/latência |
| Avaliador-otimizador | "Propor-julgar-refinar" | Iterar até o juiz aprovar |
| Barreira de CI (CI gate) | "Bloqueador de merge" | Falhar o build em regressão na avaliação |
| Linha de base (Baseline) | "Último bom conhecido" | Pontuação de referência para detectar regressão |
| Eficiência de trajetória | "Passos sobre referência" | Contagem de passos do agente dividida pelo mínimo de especialista humano |

## Leitura complementar

- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — "comece simples, otimize com avaliações"
- [OpenAI, SWE-bench Verified](https://openai.com/index/introducing-swe-bench-verified/) — o benchmark curado
- [Berkeley Function Calling Leaderboard](https://gorilla.cs.berkeley.edu/leaderboard.html) — benchmark de uso de ferramentas
- [Langfuse docs](https://langfuse.com/) — avaliações + replay de sessão na prática
