# Cadeia de Suprimentos no Registro MCP: Admissão, Desvio e Rollback

> Uma entrada no registry informa o que um publicador declarou. A admissão em produção prova o que você buscou, o que você observou, o que você aprovou e o que você pode restaurar com segurança.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 17 (gateways e registries), Fase 13 · 18 (autenticação em produção)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Separar publicação no Registry, proveniência de pacote, descoberta em runtime e aprovação local.
- Verificar um namespace de servidor MCP sem confiar no nome dentro de seu próprio registro.
- Fixar evidências imutáveis de publicação, origem de execução, proveniência e descritor ao vivo.
- Detectar mudanças de status no registry e desvio em runtime após a admissão.
- Fazer rollback do roteamento para uma versão previamente admitida sem reescrever o histórico.
- Manter um livro-razão (ledger) de admissão à prova de adulteração que explique cada decisão.

## O problema

Você encontra `com.example/inventory` em um registry. Sua descrição parece certa. Seu pacote existe. O servidor responde a `server/discover`.

Isso não é um único fato. É uma cadeia de fatos de diferentes autoridades:

1. Um publicador autenticado para um namespace enviou um registro.
2. Um registry de pacotes serviu um artefato com uma identidade e um digest específicos.
3. Um endpoint em execução informou uma versão de protocolo, capacidades, ferramentas e informações diagnósticas do servidor.
4. Sua organização decidiu que essa combinação exata era permitida.

Colapsar esses fatos em "está no registry, então confie" cria um ponto cego na cadeia de suprimentos. Uma publicação válida ainda pode estar obsoleta (deprecated). Uma tag de pacote pode apontar para um artefato inesperado se você não fixar seu digest. Um servidor pode adicionar uma ferramenta destrutiva após a revisão. Um rollback pode escolher silenciosamente uma versão que nunca foi admitida.

A correção é um controlador de admissão com evidências em cada limite.

## O Registry É um Índice, Não Seu Sistema de Aprovação

O MCP Registry oficial armazena metadados de servidores. Seu registro `server.json` nomeia uma versão de servidor e declara um ou mais pacotes ou endpoints remotos. Regras de publicação adicionam autenticação de namespace, verificações de propriedade de pacote, regras restritas de registry e um local estreito de metadados do publicador.

Esses controles respondem a perguntas de publicação. Sua política de produção ainda responde a perguntas de implantação:

| Limite | Pergunta | Dono da evidência |
|---|---|---|
| Namespace | O publicador tinha permissão para usar este nome? | Autenticação do Registry mais sua entrada de namespace verificada |
| Registro | O que o publicador declarou para esta versão? | Digest imutável do `server.json` |
| Origem de execução | Qual pacote ou endpoint remoto será executado? | Campos de origem declarados, resultado de propriedade verificado, transporte e digest confiável |
| Runtime | O que o endpoint expõe agora? | `server/discover` e descritores de ferramentas |
| Admissão | Sua política aprovou este conjunto exato? | Pin local e entrada no livro-razão |
| Operações | Ainda é seguro, e o que pode substituí-lo? | Verificações de desvio, sincronização de status, saúde e rota de rollback |

A versão do esquema do Registry e a versão do protocolo MCP são independentes. Um registro pode usar o esquema de servidor `2025-12-11` publicado enquanto o servidor ao vivo suporta MCP `2026-07-28`. Nunca infira um a partir do outro.

```figure
mcp-registry-admission
```

## Sete Controles em Uma Decisão de Admissão

### 1. Verificação de namespace

Nomes oficiais de Registry usam namespaces autenticados. Um domínio verificado pode mapear para um prefixo de domínio invertido. Por exemplo, o controle de `example.com` pode estabelecer `com.example/*`.

Não aceite uma verificação de prefixo de string:

```python
server_name.startswith("com.example")
```

