---
id: tool-call-security-rules
title: Projete o executor por trás das chamadas de ferramentas
card: prompting-structured-output
kind: design
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [function-calling, security, allowlist, sandbox, argument-validation]
minutes: 15
lessons: [phases/11-llm-engineering/09-function-calling]
manuals: []
practice: [tool-call-parser]
cheatsheet: [tool-calling]
related: [prompting-structured-output/tool-description-is-a-prompt, prompting-structured-output/structured-output-vs-function-call]
updated: 2026-11-03
---

Projete a camada de execução para um agente que pode consultar um banco de dados, rodar pequenos trechos de código e ler arquivos em nome de um usuário. O modelo decide qual ferramenta chamar. Quais regras o executor aplica, e o que ele nunca faz?

## Short answer

O executor nunca passa SQL ou texto de shell gerado pelo modelo direto para um sistema. Ele expõe uma allowlist de funções nomeadas com parâmetros tipados, valida todo argumento contra o schema antes da execução, sanitiza resultados de ferramentas antes de retornarem ao modelo e limita o número de chamadas por conversa de 10 a 20. Para código, um filtro em processo é um recurso didático e não uma fronteira; código não confiável roda em um processo separado ou contêiner.

## Full answer

### As cinco regras

1. **Nunca passe SQL gerado para o banco de dados.** O modelo pode produzir e produzirá instruções destrutivas e injeções. O exercício da lição molda a ferramenta para aceitar um nome de tabela e condições de filtro, com as tabelas em uma allowlist e os operadores restritos a um conjunto pequeno; seu código monta a query.
2. **Faça allowlist das funções.** O modelo chama apenas o que você define. Se existem cinquenta funções internas, exponha as cinco que o usuário precisa. Nunca construa uma ferramenta genérica de chamada por nome.
3. **Valide os argumentos.** Verifique campos obrigatórios, campos desconhecidos, tipos e pertencimento a enum contra o schema antes da execução; um nome de cidade pode carregar uma string de injeção.
4. **Sanitize os resultados.** Um resultado de ferramenta volta para o prompt literalmente, então remova chaves, dados pessoais e erros internos, e trate instruções dentro de um resultado como envenenamento de ferramenta (tool poisoning).
5. **Limite as chamadas.** Um laço pode chamar uma ferramenta centenas de vezes; de 10 a 20 chamadas por conversa é a faixa da lição, com uma contagem limitada de retentativas por chamada que falha.

### A ferramenta de arquivos

Rejeite qualquer caminho com referência ao diretório pai ou barra inicial, e retorne um erro estruturado com a lista de arquivos que existem. O formato do erro importa: uma mensagem, um código e sugestões permitem ao modelo corrigir seus argumentos; uma resposta vazia ou uma falha genérica não.

### A ferramenta de código

Uma blocklist de substrings lê o código como texto e deixa passar qualquer coisa que não esteja literalmente soletrada. Fazer o parse do código em uma árvore sintática permite à guarda rejeitar imports, acesso a atributos dunder e nomes inseguros por estrutura. Mesmo assim, a guarda compartilha o interpretador com o código que executa, e um chamador determinado encontra objetos alcançáveis. Produção roda código não confiável em um processo separado com privilégios reduzidos, em um sandbox ou em um runner hospedado, para que um escape caia em uma caixa descartável.

### O que o modelo nunca faz

Ele nunca executa nada. Ele emite um nome e argumentos. Tudo depois disso é seu código, e toda regra acima mora lá.

## Follow-ups

- **Level 3:** Por que uma lista de bloqueio por texto não basta para a ferramenta de código? Expected: ela casa grafia, não estrutura; uma árvore sintática analisada rejeita imports, acesso dunder e nomes inseguros por formato, e mesmo ela compartilha o interpretador com o código.
- **Level 3:** Como você molda a ferramenta de banco de dados para o modelo nunca escrever SQL? Expected: aceite um nome de tabela e condições de filtro, faça allowlist das tabelas, restrinja os operadores e monte a query no seu código.
- **Level 4:** O que é tool poisoning e onde fica o controle? Expected: resultados que carregam instruções para o modelo; sanitize todo resultado antes que ele retorne, e remova dados sensíveis como chaves e erros internos.
- **Level 4:** O agente entra em loop em uma ferramenta que falha. O que o para? Expected: um número máximo de chamadas por conversa, de 10 a 20 na lição, erros estruturados que deixam o modelo corrigir seus argumentos, e um limite de retentativas de cerca de 3 por chamada.

## Wrong answers

- "O modelo se comporta bem, parametrize depois." O modelo pode gerar e gerará queries destrutivas ou injeções; a regra é nunca repassar o SQL dele direto.
- "Uma ferramenta genérica que roda qualquer função é mais simples." A allowlist é a regra: exponha as cinco funções que o usuário precisa, não todas as cinquenta.
- "O filtro de código bloqueia imports, então é seguro." Ele compartilha o interpretador com o código que executa; produção usa um processo separado ou contêiner.

## Taught in

A lição [chamadas de função](../../../phases/11-llm-engineering/09-function-calling/) estabelece as cinco regras de segurança, constrói o validador de argumentos e as guardas de arquivo e código, e define o orçamento de chamadas.
