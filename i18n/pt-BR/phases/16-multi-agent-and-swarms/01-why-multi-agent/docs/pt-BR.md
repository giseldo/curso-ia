# Por que Multiagente?

> Um único agente bate em um teto. A jogada inteligente não é um agente maior — são mais agentes.

**Tipo:** Aprendizado
**Linguagens:** TypeScript
**Pré-requisitos:** Fase 14 (Engenharia de Agentes)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Identificar o teto de agente único (estouro de contexto, especialidades misturadas, gargalo sequencial) e explicar quando dividir em múltiplos agentes é a decisão certa
- Comparar padrões de orquestração (pipeline, fan-out paralelo, supervisor, hierárquico) e selecionar o mais adequado para uma determinada estrutura de tarefa
- Projetar um sistema multiagente com limites de papéis claros, estado compartilhado e um contrato de comunicação
- Analisar os trade-offs da complexidade multiagente (latência, custo, dificuldade de depuração) em comparação com a simplicidade de agente único

## O problema

Você construiu um agente único na Fase 14. Ele funciona. Ele consegue ler arquivos, executar comandos, chamar APIs e raciocinar sobre os resultados. Então você aponta esse agente para uma base de código real: 200 arquivos, três linguagens, testes que dependem de infraestrutura e um requisito de pesquisar APIs externas antes de escrever código.

O agente engasga. Não porque o LLM seja burro, mas porque a tarefa excede o que um único loop de agente consegue lidar. A janela de contexto enche com conteúdos de arquivos. O agente esquece o que leu há 40 chamadas de ferramenta atrás. Ele tenta ser pesquisador, programador e revisor ao mesmo tempo, e faz os três mal.

Esse é o teto de agente único. Você bate nele toda vez que uma tarefa exige:

- **Mais contexto do que cabe em uma janela** — ler 50 arquivos estoura os 200 mil tokens
- **Especialidades diferentes em estágios diferentes** — pesquisa exige um prompting diferente de geração de código
- **Trabalho que pode acontecer em paralelo** — por que ler três arquivos sequencialmente quando você pode lê-los simultaneamente?

## O conceito

### O teto de agente único

Um agente único é um loop, uma janela de contexto, um prompt de sistema. Imagine:

```text
┌─────────────────────────────────────────┐
│             AGENTE ÚNICO                │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │        Janela de Contexto         │  │
│  │                                   │  │
│  │  notas de pesquisa                │  │
│  │  + arquivos de código             │  │
│  │  + saída de testes                │  │
│  │  + feedback de revisão            │  │
│  │  + docs de API                    │  │
│  │  + ...                            │  │
│  │                                   │  │
│  │  █████████████████████ CHEIA ███  │  │
│  └───────────────────────────────────┘  │
│                                         │
│  Um prompt de sistema tenta cobrir      │
│  pesquisa + código + revisão + testes   │
│                                         │
│  Resultado: medíocre em tudo            │
└─────────────────────────────────────────┘
```

Três coisas quebram:

1. **Saturação de contexto** — resultados de ferramentas se acumulam. No turno 30, o agente já consumiu 150 mil tokens de conteúdos de arquivos, saídas de comandos e raciocínio anterior. Detalhes críticos do turno 5 se perdem.

2. **Confusão de papéis** — um prompt de sistema que diz "você é um pesquisador, programador, revisor e testador" produz um agente que pesquisa pela metade, programa pela metade e nunca termina de revisar.

3. **Gargalo sequencial** — o agente lê o arquivo A, depois o arquivo B, depois o arquivo C. Três chamadas seriais ao LLM. Três execuções seriais de ferramenta. Nenhum paralelismo.

### A solução multiagente

Divida o trabalho. Dê a cada agente um trabalho, uma janela de contexto e um prompt de sistema ajustado para esse trabalho:

