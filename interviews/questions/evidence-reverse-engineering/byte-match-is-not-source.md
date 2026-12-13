---
id: byte-match-is-not-source
title: Mesmos 46 bytes, mesma realocação, tabela errada
card: evidence-reverse-engineering
kind: design
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [reverse-engineering, rebuild, relocation-masking, byte-comparison, proof]
minutes: 10
lessons: [phases/13-tools-and-protocols/36-rebuild-and-prove-equal]
manuals: [reverse-engineering-101#s-a-proof-harness-outside-rea, reverse-engineering-101#s-compare-and-compare-functions]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/listing-before-pseudocode, evidence-reverse-engineering/addend-0x10-table-0x14]
updated: 2026-11-03
---

Projete a segunda etapa de uma prova de rebuild: compile cada candidato sob o compilador e as flags que produziram o original e compare-o com a função original. Oito candidatos estão na mesa, entre eles um par de rebuilds de `percent_change` cujas linhas de código-fonte são escritas de forma diferente, um candidato `grade` cujos 46 bytes de código e forma de realocação correspondem ao original mas cujo `case 10` retorna 3, e candidatos cujo addend de realocação difere do original. Diga o que a comparação faz em cada etapa, qual candidato cada etapa interrompe e o que significa passar.

## Short answer

Três etapas em ordem: mascare cada campo de realocação zerando seus bytes em ambos os lados e compare o código; compare os registros de realocação por offset, tipo e seção alvo, não por addend, porque o original diz `.rodata+0x10` e cada candidato diz `.rodata-0x4` e isso é uma posição diferente na tabela, não uma função diferente; depois leia os bytes para os quais cada realocação aponta, aqui cinco words de 4 bytes, e compare-os. O candidato com constante errada passa nas duas primeiras etapas e falha apenas na terceira, `1, 2, 3, 4, 4` contra `1, 2, 3, 4, 3`. Passar prova que este compilador com estas flags produziu o mesmo código e os mesmos dados referenciados a partir do candidato; não prova que o candidato seja o texto-fonte original, já que os dois rebuilds de `percent_change` com textos diferentes compilam para 16 bytes idênticos.

## Full answer

### Onde cada candidato para

| Candidato | Tamanho | Bytes mascarados | Registros | Tabela | Status |
|---|---|---|---|---|---|
| `percent_change_mul_first` | 16 e 16 | iguais | nenhum | nenhuma | passa |
| `percent_change_split` | 16 e 16 | iguais | nenhum | nenhuma | passa |
| `percent_change_wide` | 16 e 26 | tamanho difere | nenhum | nenhuma | falha |
| `percent_change_div_first` | 16 e 18 | tamanho difere | nenhum | nenhuma | falha |
| `grade_switch` | 46 e 46 | iguais | mesma forma | igual | passa |
| `grade_table` | 46 e 46 | iguais | mesma forma | igual | passa |
| `grade_thresholds` | 46 e 39 | tamanho difere | 1 contra 0 | nenhuma | falha |
| `grade_case10_wrong` | 46 e 46 | iguais | mesma forma | difere | falha |

O tamanho é um diagnóstico e nunca uma aceitação: um projeto de reconstrução documentado relata um candidato com o comprimento certo e centenas de bytes diferentes.

### Por que mascarar quando o campo já é zero

Em um objeto RELA o addend vive no registro e os quatro bytes do campo são zero em ambos os lados, então uma comparação simples passaria enquanto as duas realocações nomeiam lugares diferentes. Mascarar mesmo assim mantém um único método para objetos REL e para Mach-O, onde o campo carrega o addend. Os addends diferem porque o objeto original guarda outra tabela em `.rodata` antes da tabela de switch e o objeto candidato não.

### Por que ler as constantes

Essa etapa existe por causa de um bug documentado em outro projeto de reconstrução: uma comparação reproduziu o endereço alvo no campo de realocação, comparou os bytes de instrução e nunca verificou os dados naquele endereço, de modo que um literal de origem `0.0` parecia exato contra um literal de destino `128.0` até que 1,548 referências de ponto flutuante fossem auditadas. O candidato com constante errada é a versão dessa fixture para esse defeito, e a leitura da tabela é a auditoria. A contagem de cinco vem da listagem: uma comparação contra 4 com um salto sem sinal admite índices de 0 a 4, e o load lê 4 bytes por índice.

### O que a própria comparação da ferramenta enxerga

A ferramenta de comparação faz diff linha a linha do texto do provedor em oito dimensões, e sua dimensão de assembly carrega duas limitações fixas: o texto exato do provedor é comparado sem normalização de endereços ou nomes gerados, e o assembly é texto opaco do provedor com normalização de realocação indisponível. Uma dimensão de assembly `unchanged` significa texto igual de um motor, uma `changed` significa texto diferente, e nenhuma das duas é uma afirmação sobre bytes. Duas cópias do mesmo código em endereços diferentes aparecem como `changed` no diff. A prova em nível de bytes é a parte que a ferramenta deixa para você.

## Follow-ups

- **Level 3:** Por que o addend fica de fora quando as duas entradas de realocação são comparadas? Expected: o addend codifica onde a tabela fica no `.rodata` daquele objeto, o que depende do que mais o objeto guarda, não do que a função faz.
- **Level 3:** O que o estado `changed` na dimensão assembly do diff diz sobre os bytes das duas funções? Expected: nada; é um diff de texto com endereços dentro, e um objeto realocável contra sua imagem linkada aparece como `changed`.
- **Level 4:** Dois candidatos com textos-fonte diferentes passam em todas as verificações de bytes. O que você provou? Expected: que este compilador reduziu ambos ao mesmo código e dados, não que algum deles seja o texto original; overflow com sinal sendo indefinido permite ao compilador fundir as duas multiplicações.
- **Level 4:** Um candidato passa em bytes e constantes. O comportamento está resolvido? Expected: na mesma arquitetura sim, já que código e dados referenciados são iguais; a célula armadilha ainda depende do host que executa a grade, então a prova a nomeia.

## Wrong answers

- "Tamanho igual significa função igual." Tamanho é um diagnóstico; um candidato com o comprimento certo pode diferir em centenas de bytes.
- "Uma correspondência de bytes recupera o código-fonte." Textos-fonte diferentes podem compilar para bytes idênticos; a correspondência é uma afirmação sobre um compilador e um conjunto de flags.
- "A ferramenta de comparação disse unchanged, então os bytes coincidem." Ela comparou texto do descompilador com endereços dentro e diz isso em suas próprias limitações.

## Taught in

A [lição de rebuild](../../../phases/13-tools-and-protocols/36-rebuild-and-prove-equal/) constrói o mascaramento, a comparação de registros e a leitura da tabela, a [seção do harness de prova](../../../manuals/reverse-engineering-101/sections/7-2-a-proof-harness-outside-rea.md) registra os oito candidatos, e a [seção de comparação](../../../manuals/reverse-engineering-101/sections/5-5-compare-and-compare-functions.md) declara a limitação do assembly.