Isso também aceita `com.exampleevil/tool`. Divida o nome em `/`, exija um slug não vazio e compare o segmento de namespace exatamente. Mais importante, passe o namespace verificado para a admissão a partir do resultado da autenticação. Não derive confiança do registro não confiável.

Namespaces apoiados no GitHub e namespaces apoiados em domínio usam caminhos de autenticação diferentes. Normalize qualquer um dos caminhos em uma única entrada de admissão: a string exata do namespace verificado.

### 2. Junção de proveniência

Para um registro de pacote, a declaração e o artefato buscado devem se unir em campos explícitos:

- tipo de registry do pacote
- identificador do pacote
- versão do pacote
- resultado de propriedade verificado
- digest do artefato baixado

Também valide o transporte declarado do pacote. Um registro com apenas um endpoint remoto é válido e não deve ser rejeitado por falta de um pacote. Para uma origem remota, una a URL declarada e o tipo de transporte à propriedade de endpoint verificada independentemente e a um digest da conexão confiável ou evidência de implantação.

O código da lição suporta ambos os tipos de origem e faz hash da origem selecionada junto com a origem do Registry, nome do servidor, versão do Registry, digest do registro e digest da evidência. O digest de proveniência resultante é um ponteiro compacto para o conjunto completo de evidências. Ele não substitui a retenção das evidências.

Nunca aceite um digest fornecido apenas pelo artefato que você está tentando verificar. Calcule-o em um limite de busca confiável ou receba-o de um serviço de pacotes cujo resultado de verificação você valida.

### 3. Fixe a decisão, não apenas a versão

Versões de Registry são identificadores únicos de publicação. Metadados publicados são imutáveis. Um registro alterado exige uma nova versão. Versionamento semântico é recomendado, mas o Registry não o exige e não aceita intervalos de versão.

Isso significa que `^1.4` não é um pin de admissão. Nem "latest". Um pin útil contém:

```json
{
  "server": "com.example/inventory",
  "version": "1.0.0",
  "recordDigest": "...",
  "source": {"kind": "package", "registryType": "pypi"},
  "sourceDigest": "...",
  "toolsetDigest": "...",
  "provenanceDigest": "...",
  "registryStatus": "active"
}
```

Fixar várias camadas permite identificar qual limite mudou. Uma mudança de digest de registro sob a mesma versão de Registry é uma falha de integridade do Registry. Uma mudança de digest de origem sob a mesma coordenada de pacote ou implantação remota é uma falha de integridade da origem de execução. Uma mudança de digest do conjunto de ferramentas é desvio em runtime (runtime drift).

### 4. Detecção de desvio ao vivo

A admissão deve observar o servidor que realmente receberá tráfego. Chame `server/discover`, liste ou obtenha de outra forma os descritores de ferramentas expostos pelo seu caminho confiável e verifique:

- `2026-07-28` está em `supportedVersions`
- todas as capacidades localmente exigidas estão presentes
- todo descritor de ferramenta tem a identidade e a superfície de esquema obrigatórias
- o digest normalizado do descritor corresponde ao pin admitido em verificações posteriores

O valor opcional do resultado `_meta["io.modelcontextprotocol/serverInfo"]` é contexto autodeclarado de exibição, log e depuração. Registre-o como evidência diagnóstica, mas nunca o use para estabelecer namespace, propriedade de pacote, propriedade de endpoint, admissão ou qualquer outra decisão de segurança. Um alias direto `serverInfo` fora de `_meta` não é o campo do contrato e não deve ser promovido a evidência diagnóstica.

Normalize apenas campos cuja ordem não tem significado. O exemplo ordena a lista de ferramentas por nome estável antes de fazer o hash, portanto uma mudança inofensiva na ordem da lista não causa desvio. Ele não descarta campos do descritor. Uma nova ferramenta, esquema alterado, descrição alterada ou novas anotações alteram o pin.

