# Agent Skills: Contrato Portável e Limite de Runtime

> Uma skill não é um prompt longo com um nome de arquivo melhor. É um pacote descobrível de instruções, recursos e auxiliares executáveis que entra no contexto de um agente por meio de um contrato de runtime.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 13 · 01 (A Interface de Ferramenta), Fase 13 · 05 (Design de Esquema de Ferramenta)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Definir uma agent skill sem confundi-la com um prompt, instruções de repositório, uma ferramenta, um hook, um subagente ou um plugin.
- Ler o contrato portável `SKILL.md` e separá-lo de extensões específicas de runtime.
- Explicar descoberta, seleção, ativação, carregamento de recursos, uso de ferramentas e verificação como estágios distintos do ciclo de vida.
- Validar um pacote de skill antes que um runtime o coloque no catálogo de um agente.
- Escolher entre uma skill, ferramenta MCP, hook, subagente ou código comum para uma tarefa concreta.

## Primeiro Sucesso em Dez Minutos

Faça isso antes da explicação longa. Você criará uma pequena skill, instalará o pacote completo do revisor em um host de agente real, irá invocá-la, verificar o resultado e removê-la. Isso prova o ciclo de vida com um resultado observável.

### Pré-voo para o laboratório em host real

O ponto de verificação em host real exige Node.js, `npx`, Python 3, um host selecionado com suporte a skills e acesso de gravação ao escopo de projeto ou usuário que você escolher no instalador. Verifique os comandos locais primeiro:

```bash
node --version
npx --version
python3 --version
```

Decida qual host e escopo você usará antes da instalação. Se algum requisito estiver indisponível, leia esta lição no site ou continue com o exercício manual de pacote abaixo. Esse fallback ensina o contrato, mas não prova descoberta no host, invocação, execução de script empacotado nem comportamento de desinstalação. Mantenha essas observações marcadas como pendentes.

### 1. Comece em um diretório de trabalho vazio

Execute estes comandos a partir de qualquer diretório pai onde você mantém trabalhos de aprendizado:

```bash
mkdir -p agent-skills-first-run
cd agent-skills-first-run
TARGET_ROOT="$(pwd -P)"
printf 'TARGET_ROOT=%s\n' "$TARGET_ROOT"
ls -A
```

O último comando não deve imprimir nada. Se imprimir arquivos, escolha um diretório vazio diferente para que a revisão tenha um limite claro.

Crie um diretório para sua primeira skill:

```bash
mkdir -p my-first-skill
```

Crie `my-first-skill/SKILL.md` com este conteúdo:

```markdown
---
name: my-first-skill
description: Turn rough meeting notes into a compact decision record when the user asks to capture a technical decision.
---

# Decision record

Extract the decision, context, alternatives, owner, and next review date.
If the notes do not contain a decision, ask one clarifying question instead
of inventing one.
```

Verifique se você criou o arquivo no diretório pretendido:

```bash
test -f my-first-skill/SKILL.md
```

Nenhuma saída e código de saída 0 significa que o arquivo existe.

### 2. Instale o pacote completo do revisor

Permaneça em `agent-skills-first-run` e execute:

```bash
npx skills add rohitg00/ai-engineering-from-scratch --skill skill-contract-reviewer --full-depth
```

Escolha o host de agente e o escopo que você está usando. O instalador deve listar `skill-contract-reviewer` e o destino onde gravou. `--full-depth` é obrigatório porque a skill desta lição é um pacote aninhado com referências, um script e um ativo.

Defina `SKILL_ROOT` como o diretório absoluto informado pelo instalador. Ele deve ser o diretório que contém o `SKILL.md` instalado, não o diretório de origem da lição e não o workspace atual:

```bash
# Substitua o marcador pelo destino impresso pelo instalador.
SKILL_ROOT="$(cd "/absolute/path/to/skill-contract-reviewer" && pwd -P)"
test -f "$SKILL_ROOT/SKILL.md"
printf 'SKILL_ROOT=%s\n' "$SKILL_ROOT"
```

