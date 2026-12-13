# Capstone: Entregue um Pacote Reutilizável de Workbench de Agente

> A monotrilha termina com um pacote que você coloca em qualquer repositório. Onze lições de superfícies comprimidas em um diretório que você pode copiar com `cp -r` e ter um agente trabalhando com confiabilidade na manhã seguinte. O capstone é o artefato sobre o qual este currículo se sustenta.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fases 14 · 31 a 14 · 41
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Empacotar as sete superfícies do workbench em um único diretório pronto para uso.
- Fixar os esquemas, scripts e templates para que um novo repositório receba uma linha de base confiável.
- Adicionar um único script instalador que implanta o pacote de forma idempotente.
- Decidir o que fica no pacote e o que fica de fora, defendendo o corte de cada item.
- Demonstrar uma alteração assistida por agente em um repositório com evidências que um revisor consiga reproduzir.

## O problema

Um workbench que vive em um Google Doc, em um histórico de chat e em três scripts meio lembrados é um workbench que é reconstruído todo trimestre. A cura é um pacote versionado: um repositório ou diretório com as superfícies, os esquemas, os scripts e um instalador de comando único.

Você terminará esta lição com `outputs/agent-workbench-pack/` entregue em disco e um `bin/install.sh` que o implanta em qualquer repositório-alvo.

## O conceito

```mermaid
flowchart TD
  Pack[agent-workbench-pack/] --> Docs[AGENTS.md + docs/]
  Pack --> Schemas[schemas/]
  Pack --> Scripts[scripts/]
  Pack --> Bin[bin/install.sh]
  Bin --> Repo[repositório-alvo]
  Repo --> Surfaces[todas as sete superfícies conectadas]
```

### A estrutura do pacote

```
outputs/agent-workbench-pack/
├── AGENTS.md
├── docs/
│   ├── agent-rules.md
│   ├── reliability-policy.md
│   ├── handoff-protocol.md
│   └── reviewer-rubric.md
├── schemas/
│   ├── agent_state.schema.json
│   ├── task_board.schema.json
│   └── scope_contract.schema.json
├── scripts/
│   ├── init_agent.py
│   ├── run_with_feedback.py
│   ├── verify_agent.py
│   └── generate_handoff.py
├── bin/
│   └── install.sh
└── README.md
```

### O que fica dentro, o que fica fora

Dentro:

- Esquemas das superfícies. Eles são o contrato.
- Os quatro scripts acima. Eles são o runtime.
- Os quatro documentos. Eles são as regras e a rubrica.

Fora:

- Tarefas específicas do projeto. Tarefas pertencem ao quadro do repositório-alvo, não ao pacote.
- Chamadas de SDK de fornecedor. O pacote é agnóstico de framework.
- Prosa de onboarding. O pacote vive ao lado do onboarding existente da equipe, não dentro dele.

### O instalador

Um pequeno `bin/install.sh` (ou `bin/install.py`):

1. Recusa instalar sobre um pacote existente sem `--force`.
2. Copia o pacote para o repositório-alvo.
3. Conecta o CI se existir um `.github/workflows/`.
4. Imprime os próximos passos: preencher o quadro, definir comandos de aceitação, executar o script de inicialização.

### Versionamento

O pacote carrega um arquivo `VERSION`. Mudanças de esquema e alterações de script que exijam migrações incrementam o major. Mudanças apenas em documentação incrementam o patch. O `agent_state.json` do repositório-alvo registra contra qual versão do pacote ele foi inicializado.

```figure
wb-pack-install
```

## Construa na prática

`code/main.py` monta o pacote em `outputs/agent-workbench-pack/` ao lado da lição, semeado com os esquemas e scripts das lições anteriores desta monotrilha e com os documentos que você já escreveu.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O script copia e fixa as superfícies, escreve o README, imprime a árvore do pacote e sai com código zero. Reexecutar é idempotente.

## Padrões de produção na prática

Um pacote só tem valor se sobreviver a forks, atualizações e a um upstream hostil. Quatro padrões fazem isso funcionar.

