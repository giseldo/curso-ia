# Memória compartilhada e padrões de blackboard

> Duas abordagens coexistem nos sistemas multiagente de 2026: o **pool de mensagens** (todos veem as mensagens de todos, como no AutoGen GroupChat ou no MetaGPT) e o **blackboard com assinatura** (agentes se inscrevem em eventos relevantes, como no Context-Aware MCP ou no framework Matrix). Ambos são a única parte com estado de um sistema multiagente — o que significa que ambos são onde vivem os bugs interessantes. O modo de falha de referência é o **envenenamento de memória (memory poisoning)**: um agente alucina um "fato", os outros agentes o tratam como verificado, e a acurácia decai gradualmente de uma forma muito mais difícil de depurar do que uma queda imediata. Esta lição constrói as duas estruturas com a stdlib, injeta um ataque de envenenamento e mostra as três mitigações que realmente funcionam em produção.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib, `threading`), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo), Fase 16 · 09 (Redes swarm paralelas)
**Tempo:** ~75 minutos

## O problema

Sistemas multiagente precisam de um lugar para os agentes compartilharem fatos. Uma opção literal é "passar tudo em mensagens" — mas isso reinventa o estado compartilhado com cópias extras. Outra é "dar a todos um log global" — mas logs globais crescem sem limite e são facilmente envenenados. Uma terceira é "projetar uma visão por agente" — escalável, mas pesada em schema.

Quando um dos agentes alucina e escreve a alucinação no estado compartilhado, todo agente a jusante que lê esse estado adota a alucinação como fato. Quando o humano percebe, a cadeia de raciocínio já tem cinco passos de profundidade e a causa raiz é a terceira mensagem já escrita. Depurar o decaimento de acurácia multiagente é mais difícil do que depurar uma queda.

Isto é o envenenamento de memória. É a segunda família de falhas mais documentada na taxonomia MAST (Cemri et al., arXiv:2503.13657) e é estrutural: qualquer design de memória compartilhada sem proveniência e sem um verificador não escrevível vai apresentá-lo cedo ou tarde.

## O conceito

### As duas topologias principais

**Pool de mensagens completo.** Todo agente lê toda mensagem. O AutoGen GroupChat e o MetaGPT usam isto. Simples, transparente, inspecionável, mas não escala além de ~10 agentes, porque o contexto de cada agente se enche com o trabalho dos outros.

```
agent-A ──write──▶ ┌────────────────┐ ◀──read── agent-D
                   │ message pool   │
agent-B ──write──▶ │                │ ◀──read── agent-E
                   │ (global log)   │
agent-C ──write──▶ └────────────────┘ ◀──read── agent-F
```

**Blackboard com assinatura.** Os agentes declaram interesse em tópicos; o substrato roteia apenas as mensagens relevantes. O CA-MCP (arXiv:2601.11595) e o framework descentralizado Matrix (arXiv:2511.21686) usam isto. Escala mais, mas exige design prévio de schema para que as assinaturas façam sentido.

```
                   ┌─ topic: prices ──┐
agent-A ──pub────▶ │                  │ ──▶ agent-D (subscribed)
                   ├─ topic: orders ──┤
agent-B ──pub────▶ │                  │ ──▶ agent-E (subscribed)
                   ├─ topic: alerts ──┤
agent-C ──pub────▶ │                  │ ──▶ agent-F (subscribed)
                   └──────────────────┘
```

### Quando cada um vence

- **Pool completo** vence quando os agentes são poucos (< 10), heterogêneos e a conversa é de horizonte curto. Raciocinar sobre quem disse o quê é trivial quando todos veem tudo.
- **Blackboard** vence quando os agentes são muitos, homogêneos em papel mas numerosos em instâncias (swarms), e a conversa é de longa duração. O roteamento economiza custo de tokens e poluição de contexto.

Sistemas de produção frequentemente misturam: um pequeno pool completo no topo (camada de planejamento), blackboards abaixo (camada de workers).

### Envenenamento de memória, em um cenário

Três agentes trabalham em uma tarefa de pesquisa. O agente A é um agente de recuperação. O agente B é um sumarizador. O agente C é um analista.

1. A busca uma página e escreve uma mensagem no estado compartilhado: "O estudo relata uma melhoria de 42% na acurácia."
2. A página buscada na verdade dizia "melhoria de 4,2%". A alucinou uma casa decimal.
3. B, lendo o estado compartilhado, escreve: "Grande ganho de 42% em acurácia relatado (fonte: A)."
4. C, lendo o estado compartilhado, escreve: "Recomendo adoção — um ganho de 42% é transformador."
5. O relatório final cita um número de 42% que nunca existiu.

