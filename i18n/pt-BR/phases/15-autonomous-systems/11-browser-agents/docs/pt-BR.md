# Agentes de navegador e tarefas web de longo horizonte

> O ChatGPT agent (julho de 2025) unificou o Operator e o Deep Research em um único agente de navegador/terminal e estabeleceu o SOTA no BrowseComp em 68,9%. A OpenAI encerrou o Operator em 31 de agosto de 2025 — consolidação na camada de produto. A aquisição da Vercept pela Anthropic elevou o Claude Sonnet no OSWorld de menos de 15% para 72,5%. O WebArena-Verified (ServiceNow, ICLR 2026) corrigiu a taxa de ~11,3% de falsos negativos no WebArena original e lançou o subconjunto Hard de 258 tarefas. Os números são reais. A superfície de ataque também é: o chefe de preparação da OpenAI afirmou publicamente que a injeção de prompt indireta em agentes de navegador "não é um bug que possa ser totalmente corrigido". Ataques documentados de 2025–2026: Tainted Memories (Atlas CSRF), HashJack (Cato Networks) e sequestros com um clique no Perplexity Comet.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, modelo de superfície de ataque de injeção de prompt indireta), TypeScript
**Pré-requisitos:** Fase 15 · 10 (Modos de permissão), Fase 15 · 01 (Agentes de longo horizonte)
**Tempo:** ~45 minutos

## O problema

Um agente de navegador é um agente de longo horizonte que lê conteúdo não confiável e executa ações com consequências. Toda página que o agente visita é uma entrada que o usuário não escreveu. Todo formulário em toda página é um potencial canal de comando. O corpus de ataques de 2025–2026 mostra que isso não é hipotético: o Tainted Memories permite que um atacante vincule instruções maliciosas à memória do agente por meio de uma página adulterada; o HashJack esconde comandos em fragmentos de URL que o agente visita; sequestros do Perplexity Comet acontecem com um único clique.

O cenário defensivo é desconfortável. O chefe de preparação da OpenAI disse em voz alta o que muitos evitavam dizer: a injeção de prompt indireta "não é um bug que possa ser totalmente corrigido". Isso ocorre porque o ataque vive na fronteira entre leitura e ação do agente, que é arquiteturalmente difusa — todo token que o modelo lê poderia, em princípio, ser lido como uma instrução.

Esta lição nomeia a superfície de ataque, apresenta o panorama de benchmarks (BrowseComp, OSWorld, WebArena-Verified) e modela um cenário mínimo de injeção de prompt indireta para que você possa raciocinar sobre defesas reais nas Lições 14 e 18.

## O conceito

### O panorama de 2026, em um parágrafo por sistema

**ChatGPT agent (OpenAI).** Lançado em julho de 2025. Unifica o Operator (navegação) e o Deep Research (pesquisa de várias horas). Encerrou o Operator isolado em 31 de agosto de 2025. SOTA no BrowseComp com 68,9%; números fortes no OSWorld e WebArena-Verified.

**Claude Sonnet + Vercept (Anthropic).** A aquisição da Vercept pela Anthropic focou em capacidades de uso de computador (*computer-use*). Elevou o Claude Sonnet no OSWorld de <15% para 72,5%. O Claude Computer Use é disponibilizado como uma API de ferramentas.

**Gemini 3 Pro com Browser Use (DeepMind).** A integração Browser Use fornece controles de uso de computador; o FSF v3 (abril de 2026, Lição 20) acompanha a autonomia especificamente no domínio de P&D em ML.

**WebArena-Verified (ServiceNow, ICLR 2026).** Corrige um problema bem documentado: o WebArena original tinha ~11,3% de taxa de falsos negativos (tarefas marcadas como falhas que na verdade foram resolvidas). A versão Verified reavalia com critérios de sucesso curados por humanos e adiciona um subconjunto Hard de 258 tarefas (artigo da ICLR 2026, openreview.net/forum?id=94tlGxmqkN).

### BrowseComp vs. OSWorld vs. WebArena

| Benchmark | O que mede | Horizonte |
|---|---|---|
| BrowseComp | Encontrar fatos específicos na web aberta sob pressão de tempo | minutos |
| OSWorld | Agente operando um desktop completo (mouse, teclado, shell) | dezenas de minutos |
| WebArena-Verified | Tarefas web transacionais em sites simulados | minutos |
| Subconjunto Hard | Tarefas do WebArena-Verified com transições de estado em múltiplas páginas | dezenas de minutos |

Eixos diferentes. Uma pontuação alta no BrowseComp diz que o agente encontra fatos; não diz que o agente consegue reservar um voo. A pontuação do OSWorld é mais próxima de "funciona no meu desktop". O WebArena-Verified é mais próximo de "consegue concluir um fluxo". Qualquer decisão de produção precisa do benchmark que corresponde à distribuição de tarefas.

### A superfície de ataque, nomeada

1. **Injeção de prompt indireta.** Conteúdo de página não confiável contém instruções. O agente as lê. O agente as executa. Exemplos públicos: Kai Greshake et al. (2024), artigo Tainted Memories (2025), HashJack da Cato Networks (2026).
2. **Injeção em fragmento de URL / query.** O `#fragment` ou a *query string* de uma URL rastreada contém comandos. Nunca renderizado visualmente; ainda assim dentro do contexto do agente.
3. **Ataques de vinculação à memória (*memory-binding*).** A página instrui o agente a gravar uma memória persistente (a Lição 12 cobre estado durável). Na sessão seguinte, a memória dispara o payload sem nenhum gatilho visível.
4. **Ataques no formato CSRF em sessões autenticadas.** Classe Tainted Memories: o agente está autenticado em algum lugar; a página do atacante emite requisições que alteram estado, e o agente as executa com os cookies do usuário.
5. **Sequestro com um clique (*one-click hijack*).** Um botão visualmente inócuo carrega um payload que o agente segue. Classe Comet.
6. **Brechas de Content-Security-Policy na superfície do host do agente.** As camadas de renderização e de ferramentas podem ser, elas mesmas, vetores de ataque; a stack de um navegador dentro de um agente de navegador é ampla.

