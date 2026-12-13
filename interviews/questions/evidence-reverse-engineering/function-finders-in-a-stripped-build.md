---
id: function-finders-in-a-stripped-build
title: nm diz uma função, o arquivo tem cinco
card: evidence-reverse-engineering
kind: tradeoff
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [screen, system-design]
tags: [reverse-engineering, stripped-binary, function-starts, signatures, mach-o]
minutes: 8
lessons: [phases/13-tools-and-protocols/40-linking-loading-and-stripped-binaries]
manuals: []
practice: []
cheatsheet: [re-from-scratch-tools]
related: [evidence-reverse-engineering/sweep-trap-addq-at-0x13]
updated: 2026-11-03
---

Um executável arm64 stripped guarda cinco funções, e `nm` lista um nome. Compare quatro maneiras de recuperar os inícios de função, pontue cada uma contra o gêmeo unstripped em `-O0` e `-O2`, e diga como você nomeia as funções depois e onde essa nomeação colide.

## Short answer

A própria tabela do link-editor vence: `LC_FUNCTION_STARTS` tem nove bytes de deltas uleb128 que listam todos os cinco inícios em ambos os níveis, e `strip` não toca nela. Uma varredura de prólogo pelo armazenamento pré-indexado de frame encontra 0 de 5, porque o compilador emite `sub sp, sp, #N` primeiro; uma máscara para esse `sub` encontra 5 de 5 em `-O0` e 1 de 5 em `-O2`, onde quatro funções folha não têm frame algum. Alvos de chamada mais o ponto de entrada encontram 5 de 5, já que um `bl` para o meio de uma função é algo que um compilador não emite para C. Os nomes vêm de assinaturas construídas a partir dos seus próprios objetos, um padrão de 32 bytes com bytes de realocação marcados como curinga e um CRC16 da cauda; em `-O2` duas funções compartilham seus primeiros 36 bytes porque uma fez inline da outra, e o byte de cauda em 44 e os comprimentos 60 contra 72 separam a colisão.

## Full answer

### As quatro abordagens de busca

| Método | O que lê | `-O0` | `-O2` | Por quê |
|---|---|---|---|---|
| `LC_FUNCTION_STARTS` | deltas uleb128 em `__LINKEDIT` | 5 de 5 | 5 de 5 | escrito para o unwinder e o relator de crashes; sobrevive ao `strip` |
| prólogo frame-store | `stp x29, x30, [sp, #-0x10]!` | 0 de 5 | 0 de 5 | o compilador armazena o par em um offset positivo após `sub sp` |
| máscara `sub sp` | `(word & 0xff0003ff) == 0xd10003ff` | 5 de 5 | 1 de 5 | funções folha em `-O2` não alocam frame; uma começa com `cbz` |
| alvos de chamada | todo `bl` dentro de `__text`, mais a entrada `LC_MAIN` | 5 de 5 | 5 de 5 | nada chama `main`, então a entrada é adicionada manualmente |

Nenhum falso positivo apareceu aqui porque o programa é pequeno. Padrões de um byte como o byte `push rbp` em x86-64 acertam dentro de outras instruções, razão pela qual arquivos de padrões reais pareiam um padrão de início com um byte que deve encerrar a função anterior. Prefira as tabelas que o link-editor escreveu, depois alvos de chamada para preencher lacunas, e faça varredura de bytes por último.

### O que strip deixa por formato

Os nomes que o loader vincula sobrevivem em todo lugar: imports e exports na tabela dinâmica de símbolos, os diretórios de import e export de uma imagem PE, a tabela de imports encadeados e a trie de exports de um Mach-O. Inícios de função sobrevivem como dados de unwind (`.eh_frame` a menos que compilado sem tabelas de unwind), como entradas `.pdata` para funções não folha em uma imagem PE, e como `LC_FUNCTION_STARTS`. A tabela estática de símbolos e as seções de debug vão embora. Uma biblioteca totalmente stripped cuja tabela de símbolos guarda zero registros ainda linka, porque o link-editor lê a trie de exports.

### Assinaturas e a colisão

Uma assinatura são os primeiros 32 bytes de uma função com cada byte realocado marcado como variante, um CRC16 sobre os bytes após o padrão até o primeiro byte variante e os nomes que a função referencia. Construídas a partir dos objetos unstripped e aplicadas em cada início recuperado, as assinaturas nomeiam todas as cinco funções em ambos os níveis. Em `-O2` as duas funções colidentes produzem linhas de padrão e CRC idênticas; o relatório registra ambos os candidatos e o byte que os decidiu. Uma colisão que nada separa permanece uma incógnita. A premissa também é verificada: cada byte não variante de cada função objeto é igual ao byte no mesmo offset no arquivo linkado, então o link-editor alterou apenas as words realocadas.

## Follow-ups

- **Level 2:** Por que a varredura de frame-store não encontra nada nem em `-O0`? Expected: o compilador emite `sub sp` primeiro e armazena o registro de frame em um offset positivo, logo a forma pré-indexada nunca ocorre.
- **Level 3:** Por que `strip` não pode remover a tabela de inícios de função? Expected: o unwinder e o relator de crashes a leem, o link-editor a escreve em `__LINKEDIT` e apenas a tabela de símbolos pertence ao depurador.
- **Level 3:** Duas assinaturas coincidem no mesmo início. O que você registra? Expected: ambos os candidatos, o byte de cauda e os comprimentos que os separam, e uma incógnita quando nada os separa.
- **Level 4:** Qual tabela cumpre esse papel em uma imagem PE, e quem ela omite? Expected: `.pdata` com suas entradas `RUNTIME_FUNCTION`, que omitem funções folha que não alocam pilha e não chamam nada.

## Wrong answers

- "`nm` mostra uma função, então há uma." Ele mostra a tabela de símbolos; a tabela de inícios do link-editor lista cinco.
- "Faça varredura pelo prólogo padrão." Em `-O2` quatro de cinco funções não têm frame; a varredura relata o que o compilador escolheu emitir.
- "Um CRC correspondente prova o nome." Duas funções compartilharam padrão e CRC; o byte de cauda e os comprimentos decidiram, e o registro diz isso.

## Taught in

A [lição de linking](../../../phases/13-tools-and-protocols/40-linking-loading-and-stripped-binaries/) pontua os quatro localizadores contra o gêmeo unstripped e constrói as assinaturas que colidem em `-O2`.
