# Contratos e Conteúdo de Ferramentas MCP

> Uma ferramenta só é segura para automatizar quando descoberta, argumentos, resultados, paginação e metadados de transporte concordam em um único contrato.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lições 07, 09 e 10
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Definir entradas e saídas de ferramentas com JSON Schema 2020-12.
- Validar resultados estruturados sem presumir que são objetos JSON.
- Escolher entre texto, imagem, áudio, links de recurso e recursos incorporados.
- Rejeitar definições inseguras de `x-mcp-header` antes que uma ferramenta chegue ao modelo.
- Codificar valores de cabeçalho de parâmetro e verificar a paridade exata entre cabeçalho e corpo.
- Percorrer paginação por cursor sem interpretar os valores do cursor.
- Limitar e autorizar sugestões de `completion/complete`.

## O problema

Chamar uma função Python é fácil. Chamar uma capacidade remota por meio de um host de IA é um problema de contrato.

O servidor publica um descritor. O cliente transforma esse descritor em contexto de modelo e interface de usuário. O modelo cria argumentos. Um gateway pode rotear a requisição a partir de cabeçalhos espelhados. O servidor executa a ferramenta. O cliente então decide se o resultado é seguro e válido o suficiente para retornar ao modelo.

Um limite fraco corrompe toda a cadeia.

Considere cinco falhas:

- O descritor diz que o resultado é um objeto, mas o servidor retorna um array.
- O cliente para a paginação quando `nextCursor` é uma string vazia.
- Um parâmetro de token é espelhado em um cabeçalho HTTP e se torna visível para intermediários.
- Um valor de roteamento Unicode é enviado como cabeçalho bruto, e então o gateway e a origem interpretam bytes diferentes.
- Um endpoint de completion sugere um ambiente de produção para um chamador que não pode acessá-lo.

Nenhuma dessas falhas é corrigida com prompts melhores. Elas exigem contratos explícitos de protocolo e aplicação.

## O Pipeline de Contrato

Trate cada chamada de ferramenta como cinco portões:

1. **Descobrir.** Ler uma lista de ferramentas determinística e paginada.
2. **Admitir.** Validar cada descritor e aplicar política local de segurança.
3. **Invocar.** Validar argumentos e construir metadados de transporte.
4. **Executar.** Rodar o tratador e classificar falhas corretamente.
5. **Consumir.** Validar blocos de conteúdo e saída estruturada antes do uso pelo modelo.

```figure
mcp-contract-pipeline
```

O host é dono dos portões de admissão e consumo. Um servidor não pode forçar um cliente a confiar em suas anotações, esquemas ou saídas.

## JSON Schema É um Limite de Runtime

No MCP `2026-07-28`, `inputSchema` e `outputSchema` usam JSON Schema. Quando `$schema` está ausente, o dialeto padrão é 2020-12.

O esquema de entrada deve ser um objeto de esquema. Uma ferramenta sem argumentos ainda deve dizer exatamente o que aceita:

```json
{
  "type": "object",
  "additionalProperties": false
}
```

Isso é mais rígido do que `{ "type": "object" }`, que aceita propriedades arbitrárias.

Um esquema de saída é opcional. Uma vez que um servidor publica um, todo resultado completo de ferramenta se compromete a retornar `structuredContent` em conformidade, incluindo resultados com `isError: true`. A flag de erro classifica o resultado da execução; ela não dispensa o contrato de saída publicado. Clientes devem validar o resultado em vez de confiar no descritor.

### Conteúdo estruturado é qualquer valor JSON

Não codifique rigidamente `structuredContent` como um dicionário. Ele pode ser:

- um objeto;
- um array;
- uma string;
- um número;
- um booleano;
- `null`.

Esta ferramenta retorna um array:

```json
{
  "name": "tag_catalog",
  "inputSchema": {
    "type": "object",
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "array",
    "items": {"type": "string"}
  }
}
```

Seu resultado bem-sucedido é válido:

```json
{
  "resultType": "complete",
  "content": [
    {
      "type": "text",
      "text": "[\"contracts\", \"mcp\", \"stateless\"]"
    }
  ],
  "structuredContent": ["contracts", "mcp", "stateless"],
  "isError": false
}
```

Por compatibilidade, resultados estruturados também devem incluir JSON serializado em um bloco de texto. O texto não é a fonte de validação. `structuredContent` é.

### Um validador pequeno ainda ensina o limite

A lição usa um subconjunto deliberado de JSON Schema porque permanece dentro da biblioteca padrão do Python. Ele verifica os mecanismos usados pelas ferramentas de exemplo:

- tipos object, array, string, integer, number, boolean e null;
- propriedades obrigatórias (`required`);
- `additionalProperties: false`;
- itens de array (`items`);
- valores `enum`;
- comprimento mínimo de string.

Isso não substitui um validador de produção completo. A lição reutilizável é onde a validação acontece: após a descoberta para descritores, antes da execução para argumentos e antes do consumo para resultados estruturados.

## Blocos de Conteúdo Carregam Custos Diferentes

O array `content` pode combinar vários tipos de conteúdo.

| Tipo | Use para | Limite principal |
|------|----------|------------------|
| `text` | Resumos legíveis por humanos e modelos | Trate texto como saída não confiável |
| `image` | Evidência visual codificada em base64 | Valide tipo de mídia e tamanho |
| `audio` | Saída falada ou gravada codificada em base64 | Valide tipo de mídia e limites de duração |
| `resource_link` | Uma URI que o cliente pode buscar depois | Reautorize a leitura posterior do recurso |
| `resource` | Dados incorporados diretamente no resultado | Aplique limites de payload e conteúdo agora |

Um link de recurso não é prova de que o recurso aparece em `resources/list`. É uma referência retornada por esta chamada de ferramenta. O cliente ainda aplica sua política de recursos quando segue a URI.

Um recurso incorporado evita outra ida e volta, mas aumenta o tamanho da resposta atual. Use links para artefatos grandes ou que mudam independentemente. Use recursos incorporados para pequenas evidências que devem viajar atomicamente com o resultado.

O resultado `evidence_bundle` da lição inclui todos os cinco tipos. O cliente valida cada bloco antes de aceitar o resultado.

## `x-mcp-header` É Metadado de Roteamento

Uma propriedade dentro de `inputSchema` pode declarar `x-mcp-header`. Sobre Streamable HTTP, o cliente espelha esse argumento em `Mcp-Param-{name}`.

```json
{
  "region": {
    "type": "string",
    "x-mcp-header": "Region"
  }
}
```

Com `region: "eu-west"`, o transporte pode emitir:

```http
Mcp-Param-Region: eu-west
```

A anotação existe para que um balanceador de carga, gateway ou motor de política possa rotear sem analisar o corpo JSON. Não é um lugar para colocar credenciais.

O protocolo restringe a anotação:

- o nome do cabeçalho é não vazio e segue a sintaxe de token de nome de campo HTTP;
- nomes de cabeçalho são únicos sem considerar maiúsculas/minúsculas;
- o tipo da propriedade é string, integer ou boolean;
- `number` não é permitido;
- a anotação aparece apenas em um membro direto de `inputSchema.properties`;
- valores inteiros permanecem entre `-9007199254740991` e `9007199254740991`.

A regra de localização é sintática e falha fechada. Percorra toda a árvore do esquema, não apenas as propriedades que seu validador por acaso entende. Rejeite uma anotação sob `properties` de um objeto aninhado, um ramo `oneOf`, `items`, uma definição alcançada por `$ref` ou qualquer esquema de saída. Resolver uma referência não transforma o nó referenciado em uma propriedade direta de nível superior.

Esta lição adiciona uma política de implantação: rejeite descritores que espelham nomes como `password`, `secret`, `token`, `api_key` ou `authorization`. A especificação oficial aconselha autores de servidor a não espelhar parâmetros sensíveis. Um cliente pode transformar esse conselho em uma regra rígida de admissão.

Audite o nome do cabeçalho, não seu valor. O código de exemplo registra `Mcp-Param-Region` mantendo `eu-west` fora do evento de auditoria.

### Codifique valores antes de construir cabeçalhos HTTP

Um valor de parâmetro pode viajar como texto plano apenas quando for uma string não vazia de caracteres ASCII visíveis de `!` até `~` e não se parecer com a sentinela de codificação. Todo o restante usa esta forma exata:

```text
=?base64?{Base64UTF8}?=
```

`Base64UTF8` é base64 padrão sobre os bytes UTF-8 exatos. Não apare (trim), normalize ou substitua o valor primeiro. Codifique Unicode, strings vazias, espaços, tabulações, caracteres de controle, CR ou LF, espaços em branco iniciais ou finais e qualquer valor que comece com `=?base64?`. Codificar novamente um valor com aparência de sentinela é o que permite ao receptor recuperar o texto original literal em vez de decodificá-lo como sintaxe de transporte.

Booleanos são renderizados em minúsculas `true` ou `false`. Inteiros são renderizados na base 10 e devem permanecer dentro do intervalo seguro de inteiros do JavaScript. Valores fora desse intervalo são rejeitados em vez de arredondados por um intermediário.

