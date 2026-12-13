---
id: design-a-research-team
title: Projete um sistema de pesquisa com líder e workers
card: multi-agent
kind: take-home
level: 4
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [take-home, system-design]
tags: [supervisor, shared-memory, verifier, circuit-breaker, observability]
minutes: 60
lessons: [phases/16-multi-agent-and-swarms/05-supervisor-orchestrator-pattern, phases/16-multi-agent-and-swarms/13-shared-memory-blackboard, phases/16-multi-agent-and-swarms/23-failure-modes-mast-groupthink]
manuals: []
practice: []
cheatsheet: [multi-agent, research-agent-pipeline, agent-failure-modes]
related: [multi-agent/why-a-fresh-context-wins, multi-agent/the-verifier-that-cannot-write, multi-agent/the-retry-storm]
updated: 2026-11-03
---

Take-home. Projete um sistema de pesquisa no qual um agente líder planeja e vários workers buscam em paralelo, para um produto onde usuários fazem perguntas abertas e esperam uma resposta com citações. Entregue um documento de design com os prompts do líder e dos workers em linhas gerais, a memória compartilhada, os modos de falha esperados e a mitigação para cada um, os limites operacionais e o modelo de custos. Diga o que você cortaria se o orçamento caísse pela metade.

## Short answer

O líder decompõe a pergunta em subperguntas, escala o número de workers conforme a complexidade da questão e sintetiza os resumos dos workers sem ler fontes brutas. Cada worker tem contexto limpo, escopo explícito, timeout em cerca do dobro do tempo mediano de execução e limite de tokens. O estado compartilhado traz proveniência em cada entrada, é append-only e é checada por um verificador somente leitura que busca fontes novamente e reporta em seu próprio canal. Toda chamada externa fica atrás de um circuit breaker, o sistema é implantado com versões lado a lado e o modelo de custos afirma de saída que o padrão gasta cerca de 15 vezes os tokens de um único agente.

## Full answer

### O líder

- Esboço de prompt: decompor, delegar, sintetizar, nunca pesquisar diretamente.
- Escalar esforço à consulta: uma pergunta simples recebe um agente e poucas chamadas de ferramenta, e uma complexa recebe mais de dez workers. O líder estima isso, não o chamador.
- Decompor amplamente primeiro e depois disparar workers mais profundos onde uma sub-resposta justificar.
- Síntese com proveniência: cada afirmação na resposta nomeia o worker e a fonte de onde veio.
- Tratamento de conflitos: quando dois workers retornam fatos contraditórios, pergunte novamente com uma questão mais estreita ou exponha a divergência, nunca escolha em silêncio.

### Os workers

- Esboço de prompt: uma subpergunta, as fontes a preferir, o que está fora de escopo, o formato de saída.
- Contexto limpo por worker, para que os tokens de planejamento do líder nunca entrem na janela de um worker.
- Timeout em cerca do dobro do tempo mediano de execução do worker, após o qual o líder dispara novamente com escopo mais estreito ou prossegue sem o resultado.
- Limite rígido de tokens por worker, da ordem de dez vezes a entrada esperada de síntese, para que um worker descontrolado não consuma o orçamento.

### Memória compartilhada

- Cada entrada carrega o autor, o timestamp, o hash do prompt e a fonte que cita.
- O log é append-only; uma correção substitui e referencia a entrada que troca.
- Um verificador somente leitura busca novamente as fontes citadas, sinaliza divergências e escreve apenas em um canal de verificação que o líder e um humano leem.
- Monitore a proporção de escritas que são substituições como sinal precoce de um escritor alucinando.

### Modos de falha e mitigações

