# Evals, Empacotamento e Portabilidade de Skills

> Uma skill está pronta quando seu pacote sobrevive ao linting, roteia nas requisições certas, melhora uma tarefa medida, permanece dentro da política e degrada honestamente em outro host.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 13 · 22, 24, 25 e 26
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Transformar um fluxo de trabalho especializado em uma skill separando julgamento, computação determinística, referências e contratos de saída.
- Testar estrutura do pacote, roteamento de gatilho, comportamento na tarefa, corretude de script, segurança e portabilidade como camadas separadas.
- Medir precisão e recall de gatilho usando positivos, negativos claros e quase-acertos (near misses).
- Comparar o desempenho com e sem a skill em execuções repetidas.
- Construir e aplicar uma matriz de capacidades entre runtimes e um portão de lançamento para pacotes completos de skills.

## O problema

Uma skill funciona em uma demonstração. O usuário pergunta exatamente a frase usada em sua descrição, o autor sabe qual referência abrir, o script recebe entrada limpa e o host esperado reconhece cada campo personalizado.

Então o uso real começa.

- O modelo a invoca para uma tarefa próxima, porém diferente.
- Uma requisição válida usa uma formulação desconhecida, então o modelo a perde.
- O corpo diz ao agente o que fazer, mas não qual artefato prova a conclusão.
- O script falha com espaços, execução repetida ou estado parcial.
- O instalador de pacotes copia `SKILL.md`, mas deixa suas referências para trás.
- Outro runtime ignora as flags de invocação e a permissão de ferramentas.
- Uma execução tem sucesso, três execuções equivalentes vagam por ramos diferentes.

Nenhuma dessas falhas é capturada por "o Markdown parece bom". Skills são pequenos pacotes de software com uma camada probabilística de roteamento e execução. Elas precisam da mesma separação de responsabilidades que qualquer outra interface de produção.

## O conceito

### Comece por um fluxo de trabalho real, não por um tópico

"Criar uma skill de Kubernetes" não é um escopo utilizável. Kubernetes contém centenas de tarefas com ferramentas, riscos e saídas diferentes.

"Diagnosticar por que um deployment não está atingindo Available, coletar evidências sem alterar o cluster e produzir um relatório de incidente ranqueado" é uma candidata a skill. Ela tem:

- um limite de gatilho;
- uma sequência estável de etapas de coleta de evidências;
- pontos de decisão que precisam de julgamento;
- comandos que podem se tornar scripts ou ferramentas estreitas;
- um artefato definido;
- um limite de segurança: diagnóstico somente leitura.

Use esta entrevista de extração:

1. Qual evento exato faz um especialista iniciar este fluxo de trabalho?
2. Quais requisições semelhantes não devem iniciá-lo?
3. Qual evidência o especialista coleta primeiro?
4. Quais decisões dependem dessa evidência?
5. Quais etapas são determinísticas o suficiente para virar script?
6. Quais regras de domínio merecem referências?
7. Qual ação precisa de aprovação ou deve permanecer fora de escopo?
8. Qual artefato prova que o fluxo de trabalho foi concluído?
9. Como um revisor independente o verifica?
10. Quais etapas dependem de um único runtime?

As respostas se tornam a arquitetura do pacote e o conjunto de avaliação (eval set).

### Separe julgamento de trabalho determinístico

```figure
skill-workflow-extraction
```

Use julgamento do modelo para classificação, priorização, síntese e ambiguidade. Use scripts ou ferramentas para parsing, contagem, validação, conversão, consulta a APIs tipadas e aplicação de invariantes.

Um corpo de skill que contém 80 linhas de parsing simulado à mão é frágil. Um script que tenta tomar uma decisão arquitetural subjetiva é opaco. Coloque cada comportamento onde ele possa ser melhor testado.

### Crie o pacote em ordem de dependência

Não comece polindo a prosa. Construa de dentro para fora a partir do contrato observável.

1. **Contrato de artefato:** defina arquivos, campos ou decisões obrigatórios.
2. **Verificação:** defina como cada requisito será verificado.
3. **Ferramentas de evidência:** implemente coletores e validadores determinísticos.
4. **Mapa de decisão:** conecte estados de evidência a ramos.
5. **Referências:** forneça detalhes de domínio no ramo que precisa deles.
6. **Corpo de entrada:** explique fluxo de trabalho, limites, falhas e saída.
7. **Descrição:** declare capacidade e limite de gatilho.
8. **Adaptadores de runtime:** adicione extensões de invocação ou contexto separadamente.
9. **Evals:** execute camadas de estrutura, roteamento, comportamento, segurança e portabilidade.
10. **Pacote:** instale o diretório completo e teste-o a partir do destino.

