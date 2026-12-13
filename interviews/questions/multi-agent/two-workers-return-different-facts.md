---
id: two-workers-return-different-facts
title: Dois workers retornaram fatos diferentes, saiu só um
card: multi-agent
kind: debug
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [synthesis-conflict, supervisor, provenance, worker-timeout, scope]
minutes: 12
lessons: [phases/16-multi-agent-and-swarms/05-supervisor-orchestrator-pattern]
manuals: []
practice: []
cheatsheet: [multi-agent, research-agent-pipeline]
related: [multi-agent/why-a-fresh-context-wins]
updated: 2026-11-03
---

Em um sistema de pesquisa com líder e workers, dois workers responderam subperguntas sobrepostas com números que se contradizem. O relatório final contém um dos números e nenhuma menção ao outro. O usuário encontrou o segundo número em uma fonte e pergunta por que o relatório o escondeu. Onde o sistema falhou e o que você muda?

## Short answer

O líder resolveu um conflito de síntese escolhendo um lado em silêncio, o que a lição chama de pior falha desse padrão, porque o usuário nunca fica sabendo que houve discordância. Duas causas anteriores tornaram isso provável: a decomposição deu aos dois workers o mesmo terreno, e nenhum worker tinha um escopo que o impedisse de invadir o território do outro. A correção é um líder que detecta contradição entre saídas de workers e ou pergunta novamente com uma questão mais estreita ou escreve a discordância na resposta, além de proveniência em cada afirmação sintetizada.

## Full answer

### Três modos de falha no padrão

| Falha | O que aconteceu aqui |
|---|---|
| O líder alucina o plano | Subperguntas se sobrepuseram, então dois workers pesquisaram o mesmo fato |
| Workers exploram demais | Um worker sem fronteira de escopo vagou além de sua pergunta para a de outro |
| Conflito de síntese | Dois fatos contraditórios chegaram, e o líder escolheu um sem nota |

O terceiro é o que o usuário viu. Os dois primeiros o fizeram acontecer.

### Detecte o conflito sem um modelo

A lição pergunta como detectar contradição sem uma chamada de modelo. Canonize as afirmações: extraia cada número com sua unidade e a entidade que descreve, indexe por subpergunta e compare. Dois valores diferentes sob uma mesma chave são um conflito. Para afirmações não numéricas, sinalize uma chave apenas quando os dois workers declararem afirmações diferentes. Fontes citadas diferentes por si só não são um conflito. Deixe o líder tratar uma chave sinalizada.

### O que o líder faz com um conflito

1. **Perguntar novamente.** Dispare um worker em uma pergunta mais fechada focada na discordância, o que adiciona uma rodada.
2. **Expor.** Escreva ambos os valores na resposta com suas fontes e diga que eles divergem.
3. **Nunca escolher em silêncio.** Um valor escolhido sem nota é a falha do enunciado.

### Evite a sobreposição

Decomponha amplamente primeiro e estreite depois, e dê a cada worker um escopo explícito no prompt: a subpergunta, o que está fora de escopo e as fontes a preferir. Adicione um timeout de worker em cerca do dobro do tempo mediano de execução e um limite de tokens por worker, para que um worker que vagueie seja cortado e o líder dispare novamente com uma pergunta mais estreita ou prossiga sem ele.

### Proveniência na síntese

Cada afirmação na resposta final carrega o worker e a fonte de onde veio. Isso torna o segundo número escondido impossível, porque uma afirmação com duas fontes mostra dois valores, e transforma o post-mortem em uma leitura do trace em vez de um chute.

## Follow-ups

- **Level 3:** Por que uma escolha silenciosa é pior do que uma escolha errada com nota? Expected: uma discordância anotada permite que o leitor cheque as fontes, enquanto uma escolha silenciosa apresenta um fato não resolvido como pacífico.
- **Level 3:** Perguntar novamente adiciona uma rodada e a meta de latência é apertada. O que você faz? Expected: exponha a discordância na resposta em vez de perguntar novamente e registre a chave para uma execução posterior.
- **Level 4:** Como você testa o detector de conflitos? Expected: alimente-o com saídas de workers com uma contradição plantada em uma chave e valores coincidentes nas outras, e verifique se exatamente aquela chave é sinalizada.
- **Level 4:** Os dois workers concordam e ambos estão errados. O que pega isso? Expected: nada no líder, porque concordância não é corretude, então um verificador independente com acesso próprio às fontes precisa checar a afirmação.

## Wrong answers

- "Adicione uma regra ao prompt do líder dizendo para ter cuidado com números." O líder não sabia que existia um conflito, e um prompt não compara saídas de workers.
- "Confie no worker com maior confiança." Confiança não é corretude, e o usuário ainda nunca fica sabendo que houve discordância.
- "Rode três workers por subpergunta e tome a maioria." Uma maioria pode errar junta, isso triplica o custo, e a sobreposição que causou o conflito permanece no plano.

## Taught in

A [lição do padrão supervisor](../../../phases/16-multi-agent-and-swarms/05-supervisor-orchestrator-pattern/) nomeia o conflito de síntese e o timeout e limite de tokens do worker.