**`VERSION` é o contrato, não marketing.** Incrementos major exigem uma migração de estado. Incrementos minor exigem uma reexecução de verificador. Incrementos patch são apenas documentação. O instalador grava `.workbench-version` no repositório-alvo a cada instalação; `lint_pack.py` se recusa a publicar se a trava do alvo discordar do `VERSION` do pacote. É assim que `npm`, `Cargo` e `pyproject.toml` sobrevivem a 10 anos de mudanças; nada sobre agentes muda essas regras.

**Fonte única para distribuição entre ferramentas.** O Nx entrega um único `nx ai-setup` que implanta `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/`, `.github/copilot-instructions.md` e um servidor MCP a partir de uma única configuração. O pacote deve fazer o mesmo; o instalador emite os symlinks (`ln -s AGENTS.md CLAUDE.md`) para que uma única fonte de verdade se propague para todo agente de codificação. Bifurcar o pacote para dar suporte a uma ferramenta em detrimento de outra é um modo de falha.

**`uninstall.sh` que recusa diante de estado não trivial.** Desinstalar o pacote não deve apagar o `agent_state.json`, o `task_board.json` ou `outputs/` do usuário. O desinstalador remove os esquemas, scripts, documentos e `AGENTS.md` (com opção `--keep-agents-md`) e se recusa a prosseguir se os arquivos de estado tiverem alterações não commitadas. O estado pertence ao usuário; o pacote não é dono dele.

**Skill publicável: distribuição no estilo SkillKit.** O pacote é entregue como uma skill do SkillKit: `skillkit install agent-workbench-pack` o implanta em 32 agentes de IA a partir de uma única fonte. O repositório do pacote é a fonte de verdade; o SkillKit é o canal de distribuição. O aprisionamento a fornecedor colapsa; as sete superfícies permanecem as mesmas.

## Use na prática

Três lugares em que o pacote é entregue:

- **Como um diretório que você coloca em um repositório.** `cp -r outputs/agent-workbench-pack /path/to/repo`.
- **Como um repositório template público.** Faça fork e personalize, com `VERSION` controlando desvios.
- **Como uma skill do SkillKit.** Conectado ao seu produto de agente para que um único comando faça a implantação.

O pacote é a receita. Cada instalação é uma porção servida.

## Entregue

`outputs/skill-workbench-pack.md` gera um pacote ajustado ao projeto: regras afiadas para o histórico da equipe, globs de escopo casados com o repositório e dimensões da rubrica estendidas com uma entrada específica do domínio.

## Exercícios

1. Decida qual quinto documento opcional merece promoção para o pacote canônico. Defenda o corte.
2. Reescreva o instalador em Python com uma flag `--dry-run`. Compare a ergonomia com o bash.
3. Adicione um `bin/uninstall.sh` que remova o pacote com segurança e recuse se os arquivos de estado tiverem histórico não trivial. O que conta como não trivial?
4. Adicione um `lint_pack.py` que falhe quando o pacote divergir de `VERSION`. Conecte-o ao CI do próprio repositório do pacote.
5. Escreva o runbook de migração de um workbench artesanal para este pacote. Qual é a ordem de operações que minimiza o tempo de inatividade?

## Prática de Carreira: Prove Uma Alteração de Repositório

A demonstração de empacotamento prova que o montador roda e produz arquivos. Ela não prova que seu agente consegue concluir uma nova tarefa, que as verificações geradas provam essa tarefa ou que um sistema implantado funciona. Mantenha essas afirmações separadas.

Escolha uma tarefa real pequena em um repositório que você possua ou tenha permissão para alterar. Use um agente de codificação ao qual você já tenha acesso. Uma correção de bug, uma funcionalidade limitada ou uma melhoria operacional é suficiente; instalar vários agentes não faz parte do exercício.

Reserve uma sessão de trabalho separada além do laboratório de empacotamento. Copie o template de evidências vinculado abaixo para o seu próprio diretório `learning-artifacts/`. Preserve o template e o pacote versionados no repositório como material de referência.

### 1. Enquadre a tarefa e escolha a autonomia

Use o enquadramento de tarefa da lição 43 e o plano de evidências da lição 44. Registre a revisão inicial, o objetivo observável, os não objetivos, os caminhos permitidos e a evidência de aceitação. Identifique o usuário ou operador real que precisa do comportamento.