Se a sessão do agente já estava aberta, inicie uma nova sessão ou use o comando de reescanear skills desse host. Não presuma que todo host recarrega seu catálogo automaticamente.

### 3. Invoque-a explicitamente

No agente instalado, com `agent-skills-first-run` como diretório de trabalho, use a sintaxe suportada por esse host:

| Host | Invocação explícita |
|---|---|
| Codex | `skill-contract-reviewer`, ou escolha-a em `/skills`, e então forneça a requisição de revisão |
| Claude Code | `/skill-contract-reviewer` seguido da requisição de revisão |
| Fallback portável | `Use skill-contract-reviewer to review the target package.` |

Use os valores absolutos impressos para `SKILL_ROOT` e `TARGET_ROOT` na requisição. Exija que o host os expanda antes da execução e mostre o comando exato resolvido, não um comando que dependa do diretório de trabalho do processo:

```text
Use skill-contract-reviewer to review <TARGET_ROOT>/my-first-skill. The installed bundle root is <SKILL_ROOT>. Run python3 <SKILL_ROOT>/scripts/check_skill.py <TARGET_ROOT>/my-first-skill. Before running it, show the fully resolved argv. Return the validation report, selected primitives, and one sentence for each selection. Include the resolved script path, resolved target path, cwd, argv, and exit code as execution evidence.
```

O comando resolvido deve ter este formato, sem marcadores restantes:

```bash
python3 "/absolute/install/path/skill-contract-reviewer/scripts/check_skill.py" \
  "/absolute/workspace/path/agent-skills-first-run/my-first-skill"
```

Um resultado bem-sucedido tem todas as três propriedades:

1. O host encontra `skill-contract-reviewer` pelo nome.
2. O revisor lê o contrato do pacote e executa seu validador empacotado.
3. A resposta contém um relatório de validação sem erro estrutural para a amostra, além de uma seleção de primitivas justificada.

A evidência de execução também deve nomear o caminho do script, o caminho de destino, cwd, o vetor de argumentos exato e o código de saída. Um relatório fluente sem esses campos não prova que o script auxiliar instalado foi executado.

Se o host relatar que a skill está indisponível, verifique o destino da instalação, reescaneie ou reinicie uma vez e tente novamente a requisição explícita. Não reescreva a descrição da skill para esconder uma falha de instalação.

### 4. Teste a seleção implícita

Inicie um novo turno de agente e insira a mesma tarefa sem nomear a skill:

```text
Review <TARGET_ROOT>/my-first-skill as a reusable agent package and tell me whether its package contract is valid.
```

Se o host expuser as skills selecionadas, registre se ele escolheu `skill-contract-reviewer`. Se o host não expuser o roteamento, marque a seleção implícita como não verificada. A invocação explícita é o fallback portável.

### 5. Limpeza

Remova apenas o pacote do revisor instalado:

```bash
npx skills remove skill-contract-reviewer
```

Selecione o mesmo host e escopo usados durante a instalação. Após um reescaneamento ou nova sessão, uma requisição explícita para `skill-contract-reviewer` deve relatar que ela está indisponível. Mantenha `my-first-skill` para as lições posteriores ou remova o diretório do laboratório após concluir a trilha.

## O problema

Suponha que sua equipe tenha um fluxo de lançamento confiável. Ele encontra alterações mescladas, verifica notas de migração, atualiza o changelog, executa um comando de empacotamento e produz uma lista de verificação de revisão.

Colocar esse fluxo em um prompt torna fácil colar e difícil operar. O prompt não tem identidade estável, nenhuma regra de descoberta, nenhum limite de recurso, nenhum formato de pacote testável e nenhuma resposta para perguntas básicas: Quem pode invocá-lo? Quando o modelo deve selecioná-lo? Quais scripts ele pode executar? Quais arquivos são confiáveis? O que sobrevive quando o contexto é compactado?

