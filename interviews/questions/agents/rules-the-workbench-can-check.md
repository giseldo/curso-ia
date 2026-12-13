---
id: rules-the-workbench-can-check
title: Transforme tenha cuidado em regra que um verificador pontua
card: agents
kind: design
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, system-design]
tags: [agent-rules, executable-constraints, severity, rule-expiry, definition-of-done]
minutes: 12
lessons: [phases/14-agent-engineering/33-instructions-as-executable-constraints]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops]
related: [agents/router-or-manual]
updated: 2026-11-03
---

Um arquivo de instruções diz ao agente para ter cuidado, testar bem e perguntar se tiver dúvida. Três dias depois, o agente entrega uma mudança sem testes, escreve em um diretório que não deveria tocar e nunca faz uma pergunta. Redesenhe essas instruções para que um runtime consiga aplicá-las e um revisor consiga pontuá-las.

## Short answer

Reescreva cada desejo como uma regra com um slug, uma categoria, uma descrição de uma linha e uma função de checagem nomeada. Cinco categorias cobrem a maioria das regras: inicialização, proibido, definição de pronto, incerteza e aprovação. Dê a toda regra uma severidade de bloqueio, aviso ou informação, para que o runtime recuse apenas no bloqueio. Mantenha as regras em um arquivo markdown com uma regra por título, para que a revisão veja cada alteração.

## Full answer

### De desejos para regras

| Desejo | Categoria | Regra | Checagem |
|---|---|---|---|
| Tenha cuidado | Proibido | Nunca edite o script de release ou configuração de produção | Uma checagem de diff contra globs proibidos |
| Teste bem | Definição de pronto | O comando de aceitação sai com zero, e o log de feedback guarda o registro | Uma leitura dos registros de feedback |
| Pergunte se tiver dúvida | Incerteza | Abra uma nota de pergunta em vez de chutar quando uma suposição não tiver respaldo em arquivo | Uma checagem de que existe nota de pergunta quando o arquivo de estado lista suposição sem fonte |
| Tenha cuidado | Aprovação | Qualquer nova dependência ou escrita em produção precisa de aprovação humana | Uma checagem de que o registro de aprovação existe antes da ação |
| Tenha cuidado | Inicialização | O arquivo de estado existe e está atualizado antes de o trabalho começar | Uma checagem de arquivo no início da sessão |

Uma regra que não se encaixa em uma das cinco categorias geralmente quer ser duas regras. Force a divisão.

### Severidade na hora de escrever

Cada regra carrega `block`, `warn` ou `info`. O verificador reporta as três. O runtime só recusa em `block`. Marcar na hora de escrever força a calibração desde o início, porque times que começam com toda regra como bloqueio rígido depois as enfraquecem sob pressão de prazo sem deixar registro. Uma sobreposição de regra bloqueante vai para um log de auditoria assinado através do gate de verificação.

### Expiração como função forçante

Toda regra carrega uma data de expiração, 90 dias a partir da criação por padrão. O verificador avisa quando uma regra teve zero violações por 60 dias seguidos. Na revisão seguinte o time a mantém com uma justificativa, rebaixa para info ou apaga. Uma grande implantação de revisão na lição, com 131,246 execuções de revisão em 5,169 repositórios em 30 dias, descobriu que conjuntos de regras com expiração explícita ficaram abaixo de 30 regras por repositório, enquanto conjuntos sem expiração cresceram além de 80 regras que na maioria nunca disparavam.

### Fonte e cache

O arquivo markdown é a fonte editada. Um arquivo de lock em JSON é o cache que o verificador lê no caminho crítico, regenerado por um hook de pré-commit. O diff do markdown é revisável, e o parse fica fora de cada turno.

### Regras e guardrails de runtime

Guardrails de framework aplicam regras durante um turno. O arquivo de regras é o contrato legível por humanos que esses guardrails implementam, e o verificador prova no CI que o runtime fez a coisa certa. Você precisa dos dois.

## Follow-ups

- **Level 2:** Por que apagar uma regra obsoleta em vez de comentá-la? Expected: o workbench é a fonte da verdade, e uma regra comentada é uma regra que o agente ainda pode ler enquanto o verificador a ignora.
- **Level 3:** Uma regra diz para seguir um guia de estilo publicado. Por que ela falha no design? Expected: ela não tem comando de imposição, então o agente pode inventar conformidade, e a correção é pareá-la com o comando exato de lint.
- **Level 3:** De onde a checagem de incerteza tira seu sinal? Expected: do arquivo de estado, que lista suposições, e das notas de pergunta, então uma suposição sem fonte e sem nota é uma violação.
- **Level 4:** Como o conjunto de regras permanece portável entre três produtos de agente? Expected: o arquivo é markdown mais nomes de função, então cada runtime registra as mesmas checagens como seus próprios guardrails ou interrupções enquanto o arquivo continua sendo o contrato.

## Wrong answers

- "Torne toda regra um bloqueio rígido para que o agente a leve a sério." Times enfraquecem bloqueios em silêncio sob pressão de prazo, e um conjunto em que tudo bloqueia termina sem nada aplicado.
- "Mantenha as regras no prompt, onde o modelo as lê." O modelo as lê e mesmo assim não consegue checá-las, enquanto uma função de checagem nomeada dá ao runtime e ao revisor o mesmo veredito.
- "Regras são permanentes porque vieram de incidentes." Uma regra que nunca dispara ainda custa atenção, então a expiração força uma revisão que mantém, rebaixa ou apaga com justificativa.

## Taught in

A [lição de restrições executáveis](../../../phases/14-agent-engineering/33-instructions-as-executable-constraints/) converte o arquivo de regras em checagens e pontua uma execução contra ele.