### O servidor verifica a cópia espelhada

A geração do cabeçalho é apenas a metade do cliente. No limite Streamable HTTP, o servidor deve:

1. encontrar nomes `Mcp-Param-*` reconhecidos sem considerar maiúsculas/minúsculas do nome do cabeçalho;
2. decodificar a forma exata de sentinela base64 quando presente;
3. comparar o texto decodificado com o argumento correspondente do corpo JSON exatamente;
4. rejeitar um cabeçalho reconhecido ausente, duplicado, inesperado, malformado ou incompatível antes do despacho.

A rejeição é HTTP `400` com código de erro JSON-RPC `-32020`. Nem o valor do corpo nem sua forma de cabeçalho codificada pertencem ao registro de auditoria. Registre apenas o nome do cabeçalho reconhecido e a categoria de rejeição.

`code/main.py` modela esse limite diretamente. A [Lição 09](../../09-mcp-transports/) cobre a ordem mais ampla de validação do Streamable HTTP, incluindo paridade de método e versão de protocolo.

## Cursores de Paginação São Opacos

Operações de lista MCP usam paginação por cursor. O servidor seleciona o tamanho da página e o formato do cursor. O cliente recebe uma única decisão:

```python
if result.get("nextCursor") is None:
    break
cursor = result["nextCursor"]
```

Não escreva isto:

```python
if not result.get("nextCursor"):
    break
```

Uma string vazia é um cursor válido. A avaliação booleana (truthiness) pararia cedo demais.

Clientes não devem decodificar um cursor, incrementá-lo, compará-lo com um cursor anterior para ordenação nem inferir um número de página. Um servidor pode assinar um cursor, vinculá-lo a uma versão de catálogo ou mapeá-lo para estado privado. Esse é um detalhe de implementação do servidor.

O servidor de exemplo retorna deliberadamente `""` após a primeira página. O cliente deve enviar esse valor exato na segunda requisição. Seu trace é:

```text
<first request with no cursor>
<second request with cursor "">
```

Cursores inválidos produzem parâmetros inválidos JSON-RPC, código `-32602`.

## Completion É uma Superfície de Autorização

`completion/complete` fornece sugestões para argumentos de prompt e argumentos de template de recurso. É útil para formulários interativos, mas pode vazar nomes que métodos de lista comuns protegem.

Uma requisição de completion nomeia uma referência e o argumento sendo completado:

```json
{
  "method": "completion/complete",
  "params": {
    "ref": {
      "type": "ref/prompt",
      "name": "deployment_review"
    },
    "argument": {
      "name": "environment",
      "value": "st"
    }
  }
}
```

O resultado retorna no máximo 100 valores e pode informar `total` mais `hasMore`.

Aplique o mesmo limite de autorização usado pelo prompt ou recurso referenciado. Um analista no exemplo recebe `development` e `staging`. Apenas um operador pode receber `production`.

Completion em produção também precisa de:

- validação de entrada;
- filtragem consciente do chamador;
- debouncing de requisições no cliente;
- limitação de taxa no servidor;
- contagens limitadas de resultados;
- logs que não exponham valores de sugestão sensíveis.

Completion é assistência, não contorno de descoberta.

## Duas Camadas de Erro

Mantenha erros de protocolo separados de erros de execução de ferramenta.

Use um erro JSON-RPC quando a requisição MCP não puder ser despachada corretamente:

- nome de ferramenta desconhecido;
- formato de requisição malformado;
- metadados de requisição ausentes;
- cursor inválido.

Use um resultado completo de ferramenta com `isError: true` quando a invocação alcançou a ferramenta e a ferramenta relata uma falha acionável:

- uma fonte de relatório está indisponível;
- uma data está fora do intervalo suportado;
- uma regra de negócio rejeita a operação solicitada.

Modelos frequentemente conseguem reparar um erro de execução de ferramenta. Eles não conseguem reparar um servidor que violou seu próprio esquema de saída.

Se a ferramenta declara um esquema de saída, modele uma falha acionável dentro desse esquema. A falha de exemplo `route_report` retorna sua região solicitada com `accepted: false`, ao lado de texto de erro legível por humanos e `isError: true`.

## Construa na prática

`code/main.py` constrói ambos os lados do limite com a biblioteca padrão do Python.

O servidor implementa:

- validação de metadados MCP por requisição;
- `server/discover` com capacidades de ferramentas e completions;
- paginação determinística de `tools/list`;
- quatro descritores de ferramenta, incluindo um que deve ser rejeitado;
- saída estruturada em array;
- todo tipo atual de bloco de conteúdo de ferramenta;
- um portão de paridade Streamable HTTP que decodifica cabeçalhos de parâmetro reconhecidos e retorna HTTP `400` mais JSON-RPC `-32020` em caso de incompatibilidade;
- completion autorizado e limitado por taxa.

