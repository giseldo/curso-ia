# Engenharia de Workbench de Agentes: Por Que Modelos Capazes Ainda Falham

> Um modelo capaz não é suficiente. Agentes confiáveis precisam de um workbench: instruções, estado, escopo, feedback, verificação, revisão e handoff. Retire esses elementos e mesmo um modelo de fronteira produzirá um trabalho inseguro para enviar à produção.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (O Loop do Agente), Fase 14 · 26 (Modos de Falha)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Separar a capacidade do modelo da confiabilidade de execução.
- Nomear as sete superfícies do workbench que decidem se um agente entrega com segurança.
- Comparar uma execução apenas com prompt contra uma execução guiada por workbench em uma pequena tarefa de repositório.
- Produzir um relatório de modos de falha que mapeie cada superfície ausente para o sintoma que ela causou.

## O problema

Você coloca um modelo de fronteira em um repositório real e pede para ele adicionar validação de entrada. Ele abre quatro arquivos, escreve código plausível, declara sucesso e para. Você roda os testes. Dois falham. Um terceiro arquivo foi alterado sem ter nada a ver com validação. Não há registro do que o agente assumiu, o que tentou primeiro ou o que falta fazer.

O modelo não errou sobre Python. Ele errou sobre o trabalho. Ele não fazia ideia do que contava como concluído, onde tinha permissão para escrever, quais testes eram autoritativos ou como a próxima sessão deveria continuar.

Isso não é um bug do modelo. É um bug do workbench. A superfície ao redor do agente está sem as peças que transformam uma geração única em engenharia confiável e retomável.

## O conceito

Um workbench é o ambiente operacional que envolve o modelo durante uma tarefa. Ele possui sete superfícies:

| Superfície | O que carrega | Falha quando ausente |
|------------|---------------|----------------------|
| Instruções | Regras de inicialização, ações proibidas, definição de pronto | O agente adivinha o que significa entregar |
| Estado | Tarefa atual, arquivos tocados, bloqueios, próxima ação | Cada sessão recomeça do zero |
| Escopo | Arquivos permitidos, arquivos proibidos, critérios de aceitação | Edições vazam para código não relacionado |
| Feedback | Saída real de comandos capturada dentro do loop | O agente declara sucesso diante de um 400 |
| Verificação | Testes, lint, smoke run, checagem de escopo | "Parece bom" chega na main |
| Revisão | Uma segunda passagem com um papel diferente | O construtor corrige a própria lição de casa |
| Handoff | O que mudou, por quê, o que falta | A próxima sessão redescobre tudo |

O workbench é independente do modelo. Você pode trocar o modelo e manter as superfícies. Você não pode trocar as superfícies e manter a confiabilidade.

```mermaid
flowchart LR
  Task[Task] --> Scope[Scope Contract]
  Scope --> State[Repo Memory]
  State --> Agent[Agent Loop]
  Agent --> Feedback[Runtime Feedback]
  Feedback --> Verify[Verification Gate]
  Verify --> Review[Reviewer]
  Review --> Handoff[Handoff]
  Handoff --> State
```

O loop fecha no arquivo de estado, não no histórico do chat. O chat é volátil. O repositório é o sistema de registro.

### Workbench versus engenharia de prompts

Fazer prompt diz ao modelo o que você quer neste turno. Um workbench diz ao modelo como trabalhar ao longo dos turnos e entre sessões. A maioria das histórias de falha de agentes são falhas de workbench vestidas com roupas de engenharia de prompts.

### Workbench versus framework

Um framework lhe dá um runtime (LangGraph, AutoGen, Agents SDK). Um workbench dá ao agente um lugar para trabalhar dentro desse runtime. Você precisa dos dois. Esta mini-trilha é sobre o segundo.

### Raciocinando a partir de primitivas, não de taxonomias de fornecedores

Há muito sendo escrito sobre "harness engineering" neste momento. Addy Osmani, OpenAI, Anthropic, LangChain, Martin Fowler, MongoDB, HumanLayer, Augment Code, Thoughtworks, a lista awesome do walkinglabs e um fluxo constante de artigos no Medium e no Hacker News estão todos falando disso. Eles discordam sobre o limite do que é um harness, o que está no escopo e qual vocabulário usar. Não precisamos escolher um lado. As sete superfícies são uma camada de UX; por baixo de todo workbench está o mesmo conjunto de primitivas de sistemas distribuídos que sustenta qualquer backend confiável.

