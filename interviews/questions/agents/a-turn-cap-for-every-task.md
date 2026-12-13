---
id: a-turn-cap-for-every-task
title: "Um limite de turnos para toda tarefa: qual número dar"
card: agents
kind: estimate
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [turn-budget, task-class, budgets, wall-clock, cost-cap]
minutes: 8
lessons: [phases/14-agent-engineering/01-the-agent-loop, phases/15-autonomous-systems/10-claude-code-permission-modes]
manuals: []
practice: []
cheatsheet: [agent-harness, autonomous-agents]
related: [agents/the-agent-loops-forever, agents/pick-the-permission-mode]
updated: 2026-11-03
---

O time de produto quer um único número máximo de turnos que se aplique a toda execução do seu agente. O agente lida com edições de uma linha, refatorações em vários arquivos e execuções autônomas que operam um computador por horas. Qual número você entrega a eles e como você o defende?

## Short answer

Não existe um número único, e a estimativa mostra o porquê. Agentes rodam de 40 a 400 passos por tarefa, e uma tarefa de uso de computador roda dezenas a centenas de passos como caso normal. Um teto que serve para uma edição de uma linha interrompe toda refatoração, e um teto que serve para uma execução autônoma deixa uma edição travada gastar centenas de turnos. Estabeleça um teto para cada categoria de tarefa, calibre cada um pela distribuição dos traces de execuções bem-sucedidas nessa classe e combine cada limite com um orçamento de tempo de relógio e um teto de custo.

## Full answer

### Por que um único número falha

| Classe de tarefa | Duração normal | Efeito de um limite único |
|---|---|---|
| Edição de uma linha | Poucos turnos | Um limite alto deixa uma execução travada queimar centenas de turnos antes de alguém notar |
| Refatoração multiarquivo | Dezenas de turnos | Um limite baixo encerra a execução com metade dos arquivos alterados |
| Uso autônomo de computador | Dezenas a centenas de passos | Um limite baixo torna o modo inutilizável |

A regra da lição é escolher um limite que caiba na classe de tarefa, não um tamanho único para tudo.

### Como definir cada limite

1. Puxe os traces da classe e leia a contagem de turnos das execuções que passaram pelo gate.
2. Defina o limite acima da execução aprovada mais longa com uma margem, e abaixo do ponto em que os traces mostram ações repetidas.
3. Trate o limite como uma pausa controlada, não como um abate. Quando o loop chega nele, o chamador enxerga o estado parcial e decide se estende.
4. Revise os limites quando os traces mudarem. Um modelo novo ou uma ferramenta nova muda a distribuição.

### Os outros dois orçamentos

Um limite de turnos sozinho deixa passar dois formatos de falha. Uma execução pode gastar poucos turnos e muito tempo de relógio, esperando ferramentas lentas. Uma execução pode gastar poucos turnos e muito dinheiro, com contextos longos em um modelo caro. O modo autônomo na lição entrega um limite de turnos, um teto em dólares que aborta a sessão e limites de contagem de ações por ferramenta. Uma execução autônoma de 24 horas precisa dos três, mais uma allowlist, e cada número precisa de uma justificativa por escrito.

### O que dizer ao time de produto

Entregue a eles uma tabela, não um número: uma linha por classe de tarefa com o limite de turnos, o orçamento de tempo de relógio, o teto de custo e os limites por ferramenta, além dos dados de traces de onde cada linha saiu. Ofereça um valor padrão para tarefa não classificada, definido baixo, para que uma tarefa desconhecida pause cedo e um humano decida.

## Follow-ups

- **Level 2:** Uma execução atinge o limite com a tarefa quase pronta. O que acontece? Expected: o loop pausa com motivo de orçamento, o chamador inspeciona o estado parcial e decide estender o orçamento ou encerrar a sessão com um handoff.
- **Level 2:** Por que o limite padrão de reserva para uma tarefa sem classe deve ser pequeno? Expected: uma tarefa desconhecida é a que tem maior chance de entrar em loop, e uma pausa cedo custa uma decisão humana enquanto uma pausa tardia custa horas.
- **Level 3:** Como diferenciar uma execução longa de uma execução travada antes do limite? Expected: um detector de repetição sobre os hashes de ação e observação, para que cinco ações quase idênticas seguidas pausem a execução cedo.
- **Level 3:** Os traces de uma classe mostram dois agrupamentos na contagem de turnos. O que isso indica? Expected: a classe na verdade são duas classes, e cada uma precisa do seu próprio limite.

## Wrong answers

- "Defina o limite alto para nenhuma tarefa legítima ser cortada." Um limite alto em uma classe de tarefa curta deixa uma execução travada gastar centenas de turnos, e o objetivo do limite é justamente pegar a execução travada.
- "Defina baixo e deixe o usuário tentar de novo." Um limite baixo em uma refatoração encerra toda execução pela metade, e tentar de novo começa do zero.
- "O limite de turnos basta, porque turnos são o que custa dinheiro." Turnos são apenas um eixo, e uma execução pode ser lenta no tempo ou cara em tokens com poucos turnos.

## Taught in

A [lição do loop de agente](../../../phases/14-agent-engineering/01-the-agent-loop/) define o limite por classe de tarefa, e a [lição de modos de permissão](../../../phases/15-autonomous-systems/10-claude-code-permission-modes/) combina isso com um teto de custo e limites por ferramenta.