Escolha um modo de trabalho: passos guiados, implementação com checkpoints ou uma execução autônoma limitada. Explique por que a incerteza, as consequências e a reversibilidade justificam a escolha. Uma pequena refatoração local pode precisar de menos checkpoints do que uma mudança em controle de acesso.

Defina um orçamento de tempo de relógio e um limite de tokens ou custo, se o agente expor um. Registre medições indisponíveis com honestidade. Defina uma condição de parada para falha repetida, novas permissões, esgotamento do orçamento ou uma decisão de contrato não resolvida; nomeie quem pode resolvê-la.

### 2. Prepare o menor ambiente útil

Recupere a implementação relevante, o chamador, o teste e as instruções locais. Registre por que cada fonte pertence ao contexto e qual evidência atual sobrescreveria uma nota obsoleta. Não carregue o repositório inteiro por padrão.

Faça uma escolha explícita para cada extensão relevante: uma skill fornece um procedimento repetível; uma ferramenta MCP fornece acesso; um hook executa uma checagem determinística; um plugin empacota capacidades. Mantenha uma extensão apenas quando a tarefa precisar dela, com as menores permissões que a façam funcionar.

Registre o custo de contexto ou de manutenção de uma adição proposta que você rejeitar. Reverifique uma memória ou instrução obsoleta e, em seguida, aposente-a ou substitua-a na sua configuração própria de aprendizado quando a evidência sustentar essa decisão. Reexecute a checagem afetada para confirmar que a remoção não perdeu uma restrição necessária.

### 3. Capture a linha de base e implemente

Antes de editar, execute a checagem existente mais próxima e demonstre o estado atual do comportamento solicitado. Guarde o comando, a revisão, o resultado e a localização da evidência. Uma funcionalidade que ainda não existe também tem linha de base: registre a resposta observada ou a operação sem suporte.

Deixe o agente implementar dentro do contrato. Mantenha um log de intervenções com o motivo de cada correção, mudança de permissão ou revisão de plano. Delegação é opcional; se for útil, aplique o contrato de propriedade e integração da lição 45 antes de adicionar outro trabalhador.

### 4. Desafie a evidência

Escolha uma prova que observe a superfície alterada. Para uma UI, recompile e inspecione a jornada servida nas larguras relevantes. Para uma API, inspecione a requisição e a resposta serializada. Para uma CLI, execute o comando compilado e verifique seu código de saída e sua saída. Selecione as checagens de que sua tarefa precisa e explique seus limites.

Escreva um resultado esperado a partir do contrato da tarefa, de forma independente da implementação do agente. Em uma cópia descartável, introduza um resultado incorreto específico, como aceitar um valor inválido ou omitir um campo obrigatório da resposta. Execute a mesma checagem de aceitação: ela deve falhar por esse motivo.

Se ela permanecer verde, fortaleça a asserção ou a observação antes de confiar nela. Restaure a implementação correta e reexecute com sucesso. Guarde ambos os recibos. Um erro de sintaxe ou uma configuração de teste quebrada não conta como detecção da regressão.

Revise o diff final, incluindo testes alterados, contra o objetivo original e os caminhos permitidos. Peça a um colega ou a uma sessão separada de revisor para desafiar a prova mais fraca sem editar a implementação. Você ainda detém o julgamento final; a concordância de outro agente não é evidência de execução.

### 5. Ensaie operação e recuperação

Execute o artefato alterado em um ambiente local ou de staging descartável. Rotule cada observação como `local`, `staging` ou `live`, com a revisão exata ou identidade do artefato. Um ensaio local sustenta uma afirmação local; implantação em produção não é exigida para este exercício.

Escolha um sinal de falha relacionado à tarefa, um limiar, uma janela de observação e um responsável. Explique a resposta quando esse limiar for cruzado. Dispare o sinal com segurança no ensaio e retenha o log, métrica ou resposta observada.

Ensaie o rollback para um artefato sabidamente bom e verifique se o comportamento anterior foi restaurado. Considere dados persistentes quando aplicável; substituir apenas um binário pode não reverter uma alteração de dados. Registre qualquer passo de recuperação que você não conseguiu verificar.