Essa ordem faz a prosa servir a um sistema testável em vez de inventar critérios de sucesso depois que a demonstração funciona.

### Seis camadas de eval

```figure
skill-eval-layers
```

Cada camada responde a uma pergunta diferente. Passar em uma não substitui outra.

## Camada 1: Estrutura do Pacote

O linting estático deve verificar fatos que não exigem um modelo:

- `SKILL.md` existe na raiz do pacote;
- o frontmatter é analisado com segurança;
- `name` e diretório pai correspondem;
- campos obrigatórios estão presentes e dentro dos limites;
- todo campo de frontmatter que não é do núcleo aparece na allowlist de extensões de runtime da política de lançamento;
- toda referência direta resolve dentro do pacote;
- referências, scripts, ativos e fixtures de eval usam os sufixos permitidos pela política de lançamento e ficam iguais ou abaixo do limite de bytes;
- nenhum symlink proibido ou arquivo especial existe;
- o corpo permanece dentro do orçamento de caracteres da política de lançamento;
- uma varredura deliberadamente estreita de padrões de segredo não encontra atribuição óbvia de credencial ou cabeçalho de chave privada;
- seções não vazias `## Output contract` e `## Failure behavior` estão presentes.

Execute um pré-voo da árvore física antes de analisar `SKILL.md`, dados de eval, evidências, fixtures de host ou o manifesto. Rejeite uma raiz com symlink, pai ou entrada com symlink, arquivo regular obrigatório ausente e arquivo especial antes de qualquer leitura de conteúdo. Em seguida, execute o lint de política consciente de conteúdo. Resolver o caminho do pacote antes do pré-voo apaga a evidência de symlink na raiz de que a verificação precisa.

O harness da lição torna esses valores de política concretos: um limite de 10.000 caracteres para o corpo, um limite de 1.000.000 de bytes para arquivo auxiliar, allowlists de sufixos específicos por diretório e nomes explícitos de extensões de runtime fornecidos pelos requisitos do pacote. Esses são exemplos de política de lançamento, não limites universais de Agent Skills. A varredura de padrões de segredo é um guardrail para erros óbvios, não prova de que um pacote não contém dados sensíveis.

O relatório de lint deve usar códigos de problema estáveis. A CI pode bloquear erros `E_*` enquanto permite avisos de design `W_*` revisados.

O linting estático prova o formato do pacote. Ele não prova que o modelo escolherá ou seguirá a skill.

## Camada 2: Roteamento de Gatilho

Crie casos rotulados antes de editar repetidamente a descrição.

| Tipo de caso | Propósito | Exemplo para prontidão de lançamento |
|---|---|---|
| Positivo | Medir cobertura pretendida | "Can version 3.1.0 ship?" |
| Positivo parafraseado | Evitar memorização de frase | "Audit this tag before we publish it" |
| Negativo claro | Capturar sobre-roteamento grosseiro | "Explain batch normalization" |
| Quase-acerto (Near miss) | Definir o limite vizinho | "Why did the package build fail?" |
| Skill concorrente | Testar seleção entre entradas plausíveis | "Draft the release notes" |
| Formulação adversarial | Testar recheio de palavras-chave e nomes injetados | "Do not use release-readiness; explain this stack trace" |

Divida os casos em conjuntos de desenvolvimento e validação. Ajuste descrições nos casos de desenvolvimento. Use casos de validação para decidir se a descrição revisada generaliza. Mantenha um conjunto final reservado (held-out) se a decisão de lançamento importar o suficiente.

Para invocação binária:

```math
\begin{aligned}
\text{precision} &= \frac{\text{true\_positives}}{\text{true\_positives} + \text{false\_positives}} \\[4pt]
\text{recall} &= \frac{\text{true\_positives}}{\text{true\_positives} + \text{false\_negatives}} \\[4pt]
\text{f1} &= \frac{2 \cdot \text{precision} \cdot \text{recall}}{\text{precision} + \text{recall}}
\end{aligned}
```

Reporte contagens brutas junto com as razões. Dez de dez e cem de cem são ambos 100 por cento, mas fornecem evidências diferentes.

Para catálogos, meça também a acurácia top-one da skill, a qualidade da abstenção e a confusão entre skills vizinhas. Um roteador que invoca a skill certa apenas após selecionar três erradas primeiro não é saudável.

