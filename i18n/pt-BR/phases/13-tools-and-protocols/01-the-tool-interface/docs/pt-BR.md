# A Interface de Ferramentas — Por que Agentes Precisam de E/S Estruturada

> Um modelo de linguagem produz tokens. Um programa executa ações. A lacuna entre os dois é a interface de ferramentas: um contrato que permite ao modelo solicitar uma ação e ao host executá-la. Toda stack de 2026 — function calling na OpenAI, Anthropic e Gemini; `tools/call` do MCP; partes de tarefa do A2A — é uma codificação diferente do mesmo loop de quatro passos. Esta lição nomeia o loop e mostra a infraestrutura mínima para executá-lo.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, sem LLM)
**Pré-requisitos:** Fase 11 (APIs de completion de LLM)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Explicar por que um LLM que só consegue gerar texto não consegue, por conta própria, executar ações no mundo real.
- Desenhar o loop de quatro passos da chamada de ferramenta (descrever → decidir → executar → observar) e nomear quem é dono de cada passo.
- Escrever uma definição de ferramenta em quatro partes: nome, descrição, entrada em JSON Schema e uma função executora determinística.
- Distinguir ferramentas puras de ferramentas com efeitos colaterais e explicar por que essa divisão importa para a segurança.

## O problema

Um LLM emite uma distribuição de probabilidade sobre o próximo token. Essa é toda a sua superfície de saída. Se você perguntar a um modelo de chat "qual é a previsão do tempo em Bengaluru agora", ele consegue escrever uma frase plausível, mas não consegue consultar uma API de meteorologia. A frase pode estar certa por coincidência ou desatualizada em três dias.

Fechar essa lacuna é o propósito da interface de ferramentas. O programa host — seu runtime de agente, Claude Desktop, ChatGPT, Cursor ou um script customizado — anuncia uma lista de ferramentas chamáveis ao modelo. O modelo, quando decide que uma ação é necessária, emite um payload estruturado nomeando uma ferramenta e seus argumentos. O host faz o parse desse payload, executa a ferramenta de verdade e devolve o resultado. O loop continua até o modelo decidir que não precisa de mais chamadas.

A primeira versão desse contrato foi lançada em junho de 2023 como o parâmetro "functions" da OpenAI. A Anthropic seguiu com blocos `tool_use` no Claude 2.1. O Gemini adicionou `functionDeclarations` alguns meses depois. Todo provedor agora expõe o mesmo formato: uma lista de ferramentas tipadas com JSON Schema na entrada, uma chamada de ferramenta em payload JSON na saída. O Model Context Protocol (novembro de 2024) generalizou o contrato para que um único registro de ferramentas atenda a qualquer modelo. O A2A (abril de 2026, v1.0) empilhou a mesma primitiva para delegação entre agentes.

O loop de quatro passos é o invariante por trás de tudo isso. Todo o restante da Fase 13 é uma elaboração dele.

## O conceito

### Passo um: descrever

O host declara cada ferramenta ao modelo com três campos. A quarta parte, o executor, permanece do lado do host e nunca chega ao modelo.

- **Nome.** Um identificador estável e legível por máquina. `get_weather`, não "coisa do tempo".
- **Descrição.** Um resumo em linguagem natural de um parágrafo. "Use quando o usuário perguntar sobre condições atuais para uma cidade específica. Não use para dados históricos."
- **Schema de entrada.** Um objeto JSON Schema (draft 2020-12) descrevendo os argumentos da ferramenta.

O modelo recebe a lista. Provedores modernos serializam essas declarações no system prompt usando um template específico do provedor, de modo que você, como chamador, lida apenas com o formato estruturado.

### Passo dois: decidir

Dada a mensagem do usuário e as ferramentas disponíveis, o modelo escolhe um de três comportamentos.

1. **Responder diretamente** em texto. Sem chamada de ferramenta.
2. **Chamar uma ou mais ferramentas.** Emitir objetos de chamada estruturados. Sob `parallel_tool_calls: true` (padrão na OpenAI e no Gemini, opt-in na Anthropic), o modelo pode emitir múltiplas chamadas em um único turno.
3. **Recusar.** Saídas estruturadas em modo estrito podem produzir um bloco tipado `refusal` em vez de uma chamada.

Um payload de chamada de ferramenta tem três campos estáveis: um `id` da chamada, um `name` da ferramenta e um objeto JSON `arguments`. O id existe para que o host possa correlacionar o resultado posterior à chamada específica, o que importa quando chamadas paralelas retornam fora de ordem.

### Passo três: executar

O host recebe a chamada, valida os argumentos contra o schema declarado e executa o executor. Argumentos inválidos significam que o modelo alucinou um campo ou usou o tipo errado — um modo de falha muito comum em modelos fracos. Hosts em produção fazem uma de três coisas diante de argumentos inválidos: falhar rápido e expor o erro ao modelo, reparar o JSON com um parser restrito ou tentar novamente com o erro de validação incluído no prompt.

