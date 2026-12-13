---
id: harness-or-a-smarter-model
title: Construir o harness agora ou esperar modelo melhor
card: agents
kind: tradeoff
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [harness, model-capability, reliability, receipts, primitives]
minutes: 10
lessons: [phases/14-agent-engineering/31-agent-workbench-why-models-fail]
manuals: []
practice: []
cheatsheet: [agent-harness]
related: [agents/seven-surfaces-one-symptom-each, agents/vendor-patterns-to-primitives]
updated: 2026-11-03
---

A liderança quer pausar o trabalho no harness por dois trimestres e esperar a próxima geração de modelos, na tese de que um modelo melhor não vai precisar do andaime em volta. Defenda a posição contrária com evidências e diga qual parte do argumento deles está certa.

## Short answer

Hoje a engenharia que carrega o peso está ao redor do modelo, não dentro dele, e os números mostram isso. O mesmo modelo levou um agente de código de fora do top 30 para a quinta posição em um benchmark de terminal quando apenas o harness mudou, e um time que removeu 80 por cento das ferramentas do agente viu o sucesso subir de 80 por cento para 100 por cento. A maioria dos projetos corporativos de agentes que falham falha em torno do runtime, não do raciocínio. A liderança está certa de que modelos absorvem truques de harness ao longo do tempo, e é exatamente por isso que você constrói o harness a partir de primitivas que sobrevivem a uma troca de modelo.

## Full answer

### As evidências

| Observação | O que mudou | Resultado |
|---|---|---|
| Agente de código em benchmark de terminal | Apenas o harness, mesmo modelo | De fora do top 30 para a quinta posição |
| Agente de um time | Removeu 80 por cento das ferramentas | Taxa de sucesso de 80 por cento para 100 por cento |
| Agentes jurídicos | Apenas otimização de harness | Acurácia mais que dobrou |
| Projetos corporativos de agentes | Nada | 88 por cento falham em chegar à produção, com falhas em torno do runtime |
| Três frameworks abertos em benchmark | Nada | Cerca de 50 por cento de conclusão de tarefas |
| Um agente web em contexto longo | Contexto mais longo | De 40 a 50 por cento caiu para menos de 10 por cento, maioria loops infinitos e perda de objetivo |

As duas últimas linhas são o argumento contra esperar. Loops infinitos e perda de objetivo não são falhas de raciocínio. São ausência de orçamento de turnos, ausência de arquivo de estado e ausência de escopo.

### Do que o harness é feito

As sete superfícies são uma camada voltada ao usuário. Por baixo delas estão as primitivas que todo sistema confiável em produção já tem: funções, workers, triggers, um runtime, um barramento, filas, persistência de sessão e uma política de autorização. O loop do agente é um worker que consome eventos, chama funções, grava registros e emite triggers. Nada disso é específico desta geração de modelos, e nada disso desaparece quando o modelo melhora.

### O que a liderança acerta

Modelos realmente absorvem truques de harness. Um padrão que era truque de prompt há dois anos hoje é nativo, e o esquema de tokens de pensamento do loop original virou um canal de raciocínio. A afirmação honesta não é que o harness vence para sempre. É que hoje a carga está ao redor do modelo, e que as primitivas que você constrói para carregá-la são as mesmas de que você precisaria em qualquer sistema em produção, com modelo ou sem modelo.

### A proposta para a liderança

Construa as superfícies como primitivas, não como texto de prompt. Mantenha o estado, o escopo, o feedback, o gate e o handoff como arquivos e checagens que não sabem qual modelo está no loop. Quando o próximo modelo chegar, troque o modelo e mantenha as superfícies. O trabalho de harness não é uma aposta contra o modelo. É a parte do sistema que você preserva.

## Follow-ups

- **Level 3:** Qual das evidências é a mais fraca, e por quê? Expected: a taxa de falha corporativa, porque é um dado de pesquisa sem comparação controlada, enquanto a mudança de posição no benchmark manteve o modelo fixo.
- **Level 3:** Um modelo mais novo deixa de precisar do detector de repetição. O que você remove? Expected: nada ainda, porque o detector é um trigger mais uma função que custa pouco, e você só remove quando os dados de trace mostrarem que ele nunca dispara.
- **Level 4:** Como tornar o investimento no harness visível para a liderança a cada trimestre? Expected: rode o mesmo conjunto de tarefas com e sem as superfícies no modelo atual, reporte conclusão, violações de escopo e intervenções, e mostre a diferença.
- **Level 4:** Qual é a peça de harness com maior chance de ser absorvida pelos modelos em seguida? Expected: uma escolha bem justificada, como autocorreção em erros de ferramenta, com o argumento de que o modelo enxerga a observação e a superfície apenas a formata.

## Wrong answers

- "O modelo é o produto, então o harness é sobrecarga." O harness decidiu a posição no benchmark enquanto o modelo permaneceu o mesmo.
- "Uma janela de contexto maior vai resolver a perda de objetivo." O resultado em contexto longo na lição foi na direção oposta, com a conclusão caindo para menos de 10 por cento conforme o contexto cresceu.
- "Trabalho de harness é engenharia de prompt com outro nome." Prompting diz ao modelo o que você quer neste turno, e o harness carrega o trabalho entre turnos e sessões em arquivos e checagens.

## Taught in

A [lição por que modelos capazes ainda falham](../../../phases/14-agent-engineering/31-agent-workbench-why-models-fail/) reúne as evidências e reduz o harness a primitivas.