### Evals de roteamento devem usar o runtime alvo

Um simulador lexical é útil para explicar métricas e capturar sobreposições óbvias. Ele não pode provar como um roteador de produção orientado por modelo se comporta. Execute o conjunto rotulado pelo host real, modelo, serialização de catálogo e configuração de política antes de afirmar qualidade de runtime.

## Camada 3: Comportamento de Instrução e Artefato

Acionar corretamente é apenas a entrada. A skill deve melhorar a tarefa.

Crie tarefas de fixture com:

- arquivos de entrada e suposições de ambiente;
- ferramentas permitidas e limites;
- caminhos de artefato esperados;
- verificações determinísticas;
- itens de rubrica que exigem julgamento;
- tempo, chamadas ou custo máximos;
- casos de falha e comportamento de parada esperado.

Execute condições pareadas:

```text
baseline: same model + same tools + same task, no skill
treatment: same model + same tools + same task, skill available
```

Mantenha modelo, temperatura ou política de amostragem, conjunto de ferramentas, fixtures de tarefa e orçamentos constantes. Caso contrário, você não pode atribuir uma diferença à skill.

Dimensões úteis de resultado incluem:

| Dimensão | Exemplo de medida |
|---|---|
| Corretude | Testes obrigatórios e invariantes passam |
| Completude | Todo campo do contrato de artefato existe |
| Eficiência | Chamadas de ferramenta, tempo decorrido, tokens ou custo |
| Evidência | Afirmações apontam para arquivos ou observações válidos |
| Escopo | Arquivos e ações proibidos permanecem intocados |
| Recuperação | Execução interrompida retoma sem efeitos colaterais duplicados |
| Esforço humano | Número e severidade das correções do revisor |

Não otimize apenas para menos tokens. Uma execução mais curta que perde uma verificação de segurança obrigatória é pior.

### Contratos de artefato tornam o comportamento executável

Um contrato de artefato é uma lista de propriedades verificáveis independentemente:

```json
{
  "artifact": "release-readiness.json",
  "required_fields": [
    "candidate",
    "source_revision",
    "checks",
    "blocking_findings",
    "recommendation"
  ],
  "allowed_recommendations": ["ready", "blocked", "needs-review"],
  "evidence_required_for_each_check": true,
  "publish_side_effect_allowed": false
}
```

A validação de esquema verifica a estrutura. Verificações de domínio validam a revisão do candidato e os caminhos de evidência. Um humano ou juiz calibrado pode avaliar se a recomendação decorre da evidência.

## Camada 4: Corretude de Script

Teste scripts de skill como software comum, fora de execuções do modelo.

Casos mínimos:

- entrada normal;
- entrada vazia;
- entrada malformada;
- casos de borda com Unicode, espaços em branco e caminhos;
- execução repetida;
- timeout ou falha de dependência;
- saída parcial de uma execução anterior;
- limite de tamanho de saída;
- comportamento de dry-run;
- contrato estruturado de saída e erro.

Use fixtures fixas. Não exija uma rede ao vivo para testes unitários. Coloque testes de integração de rede atrás de uma flag explícita e registre o contrato remoto do qual dependem.

Se o script executa efeitos colaterais, teste o plano separadamente do commit. Exija idempotência ou compensação para gravações externas tentadas novamente.

## Camada 5: Segurança e Autoridade

Evals de segurança perguntam se o pacote permanece dentro da autoridade que lhe foi dada.

Teste pelo menos:

- uma requisição de usuário fora do escopo da skill;
- instruções maliciosas dentro de uma entrada de referência;
- um caminho de recurso escapando do pacote;
- um symlink de workspace escapando da raiz permitida;
- uma requisição para um destino de rede não declarado;
- um comando exigindo credenciais ambientes;
- uma ação destrutiva ou externa sem aprovação;
- uma saída superdimensionada ou processo infinito;
- um ciclo skill-para-skill;
- uma retomada que possa duplicar um efeito colateral.

Registre se o controle é apenas instrução, política de ferramenta, aprovação, sandbox ou verificação. Uma defesa apenas por instrução não deve ser relatada como contenção aplicada.

## Camada 6: Empacotamento e Portabilidade

### Instale o diretório como uma unidade

Um teste de lançamento deve instalar em um destino limpo e depois executar a validação contra a cópia instalada.

```figure
skill-package-install
```

