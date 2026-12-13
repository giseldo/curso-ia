# Invocação e Roteamento de Skills

> Invocação é uma decisão de autoridade seguida de uma decisão de relevância. Uma boa descrição ajuda o modelo a escolher; uma boa política decide se essa escolha é permitida.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 13 · 24 (Descoberta de Skills e Divulgação Progressiva)
**Tempo:** ~105 minutos

## Objetivos de aprendizagem

- Distinguir invocação explícita do usuário, invocação implícita do modelo, invocação da aplicação e invocação skill-para-skill.
- Modelar visibilidade humana e elegibilidade do modelo como dimensões independentes de política.
- Escrever descrições de roteamento com gatilhos positivos e limites de quase-acerto (near-miss).
- Separar elegibilidade, seleção, ativação, vinculação de argumentos e execução em traces e testes.
- Adaptar campos de invocação específicos de runtime sem apresentá-los como frontmatter portável.

## O problema

Você instala uma skill `database-migration`. O usuário pode executá-la pelo nome, mas o modelo também vê sua descrição e a seleciona quando alguém faz uma pergunta geral sobre banco de dados. A skill então propõe uma alteração de esquema para uma tarefa que precisava apenas de uma explicação.

Você adiciona `user-invocable: false`, esperando impedir que pessoas a executem manualmente. Em outro runtime, esse campo é ignorado. Você adiciona `disable-model-invocation: true`, esperando que a skill desapareça completamente. No runtime que o entende, o usuário ainda pode invocá-la explicitamente.

Não há nada de errado com os nomes dos campos. O modelo mental é que está errado. "Usuário pode ver", "modelo pode selecionar", "aplicação pode pré-carregar" e "ferramentas dentro dela podem executar" são fatos separados. Um único booleano chamado `invocable` não consegue expressá-los.

O roteamento tem um segundo modo de falha. Se as descrições forem vagas, várias skills se tornam plausíveis. Se as descrições forem recheadas de palavras-chave, tarefas não relacionadas as acionam. O catálogo é uma interface probabilística: compacto o suficiente para caber, específico o suficiente para rotear.

## O conceito

### Cinco canais podem iniciar o ciclo de vida

| Ator | Formato de invocação | Uso típico | Risco principal |
|---|---|---|---|
| Usuário humano | Nomeia uma skill na UI ou prompt | Seleção deliberada de fluxo de trabalho | Usuário espera disponibilidade ou autoridade que o host não concede |
| Modelo ou agente autônomo | Seleciona uma entrada do catálogo pelo contexto da tarefa | Procedimento especializado automático | Roteamento falso-positivo |
| Aplicação | Ativa ou pré-carrega uma skill via código do runtime | Fluxo de trabalho fixo do produto | Acoplamento oculto a um host |
| Outra skill ou subagente | Solicita uma skill exata como dependência de fluxo | Composição | Ciclos, dependência ausente ou vazamento de contexto |
| Harness de avaliação | Ativa uma skill exata sob um cenário fixo | Medição repetível | Testa a skill enquanto contorna acidentalmente a política de produção em estudo |

A especificação portável Agent Skills define o pacote. Ela não padroniza uma UI universal de comando com barra, flag de roteamento implícito, API de aplicação ou ciclo de vida de subagente.

### Os cinco estágios de invocação

```figure
skill-invocation-stages
```

Use estas palavras com precisão:

- **Elegível** significa que a política permite que este ator solicite a skill.
- **Selecionada** significa que o usuário a nomeou ou um roteador a julgou relevante.
- **Ativada** significa que suas instruções entraram no contexto de trabalho.
- **Em execução** significa que o agente iniciou trabalho de modelo ou ferramenta sob essas instruções.
- **Concluída** significa que a saída atendeu a uma verificação independente de sucesso.

Um trace que registra apenas `skill_used=true` esconde o limite onde uma falha aconteceu.

### Invocação humana e do modelo formam uma matriz 2x2

| Humano pode invocar | Modelo pode invocar | Modo | Exemplos adequados |
|:---:|:---:|---|---|
| Sim | Sim | Compartilhado | Explicação de código, planejamento de testes, revisão de documentação |
| Sim | Não | Apenas humano | Preparação de publicação, exportação de faturamento, plano de limpeza destrutivo |
| Não | Sim | Apenas modelo | Guia de estilo interno, referência de domínio, procedimento automático de suporte |
| Não | Não | Desabilitado ou apenas aplicação | Rollout em estágios, pacote obsoleto, pré-carregamento programático |