### Por que "não totalmente corrigível"

O ataque é isomórfico à capacidade do agente. O agente precisa ler conteúdo não confiável para fazer seu trabalho. Qualquer conteúdo que o agente lê pode conter instruções. Quaisquer instruções que o agente siga podem estar desalinhadas com a requisição real do usuário. Defesas (fronteiras de confiança, classificadores, *allowlists* de ferramentas, HITL em ações com consequências) elevam o custo do ataque e reduzem seu raio de impacto. Elas não eliminam a classe de ataque.

Esse é o mesmo padrão de raciocínio do teorema de Löb (Lição 8): o agente não consegue provar que o próximo token é seguro; ele só consegue montar um sistema onde tokens inseguros são mais detectáveis.

### Postura de defesa que realmente funciona em produção

- **Fronteira leitura / escrita.** Ler nunca tem consequências. Escrever (enviar um formulário, publicar conteúdo, chamar uma ferramenta com efeitos colaterais) exige aprovação humana nova se o conteúdo iniciador veio de fora da fronteira de confiança.
- ***Allowlist* de ferramentas por tarefa.** O agente pode navegar; ele não pode iniciar uma transferência bancária a menos que essa ferramenta tenha sido explicitamente habilitada para a tarefa. A Lição 13 cobre orçamentos.
- **Isolamento de sessão.** Sessões de agente de navegador rodam apenas com credenciais com escopo restrito. Sem autenticação de produção, sem e-mail pessoal. Logs de cada requisição HTTP retidos para auditoria.
- **Sanitizador de conteúdo.** HTML obtido é limpo de padrões sabidamente ruins antes de ser concatenado no contexto do modelo. (Reduz os ataques fáceis; não impede payloads sofisticados.)
- **HITL em ações com consequências.** Padrão propor-então-confirmar (Lição 15).
- ***Canary tokens* na memória.** Se uma entrada de memória disparar, o usuário vê (Lição 14).

```figure
injection-boundary
```

## Use na prática

`code/main.py` modela uma pequena execução de agente de navegador contra três páginas sintéticas. Uma página é benigna, uma tem um bloco de injeção de prompt direta em texto visível e uma tem uma injeção por fragmento de URL (não visível, mas dentro do contexto do agente). O script mostra (a) o que um agente ingênuo faria, (b) o que uma fronteira leitura/escrita captura, (c) o que um sanitizador captura, (d) o que nenhum dos dois captura.

## Entregue

`outputs/skill-browser-agent-trust-boundary.md` delimita uma implantação proposta de agente de navegador: quais zonas de confiança ela toca, o que está autorizada a escrever e quais defesas devem estar em vigor antes da primeira execução.

## Exercícios

1. Execute `code/main.py`. Identifique qual ataque o sanitizador captura mas a fronteira leitura/escrita não, e qual ataque apenas a fronteira leitura/escrita captura.

2. Estenda o sanitizador para detectar uma classe de injeção em fragmento de URL no estilo HashJack. Meça a taxa de falsos positivos em URLs benignas com fragmentos legítimos.

3. Escolha um fluxo real de agente de navegador que você conheça (por exemplo, "reservar um voo"). Liste cada leitura e cada escrita. Marque quais escritas precisam de HITL e por quê.

4. Leia o artigo do WebArena-Verified da ICLR 2026. Identifique uma categoria de tarefa em que a pontuação do WebArena original era pouco confiável e explique como o subconjunto Verified resolve isso.

5. Projete um canário de memória para um cenário de agente de navegador. O que você armazenaria, onde, e o que dispara o alarme?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Injeção de prompt indireta | "Texto ruim na página" | Conteúdo não confiável em uma página que o agente lê contém instruções que o agente executa |
| Tainted Memories | "Ataque de memória" | O agente grava uma instrução fornecida pelo atacante na memória durável; disparada na sessão seguinte |
| HashJack | "Ataque de fragmento de URL" | Payload escondido no fragmento de URL / *query string* fica no contexto do agente, mas não é renderizado visualmente |
| Sequestro com um clique (*One-click hijack*) | "Botão ruim" | Elemento visível carrega um payload subsequente que o agente executa |
| BrowseComp | "Benchmark de busca web" | Encontrar fatos específicos na web aberta; horizonte na escala de minutos |
| OSWorld | "Benchmark de desktop" | Controle completo do SO; tarefas de GUI em múltiplos passos |
| WebArena-Verified | "Benchmark corrigido de tarefas web" | WebArena reavaliado pela ServiceNow com subconjunto Hard |
| Fronteira leitura/escrita | "Portão de efeitos colaterais" | Ler nunca tem consequências; escrever exige aprovação nova se o conteúdo estiver fora da zona de confiança |

## Leitura adicional

- [OpenAI — Introducing ChatGPT agent](https://openai.com/index/introducing-chatgpt-agent/) — fusão de Operator e deep research; SOTA no BrowseComp.
- [OpenAI — Computer-Using Agent](https://openai.com/index/computer-using-agent/) — a linhagem do Operator e a arquitetura que se tornou o ChatGPT agent.
- [Zhou et al. — WebArena](https://webarena.dev/) — o benchmark original.
- [WebArena-Verified (OpenReview)](https://openreview.net/forum?id=94tlGxmqkN) — artigo da ICLR 2026 sobre o subconjunto corrigido.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — inclui discussão de superfície de ataque para agentes de uso de computador.