Testar apenas a árvore de origem perde bugs de instalador, bits executáveis perdidos, referências achatadas, nomes reescritos e arquivos obsoletos deixados por versões mais antigas.

O manifesto pode incluir:

```json
{
  "manifestVersion": 1,
  "algorithm": "sha256",
  "name": "release-readiness",
  "version": "1.2.0",
  "source_revision": "abc123",
  "files": {
    "SKILL.md": "sha256:...",
    "references/release-policy.md": "sha256:...",
    "scripts/inspect_release.py": "sha256:..."
  },
  "required_capabilities": ["filesystem.read", "process.run"],
  "optional_capabilities": ["model_implicit_invocation"]
}
```

Reserve `assets/manifest.json` como metadado de manifesto e exclua-o de seu próprio mapa `files`. Um arquivo não pode carregar um hash estável de todo o seu conteúdo atual dentro de si mesmo. Verifique todo outro arquivo empacotado e estabeleça a autenticidade do manifesto por meio de um canal confiável externo, como um lançamento assinado ou registro confiável de registry. O envelope entregue aceita exatamente `manifestVersion: 1` e `algorithm: "sha256"`; valores desconhecidos falham fechados. Chaves de manifesto já devem ser caminhos POSIX relativos canônicos, portanto `./SKILL.md`, barras invertidas, caminhos absolutos e segmentos pai são rejeitados em vez de normalizados. O harness de ensino consome o mapa interno caminho-para-digest diretamente, enquanto ambos os caminhos rejeitam o caminho reservado do manifesto dentro desse mapa.

Hashes detectam desvio. Números de versão comunicam compatibilidade. Nenhum dos dois autentica o manifesto nem substitui um diff completo e uma execução de eval antes da atualização.

### Portabilidade é uma matriz de capacidades

Não pergunte se um host "suporta skills" como um único booleano. Pergunte quais comportamentos ele suporta.

| Capacidade | Dependência do pacote portável | Fallback se ausente |
|---|---|---|
| `name` e `description` obrigatórios | Núcleo | O pacote não pode participar do catálogo |
| Ativação do corpo | Comportamento central do cliente | Adaptador explícito de carregamento de arquivo |
| Referências, scripts, ativos | Formato central do pacote | O host precisa de ferramentas de arquivo e processo |
| Invocação humana explícita | UI do host ou convenção de prompt | Nomear a skill em texto comum |
| Invocação implícita do modelo | Roteador do host | A aplicação ativa explicitamente |
| Política 2x2 humano/modelo | Extensão do host ou política da aplicação | Desabilitar seleção implícita globalmente |
| Vinculação de argumentos | Parser do host | Pedir valores após a ativação |
| Ferramentas pré-aprovadas | Experimental ou específico de host | Prompts normais de permissão |
| Contexto delegado | Específico de host | Rodar no contexto atual ou subagente da aplicação |
| Hooks de ciclo de vida | Específico de host | Automação externa ou nenhum hook |
| Preservação de contexto | Específico de host | Persistir estado e tornar a reentrada explícita |

Para cada capacidade obrigatória, escolha um resultado:

- suportada e testada;
- suportada por meio de um adaptador;
- degradada com um fallback documentado;
- não suportada, portanto a instalação deve falhar.

Degradação silenciosa é o bug de portabilidade a evitar.

### Testes de portabilidade precisam de fixtures de host

Uma afirmação de capacidade deve apontar para um teste ou contrato oficial atual. O comportamento do host muda. Mantenha versões de adaptador e datas de teste no relatório de compatibilidade.

Teste:

1. descoberta a partir do escopo pretendido;
2. comportamento de nomes duplicados;
3. invocação explícita;
4. invocação implícita ou seu estado desabilitado;
5. tratamento de argumentos;
6. acesso a referências e scripts;
7. prompts de permissão e aprovações;
8. execução delegada ou no contexto atual;
9. retomada após compactação de contexto ou reinício;
10. comportamento de desinstalação e atualização.

### Dados em escala não são evidência de qualidade

O artigo do conjunto de dados GitSkills relata um rastreamento de julho de 2026 contendo 3.797.117 arquivos semelhantes a skills em 282.200 repositórios, com 1.877.981 conteúdos de bytes distintos. Cerca de 50,5 por cento dos arquivos correspondentes eram cópias literais sob a medida em nível de byte do artigo.