O erro oposto é tratar toda instrução reutilizável como uma skill. Convenções de repositório, automação determinística, ferramentas externas, hooks de eventos e agentes delegados resolvem problemas diferentes. Empacotar tudo isso em `SKILL.md` produz um diretório que parece portável enquanto depende do comportamento não documentado de um único host.

A primeira tarefa de engenharia é a classificação. Decida o que o artefato é antes de decidir como empacotá-lo.

## O conceito

### Skills codificam conhecimento procedural

Uma agent skill é um diretório cujo ponto de entrada é `SKILL.md`. O arquivo de entrada contém frontmatter YAML seguido de instruções Markdown. O diretório também pode conter referências, scripts e ativos.

```figure
skill-package-anatomy
```

O diretório, não o arquivo Markdown sozinho, é a unidade implantável. Um `SKILL.md` copiado com referências ausentes é um pacote quebrado mesmo que seu frontmatter seja analisado.

### As abstrações vizinhas

| Artefato | Trabalho principal | Carregado ou executado quando | O que não deve personificar |
|---|---|---|---|
| Prompt | Moldar uma interação do modelo | Incluído por uma aplicação ou usuário | Um pacote versionado com recursos |
| Instruções de repositório | Explicar as regras permanentes de uma base de código | Um runtime de codificação entra nesse escopo | Um fluxo de trabalho de tarefa reutilizável |
| Agent skill | Fornecer conhecimento procedural reutilizável | Ativação explícita ou implícita | Um limite rígido de autorização |
| Ferramenta MCP | Expor uma capacidade remota tipada | O modelo ou aplicação a chama | Um procedimento operacional detalhado |
| Hook | Executar lógica determinística em um evento | O evento declarado ocorre | Roteamento probabilístico de modelo |
| Subagente | Delegar trabalho com contexto e estado separados | Um orquestrador o cria ou chama | Um pacote estático de instruções |
| Plugin | Distribuir uma extensão maior de runtime | O host o instala ou habilita | O contrato portável de skill em si |
| Biblioteca de skills aprendidas | Armazenar comportamento descoberto pela experiência | Uma política recupera um programa ou trajetória anterior | Um pacote `SKILL.md` baseado em padrões |

Uma skill de lançamento pode dizer ao agente como inspecionar um lançamento. Um servidor MCP pode expor o registro de lançamentos. Um hook pode proibir pushes diretos. Um subagente pode auditar independentemente o candidato. Essas peças se compõem porque mantêm responsabilidades diferentes.

### A palavra "skill" nomeia duas ideias diferentes

Sistemas de pesquisa às vezes chamam um programa aprendido, uma trajetória bem-sucedida ou um fragmento de política específico de ambiente de skill. Um agente pode criar esses artefatos durante a exploração, recuperá-los por similaridade de tarefa, executá-los e revisar a biblioteca a partir de feedback. A Fase 14 · 10 constrói esse tipo de biblioteca de aprendizado contínuo.

Uma Agent Skill nesta minitrilha é diferente. É um pacote de autoria com um contrato de sistema de arquivos declarado, metadados de catálogo, divulgação progressiva, invocação mediada por runtime e ferramentas controladas pelo host. Ela pode ser gerada ou aprimorada por um agente, mas o aprendizado não é obrigatório para o formato.

| Dimensão | Pacote Agent Skill | Biblioteca de skills aprendidas |
|---|---|---|
| Unidade primária | Diretório `SKILL.md` | Programa, política, trajetória ou registro de memória |
| Criação | Escrita, gerada ou curada | Geralmente descoberta pela experiência no ambiente |
| Seleção | Descrição de catálogo mais política de runtime | Recuperação ou política sobre o estado da tarefa |
| Execução | O modelo segue instruções e chama ferramentas do host | O ambiente executa um comportamento armazenado ou artefato de código |
| Portabilidade | Contrato do pacote pode cruzar hosts compatíveis | Frequentemente ligado a um ambiente e espaço de ação |
| Avaliação | Roteamento, artefato, segurança e compatibilidade de host | Recompensa, taxa de sucesso, transferência e crescimento da biblioteca |