### 6. Melhore a próxima execução e faça o handoff

Compare o resultado com a linha de base, incluindo tempo decorrido, dados de uso disponíveis e intervenções humanas. Uma tarefa mostra o que aconteceu nessa tarefa; ela não estabelece que um agente seja em geral mais rápido ou mais confiável.

Promova uma correção observada para um teste, um limite de permissão menor, uma automação ou um exemplo mais claro usando a lição 46. Reexecute a checagem afetada. Remova mutações temporárias e deixe a branch final, os arquivos alterados, os riscos em aberto e a próxima ação explícitos para a próxima sessão.

### Rubrica de revisão manual

Faça o revisor inspecionar os arquivos de evidência e reproduzir pelo menos a checagem de aceitação mais fraca. Use `demonstrated`, `needs revision` ou `unverified` para cada linha, com um ponteiro de evidência e um motivo. Campos preenchidos e scripts de empacotamento passando não substituem essas observações.

| Dimensão | Evidência que o revisor deve desafiar |
|---|---|
| Tarefa e autonomia | Comportamento inicial, objetivo delimitado, permissões justificadas, orçamento e uma regra de parada utilizável |
| Contexto e ambiente | Fontes relevantes, acesso a ferramentas justificado e uma decisão de aposentadoria reverificada |
| Verificação | Comportamento real de antes/depois e um resultado incorreto deliberado que a mesma checagem rejeita |
| Revisão e operação | Diff inspecionado, desafio independente, observação de runtime rotulada e recuperação ensaiada |
| Iteração e handoff | Uma melhoria verificada, limites honestos, estado final limpo e uma próxima ação reproduzível |

Resolva achados `needs revision` antes de declarar a tarefa concluída. Deixe evidências indisponíveis como `unverified` e restrinja a afirmação de acordo. O portfólio demonstra seu julgamento de engenharia em uma tarefa delimitada; não é uma garantia de contratação ou de implantação.

## Artefato Entregue

Guarde o pacote reutilizável e sua cópia preenchida de [career-agent-evidence.md](https://github.com/rohitg00/ai-engineering-from-scratch/blob/main/phases/14-agent-engineering/42-agent-workbench-capstone/outputs/career-agent-evidence.md). O template conecta o enquadramento da tarefa, o plano de execução, os recibos de runtime, a revisão, o ensaio de recuperação e o handoff em um único estudo de caso revisável.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Pacote de workbench | "O kit inicial" | Um diretório versionado carregando todas as sete superfícies |
| Instalador | "Script de setup" | `bin/install.sh` que implanta o pacote de forma idempotente |
| Versão do pacote | "VERSION" | Incrementos major para mudanças de esquema/script, patch apenas para docs |
| Pacote drop-in | "cp -r e pronto" | O pacote funciona sem personalização por repositório no primeiro dia |
| Template forkável | "Template do GitHub" | Repositório público do qual o "Use this template" do GitHub pode clonar |

## Leitura complementar

- Fases 14 · 31 a 14 · 41 — todas as superfícies que este pacote empacota
- [SkillKit](https://github.com/rohitg00/skillkit) — instale esta skill em 32 agentes de IA
- [Nx Blog, Teach Your AI Agent How to Work in a Monorepo](https://nx.dev/blog/nx-ai-agent-skills) — gerador de fonte única para seis ferramentas
- [agents.md — the open spec](https://agents.md/) — o que o roteador do seu pacote deve implementar
- [HKUDS/OpenHarness](https://github.com/HKUDS/OpenHarness) — implementação de referência equivalente a um pacote
- [Augment Code, A good AGENTS.md is a model upgrade](https://www.augmentcode.com/blog/how-to-write-good-agents-dot-md-files) — padrão de qualidade da documentação do pacote
- [Anthropic, Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- [Anthropic, Harness design for long-running application development](https://www.anthropic.com/engineering/harness-design-long-running-apps)
- Fase 14 · 30 — desenvolvimento de agentes orientado a evals que consome o portão de verificação do pacote
- Fase 14 · 41 — o benchmark de antes/depois que este pacote melhora