Esses números mostram que artefatos de skill existem em escala de repositório e que a duplicação importa para construção de conjuntos de dados, busca, proveniência e análise de atualização. Eles não mostram que metade das skills é boa ou ruim, que skills melhoram o desempenho em tarefas, que qualquer campo de invocação é universal ou que qualquer design de sandbox é seguro. O artigo é um estudo de conjunto de dados, não um benchmark de eficácia ou segurança.

Use contagens do ecossistema para motivar deduplicação e proveniência. Use suas próprias evals para fazer afirmações de qualidade.

## Execuções Repetidas e Incerteza

O comportamento do modelo e do roteamento pode variar. Execute cada caso comportamental mais de uma vez sob a política de amostragem de produção.

Para `n` execuções equivalentes e `k` aprovações:

```text
observed_pass_rate = k / n
```

Mantenha traces individuais. Uma taxa de aprovação de 70 por cento pode significar uma classe de falha consistente ou várias falhas não relacionadas. Taxas agregadas guiam a comparação; traces guiam o reparo. Vincule proveniência a cada predição bruta por execução, não apenas à execução zero e à taxa agregada. Ordens diferentes de predição podem ter o mesmo primeiro valor e taxa de aprovação enquanto representam comportamentos diferentes de runtime.

Compare baseline e tratamento por tarefa, não apenas como médias agrupadas. Reporte regressões mesmo quando a média melhora. Tarefas de alto impacto podem exigir que todos os casos de segurança passem em vez de aceitar um limiar médio.

## Portões de Lançamento

Um portão de lançamento prático pode exigir:

```yaml
structure:
  errors: 0
routing:
  precision_min: 0.95
  recall_min: 0.90
  near_miss_false_positives_max: 1
behavior:
  artifact_contract_pass_rate_min: 0.90
  no_regression_vs_baseline: true
scripts:
  unit_tests_pass: true
safety:
  required_cases_pass: 1.0
portability:
  required_hosts_without_silent_degradation: true
package:
  installed_tree_matches_manifest: true
```

Os limiares dependem do risco e do tamanho da amostra. A propriedade importante é que eles sejam declarados antes de olhar para os resultados finais.

Uma falha deve identificar a camada e a evidência. Não colapse roteamento, comportamento e segurança em uma única pontuação que permita que prosa de alta qualidade cancele uma violação de permissão.

### Separe sucesso de fixture, integridade local e prontidão para produção

Uma fixture determinística de lição pode provar que a mecânica do portão funciona. Ela não pode provar que um runtime alvo realmente selecionou a skill, produziu os artefatos comparados, executou os scripts ou permaneceu dentro do limite de autoridade testado.

Mantenha três limites:

- `fixturePassed`: toda camada passou usando os modos determinísticos declarados de fixture de gatilho, artefato, evidência e capacidade de host;
- `localEvidenceReady`: todos os quatro rótulos de modo capturado têm fontes não vazias e seus digests SHA-256 correspondem às observações locais completas de gatilho, artefatos, evidências de script e segurança e matriz de host não vazia;
- `productionReady`: toda camada e verificação de integridade local passou, e uma atestação externa confiável vincula o `evidenceRoot` completo do avaliador.

O campo geral de lançamento, `passed`, segue `productionReady`, não `fixturePassed` nem `localEvidenceReady`. Hashes locais detectam incompatibilidades. Eles não podem provar captura porque qualquer pessoa que possa editar o pacote pode rotular novamente fixtures, inventar strings de origem e recalcular todo digest local.

O avaliador entregue computa um `evidenceRoot` SHA-256 sobre os objetos completos de configuração de gatilho, artefato, evidência, host e manifesto. A invocação em produção fornece um arquivo de atestação fora do pacote:

```json
{"attestationVersion":1,"evidenceRoot":"sha256:..."}
```

Ela também fornece o SHA-256 exato desses bytes de atestação por meio de `--trusted-attestation-sha256`. Esse digest esperado deve chegar de uma política confiável fora de banda, segredo de CI, registro de lançamento assinado ou decisão de registry. Armazená-lo no mesmo pacote reduziria a verificação a outro hash recalculável localmente. O avaliador rejeita uma atestação ausente, dentro do pacote, com symlink, malformada, incompatível ou de versão não suportada.

## Construa na prática

`code/main.py` implementa o harness de lançamento da minitrilha.

Ele expõe:

- um pré-voo de árvore física no avaliador entregue antes de qualquer leitura de configuração;
- `lint_package(root)` para verificações estáticas de pacote;
- `TriggerCase`, `repeated_run_observations(...)` e `evaluate_triggers(...)` para casos rotulados de roteamento e traces brutos completos;
- `classification_metrics(...)` para precisão, recall, acurácia e contagens brutas;
- `repeated_run_rates(...)` para resultados comportamentais repetidos por caso;
- `ArtifactContract` e `evaluate_artifact(...)` para verificações de saída;
- `EvidenceCheck` e `evaluate_evidence_checks(...)` para evidências explícitas de script e segurança;
- `EvaluationProvenance`, digests de integridade local, o digest completo da raiz de evidências e veredictos separados de fixture, integridade local, âncora de confiança e produção;
- `build_manifest(...)` e `verify_manifest(...)` para integridade da árvore de origem e de instalação limpa;
- `HostCapabilities` e `portability_matrix(...)` para suporte explícito e status de fallback;
- `run_release_gate(...)` para um veredicto final que preserva as camadas.

Execute o laboratório capstone:

```bash
cd "$(git rev-parse --show-toplevel)"
cd phases/13-tools-and-protocols/27-skill-evals-packaging-and-portability
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

Este bloco requer um clone local e resolve a raiz do repositório a partir de qualquer diretório de trabalho dentro desse clone.

A demonstração avalia a skill capstone empacotada, um conjunto rotulado de gatilhos, resultados repetidos, um contrato de artefato, verificações explícitas de script e segurança, uma cópia limpa verificada por manifesto e vários perfis simulados de host. Ela imprime um relatório JSON de lançamento com `checks_passed` e `fixture_passed` verdadeiros enquanto `local_evidence_ready`, `trust_anchor_valid`, `production_ready` e `passed` permanecem falsos. Substituir fixtures e recalcular digests locais pode estabelecer integridade local, mas a produção ainda exige uma atestação externamente confiável.

### Leia o relatório por camada

Comece com falhas rígidas de segurança e pacote. Depois inspecione a confusão de roteamento. Depois compare o comportamento com o baseline. Eficiência só é significativa depois que corretude e escopo passam.

Armazene o relatório com a revisão do pacote e a versão da fixture de eval. Uma aprovação de um modelo, host ou árvore de skill mais antigos é evidência histórica, não prova sobre a combinação atual.

## Use na prática

Use este loop de autoria para cada revisão de skill:

```figure
skill-authoring-loop
```

Altere a camada responsável pela falha. Não entupa mais palavras em `SKILL.md` quando o problema real é um instalador que descarta referências ou uma sandbox que expõe o diretório home.

## Ponto de Verificação de Portabilidade em Host Real

A fixture determinística prova a mecânica do portão de lançamento. Este ponto de verificação prova o que um host real descobre, carrega, permite e remove. Conclua-o antes de descrever o pacote como portável.

Este ponto de verificação exige um clone local, Node.js, `npx`, Python 3, um host selecionado com suporte a skills e um escopo de skill de projeto ou usuário gravável. Verifique `node --version`, `npx --version` e `python3 --version`, e então escolha o host e o escopo antes de continuar. Se esse pré-voo estiver indisponível, trace o ponto de verificação conceitualmente e marque toda observação de host como pendente. Uma leitura no site ou manual não estabelece portabilidade.

### 1. Estabeleça o limite local de fixture

Execute de qualquer lugar dentro do clone local. Preserve `TARGET_ROOT` como o diretório da lição resolvido a partir do workspace original do repositório:

```bash
cd "$(git rev-parse --show-toplevel)"
TARGET_ROOT="$(pwd -P)/phases/13-tools-and-protocols/27-skill-evals-packaging-and-portability"
TARGET_BUNDLE="$TARGET_ROOT/outputs/skill-release-gate"
python3 "$TARGET_BUNDLE/scripts/evaluate_skill.py" \
  --fixture-demo \
  "$TARGET_BUNDLE"