O exemplo trata descritores malformados e qualquer mudança de digest de descritor como desvio, coloca o pin em quarentena, remove sua rota ativa e bloqueia essa versão como alvo de rollback. Uma política de produção pode permitir uma alteração editorial apenas por meio de uma nova revisão, porque descrições influenciam a seleção de ferramentas pelo modelo. Metadados "cosméticos" podem alterar o comportamento do agente.

### 5. Status do Registry é estado ao vivo

A API do Registry anexa um objeto `_meta` no nível da resposta ao lado de cada registro de servidor. Campos gerenciados pelo Registry vivem sob `_meta["io.modelcontextprotocol.registry/official"]`. Passe o objeto `_meta` da resposta para a admissão e leia `_meta["io.modelcontextprotocol.registry/official"].status`. Um valor direto `_meta.status` não é o formato oficial de transmissão. Não confunda metadados da resposta com o `_meta` do próprio registro de publicação. O status pode ser:

- `active`: retornado por padrão e elegível para admissão local
- `deprecated`: ainda descobrível com um aviso, mas não mais uma escolha automática segura
- `deleted`: ocultado por padrão enquanto seu registro histórico permanece disponível por meio de visões excluídas ou incrementais

Sincronize o status após a admissão. Se uma versão ativa se tornar `deprecated` ou `deleted`, coloque seu pin em quarentena e pare de rotear novo trabalho para ela. Mantenha a evidência. A exclusão da listagem padrão não é permissão para apagar sua trilha de auditoria.

Metadados personalizados fornecidos pelo publicador pertencem apenas a `_meta.io.modelcontextprotocol.registry/publisher-provided` em um registro de publicação. Metadados de resposta gerenciados pelo Registry são separados. Não deixe um publicador definir seu próprio status oficial.

### 6. Rollback significa restauração de rota

Uma publicação imutável não é editada durante o rollback. O rollback seleciona um pin previamente admitido e atualmente elegível e altera a rota ativa.

Um alvo seguro deve:

1. Ter um registro de admissão concluído.
2. Ainda ter um status ativo no Registry sob sua política.
3. Não estar em quarentena por evidências de runtime ou segurança.
4. Ainda resolver para o pacote fixado e o conjunto de descritores ao vivo.
5. Passar nas verificações atuais de saúde.

O exemplo foca nas três primeiras condições. Um reconciliador real deve buscar novamente o pacote e verificar novamente o endpoint ao vivo antes da ativação.

### 7. Anexe a um livro-razão de admissão

Um banco de dados de admissão diz o que está ativo. Um livro-razão explica o porquê.

Cada entrada de exemplo contém uma sequência, horário, evento, servidor, versão, resultado, motivos, evidência, o hash da entrada anterior e seu próprio hash. Alterar um resultado mais antigo quebra a verificação dessa entrada e de cada elo posterior.

Isso é à prova de adulteração (tamper-evident), não magicamente inviolável. Ancore cabeçalhos periódicos do livro-razão em um domínio de confiança separado, como metadados de lançamento assinados ou armazenamento write-once. Restrinja quem pode anexar. Mantenha tokens de autorização, credenciais de pacote, argumentos de ferramentas e dados privados de endpoint fora das evidências.

## Construa na prática

O controlador executável está em `code/main.py`. Ele usa apenas a biblioteca padrão do Python.

Comece com a demonstração finita:

```bash
cd phases/13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift
python3 code/main.py
npx tsx code/main.ts
```

A demonstração executa cinco operações:

1. Admitir `1.0.0` com namespace, proveniência de pacote, protocolo, capacidades e ferramentas correspondentes.
2. Admitir `1.1.0` e torná-la ativa.
3. Observar uma ferramenta de exclusão inesperada em tempo de execução.
4. Observar o status do Registry para `1.1.0` tornar-se `deprecated`.
5. Restaurar o roteamento para o pin `1.0.0` ainda admitido.

Formato esperado:

```json
{
  "admitted": [true, true],
  "driftAllowed": false,
  "rollbackAllowed": true,
  "activeVersion": "1.0.0",
  "ledgerValid": true
}
```

Leia a implementação nesta ordem:

1. `namespace_for_domain()` e `namespace_matches()` estabelecem autoridade exata de nomenclatura.
2. `digest()` e `normalized_tools()` produzem evidência determinística.
3. `RegistryAdmissionController.admit()` une publicação, proveniência, runtime e política.
4. `check_live()` compara uma nova observação com o pin.
5. `observe_registry_status()` coloca em quarentena versões cujo estado no Registry muda.
6. `rollback()` ativa apenas um alvo elegível previamente admitido.
7. `AdmissionLedger.verify()` detecta alterações no histórico registrado.

## Use na prática

Coloque o controlador entre a descoberta e o roteamento:

```text
Registry sync -> artifact verifier -> live discovery -> admission controller -> route table
                                               |                 |
                                               v                 v
                                          evidence store    admission ledger
```

Use identidades separadas para esses trabalhos. Um trabalhador de sincronização do Registry precisa de acesso de leitura aos metadados. Um verificador de artefatos precisa de acesso de busca de pacotes. Um reconciliador de rotas precisa de permissão para ativar um pin aprovado. Nenhum deles precisa de todas as credenciais.

Torne o estado de rollout explícito. "Approved" significa que a evidência passou na política. "Active" significa que a rota atualmente a seleciona. "Quarantined" significa que ela não pode receber novo trabalho. "Superseded" significa que outra versão admitida está ativa. Não codifique todos os quatro significados em um único Booleano.

Execute a admissão antes de expor um servidor em `tools/list`. Caso contrário, um cliente pode descobrir uma ferramenta durante a lacuna entre publicação e avaliação de política.

## Laboratório Interativo

Você observará um limite falhar por vez.

### Laboratório A: colisão de namespace

Abra um shell Python a partir do diretório de código:

```bash
cd phases/13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift/code
python3 -q
```

Em seguida, execute:

```python
from main import namespace_matches
namespace_matches("com.example/inventory", "com.example")
namespace_matches("com.exampleevil/inventory", "com.example")
```

O primeiro resultado é `True`; o segundo é `False`. Substitua a comparação exata por `startswith` localmente e observe por que o segundo nome cruza o limite. Restaure a comparação exata antes de continuar.

### Laboratório B: desvio de descritor

```python
from main import *
times = iter(f"2026-08-21T12:00:{n:02d}+00:00" for n in range(10))
c = RegistryAdmissionController(clock=lambda: next(times))
meta = {OFFICIAL_META_KEY: {"status": "active"}}
c.admit(sample_record("1.0.0"), meta, "com.example", evidence_for("1.0.0"), sample_live("1.0.0"))
c.check_live("com.example/inventory", "1.0.0", sample_live("1.0.0", True))
```

Inspecione os motivos e o estado da rota. O pacote e o registro do Registry não mudaram. A superfície de ferramentas em runtime mudou, então o controlador colocou o pin em quarentena e o desativou. É por isso que o controle da cadeia de suprimentos deve continuar após a instalação.

### Laboratório C: status e rollback

Admita `1.1.0`, marque-a como deprecated e tente ambos os alvos de rollback:

```python
c.admit(sample_record("1.1.0"), meta, "com.example", evidence_for("1.1.0"), sample_live("1.1.0"))
c.observe_registry_status("com.example/inventory", "1.1.0", "deprecated")
c.rollback("com.example/inventory", "1.1.0", "unsafe retry")
c.rollback("com.example/inventory", "1.0.0", "restore known release")
c.ledger.verify()
```

O alvo em quarentena é rejeitado. O pin ativo anterior é aceito. O livro-razão permanece válido.

## Laboratório Prático

Estenda o controlador com um portão de aprovação de duas pessoas.

Requisitos:

- Armazenar aprovações como referências de evidência assinadas, não nomes mutáveis no pin.
- Exigir duas identidades de revisores diferentes para um conjunto de ferramentas que contenha uma ferramenta com `destructiveHint: true`.
- Rejeitar identidades de revisores duplicadas.
- Preservar a tentativa original de admissão no livro-razão quando a aprovação estiver incompleta.
- Adicionar testes para zero, uma, duplicada e duas aprovações distintas.
- Não registrar assinaturas, credenciais ou argumentos completos privados de ferramentas.

Sucesso significa que uma ferramenta destrutiva não pode se tornar ativa até que ambas as identidades aprovem os digests exatos do registro, do pacote e do conjunto de ferramentas.

## Artefato Entregue

Esta lição entrega `outputs/skill-mcp-registry-admission.md`. Use-o como um runbook plano e reutilizável ao revisar uma nova versão do Registry ou investigar desvio. Ele define as entradas, regras de recusa, pacote de evidências, reconciliação de status e prova de rollback sem depender dos nomes de classe de exemplo.

## Verifique na prática

Execute a demonstração e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- limites exatos de namespace rejeitam prefixos semelhantes
- apenas o status oficial com namespace do Registry pode tornar uma versão elegível
- evidência de pacote e remota não verificada ou incompatível é rejeitada
- metadados do publicador não podem personificar metadados gerenciados pelo Registry
- ordenação de ferramentas é normalizada sem esconder alterações de descritor
- estruturas malformadas de pacote e ferramenta recusam com segurança
- `serverInfo` permanece diagnóstico e nunca fornece autoridade de admissão
- desvio de descritor coloca em quarentena, desativa e bloqueia rollback para o pin
- mudanças de status colocam pins ativos em quarentena
- rollback não pode selecionar uma versão em quarentena ou desconhecida
- adulteração no livro-razão é detectada

## Modos de Falha em Produção

| Falha | Por que acontece | Resposta obrigatória |
|---|---|---|
| Nome parece válido, mas namespace nunca foi autenticado | Política confiou no texto do registro | Rejeitar até que um verificador confiável de namespace forneça o prefixo exato |
| Mesma coordenada de pacote retorna novos bytes | Upstream mutável ou distribuição comprometida | Parar ativação, reter ambos os digests, investigar o limite de busca |
| "Latest" muda sem revisão | Seleção flutuante escapou do pin | Resolver apenas versões e digests exatos admitidos |
| Nova ferramenta aparece após aprovação | Desvio de runtime ou implantação diferente | Colocar a rota em quarentena e capturar nova observação de descritor |
| Versão obsoleta permanece ativa | Sincronização de status ausente ou atrasada | Reconciliar status em programação e antes da ativação |
| Registro excluído desaparece da sincronização padrão | Cliente solicitou apenas registros ativos | Usar reconciliação incremental ou consciente de excluídos e preservar histórico local |
| Alvo de rollback nunca foi admitido | Controle de rota e estado de aprovação desconectados | Recusar rollback e executar nova admissão para o alvo |
| Livro-razão verifica localmente após invasor reescrever todas as entradas | Cadeia de hashes não tem âncora externa | Publicar cabeçalhos assinados do livro-razão em um domínio de confiança separado |
| Evidência contém bearer tokens ou argumentos de ferramenta | Log copiou requisições inteiras | Ocultar no momento da coleta e armazenar apenas a prova mínima |

## Regra Operacional

A publicação responde "esta identidade pode publicar este nome?" A admissão responde "executaremos este artefato exato e exporemos este comportamento exato?" Mantenha essas decisões separadas, fixe cada junção e faça o rollback escolher evidência em vez de memória.

## Leitura complementar

- [Requisitos oficiais de server.json do Registry](https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/official-registry-requirements.md)
- [Contrato OpenAPI oficial do Registry](https://registry.modelcontextprotocol.io/openapi.yaml)
- [Descoberta de servidor MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