```text
┌──────────────────────────────────────────────────────────┐
│                     ORQUESTRADOR                         │
│                                                          │
│  "Construa uma API REST para gerenciamento de usuários"  │
│                                                          │
│         ┌──────────┬──────────┬──────────┐               │
│         │          │          │          │               │
│         ▼          ▼          ▼          ▼               │
│   ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐  │
│   │PESQUISAD.│ │PROGRAMAD.│ │ REVISOR  │ │ TESTADOR │  │
│   │          │ │          │ │          │ │          │  │
│   │ Lê docs, │ │ Escreve  │ │ Verifica │ │ Executa  │  │
│   │ encontra │ │ código   │ │ qualidade│ │ testes,  │  │
│   │ padrões  │ │ com base │ │ do código│ │ reporta  │  │
│   │          │ │ na pesq. │ │ e bugs   │ │ result.  │  │
│   └─────┬────┘ └────┬─────┘ └────┬─────┘ └────┬─────┘  │
│         │           │            │             │         │
│         └───────────┴────────────┴─────────────┘         │
│                          │                               │
│                  Mesclar resultados                      │
└──────────────────────────────────────────────────────────┘
```

Cada agente tem:
- Um prompt de sistema focado ("Você é um revisor de código. Seu único trabalho é encontrar bugs.")
- Sua própria janela de contexto (não poluída pelo trabalho de outros agentes)
- Um contrato claro de entrada/saída (recebe notas de pesquisa, gera código)

### Sistemas reais que fazem isso

**Subagentes do Claude Code** — quando o Claude Code cria um subagente com `Task`, ele cria um agente filho com uma tarefa delimitada. O pai mantém seu contexto limpo. O filho faz o trabalho focado e retorna um resumo.

**Devin** — executa um agente planejador, um agente programador e um agente navegador. O planejador divide o trabalho em etapas. O programador escreve código. O navegador pesquisa documentação. Cada um tem contexto separado.

**Equipes de programação multiagente (SWE-bench)** — os sistemas com melhor desempenho no SWE-bench usam um pesquisador que lê a base de código, um planejador que projeta a correção e um programador que a implementa. Sistemas de agente único pontuam menos.

**ChatGPT Deep Research** — cria múltiplos agentes de busca em paralelo, cada um explorando um ângulo diferente, e depois sintetiza os resultados.

### O espectro

Multiagente não é binário. É um espectro:

```text
SIMPLES ─────────────────────────────────────────── COMPLEXO

 Agente        Sub-         Pipeline     Equipe       Enxame
 Único         agentes

 ┌───┐       ┌───┐        ┌───┐───┐    ┌───┐───┐    ┌─┐┌─┐┌─┐
 │ A │       │ A │        │ A │ B │    │ A │ B │    │ ││ ││ │
 └───┘       └─┬─┘        └───┘─┬─┘    └─┬─┘─┬─┘    └┬┘└┬┘└┬┘
               │                │        │   │       ┌┴──┴──┴┐
             ┌─┴─┐          ┌───┘───┐    │   │       │estado │
             │ a │          │ C │ D │  ┌─┴───┴─┐    │compart│
             └───┘          └───┘───┘  │ barr. │    └───────┘
                                       │ msgs  │
 1 loop      Pai +        Estágio por  └───────┘    N pares,
 1 contexto  tarefas      estágio      Papéis       comportam.
             filhas                    explícitos   emergente
```

**Agente único** — um loop, um prompt. Bom para tarefas simples.

**Subagentes** — um pai cria filhos para subtarefas focadas. O pai mantém o plano. Os filhos reportam de volta. É o que o Claude Code faz.

**Pipeline** — agentes executam em sequência. A saída do Agente A vira a entrada do Agente B. Bom para fluxos em estágios: pesquisa -> código -> revisão -> teste.

**Equipe** — agentes executam em paralelo com um barramento de mensagens compartilhado. Cada um tem um papel. Um orquestrador coordena. Bom quando diferentes habilidades são necessárias simultaneamente.