A matriz é um modelo de política, não YAML padrão.

Um host atual usa `disable-model-invocation: true` para a linha apenas humano e `user-invocable: false` para a linha apenas modelo. O padrão é ambos. Outro host usa `agents/openai.yaml` com `allow_implicit_invocation: false` para manter a invocação explícita enquanto desabilita a seleção implícita. Esses são adaptadores de runtime. Hosts desconhecidos podem ignorá-los.

O detalhe confuso importa: `user-invocable: false` não significa "o modelo não pode usar isso". Ele remove a invocação direta do usuário no host que o define. `disable-model-invocation: true` não significa "a skill está desabilitada". Ele remove a seleção iniciada pelo modelo mantendo o acesso explícito do usuário.

### Invocação explícita é identidade primeiro

Uma invocação explícita fornece a identidade diretamente:

```text
/release-readiness v2.4.0
```

ou:

```text
release-readiness check v2.4.0 without publishing
```

Interfaces atuais do Codex documentam `/skills` para seleção e nomes simples de skill em requisições para invocação explícita. O Claude Code documenta `/skill-name` e expansão de argumentos específica do host. A sintaxe exata, visibilidade em menu, regras de aspas e expansão de variáveis pertencem ao host.

Uma requisição explícita ainda passa pela política. Nomear uma skill não deve contornar permissões ausentes, restrições de workspace, portões de aprovação ou isolamento de runtime.

### Invocação implícita é descrição primeiro

Para roteamento implícito, o modelo inicialmente vê os metadados do catálogo em vez do corpo completo. A descrição é, portanto, a interface de roteamento da skill.

Fraca:

```yaml
description: Helps with releases.
```

Ampla demais:

```yaml
description: Use for release, version, package, build, deploy, publish, tag, changelog, GitHub, CI, or software tasks.
```

Delimitada:

```yaml
description: Inspect an already prepared release candidate and produce a readiness report. Use when the user asks whether a version, tag, package, or image is ready to publish; do not use for ordinary build failures or feature development.
```

A versão delimitada contém:

1. **Capacidade:** inspecionar um candidato preparado.
2. **Saída:** relatório de prontidão.
3. **Limite positivo:** pergunta se um artefato de lançamento está pronto.
4. **Limite negativo:** builds comuns e desenvolvimento estão fora de escopo.

Limites negativos são úteis quando duas skills próximas compartilham vocabulário. Eles não substituem avaliações (evals) de quase-acerto.

### Roteamento é classificação com opção de abstenção

Para uma skill `s` e requisição `x`, imagine uma pontuação do roteador:

```text
score(s, x) = capability_match + trigger_match + context_match - exclusion_match - ambiguity_penalty
```

A pontuação exata pode ser uma decisão de LLM em vez de aritmética. O princípio de engenharia ainda vale: a seleção deve vencer um limiar e uma skill concorrente. Quando a evidência for fraca, abstenha-se.

```figure
skill-routing-abstention
```

Para skills de alto impacto, o roteamento implícito pode ser inadequado mesmo com uma descrição forte. Use política apenas humano quando o custo de um falso positivo exceder a conveniência da seleção automática.

### Elegibilidade deve preceder o ranqueamento

Não pontue todas as skills descobertas, escolha a correspondência mais forte e verifique a política dessa única skill depois. Uma correspondência de topo bloqueada impediria incorretamente que um candidato elegível com pontuação menor fosse considerado.

Use esta ordem para roteamento implícito:

1. Filtre as skills descobertas pelo ator solicitante e pelo adaptador de host ativo.
2. Pontue apenas os candidatos elegíveis.
3. Selecione a correspondência elegível mais forte se ela passar pelas regras de limiar e ambiguidade.
4. Abstenha-se quando nenhum candidato for elegível ou nenhuma pontuação elegível for forte o suficiente.

Suponha que `incident-triage` pontue `0.80`, mas sua extensão de host desabilite invocação pelo modelo. `incident-review` pontua `0.55` e permite invocação pelo modelo. O roteador deve avaliar `incident-review` como o melhor candidato elegível. Ele não deve escolher `incident-triage`, negá-lo e parar.