O cliente implementa:

- admissão de descritor;
- validação de posicionamento de `x-mcp-header` em toda a árvore e política de campo sensível;
- codificação exata de ASCII visível plano ou base64 UTF-8;
- um loop de cursor opaco que segue uma string vazia;
- validação de argumento e resultado;
- validação de bloco de conteúdo;
- eventos de auditoria de cabeçalho contendo nomes, mas não valores.

O descritor deliberadamente inseguro é dado de ensino. Ele prova que uma ferramenta rejeitada não impede que ferramentas válidas carreguem.

## Use na prática

A partir da raiz do repositório:

```bash
cd phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

A demonstração imprime ferramentas admitidas, o descritor rejeitado, ambas as requisições de paginação, conteúdo estruturado em array, tipos de bloco de conteúdo, nomes de cabeçalhos espelhados, se o valor exigiu codificação, o status de paridade HTTP e valores de completion filtrados por chamador.

## Laboratório Interativo

Abra `code/main.py` e localize `TOOLS`.

1. Altere `tag_catalog.outputSchema.type` de `array` para `object`.
2. Execute a demonstração. O cliente deve rejeitar o array retornado.
3. Restaure o esquema.
4. Mantenha o `nextCursor` da primeira página como `""`, depois faça a página final retornar `nextCursor: None` em vez de omitir o campo.
5. Execute os testes e compare o trace do cursor.
6. Adicione `x-mcp-header: "Authorization"` a uma propriedade string.
7. Confirme que a admissão de descritor a rejeita antes da invocação.
8. Experimente valores de `region` contendo Unicode, uma quebra de linha, espaços ao redor e o texto literal `=?base64?SGVsbG8=?=`. Decodifique cada cabeçalho emitido e prove que o valor original sobrevive exatamente.
9. Mova a anotação para baixo de `oneOf`, `items` ou uma definição `$ref`. Confirme que cada descritor é rejeitado mesmo que esse ramo nunca seja usado pela demonstração.
10. Remova o cabeçalho reconhecido ou altere seu valor decodificado. Confirme que o limite HTTP retorna status `400` e código JSON-RPC `-32020`.

O objetivo não é memorizar um formato JSON. É observar cada portão falhar no limite que o possui.

## Laboratório Prático

Estenda o laboratório de contrato com uma ferramenta `search_evidence`.

Requisitos:

1. Seu esquema de entrada aceita `query`, `limit` e um campo seguro de roteamento `region`.
2. Seu esquema de saída é um array de objetos com `uri`, `title` e `score`.
3. O resultado inclui texto de compatibilidade e um link de recurso por item.
4. Argumentos rejeitam propriedades desconhecidas.
5. `limit` é limitado pela validação da aplicação.
6. Um chamador sem acesso a uma URI nunca vê essa URI por meio de completion ou saída de ferramenta.
7. Testes incluem um score não conforme, uma anotação de cabeçalho inválida e uma lista de duas páginas.
8. Testes de valor de cabeçalho cobrem ASCII visível, Unicode, caracteres de controle, espaços em branco, texto com aparência de sentinela e ambos os limites inteiros seguros do JavaScript.
9. A fixture HTTP aceita nomes de cabeçalho insensíveis a maiúsculas/minúsculas, mas rejeita valores reconhecidos ausentes ou incompatíveis com status `400` e código `-32020`.

## Artefato Entregue

`outputs/skill-mcp-contract-reviewer.md` é uma skill de revisão plana e reutilizável. Forneça a ela um descritor de ferramenta, resultados de exemplo, comportamento de paginação e política de completion. Ela retorna uma decisão de admissão, plano de validação de resultado, política de cabeçalho e testes concretos de falha.

## Verifique na prática

A lição está concluída quando estas afirmações forem verdadeiras:

- `tools/list` retorna a mesma ordem lógica em chamadas repetidas.
- O cliente executa uma segunda requisição quando `nextCursor` é `""`.
- O descritor inseguro de cabeçalho sensível é excluído enquanto outras ferramentas permanecem disponíveis.
- Um array passa em seu esquema de saída de array.
- Um objeto falha nesse mesmo esquema de array.
- Resultados de erro não podem omitir nem violar um esquema de saída publicado.
- Blocos de texto, imagem, áudio, link de recurso e recurso incorporado validam.
- Eventos de auditoria de cabeçalho contêm nomes e nenhum valor.
- ASCII visível plano permanece plano; valores Unicode, de controle, com preenchimento, vazios e com aparência de sentinela fazem ida e volta por codificação base64 UTF-8 exata.
- Inteiros espelhados fora do intervalo seguro do JavaScript são rejeitados.
- Anotações sob `oneOf`, `items`, objetos aninhados, definições `$ref` ou esquemas de saída são rejeitadas durante a admissão.
- Nomes de cabeçalho reconhecidos insensíveis a maiúsculas/minúsculas passam apenas quando o valor decodificado corresponde exatamente ao corpo; cópias ausentes ou incompatíveis produzem HTTP `400` e JSON-RPC `-32020`.
- Completion de analista nunca retorna `production`.
- Uma falha de ferramenta usa `isError: true`; uma chamada de protocolo malformada usa `error` JSON-RPC.

## Modos de Falha em Produção

| Falha | O que o aprendiz vê | Resposta correta |
|---|---|---|
| Cliente presume saída de objeto | Arrays válidos falham ou são encapsulados silenciosamente | Validar contra o esquema publicado sem tipos exclusivos de objeto |
| Cursor vazio tratado como falso | Páginas finais desaparecem | Continuar sempre que `nextCursor` estiver presente e não nulo |
| Valor sensível espelhado | Segredo aparece em dados de proxy, WAF ou trace | Rejeitar o descritor e manter segredos em dados protegidos da requisição |
| Unicode bruto ou espaço em branco espelhado | Gateway e origem discordam ou o valor é normalizado | Usar codificação exata de sentinela base64 UTF-8 e comparar após decodificação |
| Anotação oculta em um ramo de esquema | Um cliente perde metadados de roteamento durante a admissão | Percorrer toda a árvore de esquema e permitir apenas propriedades diretas de nível superior |
| Inteiro grande espelhado | Intermediário JavaScript arredonda o valor de roteamento | Rejeitar valores fora do intervalo seguro de inteiros do JavaScript |
| Cabeçalho e corpo discordam | Gateway roteia um alvo enquanto a origem executa outro | Rejeitar antes do despacho com HTTP `400` e JSON-RPC `-32020` |
| Esquema de saída ignorado | Código downstream consome estrutura corrompida | Validar antes do uso pelo modelo ou aplicação |
| Link de recurso confiável automaticamente | Chamador segue uma URI não autorizada | Reautorizar toda leitura de recurso |
| Completion compartilha sugestões globais | Nomes ocultos de tenant vazam | Filtrar por chamador, referência e autorização |
| Anotações de ferramenta tratadas como política | Operação destrutiva contorna confirmação | Aplicar autorização e aprovação fora das anotações |
| Uma ferramenta malformada quebra a descoberta | Servidor inteiro fica indisponível | Rejeitar o descritor ruim e admitir ferramentas válidas independentemente |

## Conexão com o Capstone

O capstone da Fase 13 precisa de um gateway que possa mesclar ferramentas de vários servidores. Esta lição fornece seu núcleo de admissão.

Use o artefato para avaliar quatro peças de evidência do capstone:

- descoberta paginada determinística e completa;
- validação de descritor antes da exposição ao modelo;
- saída estruturada validada mais blocos de conteúdo limitados;
- metadados de completion e roteamento que preservam limites de autorização.

Não afirme compatibilidade de gateway apenas por uma chamada `tools/call` bem-sucedida. Capture o descritor, o trace de página, o conjunto de ferramentas admitidas, o conjunto de ferramentas rejeitadas e um resultado validado.

## Termos-chave

| Termo | Significado |
|---|---|
| `inputSchema` | Objeto JSON Schema que define os argumentos aceitos da ferramenta |
| `outputSchema` | JSON Schema opcional que define `structuredContent` |
| `structuredContent` | Qualquer valor JSON produzido por um resultado de ferramenta |
| Bloco de conteúdo | Texto, imagem, áudio, link de recurso ou recurso incorporado tipado |
| `x-mcp-header` | Anotação de esquema que espelha um argumento primitivo em metadados Streamable HTTP |
| Cursor opaco | Token de paginação emitido pelo servidor cujo valor o cliente não interpreta |
| Referência de completion | Nome de prompt ou URI/template de recurso cujo argumento está sendo completado |
| Admissão | Decisão do cliente de expor ou rejeitar um descritor descoberto |

## Leitura complementar

- [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
- [MCP Completion](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/completion)
- [MCP Pagination](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/pagination)
- [MCP Streamable HTTP Parameter Headers](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#custom-headers-from-tool-parameters)