Remova o rótulo de agente por um momento. Uma execução de agente é uma computação que atravessa tempo, processos e máquinas. Para torná-la confiável, você precisa das mesmas primitivas que qualquer sistema de produção precisa.

| Primitiva | O que é | O que carrega para um agente |
|-----------|---------|------------------------------|
| Função | Handler tipado. Puro sempre que possível. Dono de suas entradas e saídas. | Uma chamada de ferramenta, uma checagem de regra, um passo de verificação, uma invocação de modelo |
| Worker | Processo de longa vida que detém uma ou mais funções e um ciclo de vida | O construtor, o revisor, o verificador, um servidor MCP |
| Gatilho (Trigger) | Fonte de evento que invoca uma função | Tick do loop do agente, requisição HTTP, mensagem de fila, cron, mudança de arquivo, hook |
| Runtime | A fronteira que decide o que roda onde, com quais timeouts e recursos | Processo do Claude Code, runtime do LangGraph, um contêiner worker |
| HTTP / RPC | O fio entre chamador e worker | Protocolo de chamada de ferramenta, requisição MCP, API do modelo |
| Fila | Buffer durável entre gatilho e worker; back-pressure, retentativa, idempotência | O quadro de tarefas, o log de feedback, a caixa de entrada de revisão |
| Persistência de sessão | Estado que sobrevive a quedas, reinicializações, trocas de modelo | `agent_state.json`, checkpoints, stores KV, o próprio repositório |
| Política de autorização | Quem pode chamar qual função com qual escopo | Arquivos permitidos/proibidos, fronteiras de aprovação, listas de capacidades MCP |

Agora mapeie as sete superfícies do workbench sobre essas primitivas.

- **Instruções** — política + metadados de função. Regras são checagens (funções). O roteador (`AGENTS.md`) é política anexada à inicialização do runtime.
- **Estado** — persistência de sessão. Um armazenamento com chave que o runtime lê a cada passo. Arquivo, KV ou banco de dados; a semântica de persistência importa, o backend de armazenamento não.
- **Escopo** — política de autorização por tarefa. Globs permitidos/proibidos são uma ACL. Aprovações exigidas são uma rede de permissões.
- **Feedback** — log de invocação escrito em uma fila. Cada chamada de shell é um registro, durável e reproduzível.
- **Verificação** — uma função. Determinística sobre as entradas. Disparada no fechamento da tarefa. Falha de forma segura (fails closed).
- **Revisão** — um worker separado com autorização somente-leitura nos artefatos do construtor e somente-escrita nos relatórios de revisão.
- **Handoff** — um registro durável emitido por um gatilho de fim de sessão. O gatilho de inicialização da próxima sessão o lê.

O próprio loop do agente é um worker que consome eventos (mensagem do usuário, resultado de ferramenta, tick de timer), chama funções (o modelo, depois as ferramentas que o modelo escolhe), grava registros (estado, feedback) e emite gatilhos (verificar, revisar, handoff). Sem mistério; o mesmo formato de um processador de jobs.

### Padrões em circulação, traduzidos para primitivas

Todo padrão popular de harness se reduz às oito primitivas. Tabela de tradução:

| Padrão de fornecedor ou comunidade | O que realmente é |
|------------------------------------|-------------------|
| Ralph Loop (Claude Code, Codex, livro agentic_harness) — reinjetar a intenção original em uma janela de contexto limpa quando o agente tenta parar cedo | Um gatilho que re-enfileira uma tarefa com contexto limpo; a persistência de sessão carrega o objetivo adiante |
| Plan / Execute / Verify (PEV) | Três workers, um por papel, comunicando-se via estado e uma fila entre fases |
| Separação harness-compute (OpenAI Agents SDK, abril de 2026) — separar plano de controle do plano de execução | Reafirmação de control-plane / data-plane. Precede o rótulo de agente em décadas |
| Open Agent Passport (OAP, março de 2026) — assinar e auditar cada chamada de ferramenta contra uma política declarativa antes da execução | Uma política de autorização aplicada por um worker pré-ação, com uma fila de auditoria assinada |
| Guides and Sensors (Birgitta Böckeler / Thoughtworks) — regras feedforward + observabilidade de feedback | Política de autorização + funções de verificação + traces de observabilidade |
| Compactação progressiva, 5 estágios (engenharia reversa do Claude Code, abril de 2026) | Um worker de gerenciamento de estado que roda estilo cron sobre a persistência de sessão para mantê-la dentro de um orçamento |
| Hooks / middleware (LangChain, Claude Code) — interceptar chamadas de modelo e ferramentas | Gatilhos + funções envolvidos ao redor do caminho de invocação do runtime |
| Skills como Markdown com divulgação progressiva (Anthropic, Flue) | Um registro de funções em que os metadados da função são carregados no contexto just-in-time |
| Agentes em sandbox (Codex, Sandcastle, Vercel Sandbox) | O plano de computação: um runtime com sistema de arquivos, rede e ciclo de vida isolados |
| Servidores MCP | Workers expondo funções sobre um RPC estável, com listas de capacidades como autorização |