Nenhum agente travou. Nenhum teste falhou. O sistema "funcionou". A alucinação passou do contexto de um agente para o raciocínio de todos os agentes a jusante via estado compartilhado.

### Por que isso é estrutural

Sem estado compartilhado, a alucinação do agente A fica no contexto de A. Os agentes a jusante buscariam ou derivariam de novo e talvez pegassem o erro. Com estado compartilhado ingênuo, o contexto de A vira o contexto de todos, e a alucinação é lavada até virar fato.

O problema não é o estado compartilhado em si — é o estado compartilhado **sem proveniência e sem um verificador independente**. Três mitigações tratam disso:

1. **Atribua proveniência a toda escrita.** Toda entrada no estado compartilhado registra quem a escreveu, quando, sob qual prompt e (se aplicável) qual fonte o agente citou. Os agentes a jusante leem com ceticismo ajustado à proveniência.
2. **Versione as escritas; trate-as como somente-anexar (append-only).** Uma correção é uma nova entrada que substitui a antiga, não uma atualização in-place. A trilha de auditoria é preservada.
3. **Mantenha pelo menos um agente que não possa escrever no estado compartilhado.** Um agente verificador somente leitura amostra entradas, rebusca as fontes e sinaliza inconsistências. Ele ainda lê o pool, então pode ser enganado por uma entrada ruim, mas confere cada entrada contra a fonte original e não pode escrever, então seus veredictos nunca realimentam um fato envenenado no estado compartilhado.

### Precedente do blackboard (Hayes-Roth, 1985)

O padrão blackboard antecede os agentes LLM em quatro décadas. Hayes-Roth (1985, "A Blackboard Architecture for Control") descreveu Knowledge Sources especialistas que observam um blackboard global, contribuem com soluções parciais e disparam outras fontes. O blackboard de 2026 (CA-MCP, Matrix) é o mesmo padrão com agentes LLM como Knowledge Sources e blobs JSON como soluções parciais. A literatura antiga tem soluções documentadas para contenção de escrita, controle oportunista e consistência que os sistemas modernos redescobrem.

### Projeção vs visão completa

Um blackboard puro dá a todo assinante a mesma projeção (delimitada por tópico). Um design mais agressivo é a **projeção por agente**: cada agente recebe uma visão customizada para o seu papel. Os state reducers do LangGraph são a implementação canônica de 2026 — a função reducer dobra o estado global em uma fatia específica do papel.

A projeção por agente escala mais, mas precisa de um schema. Sem um, você reconstrói projeção ad hoc no prompt de cada agente.

### Padrões de contenção de escrita

Vários agentes escrevendo simultaneamente é um problema de concorrência, não só de LLM. Três padrões funcionam:

- **Escritor sequencial (produtor único).** Todas as escritas passam por um agente coordenador que serializa. Simples, mas é um gargalo.
- **Concorrência otimista com versionamento.** Cada entrada tem uma versão; escritores falham em caso de divergência de versão e tentam de novo. Técnica clássica de bancos de dados.
- **Particionamento por tópico.** Agentes diferentes são donos de tópicos diferentes. Sem contenção entre tópicos. Exige fronteiras de partição projetadas.

A maioria dos frameworks de 2026 adota por padrão o escritor sequencial, porque as chamadas de LLM são lentas o bastante para que a contenção seja rara e o gargalo não machuque.

### O verificador não escrevível

A mitigação mais crucial é o verificador somente leitura. Regras de implementação:

- O verificador compartilha estado com a equipe (lê o blackboard ou o pool).
- O verificador não tem handle de escrita no estado compartilhado — apenas em um canal de verificação separado.
- O verificador busca de forma independente as fontes citadas nas escritas. Sinaliza discordâncias.
- As saídas do próprio verificador são roteadas a um humano ou a um agente de decisão separado, nunca realimentadas no pool.

Sem essa separação, as saídas do verificador viram novas entradas no pool, o que significa que um pool envenenado envenena o verificador, que envenena suas verificações.

```figure
swarm-blackboard
```

## Construa na prática

`code/main.py` implementa as duas topologias em Python stdlib, mais um ataque de envenenamento de brinquedo e as três mitigações.