Ambas as ideias empacotam competência reutilizável. Elas não devem compartilhar afirmações de implementação meramente porque compartilham um nome.

### O núcleo portável

A especificação Agent Skills exige dois campos de frontmatter:

```yaml
---
name: release-readiness
description: Inspect a release candidate when the user asks whether a version is ready to publish.
---
```

`name` é o identificador estável. Ele deve satisfazer as regras de nomenclatura da especificação e corresponder ao diretório pai. `description` é tanto documentação quanto metadado de roteamento. Ele deve dizer o que a skill faz e quando se aplica.

Os campos opcionais portáveis são:

| Campo | Propósito | Nota de portabilidade |
|---|---|---|
| `license` | Declarar os termos do pacote | Especificação do núcleo |
| `compatibility` | Declarar requisitos de ambiente | Especificação do núcleo |
| `metadata` | Carregar dados de extensão com valores em string | Especificação do núcleo |
| `allowed-tools` | Sugerir ferramentas pré-aprovadas | Experimental; suporte do host varia |

O corpo Markdown contém as instruções operacionais. Ele deve definir o fluxo de trabalho, pontos de decisão, comportamento de falha e caminhos diretos para recursos de apoio.

```markdown
# Release readiness

Use this workflow for a release candidate, not for ordinary development builds.

1. Read `references/release-policy.md`.
2. Run `python3 scripts/inspect_release.py --format json`.
3. Stop if the report contains a blocking failure.
4. Produce the checklist from `assets/release-checklist.md`.
5. Ask for approval before any publish or tag action.
```

### Extensões de runtime são uma segunda camada

Alguns hosts aceitam frontmatter extra ou configuração auxiliar. Esses campos podem ser úteis, mas não são automaticamente portáveis.

| Comportamento | Exemplo de extensão de host | Núcleo portável? |
|---|---|:---:|
| Ocultar uma skill do roteamento do modelo mantendo invocação direta do usuário | `disable-model-invocation` | Não |
| Ocultar uma skill do menu de comandos do usuário permitindo roteamento do modelo | `user-invocable` | Não |
| Mostrar ajuda de argumentos em um menu de comandos | `argument-hint` | Não |
| Executar a skill em contexto delegado | `context`, `agent` | Não |
| Fixar configurações de modelo ou raciocínio | `model`, `effort` | Não |
| Registrar automação de ciclo de vida | `hooks` | Não |
| Desabilitar invocação implícita no Codex | Política `agents/openai.yaml` | Não |

Trate cada extensão como um adaptador. Mantenha o fluxo de trabalho central válido sem ela, documente o fallback e teste o host que a consome. Um runtime pode ignorar um campo desconhecido, rejeitá-lo ou preservá-lo sem implementar o comportamento.

### Frontmatter é metadado executável

Metadados alteram o comportamento do sistema antes que o corpo da skill seja lido.

- Um `name` malformado pode fazer a descoberta falhar.
- Uma `description` vaga pode rotear as requisições erradas.
- Uma flag apenas para humanos pode remover a skill do catálogo do modelo.
- Uma permissão de ferramenta pode alterar se um host pede permissão.
- Uma configuração de contexto pode mover a execução para uma sessão de agente separada.

Revise o frontmatter como código de configuração. Valide-o, versione-o e inclua seu comportamento nas avaliações (evals).

### O ciclo de vida da skill

```figure
skill-runtime-lifecycle
```

Cada seta é um limite com seus próprios modos de falha.

1. **Descoberta** encontra pacotes possíveis nos locais configurados.
2. **Validação** rejeita pacotes malformados ou inseguros antes da publicação no catálogo.
3. **Catalogação** expõe um `name` e `description` compactos, não o pacote inteiro.
4. **Seleção** decide se a skill é relevante.
5. **Ativação** carrega o corpo para o contexto visível ao modelo.
6. **Divulgação** lê referências ou ativos apenas quando um ramo exige.
7. **Execução** usa ferramentas do host sob as regras de permissão e isolamento do host.
8. **Verificação** checa o artefato produzido independentemente da afirmação do modelo.