O executor em si é código comum. Python, TypeScript, um comando de shell, uma consulta ao banco de dados. Ele produz um resultado, que geralmente é uma string, mas pode ser qualquer valor JSON ou um bloco de conteúdo estruturado (texto, imagem ou referência de recurso no MCP). O resultado precisa ser serializável.

### Passo quatro: observar

O host anexa o resultado da ferramenta à conversa (como uma mensagem com papel `tool` e `id` correspondente) e invoca o modelo novamente. O modelo agora tem a saída da ferramenta no contexto e pode produzir uma resposta final ou solicitar mais chamadas. Isso continua até que o modelo pare de emitir chamadas ou o host atinja um limite de segurança na contagem de iterações.

### A divisão de confiança

As ferramentas vêm em dois sabores que importam para a segurança.

- **Puras.** Somente leitura, determinísticas, sem efeitos colaterais. `get_weather`, `search_docs`, `get_current_time`. Seguras para chamar especulativamente.
- **Consequenciais.** Mutam estado, gastam dinheiro, tocam dados do usuário. `send_email`, `delete_file`, `execute_trade`. Precisam ser protegidas por portões de controle.

A "Regra dos Dois" de 2026 da Meta para segurança de agentes diz que um único turno pode combinar no máximo dois de: entrada não confiável, dados sensíveis, ação consequencial. A interface de ferramentas é onde você aplica essa regra — rejeitando chamadas, exigindo confirmação do usuário ou escalando escopos. Veja a Fase 13 · 15 para o capítulo completo de segurança e a Fase 14 · 09 para políticas de permissão em nível de agente.

### Onde o loop vive

| Contexto | Quem descreve | Quem decide | Quem executa |
|----------|---------------|-------------|--------------|
| Function calling de turno único (OpenAI/Anthropic/Gemini) | Desenvolvedor do app | LLM | Desenvolvedor do app |
| MCP | Servidor MCP | LLM via cliente MCP | Servidor MCP |
| A2A | Publicador do Agent Card | Agente chamador | Agente chamado |
| Navegador web (agente com function calling) | Extensão do navegador / WebMCP | LLM | Runtime do navegador |

Em todo lugar, os mesmos quatro passos. Os nomes das colunas mudam; a estrutura, não.

### Por que não apenas pedir ao modelo para emitir JSON?

"Peça ao modelo para responder em JSON" era o padrão anterior ao function calling. Ele falha cerca de 5 a 15 por cento das vezes em modelos de fronteira e muito mais em modelos menores. Os modos de falha incluem chaves faltando, vírgulas sobrando, campos alucinados e tipos errados. Você então precisa de uma passagem de reparo de JSON, uma nova tentativa ou um decodificador restrito.

O function calling nativo é melhor por três motivos. Primeiro, o provedor treina o modelo de ponta a ponta no formato exato da chamada, então a taxa de JSON válido sobe para 98 a 99 por cento no modo estrito. Segundo, o payload da chamada fica em seu próprio slot de protocolo, não dentro de texto livre — assim uma chamada de ferramenta nunca vaza para a resposta visível ao usuário. Terceiro, os provedores impõem conformidade ao schema com decodificação restrita (modo estrito da OpenAI, `tool_use` da Anthropic, `responseSchema` do Gemini). A saída tem garantia de validação.

A Fase 13 · 02 percorre as três APIs de provedores lado a lado. A Fase 13 · 04 aprofunda em saídas estruturadas.

### Disjuntores (Circuit breakers)

O loop termina quando o modelo para de emitir chamadas ou o host atinge uma contagem máxima de turnos. Hosts em produção definem isso entre 5 e 20 turnos. Além disso, você está quase certamente em um loop do qual o modelo não consegue sair. O Claude Code usa 20 por padrão; o OpenAI Assistants, 10; o modo agente do Cursor, 25.

A alternativa — loops sem limite — aparece a cada seis meses em post-mortems do tipo "agente gastou US$ 400 em chamadas de API durante a madrugada". Não coloque em produção sem um limite.

A Fase 14 · 12 cobre recuperação de erros e autocorreção em profundidade; a Fase 17 cobre limites de taxa em produção.

### Para onde a Fase 13 vai a partir daqui

- As lições 02 a 05 refinam a superfície de chamada de ferramentas no nível do provedor.
- As lições 06 a 14 generalizam o loop para o MCP.
- As lições 15 a 18 defendem o loop contra servidores hostis, usuários adversariais e superfícies de autenticação remota sem autenticação.
- As lições 19 a 22 estendem o padrão para colaboração agente-a-agente, observabilidade, roteamento e empacotamento.
- A lição 23 entrega um ecossistema completo usando todas as primitivas.

Cada lição restante é uma elaboração deste loop de quatro passos. Mantenha-o em mente como o invariante.

