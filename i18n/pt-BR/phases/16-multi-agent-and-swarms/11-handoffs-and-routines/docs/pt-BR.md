# Handoffs e routines — orquestração sem estado

> O Swarm da OpenAI (outubro de 2024) destilou a orquestração multiagente em duas primitivas: **routines** (instruções + ferramentas como um prompt de sistema) e **handoffs** (uma ferramenta que retorna outro Agent). Sem máquina de estados, sem DSL de ramificação — o LLM roteia chamando a ferramenta de handoff certa. O OpenAI Agents SDK (março de 2025) é o sucessor de produção. O próprio Swarm continua sendo a referência conceitual mais limpa — todo o seu código-fonte cabe em algumas centenas de linhas. O padrão se tornou viral porque a superfície da API é, grosso modo, "agente = prompt + ferramentas; handoff = função que retorna um agente". Limitação: não tem estado, então a memória é problema de quem chama.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo)
**Tempo:** ~60 minutos

## O problema

Todo framework multiagente quer que você aprenda a sua DSL: nós e arestas do LangGraph, crews e tasks do CrewAI, GroupChat e gerentes do AutoGen. As DSLs são abstrações reais, mas fazem a coisa parecer mais pesada do que precisa ser.

O Swarm empurra na direção oposta: use a capacidade de tool calling que o modelo já tem. Handoffs viram chamadas de ferramenta. O orquestrador é o agente que, no momento, detém a conversa. A máquina de estados está implícita nos prompts de sistema dos agentes.

## O conceito

### Duas primitivas

**Routine.** Um prompt de sistema que define o papel de um agente e as ferramentas disponíveis. Pense como um conjunto delimitado de instruções: "você é um agente de triagem; se o usuário perguntar sobre reembolsos, faça handoff para o agente de reembolsos."

**Handoff.** Uma ferramenta que o agente pode chamar e que retorna um novo objeto Agent. O runtime do Swarm detecta o valor de retorno Agent e troca o agente ativo para o próximo turno.

Essa é toda a abstração.

```
def transfer_to_refunds():
    return refund_agent  # Swarm sees Agent return → switch active agent

triage_agent = Agent(
    name="triage",
    instructions="Route the user to the right specialist.",
    functions=[transfer_to_refunds, transfer_to_sales, transfer_to_support],
)
```

O prompt de sistema do agente de triagem o faz escolher o handoff certo com base na mensagem do usuário. O tool calling do LLM faz o roteamento.

### Por que é viral

- **API pequena.** Dois conceitos para aprender.
- **Usa o que o modelo já faz.** Tool calling já é de nível de produção em todos os provedores.
- **Sem o fardo da máquina de estados.** Você não descreve o grafo; os prompts dos agentes descrevem para quem eles fazem handoff.

### A troca por não ter estado

O Swarm é explicitamente sem estado entre execuções. O framework mantém um histórico de mensagens durante uma execução, mas não persiste nada. Memória, continuidade, tarefas de longa duração — tudo problema de quem chama.

Em produção (OpenAI Agents SDK, março de 2025), esta foi uma das principais coisas que mudaram: o SDK adiciona gerenciamento de sessão, guardrails e tracing embutidos, mantendo a primitiva de handoff.

### Quando Swarm/handoffs se encaixam

- **Padrões de triagem.** Um agente de linha de frente roteia o usuário para um especialista.
- **Handoffs por habilidade.** "Se a tarefa precisa de código, chame o programador; se precisa de pesquisa, chame o pesquisador."
- **Conversas curtas e delimitadas.** Suporte ao cliente, FAQ-para-ticket, fluxos simples.

### Quando o Swarm sofre

- **Sessões longas com memória compartilhada.** Handoffs redefinem o estado da conversa para o prompt do novo agente mais o histórico. Não há estado persistente entre agentes sem memória gerenciada por quem chama.
- **Execução paralela.** O handoff é um de cada vez — o agente ativo muda. O paralelismo exige que quem chama orquestre várias execuções do Swarm.
- **Auditoria e replay.** Execuções sem estado são difíceis de reproduzir exatamente; a escolha de handoff do LLM não é determinística.

### OpenAI Agents SDK (março de 2025)

O sucessor de produção adiciona:

- **Estado de sessão.** Thread persistente entre execuções.
- **Guardrails.** Hooks de validação de entrada/saída.
- **Tracing.** Toda chamada de ferramenta e handoff é registrada.
- **Filtros de handoff.** Controlam qual contexto é transferido no handoff.

