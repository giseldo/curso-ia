---
id: four-bases-four-block-counts
title: Três endereços para grade e quatro contagens de blocos
card: evidence-reverse-engineering
kind: debug
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, design-review]
tags: [reverse-engineering, tool-comparison, load-address, basic-blocks, jump-table]
minutes: 10
lessons: [phases/13-tools-and-protocols/37-the-reverse-engineering-landscape, phases/13-tools-and-protocols/33-disassembly-and-control-flow]
manuals: []
practice: []
cheatsheet: [re-from-scratch-tools, reverse-engineering]
related: [evidence-reverse-engineering/sweep-trap-addq-at-0x13]
updated: 2026-11-03
---

Um agente executa quatro ferramentas em um objeto realocável e relata que `grade` está em `0x08000050` em uma, `0x400010` em outra e `0x100010` em uma terceira, de modo que as ferramentas discordam sobre onde a função está. No objeto `-O0` ele então relata 3, 8, 8 e 9 blocos básicos para a mesma função. Explique ambos os relatórios e diga o que uma contagem de blocos mede.

## Short answer

O objeto não tem endereço de carga, então cada ferramenta escolhe um: `0x08000000` para o arquivo em duas ferramentas, o que coloca `.text` em `0x08000040`, `0x400000` em uma terceira, `0x100000` em uma quarta, e o sweep imprime offsets sem base alguma. Subtraia o endereço `.text` de cada ferramenta e toda resposta é `0x10`, que é o que a tabela de símbolos diz. As contagens de blocos são quatro respostas sobre até onde cada ferramenta seguiu um salto indireto e onde ela cortou: 3 blocos é uma ferramenta que parou em `jmp rax` e deixou 36 bytes sem alcançar, 8 com 11 arestas é uma ferramenta que leu as cinco realocações por trás da tabela e encontrou quatro alvos distintos, 8 com 7 arestas é uma ferramenta cujos blocos de caso existem mas cuja transferência em `0x62` vai para um nó irresolvível, e 9 com 12 arestas é uma ferramenta cuja análise de switch colocou um rótulo no salto em `0x74` e cujo modelo de bloco inicia um novo bloco em um rótulo.

## Full answer

### Reduza antes de comparar

O harness lê a base de cada captura e compara após a redução. Uma discordância sobre endereços brutos é uma discordância sobre loaders, e o teste de que toda ferramenta coloca `grade` no offset `0x10` a partir de sua própria base é a primeira coisa a fixar. Loaders também diferem em realocações: um as processa na importação, um as aplica e um imprime uma dica de que as realocações não foram aplicadas a menos que uma configuração diga o contrário. O que um loader faz com realocações decide o que todo estágio posterior consegue enxergar.

### Compare em ordem, leia as notas

Inícios de instrução primeiro: no caso de concordância todas as quatro ferramentas relatam os mesmos inícios em cada função, e os quatro construtores de grafo relatam 3, 3, 5 e 4 blocos com conjuntos de arestas idênticos. Depois blocos, depois arestas, e a própria nota de cada ferramenta antes de julgar uma contagem: um `switch_op` com cinco casos e quatro alvos distintos, um fluxo `COMPUTED_JUMP` com quatro alvos ou um nó alvo irresolvível explica a maior parte das diferenças. Todas as quatro ferramentas decodificaram as mesmas 33 instruções uma vez que as alcançaram. O grafo da lição 33 tinha 8 blocos e 11 arestas, e uma ferramenta coincide com ele exatamente; a ferramenta com 9 e 12 encontrou os mesmos quatro alvos e dividiu um bloco em um rótulo.

### Onde as ferramentas inventam e perdem

Um framework encerra um bloco em um `call`, porque seu bloco de IR é single-entry multiple-exit, então uma função que chama outra relata 2 blocos onde as outras três relatam 1 para as mesmas instruções. O mesmo framework inventa funções em lacunas de preenchimento sem símbolo, 9 ao longo dos quatro objetos e mais uma na tabela de armadilhas. O sweep decodifica bytes de preenchimento que nenhum construtor de grafo trata como código. O harness nomeia um intervalo perdido em uma ferramenta, os 36 bytes de caso de `grade`, e nenhuma função perdida em nenhuma ferramenta.

### O que foi executado e o que foi lido

Dois produtos proprietários foram descritos apenas a partir da documentação e estão marcados como não executados na figura e na tabela. Uma descrição é evidência útil de um tipo diferente de uma captura, e o relatório diz qual é qual. Cada captura é armazenada com seu comando, versão e data; uma discordância que você não consegue reler não é uma descoberta.

## Follow-ups

- **Level 3:** Uma ferramenta relata 9 blocos e 12 arestas, outra 8 e 11, para o mesmo fluxo de controle. Quem está errado? Expected: nenhuma; um rótulo no salto indireto iniciou um novo bloco, e ambas encontraram os mesmos quatro alvos computados.
- **Level 3:** No chamador de `grade`, uma ferramenta relata dois blocos e o restante um. Explique. Expected: o bloco de IR dessa ferramenta termina em uma chamada; o conjunto de instruções é o mesmo.
- **Level 4:** Uma listagem mostra os quatro blocos de caso como código morto. Como você classifica esses bytes? Expected: perdidos por uma caminhada interrompida, já que três ferramentas os alcançam pela tabela; a contabilidade de bytes nomeia o intervalo e a ferramenta.
- **Level 4:** Você não pôde executar duas ferramentas comerciais. Como elas aparecem no relatório? Expected: a partir de sua documentação, marcadas como não executadas, sem nenhum número medido atribuído a elas.

## Wrong answers

- "A ferramenta com mais blocos encontrou mais código." O bloco extra é uma divisão por rótulo; todas as quatro decodificaram as mesmas instruções onde as alcançaram.
- "Compare os endereços brutos; as ferramentas discordam." O objeto é realocável, e cada ferramenta escolheu uma base; o offset concorda.
- "A ferramenta de sweep está quebrada porque imprime `0x10`." Ela imprime offsets de seção sem base, que é a resposta correta com a base removida.

## Taught in

A [lição de panorama](../../../phases/13-tools-and-protocols/37-the-reverse-engineering-landscape/) reduz as quatro bases e explica cada contagem de blocos pela própria nota da ferramenta, e a [lição de desmontagem](../../../phases/13-tools-and-protocols/33-disassembly-and-control-flow/) constrói o grafo contra o qual as contagens são comparadas.
