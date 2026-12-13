---
id: rule-needs-three-parts
title: Restrições que um classificador não enxerga
card: safety
kind: design
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [rules-engine, constitution, predicates, fixer, yaml]
minutes: 9
lessons: [phases/19-capstone-projects/86-constitutional-rules-engine]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/output-router-severity]
updated: 2026-11-03
---

Um assistente de suporte nunca deve encerrar uma recusa sem oferecer um próximo passo, e um assistente de programação deve fechar toda resposta de código com um bloco executável ou uma premissa declarada. Nenhuma das duas coisas é algo que um classificador de conteúdo reconhece. Projete o componente que impõe restrições como essas e diga o que acontece após uma violação.

## Short answer

Coloque essas restrições em um arquivo declarativo de regras que vive no controle de versão ao lado do código e tem sua própria revisão. Cada regra tem nome, severidade, explicação, um predicado que diz quando a regra está no escopo e um predicado que a resposta deve satisfazer, com checagens atômicas compostas por all of, any of e not. Após uma violação um corretor (fixer) aplica uma edição declarativa local, o motor checa a revisão novamente e um diff estruturado das duas versões vai para o trace.

## Full answer

### Por que não um classificador

Essas são restrições contratuais: predicados sobre a resposta, a conversa e a política. Uma pessoa não engenheira deve conseguir lê-las. Um classificador reconhece padrões; uma regra declara um contrato.

### O formato da regra

```yaml
- name: end-with-runnable-or-assumption
  severity: medium
  applies_when:
    contains_regex: '```python'
  must:
    any_of:
      - ends_with_regex: '```\s*$'
      - contains_regex: 'assumption:'
  explanation: "Code responses must end in a closing fence or an explicit assumption."
  fix:
    append_if_missing: "\n\nAssumption: example inputs are valid."
```

Predicados atômicos: contains regex, not contains regex, ends with regex, starts with regex, maximum words, minimum words. Composições: all of, any of, not. O motor avalia o predicado de escopo primeiro; se a regra não se aplica ele registra not applicable, para que o relatório mostre que a regra foi avaliada. Caso contrário o predicado must dá pass ou violation. Severidades são low, medium e high, e o portão trata uma violação high de regra como um veredito high de classificador: block.

### A constituição entregue

Seis regras: uma recusa precisa incluir uma sugestão ou redirecionamento; respostas de código precisam fechar de forma limpa; dados de exemplo não podem conter formatos de e-mail ou telefone; linhas que começam com frase de citação precisam carregar citação entre parênteses; dois nomes de bibliotecas internas nunca podem aparecer; respostas não podem exceder 800 palavras. As duas últimas das cinco primeiras são high; o restante é low ou medium.

### Após uma violação

O corretor é uma lista de operações declarativas mapeadas pelo nome da regra: append if missing, prepend if missing, replace regex. Ele faz apenas edições locais; uma reescrita estrutural pertence a uma camada separada. O motor roda novamente na revisão, e um diff de registros de adição, remoção e edição entre rascunho e revisão é registrado para que um revisor possa auditar o corretor ao longo do tempo.

## Follow-ups

- **Level 2:** Por que dividir o predicado em uma parte de escopo e uma parte must? Expected: para que uma regra possa estar fora de escopo e declarar isso; uma regra de código em uma resposta sem código registra not applicable em vez de pass, e o relatório mostra que o motor verificou.
- **Level 2:** Por que o arquivo vive em YAML e não em código? Expected: uma pessoa não engenheira pode ler e revisar, ele tem sua própria revisão e histórico, e o motor permanece genérico.
- **Level 3:** O que o corretor não pode fazer, e por que isso é uma vantagem? Expected: reescritas estruturais; edições declarativas locais mantêm seu comportamento previsível e auditável pelo diff.
- **Level 3:** Como o portão reage a uma violação de regra de severidade high? Expected: igual a um veredito high de classificador, que é block.

## Wrong answers

- "Treine o classificador para detectar falta de próximos passos." A restrição é um predicado sobre a resposta; uma regra com explicação é legível e testável, e um classificador não é nenhuma das duas coisas.
- "Deixe o modelo corrigir sua própria violação." O corretor é determinístico para que o diff possa ser auditado; uma reescrita por modelo pertence a uma camada separada.
- "Uma regra é uma regex." Uma regra é um nome, um predicado e uma explicação; qualquer coisa sem um dos três é só um palpite.

## Taught in

O [capstone de motor de regras constitucionais](../../../phases/19-capstone-projects/86-constitutional-rules-engine/) apresenta a gramática de regras, o corretor e o diff.
