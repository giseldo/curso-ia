---
id: locked-bounded-delegated
title: Escreva uma especificação que preserva julgamento
card: behavioral
kind: design
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [behavioral, design-review]
tags: [specification, decision-modes, proof, invariants]
minutes: 12
lessons: [phases/14-agent-engineering/51-write-specifications-that-preserve-judgment]
manuals: []
practice: []
cheatsheet: [agent-planning, delegation-feedback]
related: [behavioral/agent-decides-alone, behavioral/plan-you-would-reject]
updated: 2026-11-03
---

Você entrega uma tarefa a um agente de código, ou a um engenheiro novo, para adicionar uma etapa de diagnóstico somente leitura a uma ferramenta de incidentes. Da última vez o briefing tinha duas frases e o resultado adivinhou o sistema. Na vez anterior, o briefing era um design de doze páginas e o resultado transcreveu um erro dele. Como você escreve este?

## Short answer

Eu escrevo um contrato executável com seis superfícies: o resultado, os invariantes que sempre precisam valer, exemplos concretos, não objetivos, uma política de decisão e a prova exigida antes da conclusão. Toda decisão é marcada como travada, delimitada ou delegada por sua consequência e reversibilidade. A fronteira de escrita em produção fica travada, o orçamento de tempo da fonte de dados fica delimitado, e estrutura local e nomes ficam delegados com explicação exigida.

## Full answer

### Dois extremos ruins

Uma tarefa subespecificada faz o construtor adivinhar o sistema. Uma tarefa superespecificada faz o construtor transcrever um design que já pode estar errado. O meio-termo útil fixa invariantes e evidência e deixa abertas as escolhas reversíveis.

### As seis superfícies

| Superfície | Propósito |
|---|---|
| Resultado | O efeito observável |
| Invariantes | Condições que sempre precisam permanecer verdadeiras |
| Exemplos | Casos concretos que mostram intenção |
| Não objetivos | Comportamento adjacente excluído de propósito |
| Política de decisão | Quais escolhas são travadas, delimitadas ou delegadas |
| Prova | Evidência exigida antes da conclusão |

### Três modos de decisão

- Travada: o construtor não pode escolher. Compatibilidade pública, autoridade, segurança, custo irreversível, compromissos de produto.
- Delimitada: o construtor pode escolher dentro de limites explícitos. Orçamentos de busca, contagens de retentativas, dependências permitidas, uma família conhecida de interfaces.
- Delegada: o construtor assume a escolha e a explica. Estrutura local, nomes, refatorações reversíveis, detalhe de implementação.

"A implementação pode usar qualquer fonte somente leitura que responda dentro do orçamento de tempo" não é vago. É uma decisão delegada com fronteira e prova.

### Exemplos comprimem intenção

"Útil", "robusto" e "pronto para produção" não são executáveis. Um conjunto pequeno de casos normais, de borda, de falha e proibidos dá ao construtor e ao verificador o mesmo alvo. Exemplos não substituem invariantes; um caso passando não prova uma regra universal de segurança.

### A prova corresponde à afirmação

Um teste unitário prova um contrato de função local. Um teste de protocolo prova serialização e transporte. Uma jornada de navegador prova um caminho de interface. Um conjunto de replay prova comportamento em casos representativos. Um log de auditoria prova que fronteiras de autoridade se mantiveram. Não aceito uma camada inferior como prova de uma afirmação de camada superior.

## Follow-ups

- **Level 3:** Alguém muda a decisão de escrita em produção de travada para delegada. O schema aceita. Por que ainda está errado? Expected: o schema verifica formato, não risco de produto; uma escrita em produção é irreversível e altera autoridade, então permanece travada.
- **Level 3:** Uma contagem de retentativas é fixada em um número único no briefing. Isso é travado ou delimitado? Expected: delimitado é o modo melhor; o construtor pode escolher dentro de uma faixa declarada e a faixa carrega o motivo.
- **Level 4:** Três instruções de implementação descrevem o mesmo comportamento. Pelo que você as substitui? Expected: um invariante e dois exemplos, para que a intenção sobreviva a uma mudança de implementação.
- **Level 4:** Por que registrar o motivo por trás de cada escolha travada? Expected: para que um time futuro possa revisá-la quando a evidência mudar, sem arqueologia em threads antigas.

## Wrong answers

- "Especifique cada passo para nada dar errado." Um roteiro passo a passo transcreve os erros do autor e remove o julgamento que os pega.
- "Dê o objetivo e confie no construtor." Sem invariantes e prova, o construtor adivinha o sistema e o resultado não pode ser verificado.
- "Um teste unitário passando prova que a funcionalidade funciona." Um teste unitário prova um contrato local, não um caminho de interface ou uma fronteira de autoridade.

## Taught in

A [lição de especificação](../../../phases/14-agent-engineering/51-write-specifications-that-preserve-judgment/) traz as seis superfícies, os três modos de decisão e a regra de que a prova precisa corresponder à afirmação.