Cada entrada dessa tabela é a comunidade de agentes chegando a uma primitiva que já tinha nome em sistemas distribuídos e dando um nome novo a ela. Rótulos úteis para marketing; não úteis como vocabulário de engenharia.

### O que os dados reais mostram

A afirmação de harness acima de modelo agora tem números por trás. Vale conhecer, porque eles também são o único argumento honesto contra "apenas espere por um modelo mais inteligente".

- Terminal Bench 2.0 — mesmo modelo; uma mudança de harness levou um agente de código de fora do top 30 para a quinta posição (LangChain, *Anatomy of an Agent Harness*).
- Vercel — deletou 80% das ferramentas do seu agente; a taxa de sucesso saltou de 80% para 100% (MongoDB).
- Harvey — agentes jurídicos mais do que dobraram a acurácia apenas com otimização de harness (MongoDB).
- 88% dos projetos corporativos de agentes de IA falham em chegar à produção. As falhas se concentram ao redor do runtime, não do raciocínio (preprints.org, *Harness Engineering for Language Agents*, março de 2026).
- Um estudo de benchmark de 2025 em três frameworks populares de código aberto relatou ~50% de conclusão de tarefas; o WebAgent em contexto longo colapsou de 40–50% para menos de 10% em condições de contexto longo, principalmente por loops infinitos e perda de objetivo (amplamente coberto em relatos do início de 2026).

A conclusão não é "harness vence para sempre". Modelos absorvem truques de harness ao longo do tempo. A conclusão é que hoje a engenharia estrutural (load-bearing) está ao redor do modelo, não dentro dele, e as primitivas que carregam esse peso são as mesmas que todo sistema de produção sempre precisou.

### Onde os textos de fornecedores param antes da hora

Esta é a parte sobre a qual você não precisa ser educado.

- *Anatomy of an Agent Harness* do LangChain percorre os componentes centrais de harness: prompts, ferramentas, hooks, sandboxes, orquestração, memória, skills, subagentes e um runtime "dumb loop". Ele não nomeia filas, workers como unidade de implantação, semântica de gatilhos, persistência de sessão como preocupação separada ou política de autorização. Trata o harness como um objeto que você configura, não como um sistema que você implanta.
- *Agent Harness Engineering* de Addy Osmani acerta o enquadramento `Agent = Model + Harness` e o padrão ratchet, mas para antes de dizer do que um harness é construído. Lê-se como uma postura, não uma especificação.
- Anthropic e OpenAI vão mais fundo nas superfícies, mas permanecem dentro de seus próprios runtimes. O anúncio de "separação harness-compute" no Agents SDK de abril de 2026 é o primeiro texto de fornecedor que endossa explicitamente a divisão control-plane / data-plane. Essa é uma ideia primitiva, não nova.
- O livro agentic_harness trata o harness como um objeto de configuração (Jaymin West, *Agentic Engineering*, capítulo 6) e a frase mais forte nele é "o harness é a principal fronteira de segurança em um sistema agêntico". Isso é apenas política de autorização, reformulada.
- Tópicos do Hacker News continuam chegando ao mesmo lugar. O tópico de abril de 2026 *The agent harness belongs outside the sandbox* argumenta que o harness deveria ficar "mais como um hypervisor que fica fora de tudo e autoriza acesso com base no contexto e no usuário". Isso é, novamente, política de autorização como um plano separado.

Você não precisa discordar de nenhum desses textos para notar a lacuna. Eles estão escrevendo descrições de UX de um sistema que já existe. Nós estamos escrevendo o sistema. Quando o sistema é bem construído, as sete superfícies emergem naturalmente das primitivas. Quando é mal construído, nenhuma quantidade de polimento no `AGENTS.md` conserta a fila ausente.