**Enxame (Swarm)** — muitos agentes idênticos ou quase idênticos com estado compartilhado. Sem orquestrador fixo. Os agentes pegam trabalho de uma fila. Bom para tarefas paralelas de alta vazão.

### Os quatro padrões multiagente

#### Padrão 1: Pipeline

```text
Entrada ──▶ Agente A  ──▶ Agente B ──▶ Agente C ──▶ Saída
            (pesquisa)    (código)     (revisão)
```

Cada agente transforma os dados e os passa adiante. Simples de raciocinar. Uma falha em um estágio bloqueia o restante.

#### Padrão 2: Fan-out / Fan-in

```text
                   ┌──▶ Agente A ──┐
                   │               │
Entrada ──▶ Dividir├──▶ Agente B ──├──▶ Mesclar ──▶ Saída
                   │               │
                   └──▶ Agente C ──┘
```

Divide o trabalho entre agentes paralelos e depois mescla os resultados. Bom para tarefas que se decompõem em subtarefas independentes.

#### Padrão 3: Orquestrador-Trabalhador

```text
                    ┌──────────┐
                    │  Orq.    │
                    └──┬───┬───┘
                tarefa │   │ tarefa
                 ┌─────┘   └─────┐
                 ▼               ▼
           ┌──────────┐   ┌──────────┐
           │ Trab. A  │   │ Trab. B  │
           └──────────┘   └──────────┘
```

Um orquestrador inteligente decide o que fazer, delega aos trabalhadores e sintetiza os resultados. O orquestrador é ele próprio um agente com ferramentas para criar trabalhadores.

#### Padrão 4: Enxame entre pares (Peer Swarm)

```text
         ┌───┐ ◄──── msg ────▶ ┌───┐
         │ A │                  │ B │
         └─┬─┘                  └─┬─┘
           │                      │
      msg  │    ┌───────────┐     │ msg
           └───▶│  Estado   │◄────┘
                │ Compart.  │
           ┌───▶│  / Fila   │◄────┐
           │    └───────────┘     │
      msg  │                      │ msg
         ┌─┴─┐                  ┌─┴─┐
         │ C │ ◄──── msg ────▶ │ D │
         └───┘                  └───┘
```

Sem orquestrador central. Agentes se comunicam ponto a ponto (peer-to-peer). Decisões emergem da interação. Mais difícil de depurar, mas escala para muitos agentes.

### Quando NÃO usar multiagente

Multiagente adiciona complexidade. Cada mensagem entre agentes é um ponto potencial de falha. A depuração passa de "ler uma conversa" para "rastrear mensagens entre cinco agentes".

**Permaneça com agente único quando:**
- A tarefa cabe em uma janela de contexto (abaixo de ~100 mil tokens de dados de trabalho)
- Você não precisa de prompts de sistema diferentes para estágios diferentes
- A execução sequencial é rápida o suficiente
- A tarefa é simples o bastante para que dividi-la adicione mais sobrecarga do que valor

**O custo da complexidade:**
- Toda fronteira entre agentes é uma etapa de compressão com perdas: o contexto completo do agente A é resumido em uma mensagem para o agente B
- A lógica de coordenação (quem faz o quê, quando, em que ordem) é uma fonte própria de bugs
- A latência aumenta: N agentes significam no mínimo N chamadas seriais de LLM, e mais se precisarem conversar entre si
- O custo se multiplica: cada agente consome tokens de forma independente

Regra prática: se uma tarefa leva menos de 20 chamadas de ferramenta e cabe em 100 mil tokens, mantenha-a em agente único.

```figure
swarm-messages
```

## Construa na prática

### Passo 1: O agente único sobrecarregado

Aqui está um agente único tentando fazer tudo. Ele tem um prompt de sistema enorme e uma janela de contexto guardando pesquisa, código e revisões:

```typescript
type AgentResult = {
  content: string;
  tokensUsed: number;
  toolCalls: number;
};

async function singleAgentApproach(task: string): Promise<AgentResult> {
  const systemPrompt = `You are a full-stack developer. You must:
1. Research the requirements
2. Write the code
3. Review the code for bugs
4. Write tests
Do ALL of these in a single conversation.`;

  const contextWindow: string[] = [];
  let totalTokens = 0;
  let totalToolCalls = 0;

  const research = await fakeLLMCall(systemPrompt, `Research: ${task}`);
  contextWindow.push(research.output);
  totalTokens += research.tokens;
  totalToolCalls += research.calls;

  const code = await fakeLLMCall(
    systemPrompt,
    `Given this research:\n${contextWindow.join("\n")}\n\nNow write code for: ${task}`
  );
  contextWindow.push(code.output);
  totalTokens += code.tokens;
  totalToolCalls += code.calls;

  const review = await fakeLLMCall(
    systemPrompt,
    `Given all previous context:\n${contextWindow.join("\n")}\n\nReview the code.`
  );
  contextWindow.push(review.output);
  totalTokens += review.tokens;
  totalToolCalls += review.calls;

  return {
    content: contextWindow.join("\n---\n"),
    tokensUsed: totalTokens,
    toolCalls: totalToolCalls,
  };
}
```

Problemas com esta abordagem:
- A janela de contexto cresce a cada estágio. Na etapa de revisão, ela contém notas de pesquisa E código E raciocínio anterior.
- O prompt de sistema é genérico. Ele não pode ser ajustado para cada estágio.
- Nada executa em paralelo.

### Passo 2: Agentes especialistas

Agora divida. Cada agente recebe um trabalho:

```typescript
type SpecialistAgent = {
  name: string;
  systemPrompt: string;
  run: (input: string) => Promise<AgentResult>;
};

function createSpecialist(name: string, systemPrompt: string): SpecialistAgent {
  return {
    name,
    systemPrompt,
    run: async (input: string) => {
      const result = await fakeLLMCall(systemPrompt, input);
      return {
        content: result.output,
        tokensUsed: result.tokens,
        toolCalls: result.calls,
      };
    },
  };
}

const researcher = createSpecialist(
  "researcher",
  "You are a technical researcher. Read documentation, find patterns, and summarize findings. Output only the facts needed for implementation."
);

const coder = createSpecialist(
  "coder",
  "You are a senior TypeScript developer. Given requirements and research notes, write clean, tested code. Nothing else."
);

const reviewer = createSpecialist(
  "reviewer",
  "You are a code reviewer. Find bugs, security issues, and logic errors. Be specific. Cite line numbers."
);
```

Cada especialista tem um prompt focado. Cada um recebe uma janela de contexto limpa apenas com a entrada de que precisa.

### Passo 3: Coordenar por meio de mensagens

Conecte os especialistas com passagem explícita de mensagens:

```typescript
type AgentMessage = {
  from: string;
  to: string;
  content: string;
  timestamp: number;
};

async function multiAgentApproach(task: string): Promise<AgentResult> {
  const messages: AgentMessage[] = [];
  let totalTokens = 0;
  let totalToolCalls = 0;

  const researchResult = await researcher.run(task);
  messages.push({
    from: "researcher",
    to: "coder",
    content: researchResult.content,
    timestamp: Date.now(),
  });
  totalTokens += researchResult.tokensUsed;
  totalToolCalls += researchResult.toolCalls;

  const coderInput = messages
    .filter((m) => m.to === "coder")
    .map((m) => `[From ${m.from}]: ${m.content}`)
    .join("\n");

  const codeResult = await coder.run(coderInput);
  messages.push({
    from: "coder",
    to: "reviewer",
    content: codeResult.content,
    timestamp: Date.now(),
  });
  totalTokens += codeResult.tokensUsed;
  totalToolCalls += codeResult.toolCalls;

  const reviewerInput = messages
    .filter((m) => m.to === "reviewer")
    .map((m) => `[From ${m.from}]: ${m.content}`)
    .join("\n");

  const reviewResult = await reviewer.run(reviewerInput);
  messages.push({
    from: "reviewer",
    to: "orchestrator",
    content: reviewResult.content,
    timestamp: Date.now(),
  });
  totalTokens += reviewResult.tokensUsed;
  totalToolCalls += reviewResult.toolCalls;

  return {
    content: messages.map((m) => `[${m.from} -> ${m.to}]: ${m.content}`).join("\n\n"),
    tokensUsed: totalTokens,
    toolCalls: totalToolCalls,
  };
}
```