- `MessagePool` — log somente-anexar thread-safe com leitura completa.
- `Blackboard` — pub/sub por tópico com assinaturas por agente.
- `ProvenanceEntry` — toda escrita registra (writer, timestamp, prompt_hash, source_uri).
- `PoisoningScenario` — executa uma tarefa de pesquisa com três agentes em que o agente A alucina uma casa decimal. Imprime o relatório final.
- `Verifier` — um agente somente leitura que rebusca fontes e sinaliza inconsistências. Executa o mesmo cenário com o verificador presente.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada:
- Execução 1 (sem verificador): os 42% alucinados se propagam até o relatório final.
- Execução 2 (com verificador): o verificador sinaliza a inconsistência, o pool é rotulado "flagged" e o relatório final inclui uma retratação.

## Use na prática

`outputs/skill-memory-auditor.md` é uma skill que audita o design de memória compartilhada de qualquer sistema multiagente quanto a proveniência, versionamento e separação do verificador. Execute-a em novas arquiteturas multiagente antes da produção.

## Entregue

Para qualquer design de memória compartilhada:

- Registre a proveniência em toda escrita: `(writer, timestamp, prompt_hash, tool_calls_cited, source_uri)`.
- Torne o log somente-anexar. Correções são novas entradas que referenciam a substituída.
- Implante pelo menos um agente verificador somente leitura com acesso independente às fontes.
- Roteie a saída do verificador para um canal separado, não de volta ao pool compartilhado.
- Registre a razão de escritas que são substituições — uma razão crescente é evidência precoce de padrões de alucinação.

## Exercícios

1. Execute `code/main.py`. Confirme que a execução 1 propaga a alucinação e a execução 2 a captura.
2. Adicione uma segunda alucinação: o agente B inventa o tamanho de um dataset. O verificador deve pegar as duas sem ser ajustado à mão para nenhuma.
3. Troque o pool completo por um blackboard com partições por tópico (`prices`, `summaries`, `analyses`). Quais cenários de envenenamento o particionamento por tópico torna mais difíceis de executar, e com quais ele não ajuda?
4. Leia Hayes-Roth (1985, "A Blackboard Architecture for Control"). Identifique dois padrões de controle do artigo não discutidos nesta lição dos quais os sistemas de 2026 se beneficiariam.
5. Leia o CA-MCP (arXiv:2601.11595). Mapeie seu Shared Context Store para a classe MessagePool ou Blackboard em `code/main.py`. Quais primitivas o CA-MCP adiciona por cima?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Pool de mensagens | "Histórico de chat compartilhado" | Log somente-anexar que todo agente lê. Transparência total, escala ruim. |
| Blackboard | "Espaço de trabalho compartilhado" | Pub/sub por tópico. Agentes se inscrevem em tópicos relevantes. Escala mais longe. |
| Proveniência | "Quem escreveu o quê" | Metadados de cada escrita: autor, timestamp, prompt, fontes. |
| Envenenamento de memória | "Alucinações se espalhando" | O erro de um agente entra no estado compartilhado, e os agentes a jusante o adotam como fato. |
| Somente-anexar (append-only) | "Sem atualizações in-place" | Correções são novas entradas que substituem. Preserva a trilha de auditoria. |
| Verificador não escrevível | "Auditor independente" | Agente somente leitura que rebusca fontes e sinaliza inconsistências. |
| Projeção | "Visão delimitada" | Visão por agente calculada a partir do estado global. Os reducers do LangGraph são o caso canônico. |
| Knowledge Source | "Agente especialista" | Termo de Hayes-Roth (1985) para um participante do blackboard. |

## Leitura complementar

- [Cemri et al. — Why Do Multi-Agent LLM Systems Fail?](https://arxiv.org/abs/2503.13657) — taxonomia MAST; o envenenamento de memória é uma subfamília de falhas de coordenação
- [CA-MCP — Context-Aware Multi-Server MCP](https://arxiv.org/abs/2601.11595) — Shared Context Store para servidores MCP coordenados
- [Matrix — decentralized multi-agent framework](https://arxiv.org/abs/2511.21686) — blackboard baseado em fila de mensagens sem orquestrador central
- [LangGraph state and reducers](https://docs.langchain.com/oss/python/langgraph/workflows-agents) — o padrão de projeção por agente em produção
- [Anthropic — How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) — notas de proveniência e verificação de uma implantação em produção
