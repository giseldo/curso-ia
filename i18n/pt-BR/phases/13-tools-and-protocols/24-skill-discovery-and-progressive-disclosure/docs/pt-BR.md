# Descoberta de Skills e Divulgação Progressiva

> Uma skill se torna útil antes que seu corpo seja carregado. Seu nome e descrição conquistam um lugar no catálogo; seus arquivos mais profundos conquistam contexto apenas quando a tarefa os alcança.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 13 · 22 (Agent Skills: Contrato Portável e Limite de Runtime)
**Tempo:** ~105 minutos

## Objetivos de aprendizagem

- Construir um pipeline de descoberta no sistema de arquivos que separe escopo, validação, política de colisão e publicação no catálogo.
- Explicar os três níveis de divulgação: metadados de catálogo, instruções ativas e recursos específicos da tarefa.
- Projetar referências para que um agente alcance detalhes necessários diretamente sem carregar o pacote inteiro.
- Orçar o espaço do catálogo independentemente do contexto da skill ativa.
- Rejeitar path traversal e escape por symlink quando uma skill lê seus próprios recursos.

## O problema

Seu agente tem 200 skills instaladas. Carregar todo `SKILL.md`, arquivo de referência, script e template no início da sessão enterraria a tarefa atual em procedimentos não relacionados. Não carregar nada forçaria o usuário a lembrar caminhos exatos no sistema de arquivos.

O compromisso usual é um catálogo: mostrar ao modelo uma identidade compacta e descrição de roteamento para cada skill elegível, e então carregar o corpo completo apenas após a seleção. Isso cria dois novos problemas de engenharia.

Primeiro, descoberta não é apenas busca recursiva de arquivos. Skills podem existir em escopos de projeto, usuário, administrador, plugin ou integrado. Dois pacotes podem compartilhar um nome. Um symlink pode apontar para fora da raiz confiável. Um pacote malformado pode consumir espaço do catálogo ou se tornar impossível de invocar.

Segundo, a divulgação progressiva pode se tornar confusão progressiva. Se `SKILL.md` diz "leia o guia relevante" e o pacote contém doze guias, o modelo precisa adivinhar. Se cada guia aponta para mais três arquivos, o carregamento se torna uma caminhada em grafo sem limite.

Um bom runtime torna a descoberta determinística e a divulgação intencional.

## O conceito

### Descoberta é um pipeline de compilador

Trate o sistema de arquivos como entrada de origem. Não publique caminhos brutos diretamente para o modelo.

```figure
skill-discovery-pipeline
```

Cada estágio deve produzir dados estruturados e falhas estruturadas. Um log de descoberta deve responder:

- Quais raízes foram pesquisadas?
- Quais candidatos foram encontrados?
- Quais candidatos foram rejeitados, e por quê?
- Qual pacote venceu uma colisão?
- Quais entradas do catálogo foram encurtadas ou omitidas por causa do orçamento?

Sem essa evidência, "o modelo não usou minha skill" é quase impossível de diagnosticar.

### Escopo é política de runtime

A especificação portável define um pacote de skill, não um caminho universal de instalação ou ordem de precedência. O host decide onde pesquisa.

Um runtime genérico pode usar estes escopos:

| Escopo | Exemplo de raiz | Propriedade pretendida |
|---|---|---|
| Workspace | `<repo>/.agents/skills/` | Mantenedores do projeto |
| Usuário | `<user-data>/skills/` | Um desenvolvedor |
| Administrador | `<system>/skills/` | Política da máquina ou organização |
| Plugin | Um pacote de plugin assinado | Publicador e instalador do plugin |
| Integrado (Built-in) | Pacote do runtime | Fornecedor do runtime |

