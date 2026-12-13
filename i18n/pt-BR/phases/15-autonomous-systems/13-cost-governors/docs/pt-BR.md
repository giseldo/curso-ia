# Orçamentos de Ações, Limites de Iteração e Governadores de Custo

> O custo mensal de LLM de um agente de e-commerce de médio porte saltou de US$ 1.200 para US$ 4.800 depois que sua equipe habilitou a skill "order-tracking". Isso não é um bug de precificação. É um agente que encontrou um novo loop e continuou gastando dentro dele. O Agent Governance Toolkit da Microsoft (2 de abril de 2026) codifica a defesa contra essa classe de problemas: `max_tokens` por requisição, orçamentos de tokens e dólares por tarefa, limites por dia/mês, limites de iteração, roteamento em camadas de modelos, prompt caching, janelamento de contexto, checkpoints de HITL em ações caras e kill switches em caso de violação de orçamento. O Claude Code Agent SDK da Anthropic entrega as mesmas primitivas sob nomes diferentes. Limites de velocidade financeira — por exemplo, cortar o acesso ao ultrapassar US$ 50 em 10 minutos — capturam loops mais rápido do que limites mensais.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, simulador de governador de custos em camadas), TypeScript
**Pré-requisitos:** Fase 15 · 10 (Modos de permissão), Fase 15 · 12 (Execução durável)
**Tempo:** ~60 minutos

## O problema

Agentes autônomos gastam dinheiro real a cada turno. A saída ruim de um chatbot é uma resposta ruim; o loop ruim de um agente é uma fatura. O termo documentado na indústria para esse modo de falha é "Denial of Wallet" — o agente continua raciocinando, continua chamando ferramentas, continua gerando cobranças, e nada o interrompe porque nada foi projetado para isso.

A solução não é um único número. É uma pilha de limites em diferentes escalas de tempo e granularidades: por requisição, por tarefa, por hora, por dia, por mês. Uma pilha bem projetada captura um loop descontrolado em minutos, um vazamento lento em horas e um deploy ruim em um dia. A mesma pilha mantém um orçamento sob controle quando o agente é autônomo e de longo horizonte.

Esta é uma lição de engenharia: a matemática é trivial, a disciplina é onde as equipes falham. A lista de limites abaixo é toda nomeada ou no Microsoft Agent Governance Toolkit ou na documentação do Anthropic Claude Code Agent SDK.

## O conceito

### A pilha de governadores de custo

1. **`max_tokens` por requisição.** Simples. Impede que qualquer chamada única emita uma conclusão ilimitada.
2. **Orçamento de tokens por tarefa.** Ao longo de toda a execução, não exceder N tokens. Parada rígida no limite.
3. **Orçamento em dólares por tarefa.** Igual ao de tokens, mas em moeda. `max_budget_usd` no Claude Code.
4. **Limite de chamadas por ferramenta.** Não mais que N chamadas a `WebFetch`, N chamadas a `shell_exec`, etc.
5. **Limite de iteração (`max_turns`).** Total de iterações do loop do agente; previne loops infinitos de raciocínio.
6. **Limite por minuto / por hora / por dia / por mês.** Janelas deslizantes. Capturam vazamentos em diferentes escalas de tempo.
7. **Limite de velocidade financeira.** Ex.: "se o gasto exceder US$ 50 em 10 minutos, corte o acesso." Captura queima de orçamento baseada em loop antes que limites mensais disparem.
8. **Roteamento em camadas de modelos.** Padrão em um modelo menor; escalar para um maior apenas quando um classificador julgar que a tarefa justifica.
9. **Prompt caching.** Prompt de sistema e contexto estável armazenados no cache do provedor; o custo de tokens ao reenviar é quase zero.
10. **Janelamento de contexto.** Compactação / sumarização para manter o contexto ativo abaixo de um limiar; redução direta de custo de tokens.
11. **Checkpoints de HITL em ações caras.** Antes de uma ação sabidamente cara (chamada longa de ferramenta, download grande, upgrade para modelo custoso), exigir um toque humano.
12. **Kill switch na violação de orçamento.** A sessão é abortada quando qualquer limite dispara. O estouro é registrado; exige um caminho separado de reativação.

### Por que a pilha, e não um único limite

Um único limite mensal só captura um agente descontrolado depois que a carteira já foi esvaziada. Um único limite por requisição não captura nada no nível da sessão. Modos de falha diferentes exigem escalas de tempo diferentes:

- **Loop descontrolado** (agente preso em um retry de 5 segundos): capturado pelo limite de velocidade.
- **Vazamento lento** (agente fazendo ~2x o trabalho esperado por tarefa): capturado pelo limite diário.
- **Deploy ruim** (nova versão usa 5x mais tokens): capturado pelo limite semanal / mensal.
- **Pico legítimo** (demanda real, não um bug): capturado pelo limite por hora / dia com log claro.

