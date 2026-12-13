---
id: correction-to-control
title: A mesma correção pela terceira vez
card: behavioral
kind: concept
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [behavioral]
tags: [feedback, controls, root-cause, agent-workbench]
minutes: 10
lessons: [phases/14-agent-engineering/46-turn-feedback-into-system]
manuals: []
practice: []
cheatsheet: [delegation-feedback, agent-workbench-ops]
related: [behavioral/retire-a-rule, behavioral/feedback-ratchet-owner]
updated: 2026-11-03
---

Pela terceira vez neste mês você disse a um agente de código para não editar o README do projeto durante uma mudança de funcionalidade. Em todas as vezes ele pediu desculpas e corrigiu a execução. Diga o que você faz agora, e por que a correção não é um prompt melhor.

## Short answer

Uma correção que vive no chat corrige uma execução. Eu trato a repetição como evidência sobre o sistema de trabalho: a fronteira de escopo não era executável. Encontro a causa por trás do sintoma e coloco um controle na camada mais cedo capaz de barrar a recorrência, que aqui é uma política de escopo ou permissão em vez de outro parágrafo nas instruções. O controle ganha um dono, uma verificação e uma data para revisar ou aposentar.

## Full answer

### Separe a causa do sintoma

"O agente editou o README" é um sintoma. A causa pode ser qualquer uma destas:

- a tarefa permitiu escritas na raiz do repositório;
- documentação foi tratada como segura por padrão;
- o plano juntou implementação e documentação em um único item;
- dois workers tinham posse sobreposta.

Cada causa pertence a um controle diferente. Uma regra que apenas repete o sintoma falha no próximo caso ligeiramente distinto.

### Promova para a camada eficaz mais cedo

| Falha recorrente | Destino durável |
|---|---|
| Resultado errado ou regressão | Teste ou avaliação |
| Ação fora de escopo ou insegura | Política de escopo ou permissão |
| Erro repetido de setup ou comando | Automação ou ferramenta |
| Erro repetido de formato de saída | Exemplo canônico mais validador |
| Convenção local ambígua | Instrução com verificação de cenário |
| Discordância de produto | Registro de decisão humana |

Controles mais cedo são mais baratos. Uma permissão que torna a escrita impossível é mais forte que um comentário de revisão que a pega depois, e um teste focado é mais forte que um parágrafo pedindo ao agente para lembrar.

### O registro

Para cada correção promovida eu registro o sintoma, a causa raiz, a consequência, a contagem de recorrências, o controle escolhido, como o controle é verificado, o dono e uma data para revisar ou aposentar. Nem toda preferência pontual é promovida. Recorrência ou consequência precisa justificar complexidade permanente.

### Por que não um prompt melhor

O prompt já estava claro três vezes. A falha é que a fronteira dependia de o agente ler e lembrar. Uma política que recusa a escrita não depende de memória.

## Follow-ups

- **Level 2:** Duas correções usam palavras diferentes para a mesma causa. Como evitar que virem duas regras? Expected: normalize-as para uma impressão digital estável da causa, para que colapsem em um único controle sem juntar falhas não relacionadas.
- **Level 2:** Uma falha de primeira vez apagou dados de clientes. Ela espera por recorrência? Expected: não; a ponderação por consequência permite promover na hora uma primeira ocorrência grave.
- **Level 3:** Quando você removeria o controle que adicionou? Expected: quando a arquitetura mudou, um controle executável mais forte o substituiu, a falha não voltou por uma janela significativa ou o controle bloqueia mais trabalho legítimo do que o risco que previne.
- **Level 3:** Qual é o menor sistema que você busca? Expected: o menor conjunto de controles que preserva o julgamento duramente conquistado, não o arquivo de instruções mais longo.

## Wrong answers

- "Adicione a regra em letras maiúsculas no topo das instruções." A instrução já existia; uma cópia mais alta ainda depende de o agente ler.
- "Promova toda correção para nada se perder." Controles se acumulam, entram em conflito e incham o contexto; promoção exige recorrência ou consequência.
- "O agente é o problema, troque de modelo." A fronteira não era executável; outro modelo encontra o mesmo controle ausente.

## Taught in

A [lição de feedback para sistema](../../../phases/14-agent-engineering/46-turn-feedback-into-system/) traz a tabela de destinos, o registro da catraca e as verificações de aposentadoria.
