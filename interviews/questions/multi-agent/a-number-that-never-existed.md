---
id: a-number-that-never-existed
title: Um número inexistente chegou ao relatório final
card: multi-agent
kind: debug
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-breadth]
tags: [memory-poisoning, shared-state, provenance, append-only, verifier]
minutes: 10
lessons: [phases/16-multi-agent-and-swarms/13-shared-memory-blackboard]
manuals: []
practice: []
cheatsheet: [multi-agent, agent-failure-modes]
related: [multi-agent/two-workers-return-different-facts]
updated: 2026-11-03
---

Três agentes compartilham uma memória em uma tarefa de pesquisa. Um agente de recuperação lê uma página e escreve que um estudo encontrou uma melhoria de 42 por cento. A página diz 4.2 por cento. Um sumarizador se baseia nessa entrada, um analista recomenda a adoção com base na força desse número e o relatório final o cita. Nenhum agente travou e nenhum teste falhou. Como essa falha é chamada, por que ela é estrutural e quais são as três mudanças que a impedem?

## Short answer

Isso é envenenamento de memória (memory poisoning). A alucinação de um agente entrou no estado compartilhado e todos os agentes seguintes a leram como um fato verificado, transformando o erro em evidência à medida que avançava. É estrutural porque qualquer memória compartilhada sem proveniência e sem um verificador independente fará isso eventualmente. As três mudanças são proveniência em cada escrita, um log append-only em que correções substituem em vez de sobrescrever, e pelo menos um auditor somente leitura que busca as fontes novamente e reporta em um canal separado.

## Full answer

### Por que é pior do que uma falha com crash

Sem estado compartilhado, o erro do agente de recuperação permanece no seu próprio contexto, e um agente seguinte que buscar a página novamente pode pegá-lo. Com estado compartilhado, o contexto do primeiro agente se torna o contexto de todos. O sintoma é uma degradação lenta da acurácia, não uma falha explícita. Quando um humano percebe, a cadeia de raciocínio já tem vários passos de profundidade e a causa raiz é uma das primeiras entradas gravadas. A lição coloca essa família em segundo lugar na taxonomia medida de falhas multiagente.

### As três mitigações

| Mudança | O que faz |
|---|---|
| Proveniência em cada escrita | Cada entrada registra quem a escreveu, quando, sob qual prompt e qual fonte cita, para que um leitor seguinte possa ponderar uma entrada pela sua origem |
| Append-only com substituição (supersession) | Uma correção é uma nova entrada que aponta para a que substitui, preservando a trilha de auditoria para que o leitor veja que um valor foi contestado |
| Um auditor somente leitura | Um agente que lê o pool, busca novamente as fontes citadas, sinaliza divergências e não possui acesso de escrita ao pool |

Na demonstração da lição, o verificador descobre que a entrada não corresponde ao texto buscado, a entrada é sinalizada e o analista vê o alerta antes de escrever seu veredito.

### Por que o verificador não deve escrever

Se a saída do verificador voltar para o pool, um pool envenenado envenena o verificador, e os vereditos dele propagam o veneno ainda mais. As descobertas dele vão para um humano ou para um agente de decisão separado em seu próprio canal. Ele ainda pode ser enganado por uma entrada ruim, mas checa cada entrada contra a fonte original e seus erros nunca se tornam fatos compartilhados.

### O que monitorar

Registre a proporção de escritas que substituem uma entrada anterior. Uma proporção crescente é um sinal precoce de que os agentes estão se corrigindo com mais frequência, que é como o envenenamento aparece antes de alguém ler um relatório errado.

## Follow-ups

- **Level 2:** Por que a proveniência ajuda um leitor que não pode buscar a fonte novamente? Expected: o leitor consegue ver que uma afirmação se apoia em uma única recuperação sem citação e dar a ela um peso menor do que a uma afirmação com fonte e marcação de verificador.
- **Level 2:** O que o analista faz quando vê um alerta na entrada da qual depende? Expected: ele retém a recomendação ou a escreve com o alerta anexado, e o relatório final traz uma retratação em vez do número.
- **Level 3:** Qual das três mudanças o particionamento por tópicos da memória substituiria? Expected: nenhuma, porque partições limitam quais agentes leem uma entrada, e uma entrada envenenada em um tópico ainda envenena todos os inscritos nele.
- **Level 3:** O próprio verificador alucina uma divergência. Qual é o dano? Expected: um falso alerta em uma entrada correta, que um humano no canal de verificação pode limpar, e nenhum novo fato falso no pool porque o verificador não pode escrever.

## Wrong answers

- "Adicione uma linha em cada prompt dizendo para verificar números." O sumarizador e o analista não tinham fonte para verificar, apenas a entrada compartilhada, e um prompt não lhes dá uma fonte.
- "Deixe o verificador corrigir a entrada no local." Uma correção no local destrói a trilha de auditoria e dá ao verificador uma permissão de escrita que um pool envenenado pode voltar contra ele.
- "Troque um pool compartilhado por passagem de mensagens." Mensagens são estado compartilhado com cópia extra, e um número errado em uma mensagem envenena o receptor da mesma forma.

## Taught in

A [lição de memória compartilhada](../../../phases/16-multi-agent-and-swarms/13-shared-memory-blackboard/) executa o cenário de envenenamento com e sem o verificador somente leitura.