### A superfície de orçamento de um harness

O Claude Code Agent SDK expõe (documentação pública):

- `max_turns` — limite de iterações.
- `max_budget_usd` — limite em dólares; a sessão aborta na violação.
- `allowed_tools` / `disallowed_tools` — lista de permissão e lista de bloqueio de ferramentas.
- Pontos de hook antes do uso de ferramentas para contabilização customizada de custos.

Combine com a escada de modos de permissão (Lição 10). Uma sessão em `autoMode` sem `max_budget_usd` é autonomia sem governança. A Anthropic enquadra explicitamente o Auto Mode como exigindo controles de orçamento; o classificador é ortogonal ao custo.

### EU AI Act, OWASP Agentic Top 10

O Agent Governance Toolkit da Microsoft cobre o OWASP Agentic Top 10 e os requisitos do Artigo 14 do EU AI Act (supervisão humana). Para produção na UE, o registro em log e a imposição de limites não são opcionais.

### O caso observado de US$ 1.200 → US$ 4.800

O caso real na documentação da Microsoft: um agente de e-commerce cujo custo mensal quadruplicou após a adição de uma nova ferramenta. A ferramenta permitia ao agente consultar o status do pedido durante cada sessão. Sem detecção de loop. Sem limite por ferramenta. Sem alerta sobre crescimento semana a semana. A correção foi um limite por ferramenta somado a um alerta de crescimento diário. Esse é um modelo padrão: cada nova superfície de ferramenta é um novo loop em potencial; cada nova ferramenta precisa de seu próprio limite e seu próprio alerta.

```figure
cost-governor-stack
```

## Use na prática

`code/main.py` simula a execução de um agente com e sem uma pilha de governadores de custo em camadas. O agente simulado deriva para um loop de polling após alguns turnos; a pilha em camadas o captura dentro da janela de velocidade, enquanto um único limite mensal não dispararia senão dias depois.

## Entregue

`outputs/skill-agent-budget-audit.md` audita a pilha de governadores de custo de um deploy de agente proposto e sinaliza camadas ausentes.

## Exercícios

1. Execute `code/main.py`. Confirme que o limite de velocidade dispara antes do limite de iteração em uma trajetória de loop de polling. Agora desabilite o limite de velocidade e meça quanto o agente "gasta" antes que o limite de iteração o capture.

2. Projete um conjunto de limites por ferramenta para um agente de navegador (Lição 11). Qual ferramenta precisa do limite mais rígido? Qual ferramenta pode rodar sem limite sem risco?

3. Leia a documentação do Microsoft Agent Governance Toolkit. Liste cada tipo de limite que o toolkit nomeia. Mapeie cada um para um dos modos de falha (loop descontrolado, vazamento lento, deploy ruim, pico legítimo).

4. Precifique uma execução noturna não supervisionada para uma tarefa realista (ex.: "fazer triagem de 50 issues em um repositório"). Defina `max_budget_usd` em 2x a sua estimativa pontual. Justifique o fator 2x.

5. O `max_budget_usd` do Claude Code dispara sobre o custo agregado da sessão. Projete um limite de velocidade complementar que você aplicaria externamente. O que dispara o corte e como é a reativação?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Denial of Wallet | "Fatura descontrolada" | Loop de agente gerando gastos sem nenhum limite para pará-lo |
| max_tokens | "Limite por requisição" | Teto para o tamanho de uma única conclusão |
| max_turns | "Limite de iteração" | Teto para iterações do loop do agente em uma sessão |
| max_budget_usd | "Kill switch em dólares" | Limite de custo da sessão; aborta na violação |
| Limite de velocidade | "Limite de taxa" | Limite de gasto por janela curta (ex.: US$ 50 / 10 min) |
| Roteamento em camadas | "Modelo pequeno primeiro" | Modelo barato por padrão; escalar apenas quando o classificador justificar |
| Prompt caching | "Prompt de sistema em cache" | Cache do lado do provedor reduz o custo de reenvio de tokens a quase zero |
| Checkpoint de HITL | "Porta de aprovação humana" | Toque humano exigido antes de ação cara |

## Leitura complementar

- [Anthropic Claude Code Agent SDK — agent loop and budgets](https://code.claude.com/docs/en/agent-sdk/agent-loop) — `max_turns`, `max_budget_usd`, listas de permissão de ferramentas.
- [Microsoft Agent Framework — human-in-the-loop and governance](https://learn.microsoft.com/en-us/agent-framework/workflows/human-in-the-loop) — checkpoints de governador de custos.
- [Anthropic — Claude Managed Agents overview](https://platform.claude.com/docs/en/managed-agents/overview) — controles de custo do lado do provedor.
- [Anthropic — Prompt caching (Claude API docs)](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) — mecânica de cache.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — perfil de custo para agentes de longo horizonte.