Em agosto de 2026, o Codex documenta descoberta de projeto a partir de `$CWD/.agents/skills` por diretórios ancestrais até a raiz do repositório, além de locais de usuário, administrador e integrados. Ele suporta diretórios de skill com symlink. Nomes duplicados podem aparecer ambos em vez de serem mesclados. Esses são comportamentos do Codex, não requisitos de `SKILL.md`; verifique a [documentação atual de skills do Codex](https://learn.chatgpt.com/docs/build-skills) ao escrever um adaptador.

Nunca invente precedência a partir de nomes de diretório. Declare-a como política e teste-a. O laboratório da lição usa uma classificação inteira explícita para cada `Scope` para que o mesmo conjunto de candidatos sempre se resolva da mesma maneira.

### Colisões precisam de identidade além de `name`

Dois pacotes chamados `release-readiness` podem ser legítimos. Um pode ser uma sobrescrita de workspace e outro um padrão de usuário. Uma entrada de catálogo, portanto, precisa de pelo menos:

```json
{
  "name": "release-readiness",
  "description": "Inspect a release candidate for this repository.",
  "scope": "workspace",
  "source": "/repo/.agents/skills/release-readiness",
  "selected": true
}
```

Políticas comuns de colisão incluem:

| Política | Benefício | Risco |
|---|---|---|
| Manter todos os candidatos | Nada é ocultado | O modelo vê nomes ambíguos |
| Escopo de maior precedência vence | Invocação simples | Um pacote local pode ofuscar um confiável |
| Rejeitar duplicatas | Sem ofuscamento silencioso | Sobrescritas legítimas param de funcionar |
| Qualificar nomes pela origem | Identidade explícita | Nomes voltados ao usuário ficam mais longos |

Escolha uma política para o host. Preserve os candidatos rejeitados ou ofuscados nos diagnósticos mesmo quando estiverem ausentes do catálogo do modelo.

### Três níveis de divulgação

A especificação Agent Skills descreve carregamento em estágios. O ponto-chave é que cada nível tem um propósito diferente.

```figure
skill-disclosure-levels
```

#### Nível 1: metadados de catálogo

O modelo precisa de informação suficiente para distinguir a skill das vizinhas. A especificação estima cerca de 100 tokens por entrada de catálogo, mas a serialização e tokenização reais pertencem ao host.

Uma descrição útil tem duas cláusulas:

```yaml
description: Validate a release candidate and produce a readiness report. Use when the user asks whether a version, tag, or package is ready to publish.
```

A primeira cláusula declara a capacidade. A segunda declara o limite de gatilho. A Lição 25 avalia esse limite com prompts positivos e quase-acertos (near-miss).

#### Nível 2: instruções ativas

Após a ativação, o corpo deve funcionar como um mapa e um procedimento. A especificação recomenda manter `SKILL.md` abaixo de 500 linhas. Esse é um sinal de design, não um alvo a preencher.

O corpo deve conter:

- o limite da tarefa;
- o fluxo de trabalho padrão;
- condições de ramificação;
- referências diretas para arquivos mais profundos;
- contratos de ferramentas e scripts;
- comportamento de falha e parada;
- a saída esperada e sua verificação.

Não mova o fluxo de trabalho central para uma referência apenas para deixar o arquivo de entrada curto. A ativação deve dar ao modelo contexto suficiente para começar corretamente.

#### Nível 3: recursos de apoio

Referências fornecem prosa ou dados. Scripts fornecem computação determinística. Ativos são copiados, preenchidos ou transformados em entregáveis em vez de tratados como instruções.

| Diretório | O modelo lê? | O modelo executa? | Conteúdo típico |
|---|:---:|:---:|---|
| `references/` | Sim, quando necessário | Não | esquemas, políticas, guias de domínio |
| `scripts/` | Pode inspecionar | Por meio de uma ferramenta permitida | validadores, conversores, coletores |
| `assets/` | Apenas se útil | Não | templates, fixtures, imagens, arquivos iniciais |

Esses nomes são convenções, não capacidades mágicas. O host ainda precisa de acesso a arquivos e uma ferramenta de execução.

### Referências específicas por ramo superam despejos de tópicos

Escreva o arquivo de entrada como um mapa de decisão:

```markdown
## Choose the path

- For a Python package, read `references/python-release.md`.
- For a container image, read `references/container-release.md`.
- For a documentation-only release, read `references/docs-release.md`.
- If the release combines artifact types, read only the guides for those artifacts.
```

Isso dá a cada referência uma condição de carregamento observável. "Leia `references/` para saber mais" não dá.

Mantenha o grafo de referências raso. A orientação oficial recomenda links diretos a partir de `SKILL.md` e evitar cadeias profundas. Um salto torna a alcançabilidade testável e reduz a chance de que uma restrição necessária nunca entre no contexto.

```figure
skill-reference-map
```

### Orçamento de catálogo e contexto ativo são orçamentos diferentes

Seja `c_i` o custo serializado de catálogo da skill `i`, `B_c` o orçamento do catálogo, `b_j` o custo do corpo ativo e `r_k` os recursos efetivamente carregados.

```text
catalog_cost = sum(c_i for every published skill)
active_cost = sum(b_j for every activated skill) + sum(r_k for every disclosed resource)
```

Reduzir um orçamento não reduz automaticamente o outro. Descrições curtas podem economizar espaço de catálogo enquanto um corpo ativado de 900 linhas ainda sobrecarrega a tarefa. Dividir o corpo em referências só reduz o custo ativo quando o runtime e as instruções realmente evitam carregar ramos irrelevantes.

O Codex atualmente orça a lista inicial de skills em 2 por cento da janela de contexto quando o tamanho da janela de contexto é conhecido. O valor de 8.000 caracteres é um fallback apenas quando esse tamanho é desconhecido; não é um segundo teto combinado com a regra dos 2 por cento. Quando o catálogo excede o orçamento aplicável, as descrições podem ser encurtadas ou omitidas. Trate esses números como política atual do Codex, não uma propriedade do padrão Agent Skills.

### Caminhos de recursos são um limite de confiança

Uma skill deve ler apenas arquivos dentro de seu pacote. Verificações literais de prefixo de string não são suficientes:

```text
references/../../../../.ssh/config
references/external-link -> /private/company-secrets
```

Resolva a raiz do pacote e o candidato com semântica de sistema de arquivos, rejeite entradas absolutas e verifique se o candidato resolvido permanece sob a raiz resolvida. Decida se symlinks são permitidos antes da descoberta. Se permitidos, verifique o alvo resolvido todas as vezes.

```figure
skill-resource-containment
```

A contenção de caminho não estabelece confiança de conteúdo. Uma referência válida dentro do pacote ainda pode conter instruções maliciosas. A Lição 26 trata dessa ameaça.

### O carregamento deve ser observável

Registre eventos de divulgação sem registrar segredos:

```json
{
  "event": "skill.resource.loaded",
  "skill": "release-readiness",
  "resource": "references/python-release.md",
  "reason": "candidate contains pyproject.toml",
  "bytes": 2840
}
```

O motivo transforma uma escolha de contexto em evidência revisável. Ele também ajuda a identificar instruções que fazem o agente carregar todo arquivo "por via das dúvidas".

## Construa na prática

`code/main.py` constrói um motor determinístico de descoberta e divulgação.

A superfície de descoberta inclui:

- `Scope` para metadados de origem e precedência;
- `SkillCandidate` para um candidato não validado no sistema de arquivos;
- `discover_scope(scope)` para enumerar diretórios imediatos de skills;
- `resolve_collisions(candidates, precedence)` para aplicar uma política declarada;
- `CatalogEntry` e `build_catalog(...)` para publicar metadados limitados;
- `CatalogBudget` para contabilizar entradas serializadas sem fingir que caracteres são tokens universais.

A superfície de divulgação inclui:

- `load_skill_body(entry, ...)` para ativação de Nível 2;
- `validate_reference(skill_dir, reference)` para contenção de caminho;
- `load_reference(...)` para leituras limitadas de Nível 3.

Execute o laboratório:

```bash
cd "$(git rev-parse --show-toplevel)"
cd phases/13-tools-and-protocols/24-skill-discovery-and-progressive-disclosure
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

Este bloco requer um clone local e resolve a raiz do repositório a partir de qualquer diretório de trabalho dentro desse clone.

A demonstração cria escopos temporários de projeto e usuário, insere uma colisão, constrói um catálogo sob um orçamento deliberadamente pequeno, ativa uma skill e tenta tanto uma leitura válida de referência quanto um escape por traversal. Nenhum arquivo permanente é instalado.

### Por que a descoberta é rasa

`discover_scope` verifica diretórios filhos imediatos procurando `SKILL.md`. Ele não trata recursivamente todo `SKILL.md` aninhado como um pacote separado. Isso preserva o limite do pacote e evita publicar acidentalmente exemplos ou fixtures dentro de uma skill instalada.

### Por que o laboratório não analisa YAML arbitrário

O laboratório suporta o frontmatter escalar necessário para seu catálogo. Um runtime de produção deve usar um parser YAML seguro com um esquema explícito, limites de tamanho e construção de objetos personalizados desabilitada. "Apenas stdlib" é uma restrição de ensino, não permissão para inventar silenciosamente um dialeto YAML parcial.

## Use na prática

Aplique esta lista de verificação a qualquer adaptador de descoberta:

1. Liste cada raiz configurada e quem pode gravar nela.
2. Declare se pacotes com symlink são permitidos.
3. Valide o nome do pacote, o nome do diretório, os metadados obrigatórios e o tamanho do corpo de entrada.
4. Preserve origem e escopo na identidade interna.
5. Declare e teste o comportamento de nomes duplicados.
6. Meça o catálogo exato serializado enviado ao modelo.
7. Registre por que um corpo ou recurso foi carregado.
8. Mantenha leituras de recursos dentro da raiz resolvida do pacote.
9. Falhe claramente quando um arquivo referenciado estiver ausente.
10. Reconstrua o catálogo quando instalações ou políticas mudarem.

## Entregue

Esta lição produz o pacote `skill-catalog-builder`. Ele varre raízes explicitamente ordenadas, rejeita arquivos de entrada com symlink e incompatibilidades nome-diretório, resolve colisões entre escopos, rejeita duplicatas de igual precedência e ajusta os metadados selecionados nos orçamentos declarados de entrada, descrição e caracteres serializados.

Seu relatório JSON contém entradas selecionadas, candidatos ofuscados, entradas omitidas, erros de validação, precedência e uso de orçamento. O carregamento de corpo e referência permanece operações separadas de runtime, de modo que o construtor de catálogo não executa scripts nem admite o pacote inteiro no contexto.

## Exercícios

1. Adicione um escopo de plugin e coloque-o entre a precedência de usuário e integrado. Prove o resultado da colisão com um teste.
2. Mude a política de colisão de maior precedência para nomes qualificados. Preserve ambas as entradas no catálogo.
3. Adicione um limite de tamanho em bytes a `load_reference`. Teste um arquivo exatamente no limite e um byte acima dele.
4. Crie duas descrições que soem quase idênticas. Reescreva-as para que os limites de gatilho não se sobreponham.
5. Adicione um manifesto contendo hashes para cada referência e script. Detecte um recurso modificado antes de carregá-lo.
6. Instrumente a demonstração para relatar contagens de bytes de Nível 1, Nível 2 e Nível 3 separadamente.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Descoberta de skill | "Encontrar todo SKILL.md" | Pesquisar escopos configurados, validar pacotes, anexar proveniência e aplicar política |
| Catálogo de skills | "A lista de skills instaladas" | Metadados compactos de roteamento visíveis ao modelo para pacotes elegíveis |
| Política de colisão | "Qual duplicata vence" | Uma regra declarada para candidatos de mesmo nome vindos de fontes diferentes |
| Divulgação progressiva | "Carregamento preguiçoso" | Admissão de contexto em estágios do catálogo para o corpo e para recursos específicos do ramo |
| Grafo de referências | "Arquivos vinculados pela skill" | A estrutura alcançável de recursos e suas condições de carregamento |
| Contenção de caminho | "Ficar dentro da pasta" | Verificar se os alvos de recursos resolvidos permanecem dentro da raiz resolvida do pacote |

## Leitura complementar

- [Especificação Agent Skills](https://agentskills.io/specification) para formato de pacote e níveis de divulgação progressiva.
- [Otimizando descrições de skills](https://agentskills.io/skill-creation/optimizing-descriptions) para metadados de roteamento do catálogo.
- [Melhores práticas Agent Skills](https://agentskills.io/skill-creation/best-practices) para referências diretas e tamanho do arquivo de entrada.
- [OpenAI: Build skills](https://learn.chatgpt.com/docs/build-skills) para escopos de descoberta e limites de catálogo atuais do Codex.