Portanto, quando ouvir "harness engineering" por aí, traduza para primitivas. Prompts e regras são política e funções. Scaffolding é o runtime. Guardrails são autorização + verificação. Hooks são gatilhos. Memória é persistência de sessão. O Ralph Loop é re-enfileiramento. Subagentes são workers. Sandboxes são planos de computação. O vocabulário muda; a engenharia não. O workbench é a UX voltada ao agente; o harness, no sentido que sobrevive à próxima reformulação de fornecedor, são funções, workers, gatilhos, runtimes, filas, persistência e política conectados corretamente.

```figure
wb-seven-surfaces
```

## Construa na prática

`code/main.py` executa uma pequena tarefa de repositório duas vezes. Primeiro apenas com prompt, depois com as sete superfícies conectadas. Mesmo modelo, mesma tarefa. O script conta quais superfícies estavam ausentes na execução que falhou e imprime um relatório de modos de falha.

A tarefa de repositório é pequena de propósito: adicionar validação de entrada a um handler estilo FastAPI de arquivo único e escrever um teste que passe.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: um log lado a lado das duas execuções, um `failure_modes.json` resumindo a execução apenas com prompt e um veredito de uma linha para a execução com workbench.

O agente é um pequeno stub baseado em regras; o ponto são as superfícies, não o modelo. Ao longo do restante desta mini-trilha você reconstruirá cada superfície como um artefato real e reutilizável.

## Use na prática

Três lugares onde as superfícies de workbench já existem na prática, mesmo que ninguém as chame assim:

- **Claude Code, Codex, Cursor.** `AGENTS.md` e `CLAUDE.md` são a superfície de instruções. Comandos de barra (slash commands) são escopo. Hooks são verificação.
- **LangGraph, OpenAI Agents SDK.** Checkpoints e armazenamentos de sessão são a superfície de estado. Handoffs são a superfície de handoff.
- **CI em um repositório real.** Testes, lint e checagem de tipos são verificação. O template de PR é handoff. CODEOWNERS é revisão.

Engenharia de workbench é a disciplina de tornar essas superfícies explícitas e reutilizáveis, em vez de deixar cada equipe redescobri-las.

## Entregue

`outputs/skill-workbench-audit.md` é uma skill portável que audita um repositório existente em busca das sete superfícies do workbench e reporta quais estão ausentes, quais estão parciais e quais estão saudáveis. Coloque-a ao lado de qualquer configuração de agente; ela diz o que corrigir primeiro.

## Exercícios

1. Escolha um repositório onde você já roda um agente. Pontue as sete superfícies de 0 (ausente) a 2 (saudável). Qual é a sua superfície mais fraca?
2. Estenda `main.py` para que a execução apenas com prompt também produza uma falsa alegação de "sucesso". Verifique se a barreira de verificação a teria capturado.
3. Adicione uma oitava superfície para o seu próprio produto. Justifique por que ela não se reduz a uma das sete existentes.
4. Execute o script novamente com um agente stub diferente que alucina uma escrita extra de arquivo. Qual superfície captura isso primeiro?
5. Mapeie os cinco modos de falha recorrentes na indústria da Fase 14 · 26 para as sete superfícies. Qual modo cada superfície foi projetada para absorver?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Workbench | "A configuração" | Superfícies projetadas ao redor do modelo que tornam o trabalho confiável |
| Superfície | "Um doc" ou "um script" | Uma entrada nomeada e legível por máquina que o agente lê ou escreve a cada turno |
| Sistema de registro | "As notas" | O arquivo que o agente trata como verdade quando o histórico do chat se foi |
| Definição de pronto | "Aceitação" | Uma lista de verificação objetiva baseada em arquivos que o agente não consegue falsificar |
| Auditoria de workbench | "Checagem de prontidão do repo" | Uma passagem pelas sete superfícies que sinaliza peças ausentes antes do trabalho começar |

## Leitura complementar

Leia estes textos como pontos de dados, não como autoridades. Cada um é uma taxonomia parcial. Traduza cada conceito de volta para uma primitiva (função, worker, gatilho, runtime, HTTP/RPC, fila, persistência, política) antes de decidir adotá-lo.

Enquadramentos de fornecedores:

- [Addy Osmani, Agent Harness Engineering](https://addyosmani.com/blog/agent-harness-engineering/) — `Agent = Model + Harness` e o padrão ratchet; raso em infraestrutura
- [LangChain, The Anatomy of an Agent Harness](https://blog.langchain.com/the-anatomy-of-an-agent-harness/) — componentes centrais de harness: prompts, ferramentas, hooks, orquestração, sandboxes, memória, skills, subagentes, runtime; omite filas, implantação, authz
- [OpenAI, Harness engineering: leveraging Codex in an agent-first world](https://openai.com/index/harness-engineering/) — visão da equipe do Codex sobre as superfícies ao redor do runtime
- [OpenAI, Unrolling the Codex agent loop](https://openai.com/index/unrolling-the-codex-agent-loop/) — o loop do agente reduzido a um `while` sobre chamadas de função
- [Anthropic, Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) — superfícies de longo horizonte dentro de um runtime específico
- [Anthropic, Harness design for long-running application development](https://www.anthropic.com/engineering/harness-design-long-running-apps) — notas aplicadas de design
- [LangChain Deep Agents harness capabilities](https://docs.langchain.com/oss/python/deepagents/harness) — superfície de configuração de runtime

Textos de praticantes com detalhes utilizáveis:

- [Martin Fowler / Birgitta Böckeler, Harness engineering for coding agent users](https://martinfowler.com/articles/harness-engineering.html) — guides (feedforward) + sensors (feedback); o enquadramento mais limpo de teoria de controle
- [HumanLayer, Skill Issue: Harness Engineering for Coding Agents](https://www.humanlayer.dev/blog/skill-issue-harness-engineering-for-coding-agents) — "não é um problema de modelo, é um problema de configuração"
- [MongoDB, The Agent Harness: Why the LLM Is the Smallest Part of Your Agent System](https://www.mongodb.com/company/blog/technical/agent-harness-why-llm-is-smallest-part-of-your-agent-system) — evidências: Vercel 80% para 100%, Harvey 2x de acurácia, Terminal Bench Top 30 para Top 5
- [Augment Code, Harness Engineering for AI Coding Agents](https://www.augmentcode.com/guides/harness-engineering-ai-coding-agents) — passo a passo focado em restrições
- [Sequoia podcast, Harrison Chase on Context Engineering Long-Horizon Agents](https://sequoiacap.com/podcast/context-engineering-our-way-to-long-horizon-agents-langchains-harrison-chase/) — preocupações de runtime acima de preocupações de modelo

Livros, artigos e implementações de referência:

- [Jaymin West, Agentic Engineering — Chapter 6: Harnesses](https://www.jayminwest.com/agentic-engineering-book/6-harnesses) — tratamento em nível de livro, trata o harness como a principal fronteira de segurança
- [preprints.org, Harness Engineering for Language Agents (March 2026)](https://www.preprints.org/manuscript/202603.1756) — enquadramento acadêmico como controle / agência / runtime
- [walkinglabs/awesome-harness-engineering](https://github.com/walkinglabs/awesome-harness-engineering) — lista de leitura curada sobre contexto, avaliação, observabilidade, orquestração
- [ai-boost/awesome-harness-engineering](https://github.com/ai-boost/awesome-harness-engineering) — lista curada alternativa (ferramentas, evals, memória, MCP, permissões)
- [HKUDS/OpenHarness](https://github.com/HKUDS/OpenHarness) — harness aberto de agente com agente pessoal integrado

Tópicos do Hacker News que valem a leitura pelas discordâncias, não pelo consenso:

- [HN: Effective harnesses for long-running agents](https://news.ycombinator.com/item?id=46081704)
- [HN: Improving 15 LLMs at Coding in One Afternoon. Only the Harness Changed](https://news.ycombinator.com/item?id=46988596)
- [HN: The agent harness belongs outside the sandbox](https://news.ycombinator.com/item?id=47990675) — defende autorização como um plano separado

Referências cruzadas dentro deste currículo:

- Fase 14 · 23 — Convenções OpenTelemetry GenAI: a camada de observabilidade para a qual a literatura de sensores aponta
- Fase 14 · 26 — Catálogo de modos de falha que as sete superfícies foram projetadas para absorver
- Fase 14 · 27 — Defesas contra prompt injection que ficam na primitiva de política de autorização
- Fase 14 · 29 — Runtimes de produção (fila, evento, cron): onde as primitivas desta lição vivem em implantação
