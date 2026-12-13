---
id: the-agent-loops-forever
title: "Este agente entrou em loop infinito: descubra o motivo"
card: agents
kind: debug
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, screen]
tags: [infinite-loop, turn-budget, stop-condition, observation, tool-error]
minutes: 10
lessons: [phases/14-agent-engineering/01-the-agent-loop, phases/19-capstone-projects/20-agent-harness-loop-contract, phases/15-autonomous-systems/10-claude-code-permission-modes]
manuals: []
practice: []
cheatsheet: [agent-harness, agent-failure-modes]
related: [agents/five-parts-of-an-agent-loop]
updated: 2026-11-03
---

Um engenheiro de plantão aciona você. Um agente de código está rodando há duas horas em uma tarefa que normalmente leva dez minutos. O trace mostra um comando de shell, um resultado e depois o mesmo comando de novo, repetidamente. Explique como encontrar a causa e o que você muda para que isso não possa acontecer novamente.

## Short answer

Leia o trace procurando o par de ação e observação que se repete, e então pergunte por que o modelo não reage à observação. As causas usuais são um erro que o loop nunca mostra ao modelo, uma observação que vem igual em todo turno e a falta de um orçamento de turnos. Corrija a causa e depois adicione as duas proteções que param qualquer loop futuro: um orçamento que cede o controle ao chamador e uma checagem de ação repetida com observação repetida.

## Full answer

### Encontre a causa

1. **Ache o par repetido.** Puxe os últimos vinte turnos e compare cada ação com a anterior. Um loop é uma ação mais observação que se repete sem mudança no buffer de mensagens entre elas.
2. **Verifique o que o modelo enxergou.** Se a ferramenta lançou uma exceção e o executor a capturou fora do loop, o modelo nunca recebeu uma observação. Ele então faz a única coisa que sabe: a mesma chamada. A regra da lição é que todo erro, incluindo um 400 de um serviço, deve voltar como uma string de observação.
3. **Verifique se a observação carrega informação.** Uma observação `ok` após uma escrita que não fez nada, ou um executor de testes que não imprime nada na falha, não dá ao modelo motivo para mudar o plano. O componente que formata a observação precisa incluir o código de saída e o final da saída.
4. **Verifique as condições de parada.** Um loop que termina apenas em uma chamada explícita de finish roda até o contexto encher quando o modelo nunca chama finish. Um loop sem orçamento de turnos roda até alguém acionar o plantão.

### Corrija para que o loop não se repita

- **Um orçamento de turnos por classe de tarefa.** Agentes rodam de 40 a 400 passos por tarefa, então escolha um limite para a classe, não um limite único para toda tarefa. No contrato do harness o orçamento não é um botão de abate. Quando um limite é atingido o loop dispara `on_budget_exceeded`, emite `budget.warn` e cede o controle ao chamador. O chamador estende o orçamento ou encerra a sessão.
- **Um detector de repetição.** O material sobre permissões descreve um classificador que vê a ação N+1 quase igual à ação N cinco vezes seguidas. Você não precisa de um modelo para o caso simples. Faça hash da ação e da observação, guarde os últimos hashes e pause quando um se repetir.
- **Erros como observações.** Roteie toda exceção pelo formatador para que o modelo consiga corrigir a chamada.
- **Parada sem chamada de ferramenta.** Quando um turno do assistente não contém nenhuma chamada de ferramenta, trate a execução como concluída.

### Prove a correção

Reproduza o trace salvo através do loop corrigido. O contrato do harness é uma máquina de estados determinística, então o mesmo log de eventos reentra no mesmo estado sem uma nova chamada ao modelo. A reprodução precisa pausar na repetição e emitir o evento de orçamento onde a execução antiga continuava rodando.

## Follow-ups

- **Level 2:** O modelo repete uma chamada porque a ferramenta retorna string vazia na falha. Quem é dono da correção? Expected: a camada que formata o retorno da ferramenta, que precisa adicionar o código de saída e o texto de erro para que a observação mude quando a chamada falha.
- **Level 3:** Por que o harness cede o controle no orçamento em vez de lançar exceção? Expected: ceder é um valor de retorno que o chamador consegue inspecionar e retomar, enquanto uma exceção perde o estado parcial e força um recomeço.
- **Level 3:** O detector de ações repetidas faz hash só da ação. Qual loop ele deixa passar? Expected: um loop em que a ação muda levemente a cada vez, como um contador em um argumento, enquanto a observação nunca muda, então faça hash da observação também.
- **Level 4:** O loop foi corrigido, mas o agente ainda rodou por duas horas antes de alguém notar. Qual é a superfície ausente? Expected: observabilidade, um orçamento de tempo de relógio com alerta e um trace que alguém consiga ler no passo 38 sem ler a execução inteira.

## Wrong answers

- "Aumente o máximo de turnos para que a tarefa consiga terminar." A tarefa não estava progredindo, então mais turnos só geram mais da mesma chamada.
- "Adicione uma linha no prompt dizendo para não se repetir." O modelo repetiu porque nunca viu o erro, e um prompt não consegue mostrar a ele o que o loop escondeu.
- "Mate o processo quando o orçamento for atingido." Matar perde o estado parcial, enquanto ceder o controle deixa o chamador inspecioná-lo, estender o orçamento ou encerrar a sessão com um handoff limpo.

## Taught in

A [lição do loop de agente](../../../phases/14-agent-engineering/01-the-agent-loop/) nomeia o orçamento de turnos e o formatador de observações, o [contrato de loop do harness de agente](../../../phases/19-capstone-projects/20-agent-harness-loop-contract/) transforma o orçamento em uma pausa controlada, e a [lição de modos de permissão](../../../phases/15-autonomous-systems/10-claude-code-permission-modes/) descreve o classificador de ações repetidas.
