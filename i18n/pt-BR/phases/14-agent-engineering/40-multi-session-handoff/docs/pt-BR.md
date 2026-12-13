# Handoff entre Múltiplas Sessões

> A sessão vai terminar. O trabalho não. O pacote de handoff é o artefato que transforma "o agente trabalhou por uma hora" em "a próxima sessão é produtiva já no primeiro minuto". Construa-o de propósito, não como algo improvisado no final.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 34 (Memória de Repositório), Fase 14 · 38 (Verificação), Fase 14 · 39 (Revisor)
**Tempo:** ~50 minutos

## Objetivos de aprendizagem

- Identificar os sete campos que todo pacote de handoff precisa ter.
- Gerar um handoff a partir dos artefatos do workbench sem escrever prosa manualmente.
- Enxugar logs de feedback grandes em um resumo no tamanho adequado para handoff.
- Tornar determinística a primeira ação da próxima sessão.

## O problema

A sessão termina. O agente diz "ótimo, fizemos progresso". A próxima sessão abre. O próximo agente pergunta "onde paramos?". A resposta do primeiro agente sumiu. O próximo agente redescobre tudo, reexecuta os mesmos comandos, faz as mesmas perguntas ao humano e queima trinta minutos recuperando os últimos trinta segundos da sessão anterior.

O custo de um handoff ruim é pago em toda sessão durante toda a vida da tarefa. A solução é um pacote gerado automaticamente ao final da sessão: o que mudou, por quê, o que foi tentado, o que falhou, o que falta e o que fazer primeiro na próxima vez.

## O conceito

```mermaid
flowchart LR
  State[agent_state.json] --> Generator[generate_handoff.py]
  Verdict[verification_report.json] --> Generator
  Review[review_report.json] --> Generator
  Feedback[feedback_record.jsonl] --> Generator
  Generator --> Handoff[handoff.md + handoff.json]
  Handoff --> Next[Próxima Sessão]
```

### Sete campos que todo handoff carrega

| Campo | Pergunta que responde |
|-------|-----------------------|
| `summary` | Um parágrafo sobre o que foi feito |
| `changed_files` | O diff em uma olhada |
| `commands_run` | O que foi realmente executado |
| `failed_attempts` | O que foi tentado e por que não funcionou |
| `open_risks` | O que pode morder a próxima sessão, com severidade |
| `next_action` | O primeiro passo concreto que a próxima sessão toma |
| `verdict_pointer` | Caminho para os relatórios de verificação + revisão |

O campo `next_action` é o campo estrutural principal. Um handoff com tudo exceto `next_action` é um relatório de status, não um handoff.

### Handoffs são gerados, não escritos à mão

Um handoff escrito à mão é um handoff que acaba pulado em um dia difícil. O gerador lê os artefatos do workbench e emite o pacote. O trabalho do agente é deixar o workbench em um estado que o gerador consiga resumir, não escrever o resumo.

### Duas formas: legível por humanos e legível por máquinas

`handoff.md` é o que o humano lê. `handoff.json` é o que o próximo agente carrega. Ambos vêm dos mesmos artefatos de origem. Se divergirem, o JSON vence.

### Enxugamento do log de feedback

O `feedback_record.jsonl` completo pode ter centenas de entradas. O handoff carrega apenas as últimas K mais toda entrada com código de saída diferente de zero. A próxima sessão carrega o log completo se precisar, mas o pacote permanece pequeno.

### Deixe um estado limpo

Um handoff descreve o trabalho. Um estado limpo torna o trabalho retomável. Eles não são a mesma coisa. Um `handoff.md` perfeito não vale nada se a próxima sessão abrir com um diff aplicado pela metade, um arquivo temporário esquecido pelo agente, uma branch perdida e testes que dão erro antes mesmo de rodar. O próximo agente então gasta seus primeiros dez minutos limpando a bagunça do anterior em vez de construir, e o custo se acumula em cada sessão pela vida da tarefa.

Portanto, a sessão não termina quando a funcionalidade funciona. Ela termina quando o workbench está em um estado que o gerador consegue resumir e no qual a próxima sessão pode confiar. A limpeza é uma fase própria, executada antes do handoff, e é uma verificação, não um hábito, porque um hábito é justamente o que é pulado em um dia difícil.

