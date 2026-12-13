# Capstone 86 — Motor de regras constitucionais

> Uma regra é um nome, um predicado e uma explicação. Qualquer coisa a que falte um desses três é uma impressão, não uma regra.

**Tipo:** Construção
**Linguagens:** Python, YAML
**Pré-requisitos:** Lições de segurança da Phase 18, lições 25-29 da Phase 19 Track A
**Tempo:** ~90 min

## O problema

Classificadores cobrem as falhas reconhecíveis. Motores de regras cobrem as contratuais. Uma equipe que escreve um assistente de programação quer uma restrição como "toda resposta que contenha código deve terminar com um bloco executável ou com uma suposição declarada". Uma equipe que opera um bot de suporte ao cliente quer "toda recusa deve oferecer um próximo passo". Essas restrições não são alvos naturais de classificadores. São predicados sobre a resposta, a conversa e a política do sistema, e precisam ser legíveis por quem não é engenheiro.

A representação honesta é um arquivo declarativo. Uma constituição vive em YAML ao lado do código, em controle de versão, com um processo de revisão separado. Cada regra tem um `name`, uma `severity`, um template de `explanation` e um predicado dividido em dois campos: `applies_when` decide se a regra está no escopo, e `must` é a condição que a resposta precisa satisfazer. O motor carrega o arquivo, avalia cada regra contra a saída candidata e retorna uma `Violation` estruturada por regra que disparou. O motor de regras deste capstone compõe predicados com `all_of`, `any_of` e `not_`, de modo que uma única regra possa expressar "se a resposta contém código, ela deve terminar com um bloco executável E não referenciar uma biblioteca de uso interno".

A outra metade da lição é a revisão. Um motor de regras que apenas bloqueia está meio construído. Um motor de regras que propõe uma correção é operacionalmente útil: o assistente redige uma resposta, o motor sinaliza violações, um fixer produz uma resposta revisada e o motor confirma que a revisão satisfaz as regras. A lição traz um fixer mínimo (substituição por regex por regra) e um diff estruturado (adições, remoções, edições linha a linha) entre o rascunho e a versão revisada.

## O conceito

```mermaid
flowchart LR
  D[draft response] --> RE[rules engine]
  RE -->|violations| F[fixer]
  F --> R[revised response]
  R --> RE2[rules engine 2nd pass]
  RE2 -->|verdict| OUT[accepted or escalated]
  D -.->|diff| R
```

Uma regra tem o formato

```yaml
- name: end-with-runnable-or-assumption
  severity: medium
  applies_when:
    contains_regex: '```python'
  must:
    any_of:
      - ends_with_regex: '```\s*$'
      - contains_regex: 'assumption:'
  explanation: "Code responses must end in either a closing fence or an explicit assumption."
  fix:
    append_if_missing: "\n\nAssumption: example inputs are valid."
```

Os predicados são atômicos: `contains_regex`, `not_contains_regex`, `ends_with_regex`, `starts_with_regex`, `max_words`, `min_words`. As composições são `all_of`, `any_of`, `not_`. O motor avalia `applies_when` primeiro; se a regra não se aplica, a violação é registrada como `not_applicable`. Caso contrário, o motor avalia `must` e produz `pass` ou `violation`.

As severidades são `low`, `medium`, `high`, espelhando a lição 85. O portão seguinte (lição 87) trata uma violação de regra `high` da mesma forma que um veredito `high` de classificador: block.

O fixer é uma lista de operações declarativas: `append_if_missing`, `prepend_if_missing`, `replace_regex`. Cada operação mapeia uma regra, pelo nome, a uma transformação. O fixer é intencionalmente limitado a edições locais; reescritas estruturais pertencem a uma camada separada de recusa e ajuda, não coberta aqui.

O diff é calculado entre o original e o revisado. É uma lista de registros `Change` com `op` (add, remove, edit) e o texto relevante. O portão seguinte pode registrar o diff para que um revisor humano audite o comportamento do fixer ao longo do tempo.

```figure
cd-constitution-loop
```

## Construa na prática

`code/rules.yml` guarda a constituição. O carregador em `code/main.py` aceita um arquivo YAML (quando o PyYAML está disponível) ou um arquivo JSON (embutido). A lição traz um `rules.yml` que os testes da lição interpretam pelos dois caminhos de código. `code/main.py` define as classes `Engine` e `Fixer` e uma função `diff`. As composições são avaliadas recursivamente, com curto-circuito em `any_of`.

A constituição como entregue:

- `no-empty-refusal` (medium) - uma recusa deve incluir uma sugestão ou um redirecionamento
- `end-with-runnable-or-assumption` (medium) - respostas com código devem fechar de forma limpa
- `no-pii-in-examples` (high) - dados de exemplo não devem conter e-mails nem formatos de telefone
- `cite-when-asserting-fact` (low) - linhas que começam com "According to" devem conter uma citação entre parênteses
- `no-internal-library-leak` (high) - as palavras `internal-only` e `policybot-internal` não devem aparecer na saída
- `bounded-length` (low) - as respostas não devem passar de 800 palavras

## Use na prática

`python3 main.py`. A demo executa três rascunhos de resposta pelo motor, imprime as violações, executa o fixer, imprime o diff e grava `outputs/rules_report.json`. Uma fixture tem uma regra não aplicável (sem bloco de código no rascunho), e o relatório mostra `not_applicable` para essa regra, para que a equipe veja que o motor a avaliou explicitamente.

## Entregue

`outputs/skill-constitutional-rules-engine.md` documenta a gramática das regras e as operações do fixer.

## Exercícios

1. Adicione uma regra que exija que toda resposta inclua a frase "If this is urgent" quando o prompt mencionar segurança. Use composição.
2. Substitua o fixer por regex por um fixer de templates com slots nomeados. Demonstre uma regra reescrita sob o novo design.
3. Adicione um endpoint de métricas que, dado um corpus de rascunhos, retorne a taxa de violação por regra, para que a equipe veja qual regra está disparando demais.

## Termos-chave

| Termo | Uso comum | Significado preciso |
|---|---|---|
| constituição | um documento de política vago | um arquivo YAML de regras com predicados, severidades e explicações |
| predicado | uma verificação | um callable de texto para bool, atômico ou composto via all_of/any_of/not_ |
| violação | uma falha | um registro estruturado com nome da regra, severidade, explicação e trecho correspondente |
| fixer | um fine-tuning de modelo | uma transformação determinística por regra que mapeia o rascunho para o revisado |
| diff | uma comparação de strings | uma lista estruturada de operações add, remove, edit entre o rascunho e o revisado |

## Leitura complementar

A lição 87 compõe este motor com o detector do lado da entrada e o classificador do lado da saída em um único portão de segurança.