Cada agente recebe apenas as mensagens endereçadas a ele. Sem poluição de contexto. Os 50 mil tokens de leitura de documentação do pesquisador nunca entram no contexto do revisor.

### Passo 4: Comparar

```typescript
async function compare() {
  const task = "Build a rate limiter middleware for an Express.js API";

  console.log("=== Single Agent ===");
  const single = await singleAgentApproach(task);
  console.log(`Tokens: ${single.tokensUsed}`);
  console.log(`Tool calls: ${single.toolCalls}`);

  console.log("\n=== Multi-Agent ===");
  const multi = await multiAgentApproach(task);
  console.log(`Tokens: ${multi.tokensUsed}`);
  console.log(`Tool calls: ${multi.toolCalls}`);
}
```

A versão multiagente usa mais tokens no total (três agentes, três chamadas separadas de LLM), mas o contexto de cada agente permanece limpo. A qualidade de cada estágio melhora porque o prompt de sistema é especializado.

## Use na prática

Esta lição produz um prompt reutilizável para decidir quando partir para multiagente. Veja `outputs/prompt-multi-agent-decision.md`.

## Exercícios

1. Adicione um quarto especialista: um agente `"tester"` que recebe código do programador e feedback de revisão do revisor, e então escreve testes
2. Modifique o pipeline para que o revisor possa enviar feedback de volta ao programador para um loop de revisão (máximo de 2 rodadas)
3. Converta o pipeline sequencial em um fan-out: execute o pesquisador e um agente `"requirements analyzer"` em paralelo, e depois mescle suas saídas antes de passar para o programador

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Enxame (Swarm) | "Uma mente coletiva de agentes de IA" | Um conjunto de agentes pares com estado compartilhado e sem líder fixo. O comportamento emerge de interações locais. |
| Orquestrador | "O agente chefe" | Um agente cujas ferramentas incluem criar e gerenciar outros agentes. Ele planeja e delega, mas pode não fazer o trabalho real. |
| Coordenador | "O guarda de trânsito" | Um componente não-agente (muitas vezes apenas código, não um LLM) que roteia mensagens entre agentes com base em regras. |
| Consenso | "Os agentes concordam" | Um protocolo em que múltiplos agentes devem chegar a um acordo antes de prosseguir. Usado quando saídas conflitantes precisam de resolução. |
| Comportamento emergente | "Os agentes descobriram sozinhos" | Padrões em nível de sistema que surgem das interações entre agentes, mas não foram explicitamente programados. Pode ser útil ou prejudicial. |
| Fan-out / fan-in | "Map-reduce para agentes" | Dividir uma tarefa entre agentes paralelos (fan-out) e depois combinar seus resultados (fan-in). |
| Passagem de mensagens | "Agentes conversam entre si" | O mecanismo de comunicação entre agentes: dados estruturados enviados de um agente para outro, substituindo janelas de contexto compartilhadas. |

## Leitura adicional

- [The Landscape of Emerging AI Agent Architectures](https://arxiv.org/abs/2409.02977) — levantamento de padrões multiagente
- [AutoGen: Enabling Next-Gen LLM Applications](https://arxiv.org/abs/2308.08155) — framework de conversação multiagente da Microsoft
- [Claude Code subagents documentation](https://docs.anthropic.com/en/docs/claude-code) — como o Claude Code delega com Task
- [CrewAI documentation](https://docs.crewai.com/) — framework multiagente baseado em papéis