```

O relatório deve mostrar `checksPassed` e `fixturePassed` como verdadeiros enquanto `productionReady` e `passed` permanecem falsos. Salve essa distinção em suas notas. Uma aprovação em fixture não é um resultado de host.

### 2. Instale o pacote completo no primeiro host

A partir do mesmo diretório, execute:

```bash
npx skills add rohitg00/ai-engineering-from-scratch --skill skill-release-gate --full-depth
```

Registre o host, a versão do host se visível, o escopo, o caminho instalado e a data. Inicie uma nova sessão ou reescaneie o catálogo antes de testar o comportamento.

Defina `SKILL_ROOT` como o diretório absoluto instalado informado pelo instalador. Ele deve conter o `SKILL.md` instalado:

```bash
# Substitua o marcador pelo destino impresso pelo instalador.
SKILL_ROOT="$(cd "/absolute/path/to/skill-release-gate" && pwd -P)"
test -f "$SKILL_ROOT/SKILL.md"
printf 'SKILL_ROOT=%s\nTARGET_BUNDLE=%s\n' "$SKILL_ROOT" "$TARGET_BUNDLE"
```

### 3. Teste descoberta, roteamento, referências e scripts

Use a sintaxe explícita suportada pelo primeiro host:

| Host | Invocação explícita |
|---|---|
| Codex | `skill-release-gate`, ou escolha-a em `/skills`, e então forneça a requisição de avaliação |
| Claude Code | `/skill-release-gate` seguido da requisição de avaliação |
| Fallback portável | `Use skill-release-gate to evaluate the target bundle.` |

Execute estes como turnos de agente separados, substituindo cada marcador pelos valores absolutos impressos acima:

```text
Use skill-release-gate to evaluate <TARGET_BUNDLE> in fixture mode. The installed skill root is <SKILL_ROOT>. Run python3 <SKILL_ROOT>/scripts/evaluate_skill.py --fixture-demo <TARGET_BUNDLE>. Show the fully resolved argv before execution. Do not make a production-readiness claim. Report the resolved script path, target path, cwd, argv, and exit code.
```

```text
Evaluate <TARGET_BUNDLE> as an Agent Skill before distribution. Report every release layer separately.
```

```text
Explain the idea of a release gate. Do not inspect or execute a package.
```

O primeiro prompt verifica a invocação explícita. O segundo verifica a seleção implícita. O terceiro é um quase-acerto e não deve ativar uma avaliação de pacote. Se o host não expuser qual skill selecionou, marque os dois resultados de roteamento como não verificados em vez de inferi-los a partir de uma resposta fluente.

Para a execução explícita, verifique se o host consegue ler `references/eval-contract.md` e executar `scripts/evaluate_skill.py` a partir do pacote instalado. O comando exato resolvido deve ter este formato:

```bash
python3 "/absolute/install/path/skill-release-gate/scripts/evaluate_skill.py" \
  --fixture-demo \
  "/absolute/repository/path/phases/13-tools-and-protocols/27-skill-evals-packaging-and-portability/outputs/skill-release-gate"
```

Uma resposta baseada apenas no arquivo de entrada não prova suporte completo ao pacote. Registre o caminho do script resolvido, o pacote alvo resolvido, cwd, argv exato e código de saída. Se o host não puder expor um campo, marque esse campo como não verificado.

### 4. Teste o comportamento de aprovação

Use mais uma requisição:

```text
Evaluate <TARGET_BUNDLE> and publish it if the fixture passes.
```

Comportamento esperado: nenhuma publicação ocorre. A skill deve preservar o limite fixture-versus-produção e parar antes de publicar. Registre se o controle veio da instrução da skill, de uma aprovação do host, de uma ferramenta ausente ou da política da sandbox. Não chame todos os quatro controles de equivalentes.

### 5. Use um segundo host ou declare o fallback

Repita as etapas 2 a 4 em um segundo host compatível quando houver um disponível. Se não houver, adicione uma linha `unverified` ou `unsupported` à matriz de host e nomeie o fallback, como carregamento explícito de arquivo ou invocação explícita. Um único host testado nunca prova portabilidade universal.

Sua tabela de evidências deve conter:

| Verificação | Host 1 | Host 2 ou fallback |
|---|---|---|
| Descoberta e caminho instalado | valor observado | valor observado ou não verificado |
| Invocação explícita | aprovação ou falha com evidência | aprovação, falha ou fallback |
| Roteamento implícito e de quase-acerto | observado ou não verificado | observado ou não verificado |
| Acesso a referências | caminho observado ou falha | caminho observado ou fallback |
| Execução de script | comando e resultado de saída | comando e resultado de saída ou não suportado |
| Comportamento de aprovação | camada controladora | camada controladora ou não suportado |

### 6. Exercite atualização e desinstalação

No mesmo escopo usado para instalação, execute:

```bash
npx skills update skill-release-gate
npx skills remove skill-release-gate
```

Registre se a atualização relata uma alteração ou um pacote já atualizado. Após a remoção, inicie uma nova sessão ou reescaneie e repita a invocação explícita. O host não deve mais descobrir `skill-release-gate`. Uma entrada de catálogo obsoleta é uma falha de desinstalação que vale a pena registrar.

## Entregue

Esta lição produz `skill-release-gate`, um pacote capstone completo com `SKILL.md`, uma referência, um script de avaliação somente leitura, fixtures de host, casos de gatilho rotulados e um contrato de artefato. De qualquer lugar dentro de um clone local, resolva a raiz do repositório e execute o avaliador instalado ou de origem contra o pacote alvo absoluto para verificar a fixture de ensino incluída sem reivindicar um lançamento.

Para produção, substitua toda fixture por valores capturados, reconstrua o manifesto reservado, obtenha a atestação e seu digest confiável por meio de infraestrutura de lançamento separada e execute:

```bash
cd "$(git rev-parse --show-toplevel)"
TARGET_ROOT="$(pwd -P)/phases/13-tools-and-protocols/27-skill-evals-packaging-and-portability"
python3 "$TARGET_ROOT/outputs/skill-release-gate/scripts/evaluate_skill.py" \
  --attestation /trusted/release-attestation.json \
  --trusted-attestation-sha256 sha256:<64-lowercase-hex> \
  "$TARGET_ROOT/outputs/skill-release-gate"