| Verificação | Limpo significa | Sujo bloqueia porque |
|-------------|-----------------|----------------------|
| Árvore de trabalho | Toda alteração commitada ou explicitamente colocada em stash com nota | Um diff aplicado pela metade parece trabalho intencional para o próximo agente |
| Artefatos temporários | Sem `*.tmp`, diretórios scratch, prints de debug ou blocos comentados esquecidos | Arquivos perdidos poluem o diff e o modelo mental do próximo agente |
| Testes | Verdes, ou vermelhos com a falha nomeada em `open_risks` | Um teste vermelho silencioso é uma armadilha em que a próxima sessão pisa |
| Quadro de funcionalidades | O status em `feature_list.json` reflete a realidade (Fase 14 · 36) | Um quadro desatualizado envia a próxima sessão para um trabalho que já foi feito |
| Branch | Na branch esperada, sem detached HEAD, sem branches órfãs | Branch errada significa que o primeiro commit da próxima sessão cai no lugar errado |

A fase de limpeza emite um `clean_state.json` com problemas bloqueantes; uma lista vazia é a pré-condição que o gerador de handoff exige antes de gravar um pacote. Um handoff construído sobre uma árvore suja não é um handoff, é uma bagunça repassada adiante. Os dois artefatos formam um par: a limpeza prova que é seguro deixar o workbench, e o handoff prova que a próxima sessão sabe por onde começar.

```figure
wb-handoff-packet
```

## Construa na prática

`code/main.py` implementa:

- Um carregador que reúne estado, veredito, revisão e feedback em um único `WorkbenchSnapshot`.
- Uma função `generate_handoff(snapshot) -> (markdown, payload)`.
- Um filtro que seleciona as últimas K entradas de feedback mais todas as saídas diferentes de zero.
- Uma execução de demonstração que grava `handoff.md` e `handoff.json` ao lado do script.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: um corpo de handoff impresso, além de ambos os arquivos em disco.

## Padrões de produção na prática

Codex CLI, Claude Code e OpenCode entregam cada um uma abordagem diferente de compactação; o pacote de handoff estruturado se apoia sobre os três.

**Estratégias de compactação variam; o esquema do pacote não.** O `POST /v1/responses/compact` do Codex CLI é um blob AES opaco no lado do servidor (caminho rápido para modelos da OpenAI); o fallback é um "resumo de handoff" local acrescentado como uma mensagem de papel de usuário `_summary`. O Claude Code executa compactação progressiva em cinco estágios ao atingir 95% do contexto. O OpenCode faz ocultação de mensagens baseada em timestamp mais um resumo LLM de 5 cabeçalhos. Três mecanismos diferentes, mesma necessidade: serializar o que sobrevive à compressão em um artefato portável. O pacote é esse artefato.

**Handoff para sessão limpa não é compactação.** A compactação estende uma sessão; o handoff encerra uma de forma limpa e inicia a próxima. O enquadramento da Issue #20372 do Hermes (abril de 2026) está certo: quando a compressão no lugar começa a degradar, o agente deve gravar um handoff compacto, encerrar a sessão e retomar em contexto limpo. O pacote é o que torna essa transição barata. O erro é continuar comprimindo até a qualidade colapsar; a solução é reservar orçamento para um handoff antecipado e limpo.

**Um handoff ativo por branch e tópico.** A coordenação multiagente falha mais por handoffs desatualizados do que por saídas ruins do modelo. Sempre inclua `branch`, `last_known_good_commit` e um `status` de `active | superseded | archived`. Handoffs antigos são arquivados; apenas o ativo conduz a próxima sessão. Essa é a diferença entre handoff como anotação e handoff como estado.

**Encerre antes de 50-75% do contexto, não no limite.** O playbook do padrão escrito à mão (CLAUDE.md + HANDOVER.md) relata melhores resultados quando a sessão termina entre 50-75% do orçamento de contexto em vez de 95%. O gerador de pacotes roda de forma limpa antes que artefatos de compressão poluam o estado de origem. Barato de gravar enquanto o contexto está intacto; caro quando o modelo já está perdendo o fio.

## Use na prática

Padrões de produção:

- **Hook de fim de sessão.** O runtime dispara o gerador quando o usuário fecha o chat. O pacote vai para `outputs/handoff/<session_id>/`.
- **Template de PR.** O markdown do gerador também serve como corpo de PR. Revisores leem sem precisar abrir outros cinco arquivos.
- **Handoff entre agentes.** Construa com um produto (Claude Code) e continue com outro (Codex). O pacote é a língua franca.

O pacote é pequeno, regular e barato de produzir. A economia de custo se acumula a cada sessão.

## Entregue

`outputs/skill-handoff-generator.md` produz um gerador ajustado aos caminhos de artefatos de um projeto, um hook de fim de sessão que o executa e um esquema `handoff.json` que o próximo agente lê ao iniciar.

## Exercícios

1. Adicione um campo `assumptions_to_validate` que exponha toda premissa que o construtor registrou, mas que o revisor não pontuou acima de 1.
2. Enxugue o resumo de feedback de forma diferente para execuções com falha versus execuções aprovadas. Defenda a assimetria.
3. Inclua uma lista de "perguntas para o humano". Qual é o limiar para uma pergunta entrar no pacote em vez de ir para uma mensagem de chat?
4. Torne o gerador idempotente: executá-lo duas vezes produz o mesmo pacote. O que precisa ser estável para que isso se mantenha?
5. Adicione uma seção "pré-requisitos da próxima sessão" listando exatamente os artefatos que a próxima sessão deve carregar antes de agir.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Pacote de handoff | "Resumo da sessão" | Artefato gerado carregando os sete campos, tanto em markdown quanto em JSON |
| Próxima ação | "O que fazer primeiro" | O único passo concreto que inicia a próxima sessão |
| Enxugamento de feedback | "Resumo do log" | Últimos K registros mais toda saída diferente de zero |
| Relatório de status | "O que fizemos" | Um documento sem `next_action`; útil, mas não é um handoff |
| Ponteiro de veredito | "Recibo" | Caminho para os relatórios de verificação + revisão para rastreabilidade |

## Leitura complementar

- [Anthropic, Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- [OpenAI Agents SDK handoffs](https://openai.github.io/openai-agents-python/handoffs/)
- [Codex Blog, Codex CLI Context Compaction: Architecture, Configuration, Managing Long Sessions](https://codex.danielvaughan.com/2026/03/31/codex-cli-context-compaction-architecture/) — POST /v1/responses/compact e fallback local
- [Justin3go, Shedding Heavy Memories: Context Compaction in Codex, Claude Code, OpenCode](https://justin3go.com/en/posts/2026/04/09-context-compaction-in-codex-claude-code-and-opencode) — comparação de compactação entre três fornecedores
- [JD Hodges, Claude Handoff Prompt: How to Keep Context Across Sessions (2026)](https://www.jdhodges.com/blog/ai-session-handoffs-keep-context-across-conversations/) — CLAUDE.md + HANDOVER.md, orçamento de 50-75% de contexto
- [Mervin Praison, Managing Handoffs in Multi-Agent Coding Sessions: Fresh Context Without Losing Continuity](https://mer.vin/2026/04/managing-handoffs-in-multi-agent-coding-sessions-fresh-context-without-losing-continuity/) — enquadramento de sistemas distribuídos
- [Hermes Issue #20372 — automatic fresh-session handoff when compression becomes risky](https://github.com/NousResearch/hermes-agent/issues/20372)
- [Hermes Issue #499 — Context Compaction Quality Overhaul](https://github.com/NousResearch/hermes-agent/issues/499) — prompts orientados a handoff no Codex CLI
- [Microsoft Agent Framework, Compaction](https://learn.microsoft.com/en-us/agent-framework/agents/conversations/compaction)
- [OpenCode, Context Management and Compaction](https://deepwiki.com/sst/opencode/2.4-context-management-and-compaction)
- [LangChain, Context Engineering for Agents](https://www.langchain.com/blog/context-engineering-for-agents)
- Fase 14 · 34 — o arquivo de estado que o gerador lê
- Fase 14 · 38 — o veredito de verificação para o qual o pacote aponta
- Fase 14 · 39 — o relatório do revisor empacotado no pacote