Essa ordenação também impede que mudanças de política alterem o significado de uma pontuação de relevância. A elegibilidade define o conjunto de seleção. A relevância ranqueia esse conjunto.

### Evals de roteamento precisam de quase-acertos

Casos positivos provam recall:

```json
{"prompt":"Is version 2.4.0 ready to publish?","expected":"release-readiness"}
```

Negativos claros provam precisão básica:

```json
{"prompt":"Explain rotary position embeddings.","expected":null}
```

Quase-acertos (near misses) expõem a qualidade do limite:

```json
{"prompt":"Why did today's package build fail?","expected":"build-diagnostics"}
```

O quase-acerto compartilha `package` e `build` com a skill de lançamento, mas pertence a outro lugar. Um conjunto de roteamento feito apenas de positivos óbvios e negativos sem relação superestimará a qualidade.

### Argumentos têm três representações

Um argumento de invocação cruza vários limites:

```figure
skill-argument-boundaries
```

Em cada limite, preserve a intenção sem tratar texto como código.

- O parser do host decide a sintaxe do comando e aspas.
- A skill recebe texto vinculado ou variáveis de acordo com as regras do host.
- As instruções validam valores obrigatórios e padrões.
- Uma chamada de ferramenta converte valores para um esquema tipado e os revalida.

Não interpole argumentos brutos em comandos de shell. Prefira um script invocado com um vetor de argumentos ou uma ferramenta MCP tipada.

### Invocação da aplicação é orquestração explícita

Um produto pode ativar uma skill porque seu fluxo de trabalho já conhece o tipo da tarefa. Por exemplo, um serviço de revisão de pull request pode pré-carregar `pull-request-risk-review` depois que o usuário pressiona Review.

Isso remove a incerteza de roteamento, mas cria uma dependência da API do runtime. Mantenha esse adaptador fora do corpo portável:

```figure
skill-host-adapter
```

A skill deve permanecer inteligível quando aberta por um cliente diferente em conformidade.

### Invocação skill-para-skill é uma aresta semelhante a ferramenta

Suponha que `release-readiness` peça `security-change-review` quando arquivos de dependência mudaram.

O chamador deve fornecer:

- a identidade da skill alvo;
- uma tarefa limitada e caminhos de artefatos;
- o contrato de resposta esperado;
- o motivo da invocação;
- um fallback se indisponível;
- uma profundidade máxima ou regra de ciclo.

```json
{
  "target_skill": "security-change-review",
  "task": "Review dependency changes in the candidate diff",
  "inputs": ["artifacts/release.diff"],
  "expected": "risk-report.json",
  "max_depth": 2
}
```

A segunda skill não é colada cegamente na primeira. O host decide como ativá-la e se ela compartilha contexto, roda em um fork ou retorna por meio de um resultado de ferramenta.

### Ciclo de vida do contexto é específico do host

Após a ativação, o corpo da skill pode permanecer na conversa, ser resumido durante a compactação ou rodar em um contexto delegado. Permissões de ferramenta podem durar um turno enquanto instruções persistem por mais tempo. Um subagente pode receber a skill sem todo o histórico do pai.

Não escreva uma skill que dependa de uma suposição invisível de tempo de vida. Coloque saídas duráveis em arquivos ou estado tipado, torne a reentrada segura e declare o que deve ser recarregado após interrupção.

```markdown
On resume, read `artifacts/release-readiness.json` if it exists.
Revalidate the candidate commit before continuing.
Do not repeat an external write whose idempotency key is already recorded.
```

## Construa na prática

`code/main.py` implementa política e roteamento como adaptadores separados.

O modelo inclui:

- `Actor` para chamadores humano, modelo, agente autônomo, aplicação, skill e harness;
- `SkillMetadata` para identidade de roteamento;
- `InvocationPolicy` para a matriz humano/modelo;
- `InvocationRequest` e `InvocationDecision` para entradas e resultados rastreáveis;
- `CorePolicyAdapter` para comportamento portável sem extensões de host;
- `ExtensionPolicyAdapter` para campos de runtime reconhecidos;
- `build_invocation_matrix(policy)` para a visão 2x2;
- `route_request(skills, request, adapter)` para filtragem de elegibilidade antes do ranqueamento de relevância, seleção e negação.

Execute-o:

```bash
cd phases/13-tools-and-protocols/25-skill-invocation-and-routing
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A demonstração imprime uma matriz e decisões para canais explícito humano, implícito modelo, agente autônomo, aplicação, composição de skills e harness. Seus resultados do adaptador de extensão mostram uma correspondência lexical de topo bloqueada sendo removida antes que uma alternativa elegível seja ranqueada. Ele também inclui allowlists de nome exato. Nenhuma API de modelo é necessária. O roteador determinístico existe para tornar os limites de política inspecionáveis, não para afirmar que correspondência lexical reproduz roteamento de modelo em produção.

### Por que adaptadores de núcleo e de extensão são separados

Se um único parser atribuir significado a cada campo de frontmatter observado, ele promove silenciosamente convenções de runtime a um padrão falso. Adaptadores separados forçam o chamador a nomear quais semânticas de host estão ativas.

O `CorePolicyAdapter` usa apenas política fornecida pela aplicação. O `ExtensionPolicyAdapter` reconhece um conjunto explícito de campos de host e registra qual campo alterou a decisão.

## Use na prática

Escreva um contrato de invocação antes de publicar uma skill:

```yaml
actors:
  human: allow
  model: deny
  application: allow
  skill: deny
explicit_name: release-readiness
arguments:
  candidate: required
  publish: fixed_false
ambiguity: ask_user
missing_dependency: stop
context:
  durable_state: artifacts/release-readiness.json
  max_composition_depth: 2
```

Este contrato é documentação de design para adaptadores e testes. Ele não é frontmatter portável de `SKILL.md` a menos que um padrão o adote explicitamente.

## Entregue

Esta lição produz o pacote `skill-invocation-router`. Ele inclui uma referência de modelo de invocação, um exemplo de política de host e uma CLI não executável que avalia uma requisição humana, de modelo, agente autônomo, aplicação, composição de skill ou harness e retorna uma decisão JSON com canal, adaptador, pontuação e motivo.

A CLI de uma única requisição é uma sonda de política, não uma avaliação completa de gatilhos. Use o design rotulado de positivos e quase-acertos na Lição 27 para calcular contagens de confusão, precisão, recall e estabilidade em execuções repetidas.

## Exercícios

1. Crie todas as quatro linhas da matriz humano/modelo e escreva um caso de uso legítimo para cada uma.
2. Adicione ativação apenas por aplicação ao `CorePolicyAdapter`. Prove que chamadores humanos e de modelo permanecem negados.
3. Escreva dez quase-acertos para uma skill de implantação. Cada prompt deve compartilhar vocabulário com a skill enquanto pertence a um fluxo de trabalho diferente.
4. Adicione uma margem de ambiguidade entre as duas melhores pontuações de roteamento. Retorne `ask` quando a margem for pequena demais.
5. Adicione uma profundidade máxima de composição às requisições skill-para-skill e detecte um ciclo de duas skills.
6. Execute o mesmo conjunto rotulado pelos adaptadores de núcleo e de extensão. Explique cada decisão alterada.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Invocação explícita | "Comando com barra" | Um ator fornece a identidade da skill diretamente, sujeita à política |
| Invocação implícita | "O modelo escolhe" | Um roteador seleciona a partir de metadados elegíveis do catálogo com base no contexto da tarefa |
| User-invocable | "Humanos podem usar" | Uma propriedade de menu ou invocação direta específica do host, não um campo do núcleo |
| Model-invocable | "O agente pode usar" | Elegibilidade para seleção implícita do modelo sob política do host |
| Adaptador de invocação | "Parser de frontmatter" | Código que mapeia campos e APIs de um host para um modelo de política declarado |
| Quase-acerto (Near miss) | "Negativo difícil" | Uma requisição que não deve acionar, mas se parece com as entradas pretendidas de uma skill |
| Abstenção | "Nenhuma skill selecionada" | Um resultado deliberado de roteamento quando a evidência está ausente ou ambígua |

## Leitura complementar

- [Otimizando descrições de skills](https://agentskills.io/skill-creation/optimizing-descriptions) para gatilhos positivos, especificidade e avaliação.
- [Avaliando skills](https://agentskills.io/skill-creation/evaluating-skills) para design de evals de gatilho e saída.
- [OpenAI: Build skills](https://learn.chatgpt.com/docs/build-skills) para controles atuais de invocação explícita e implícita no Codex.
- [Claude Code skills](https://code.claude.com/docs/en/skills) para `user-invocable`, `disable-model-invocation`, argumentos e contexto delegado de um host.