| Falha esperada | Mitigação |
|---|---|
| O líder decompõe a pergunta errada | Registre a decomposição e compare-a com a pergunta do usuário antes de os workers iniciarem |
| Workers exploram demais | Escopo explícito, timeout e limite de tokens |
| Dois workers discordam | Detecte por afirmações canonizadas por subpergunta; pergunte novamente ou exponha |
| Envenenamento de memória | Proveniência, append-only, verificador somente leitura |
| Tempestade de retentativas contra serviço de busca ou fetch | Circuit breakers que abrem entre 5 e 10 por cento de taxa de erro e orçamentos de retentativa limitados |
| Resposta errada silenciosa | Um conjunto golden de perguntas com respostas conhecidas, executado semanalmente, e revisão humana amostral |

### Operações

- Rastreie o plano do líder, as invocações de ferramenta de cada worker e a síntese, para que uma resposta errada possa ser rastreada até um worker e uma fonte.
- Implante novas versões ao lado das antigas e deixe perguntas de longa duração terminarem na versão em que começaram.
- Execute a auditoria de modos de falha a cada trimestre em uma amostra de cerca de 1000 traces e ranqueie mitigações por falhas removidas.

### Modelo de custos

Declare o multiplicador medido: o padrão custa cerca de 15 vezes os tokens de um único agente, e cerca de 80 por cento da variância de qualidade em um benchmark de navegação é explicada pelo uso de tokens. Reporte tokens e tempo de relógio ao lado da qualidade da resposta para cada classe de pergunta.

### Com metade do orçamento

Mantenha a regra de escala do líder e eleve a complexidade que uma pergunta precisa atingir antes de o líder adicionar workers, para que mais perguntas vão para um agente só. Mantenha proveniência e o verificador, porque são baratos e protegem a resposta citada. Corte a contagem de workers por pergunta antes de cortar o verificador e corte rodadas de debate por completo.

### O que avaliamos

Os prompts esboçados, o esquema de memória com campos de proveniência, a tabela de falhas com uma mitigação por linha, os três limites operacionais com o motivo de cada número e uma seção de custos que mostra o multiplicador em vez de escondê-lo.

## Follow-ups

- **Level 3:** Por que o líder nunca lê fontes brutas, mesmo para checar um worker? Expected: a janela dele é para planejamento e síntese, e a checagem pertence ao verificador, que busca a fonte novamente sem escrever no pool.
- **Level 3:** Um worker retorna um resumo sem fonte. O que o desenho faz com isso? Expected: a proveniência marca a entrada como não citada, o líder dá peso menor e o verificador não consegue checar, então a resposta a omite ou a rotula.
- **Level 4:** Qual único componente você manteria se pudesse manter apenas um além do líder e dos workers? Expected: o verificador somente leitura com proveniência, porque uma resposta citada que está errada é a falha à qual o produto não sobrevive.
- **Level 4:** Como você sabe que o sistema ainda está funcionando no próximo trimestre? Expected: o conjunto golden executado semanalmente, as taxas de substituição e de alertas, a taxa de concordância entre workers paralelos e a revisão trimestral.

## Wrong answers

- "Dê a cada worker a conversa completa para que ele tenha contexto." Isso desperdiça a vantagem do contexto limpo e copia o planejamento do líder para dentro de cada janela.
- "Deixe o líder resolver conflitos escolhendo a resposta mais bem escrita." Uma escolha silenciosa esconde a divergência do usuário, e o desenho precisa perguntar novamente ou expor o conflito.
- "Pule o verificador, porque o líder já lê os resumos dos workers." O líder compara resumos entre si, não com as fontes, e resumos compartilhados podem compartilhar uma alucinação.

## Taught in

A [lição do padrão supervisor](../../../phases/16-multi-agent-and-swarms/05-supervisor-orchestrator-pattern/) apresenta o líder, os workers e os limites, a [lição de memória compartilhada](../../../phases/16-multi-agent-and-swarms/13-shared-memory-blackboard/) traz os campos de proveniência e o checador somente leitura, e a [lição de modos de falha](../../../phases/16-multi-agent-and-swarms/23-failure-modes-mast-groupthink/) traz o circuit breaker e a auditoria.
