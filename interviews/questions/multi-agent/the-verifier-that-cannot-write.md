---
id: the-verifier-that-cannot-write
title: Projete o verificador sem permissão de escrita
card: multi-agent
kind: design
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [verifier, read-only, shared-memory, provenance, verification-channel]
minutes: 12
lessons: [phases/16-multi-agent-and-swarms/13-shared-memory-blackboard]
manuals: []
practice: []
cheatsheet: [multi-agent, agent-failure-modes]
related: [multi-agent/a-number-that-never-existed]
updated: 2026-11-03
---

Você está adicionando um agente checador a uma equipe que compartilha uma memória. Um colega quer que o checador corrija entradas erradas diretamente, porque esse é o desenho mais simples. Especifique o checador: o que ele lê, o que pode escrever, para onde vão seus resultados e contra o que ele consegue ou não proteger. Defenda as restrições.

## Short answer

O checador lê a memória compartilhada como qualquer outro agente, busca novamente as fontes que as entradas citam e compara. Ele não tem permissão de escrita na memória compartilhada, apenas em um canal de verificação separado que um humano ou um agente de decisão lê. Ele não consegue impedir que uma entrada ruim seja escrita e pode ser enganado por uma entrada que não cita fonte, mas seus vereditos nunca se tornam um fato compartilhado. Um checador que escreve na memória é envenenado pela mesma memória que checa, e então seus vereditos levam o veneno adiante.

## Full answer

### A especificação

| Aspecto | Regra |
|---|---|
| Leituras | O pool inteiro, ou os tópicos assinados em um blackboard |
| Escritas | Nada na memória compartilhada, apenas entradas no seu próprio canal de verificação |
| Método | Para cada entrada com fonte citada, buscar a fonte de forma independente e comparar o conteúdo |
| Saída | Um achado por divergência com o id da entrada e o motivo, roteado para um humano ou agente de decisão separado |
| Efeito | O verificador não escreve nada no pool. O chamador pode anexar o achado à entrada como um alerta, como faz a demo da lição, mas o conteúdo da entrada não muda e uma correção é uma nova entrada que a substitui |

No código da lição, o verificador retorna uma lista de achados e nunca toca no pool. O chamador decide o que fazer com eles.

### Por que bloquear escritas no pool

Memória compartilhada é a única parte com estado do sistema, e é onde o envenenamento acontece. Um verificador que escreve se torna mais um escritor que pode errar. Pior, ele lê o pool no qual escreve, então um pool envenenado molda a visão do verificador, e as conclusões do verificador reentram no pool como novos fatos com a autoridade de uma checagem por trás. A separação quebra esse ciclo. O verificador pode ser enganado por uma entrada ruim, mas seus erros permanecem no seu canal.

### Por que não corrigir entradas no local

Uma correção no local destrói a trilha de auditoria. A regra da lição é append-only: uma correção é uma nova entrada que referencia a que substitui. Com o achado do verificador anexado, o registro mostra que um valor foi escrito, que uma checagem discordou e o que a checagem encontrou. Um leitor três passos depois consegue ver a disputa. Uma entrada sobrescrita não mostra nada.

### Contra o que ele protege e contra o que não protege

Ele pega uma entrada que cita uma fonte e não bate com ela, que é o caso de envenenamento. Não pega uma entrada sem citação, uma entrada cuja própria fonte está errada ou uma conclusão errada tirada corretamente de entradas sinalizadas. Para isso você precisa de proveniência para que afirmações sem citação tenham peso menor, diversidade de fontes e um agente de decisão que leia os achados.

### Como se encaixa no resto

Proveniência em cada escrita dá ao verificador algo para checar. O log append-only dá aos achados um lugar para se anexar. O canal de verificação dá à saída um leitor que não é o pool. As três mitigações formam um único desenho.

## Follow-ups

- **Level 3:** O verificador sinaliza uma entrada que o analista já usou. O que acontece com a entrada do analista? Expected: ela permanece no log, uma nova entrada pode substituí-la com o achado como motivo, e o relatório final traz a retratação.
- **Level 3:** Quantos verificadores você implanta? Expected: pelo menos um, e mais se o pool for particionado por tópicos, com cada verificador inscrito nos tópicos que consegue checar.
- **Level 4:** Como você mantém o acesso às fontes do verificador independente? Expected: ele busca na localização original com suas próprias ferramentas, não em um cache preenchido por um escritor, senão checa a entrada contra uma cópia dela mesma.
- **Level 4:** Qual métrica mostra que o verificador está fazendo trabalho útil? Expected: a proporção de escritas que são substituições e a proporção de entradas sinalizadas, lidas em conjunto, com uma taxa crescente de alertas como sinal precoce de um escritor que alucina.

## Wrong answers

- "Deixe o checador corrigir a entrada, já que ele tem a fonte." A correção sobrescreve a trilha de auditoria e dá ao checador um caminho de escrita que um pool envenenado pode voltar contra ele.
- "Um segundo agente revisor que lê o pool já basta." Um revisor que só lê o pool compara entradas entre si e herda os mesmos fatos envenenados; o verificador precisa buscar a fonte novamente.
- "Roteie os achados do verificador para o pool para que todos os agentes vejam." Os achados então viram fatos compartilhados, e um achado errado envenena o pool de uma nova forma; o achado no canal de verificação, indexado pelo id da entrada, é o sinal visível, não uma nova entrada no pool.

## Taught in

A [lição de memória compartilhada](../../../phases/16-multi-agent-and-swarms/13-shared-memory-blackboard/) especifica o verificador somente leitura e seu canal separado.