Colapsar esses estágios causa modelos mentais ruins. Uma skill descoberta não está ativa. Uma skill ativa não está autorizada a fazer tudo o que descreve. Uma chamada de ferramenta permitida não é prova de que o resultado está correto.

### Skills e ferramentas são ortogonais

O MCP responde: "Quais capacidades esta aplicação pode chamar e quais são seus esquemas?" Uma skill responde: "Como um agente deve abordar esta classe de tarefa?"

```figure
skill-tool-orthogonality
```

A skill pode nomear uma ferramenta, mas o host é dono do registro real de capacidades. Se a ferramenta estiver ausente, a skill deve declarar um fallback ou falhar claramente. Ela nunca deve implicar que nomear uma capacidade a cria.

### Skills e instruções de repositório são escopos diferentes

Instruções de repositório descrevem o ambiente em que você já está: comandos, convenções, arquivos gerados e limites. Uma skill fornece procedimento reutilizável para uma tarefa que pode ocorrer em muitos repositórios.

Quando ambos se aplicam, a requisição ativa do usuário e as regras do repositório restringem a skill. Uma skill genérica de refatoração não deve sobrescrever uma regra de repositório que proíbe editar arquivos gerados.

### Skills não importam umas às outras

Uma skill pode direcionar o agente a invocar outra, mas isso não é um import em nível de linguagem. A segunda skill ainda passa por descoberta de runtime, elegibilidade, ativação, permissões e tratamento de contexto.

Escreva dependências entre skills como arestas observáveis de fluxo de trabalho:

```markdown
After producing the candidate changelog, invoke the `release-risk-review` skill.
Pass the candidate path and require a blocking or non-blocking verdict.
If that skill is unavailable, stop and report the missing dependency.
```

Isso torna a dependência testável e dá ao host a chance de aplicar políticas.

## Construa na prática

`code/main.py` implementa um pequeno validador orientado a padrões e um seletor de artefatos. Ele permanece apenas com stdlib para que cada regra fique visível.

O validador expõe:

- `parse_frontmatter(text)` para separar metadados do corpo.
- `validate_skill_text(text, directory_name, allowed_runtime_extensions=())` para verificar campos obrigatórios, nomenclatura, extensões desconhecidas, presença do corpo e limites portáveis.
- `ValidationIssue` e `SkillReport` para retornar evidência estruturada em vez de um booleano opaco.
- `FrontmatterSyntaxError` para entrada que não pode ser interpretada com segurança.

O seletor expõe `TaskShape` e `select_primitives(task)`. Ele mapeia as necessidades de uma tarefa para código comum, instruções de repositório, uma skill, um hook, um subagente ou uma ferramenta MCP.

Execute o laboratório:

```bash
cd "$(git rev-parse --show-toplevel)"
cd phases/13-tools-and-protocols/22-skills-and-agent-sdks
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

Este bloco de comandos requer um clone local e deve começar de qualquer lugar dentro desse clone para que `git rev-parse --show-toplevel` possa resolver a raiz do repositório.

A demonstração imprime JSON para uma skill portável válida, uma skill estendida por host, um pacote inválido e várias decisões de formato de tarefa. Inspecione os códigos de problema. Um validador de pacote deve explicar como corrigir um artefato sem adivinhar em nome do autor.

### A ordem de validação importa

Valide fatos estruturais baratos antes de regras de conteúdo mais profundas:

```figure
skill-validation-order
```

Essa ordem evita que erros secundários obscureçam o primeiro invariante quebrado.

## Use na prática

Antes de escrever uma skill, preencha este cartão de decisão:

| Pergunta | Se sim | Primitiva provável |
|---|---|---|
| Isso precisa de julgamento reutilizável do modelo em várias etapas? | O procedimento é estável, mas decisões variam | Skill |
| Isso deve acontecer toda vez que um evento dispara? | Perder uma execução é inaceitável | Hook ou código da aplicação |
| O modelo precisa de uma capacidade externa com entradas tipadas? | A operação vive fora do contexto do modelo | Ferramenta ou servidor MCP |
| O trabalho precisa de contexto, estado ou propriedade isolados? | Um trabalhador separado retorna um resultado limitado | Subagente |
| Essa orientação é específica de um repositório? | Ela descreve comandos e restrições locais | Instruções de repositório |
| Uma interação é suficiente? | Nenhum ciclo de vida de pacote é necessário | Prompt |

Muitos fluxos de produção usam mais de uma linha. O cartão evita que um artefato finja fornecer todas as propriedades.

## Entregue

Esta lição produz o pacote `skill-contract-reviewer` sob `outputs/`. Ele contém:

- um `SKILL.md` portável que revisa um pacote de skill proposto;
- listas de verificação de referência para o contrato portável e seleção de primitivas;
- um script de validação determinístico;
- fixtures de formato de tarefa cobrindo prompts, skills, ferramentas, hooks, código comum e subagentes.

Instale o pacote completo, não apenas seu arquivo de entrada:

```bash
cd "$(git rev-parse --show-toplevel)"
python3 scripts/install_skills.py /tmp/aiefs-skills --phase 13 --type skill
```

O instalador do curso relata cada skill copiada da Fase 13 e grava `/tmp/aiefs-skills/manifest.json`. Este destino limpo verifica o formato do pacote; o loop de primeiro sucesso acima verifica descoberta e invocação em um host real.

As lições seguintes aprofundam cada estágio do ciclo de vida. A Lição 24 constrói descoberta e divulgação progressiva. A Lição 25 constrói política de invocação e roteamento. A Lição 26 separa permissões de sandboxing. A Lição 27 transforma todo o pacote em um artefato de lançamento avaliado.

## Exercícios

1. Classifique cinco fluxos de trabalho da sua própria equipe usando `TaskShape`. Defenda cada caso em que você escolher mais de uma primitiva.
2. Adicione testes de limite provando que um valor `compatibility` de 500 caracteres passa e um valor de 501 caracteres falha como erro de especificação.
3. Adicione uma extensão de runtime à allowlist. Escreva um teste provando que o mesmo arquivo ainda é distinguível de uma skill apenas portável.
4. Divida um prompt de 400 linhas em `SKILL.md`, uma referência, um contrato de script e um template de saída. Mantenha cada arquivo responsável por um tipo de informação.
5. Projete uma resposta de falha para uma skill que referencia uma ferramenta MCP indisponível. Não substitua silenciosamente por uma ferramenta com permissões mais amplas.
6. Revise uma skill existente e rotule cada frase como roteamento, procedimento, política, ponteiro de referência ou contrato de saída. Mova qualquer coisa que não pertença.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Agent skill | "Um prompt salvo" | Um diretório descobrível de instruções procedurais e recursos opcionais |
| Núcleo portável | "Campos que todo runtime compartilha" | O contrato definido pela especificação Agent Skills |
| Extensão de runtime | "Frontmatter extra" | Configuração específica de host cujo comportamento exige um adaptador compatível |
| Ativação | "A skill rodou" | O corpo da skill entrou no contexto visível ao modelo; a execução pode vir depois |
| Dependência de skill | "Importar outra skill" | Uma aresta de invocação mediada por runtime com verificações de disponibilidade e política |
| Contrato de ferramenta | "Um esquema de função" | Entradas, saídas, permissões, efeitos colaterais, erros e evidências para uma capacidade |

## Leitura complementar

- [Especificação Agent Skills](https://agentskills.io/specification) para o contrato portável de diretório e frontmatter.
- [Melhores práticas Agent Skills](https://agentskills.io/skill-creation/best-practices) para escopo, instruções e organização de recursos.
- [OpenAI: Build skills](https://learn.chatgpt.com/docs/build-skills) para o comportamento atual de descoberta e invocação no Codex.
- [Claude Code skills](https://code.claude.com/docs/en/skills) para extensões de invocação, argumentos, ferramentas e contexto delegado de um runtime.