```figure
tp-tool-loop
```

## Use na prática

`code/main.py` executa o loop de quatro passos sem um LLM. Uma função "decisora" simulada emula o modelo por correspondência de padrões na mensagem do usuário; o executor, o validador de schema e o harness do passo de observação são reais. Execute-o para ver a coreografia completa de requisição/resposta com estado intermediário imprimível e, depois, substitua o decisor simulado por qualquer provedor real em uma lição posterior.

O que observar:

- O registro de ferramentas guarda quatro campos por ferramenta: nome, descrição, schema e uma referência ao executor. Apenas os três primeiros vão para o modelo.
- O validador é um subconjunto mínimo de JSON Schema (tipos, required, enum, min/max) escrito apenas em stdlib. A Fase 13 · 04 entrega um mais completo.
- O loop limita a contagem de iterações em cinco. Agentes em produção precisam exatamente desse tipo de disjuntor.

## Entregue

Esta lição produz `outputs/skill-tool-interface-reviewer.md`. Dada uma definição de ferramenta em rascunho (nome + descrição + schema + esboço do executor), a skill audita sua adequação ao loop: se o nome é estável para máquinas, se a descrição é um resumo de uso completo, se o schema usa JSON Schema 2020-12 corretamente e se a classificação pura-vs-consequencial está explícita.

## Exercícios

1. Adicione uma quarta ferramenta ao `code/main.py` chamada `get_stock_price(ticker)`. Escreva sua descrição como "Use when the user asks for a current stock price by ticker. Do not use for historical prices or market summaries." Execute o harness e confirme que o decisor simulado roteia consultas que mencionam tickers para a nova ferramenta.

2. Quebre o validador de schema. Passe uma chamada cujo objeto `arguments` esteja faltando um campo obrigatório e confirme que o host a rejeita antes da execução. Depois passe uma chamada com um campo extra desconhecido. Decida: o host deve rejeitar ou ignorar? Justifique sua escolha com um argumento de segurança.

3. Classifique cada ferramenta no harness como pura ou consequencial. Adicione uma flag `consequential: true` às entradas do registro que precisarem dela e altere o loop para imprimir uma linha "would confirm with user" sempre que uma ferramenta consequencial for escolhida. Esse é o formato do portão de confirmação de que todo host em produção precisa.

4. Desenhe o loop de quatro passos no papel com a tabela de colunas de provedores acima preenchida para o seu cliente favorito (Claude Desktop, Cursor, ChatGPT ou uma stack customizada). Faça referência cruzada com a variante específica de MCP na Fase 13 · 06.

5. Leia o guia de function calling da OpenAI de ponta a ponta. Identifique o único campo que fica na requisição, mas não no loop de quatro passos apresentado aqui. Explique o que ele adiciona e por que é conveniente em vez de essencial.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ferramenta (Tool) | "Algo que o modelo pode chamar" | Uma tripla de nome + entrada tipada em JSON Schema + função executora |
| Function calling | "Uso nativo de ferramentas" | Suporte da API no nível do provedor para emitir chamadas estruturadas em vez de prosa |
| Chamada de ferramenta (Tool call) | "O pedido do modelo para agir" | Um payload JSON com `id`, `name`, `arguments` emitido pelo modelo |
| Resultado de ferramenta (Tool result) | "O que a ferramenta retornou" | A saída do executor, encapsulada em uma mensagem de papel `tool` com id correspondente |
| Chamadas paralelas de ferramentas | "Muitas chamadas de uma vez" | Múltiplos objetos de chamada em um turno do modelo, independentes e ordenáveis por id |
| Modo estrito (Strict mode) | "JSON garantido" | Decodificação restrita que força a saída do modelo a validar contra o schema declarado |
| Ferramenta pura | "Ferramenta somente leitura" | Sem efeitos colaterais; segura para reexecutar |
| Ferramenta consequencial | "Ferramenta de ação" | Muta estado externo; exige portão de controle, auditoria ou confirmação do usuário |
| Loop de quatro passos | "O ciclo de chamada de ferramenta" | descrever → decidir → executar → observar |
| Host | "Runtime do agente" | O programa que mantém o registro de ferramentas, chama o modelo e executa o executor |

## Leitura adicional

- [OpenAI — Function calling guide](https://platform.openai.com/docs/guides/function-calling) — referência canônica para declarações de ferramentas e formatos de chamada no estilo OpenAI
- [Anthropic — Tool use overview](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview) — formato de blocos `tool_use` / `tool_result` do Claude
- [Google — Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling) — `functionDeclarations` e semântica de chamadas paralelas no Gemini
- [Model Context Protocol — Specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28) — a generalização atual, stateless e agnóstica de provedor da interface de ferramentas
- [JSON Schema — 2020-12 release notes](https://json-schema.org/draft/2020-12/release-notes) — o dialeto de schema que toda API moderna de ferramentas fala