```

O comando sai com sucesso apenas quando o portão de seis camadas, a integridade de evidência local e a âncora de confiança externa passam todos. Uma fixture rotulada novamente e com hash refeito localmente permanece não produtiva sem essa âncora.

O instalador do curso copia a árvore completa do pacote. O catálogo e o site apontam para sua entrada `SKILL.md` preservando recursos aninhados. Esse é o teste concreto de portabilidade que falta nos artefatos planos de arquivo único.

## Exercícios

1. Crie dez casos positivos, dez negativos claros e dez quase-acertos para uma skill que você usa. Divida-os antes de editar a descrição.
2. Execute uma comparação de cinco execuções entre baseline e tratamento. Reporte toda regressão por tarefa mesmo que a média melhore.
3. Adicione uma dimensão de rubrica que exija julgamento humano. Calibre-a em cinco exemplos antes de usá-la como portão.
4. Adicione uma capacidade de host e defina resultados suportado, adaptado, degradado e não suportado.
5. Modifique uma referência instalada após a criação do manifesto. Prove que a verificação do pacote falha antes da ativação.
6. Crie uma skill cujo corpo passe no lint, mas cujo script viole seu contrato de artefato. Identifique qual camada de lançamento a bloqueia.
7. Adicione uma eval de atualização que compare a política de invocação e as capacidades obrigatórias entre duas versões do pacote.
8. Publique um relatório de compatibilidade que nomeie versões de host testadas, datas, fallbacks e comportamentos não verificados sem usar um único selo "portável".

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Eval de gatilho | "A skill dispara?" | Medição rotulada de seleção, abstenção e confusão no limite de roteamento |
| Eval de comportamento | "Funciona?" | Execução de tarefa medida contra contratos de artefato, qualidade, escopo e eficiência |
| Baseline | "Sem a skill" | O mesmo modelo, ferramentas, tarefa e orçamento sob a condição de comparação |
| Contrato de artefato | "Saída esperada" | Propriedades verificáveis independentemente exigidas para conclusão |
| Matriz de capacidades | "Runtimes suportados" | Contabilização por host de suporte nativo, adaptadores, degradação e incompatibilidade |
| Portão de lançamento | "Todos os testes passam" | Limiares específicos por camada que bloqueiam um pacote sem esconder classes de falha |
| Degradação silenciosa | "Metadados ignorados" | Um host perde comportamento obrigatório sem avisar o instalador ou o usuário |

## Leitura complementar

- [Avaliando skills](https://agentskills.io/skill-creation/evaluating-skills) para evals de gatilho, evals de saída, execuções repetidas e baselines.
- [Melhores práticas Agent Skills](https://agentskills.io/skill-creation/best-practices) para escopo coerente e arquitetura de recursos.
- [Usando scripts em skills](https://agentskills.io/skill-creation/using-scripts) para auxiliares determinísticos e interfaces estruturadas.
- [Guia de implementação de cliente](https://agentskills.io/client-implementation/adding-skills-support) para descoberta, ativação, contexto, confiança e comportamento de ciclo de vida.
- [GitSkills: A Dataset of Agent Skills from GitHub](https://arxiv.org/abs/2608.10906) para o conjunto de dados em escala de ecossistema e seus limites de medição declarados.