A primitiva de handoff sobrevive; a ergonomia de produção é adicionada ao redor dela.

### Swarm vs GroupChat

Ambos usam roteamento conduzido por LLM, mas diferem em **quem escolhe o próximo**:

- GroupChat: um seletor (função ou LLM) escolhe o próximo falante de fora.
- Swarm: o agente atual escolhe seu sucessor chamando uma ferramenta de handoff.

Swarm é "o agente decide o que vem a seguir"; GroupChat é "o gerente decide o que vem a seguir". A decisão do Swarm vive na chamada de ferramenta do agente ativo; a do GroupChat vive no `GroupChatManager`.

```figure
sw-handoff-routing
```

## Construa na prática

`code/main.py` implementa o Swarm do zero: uma dataclass Agent, um mecanismo de handoff (a ferramenta retorna Agent) e um loop de execução que detecta trocas de agente.

Demo: um agente de triagem roteia para especialistas em reembolso, vendas ou suporte. Cada especialista tem suas próprias ferramentas. O loop de execução imprime cada handoff.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

## Use na prática

`outputs/skill-handoff-designer.md` projeta uma topologia de handoffs para uma dada tarefa: quais agentes existem, quais handoffs eles podem chamar, qual contexto é transferido.

## Entregue

Checklist:

- **Log de handoffs.** Todo handoff escreve um evento de trace com agente de origem, agente de destino e snapshot do contexto.
- **Regras de transferência de contexto.** Decida o que se move no handoff: histórico completo (caro), últimas N mensagens ou um resumo.
- **Guardrail no handoff.** Um handoff para um especialista com permissões de ferramenta diferentes deve ser autenticado — caso contrário, prompt injection pode forçar handoffs indesejados.
- **Detecção de loops.** Dois agentes passando a conversa um para o outro é uma falha comum; detecte com uma simples checagem em anel dos últimos K.
- **Agente de fallback.** Se o destino do handoff não existe, recorra a um padrão seguro.

## Exercícios

1. Execute `code/main.py`, com a triagem indo para o agente de reembolso. Confirme que o agente ativo do segundo turno é o de reembolso.
2. Adicione uma regra de detecção de loop: se os mesmos dois agentes fizeram handoff 3 vezes seguidas, force uma saída. Projete o fallback.
3. Leia a documentação do OpenAI Agents SDK sobre filtros de handoff. Implemente uma versão "resumir no handoff": o agente que sai comprime o contexto em um resumo em tópicos antes de o agente que entra assumir.
4. Compare o handoff do Swarm com um seletor do GroupChatManager. Qual padrão piora a prompt injection, e por quê?
5. Leia o cookbook do Swarm (https://developers.openai.com/cookbook/examples/orchestrating_agents). Identifique uma decisão de design explícita que o Swarm toma e que o OpenAI Agents SDK mudou ou manteve.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Routine | "O prompt do agente" | Prompt de sistema + lista de ferramentas. Define o papel e os handoffs disponíveis. |
| Handoff | "Transferir para outro agente" | Uma ferramenta que o agente ativo pode chamar e que retorna um novo Agent. O runtime troca o agente ativo. |
| Sem estado (stateless) | "Sem memória entre execuções" | O Swarm não persiste nada; a memória é responsabilidade de quem chama. |
| Agente ativo | "Quem está falando agora" | O agente que detém a conversa no momento. O handoff muda isso. |
| Transferência de contexto | "O que se move no handoff" | Política sobre qual histórico o agente que entra vê: completo, últimas N ou resumido. |
| Loop de handoff | "Agentes em pingue-pongue" | Modo de falha em que dois agentes ficam devolvendo a conversa um ao outro. |
| OpenAI Agents SDK | "Swarm de produção" | Sucessor de março de 2025; adiciona sessões, guardrails e tracing sobre a primitiva de handoff. |
| Filtro de handoff | "Portão na transferência" | Recurso do SDK para inspecionar e modificar o contexto na fronteira do handoff. |

## Leitura complementar

- [OpenAI cookbook — Orchestrating Agents: Routines and Handoffs](https://developers.openai.com/cookbook/examples/orchestrating_agents) — a articulação de referência
- [OpenAI Swarm repo](https://github.com/openai/swarm) — implementação original, mantida como referência conceitual
- [OpenAI Agents SDK docs](https://openai.github.io/openai-agents-python/) — sucessor de produção com sessões e tracing
- [Anthropic handoff-in-Claude notes](https://docs.anthropic.com/en/docs/claude-code) — como os subagentes do Claude Code usam um padrão semelhante a handoff via `Task`
