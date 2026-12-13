---
id: take-home-bpe-tokenizer
title: Take-home, um tokenizer em nível de byte com testes
card: tokenization-decoding
kind: take-home
level: 3
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [take-home, coding]
tags: [take-home, bpe, byte-level, special-tokens, round-trip]
minutes: 15
lessons: [phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/10-llms-from-scratch/02-building-a-tokenizer, phases/10-llms-from-scratch/01-tokenizers]
manuals: []
practice: [bpe-merge-step]
cheatsheet: [tokenization]
related: [tokenization-decoding/bpe-training-loop, tokenization-decoding/read-the-decoder-round-trip]
updated: 2026-11-03
---

Este é um take-home que enviamos: implemente um tokenizer byte-pair em nível de byte com treino, codificação e decodificação, dois tokens especiais reservados e uma suíte de testes. Descreva o design que você enviaria, os testes que entregaria e a única figura que incluiria no texto explicativo.

## Short answer

Reserve os ids 0 a 255 para os bytes brutos e um pequeno bloco acima deles para os marcadores de fim de texto e pad, divida o corpus em espaços em branco e pontuação, treine contando pares adjacentes ponderados por frequência e unindo o par do topo com desempate determinístico, codifique aplicando o merge de menor rank que couber até nenhum caber, e decodifique juntando as expansões em bytes e decodificando UTF-8 uma vez. Os testes fixam o round trip exato em bytes em uma frase nunca vista, em um emoji e em uma string literal de token especial com a flag de permissão ligada e desligada, além da propriedade de ordem de merge e dos ids reservados. A figura é a curva de compressão: o comprimento codificado de uma frase reservada conforme o vocabulário alvo cresce de 300 para 600.

## Full answer

### O design

```text
ids 0..255        raw bytes
next few ids      <|endoftext|>, <|pad|>
then              one id per merge, in training order
```

- **Mantenha os bytes de entrada** como estão, para que o round trip seja exato em bytes. A normalização de compatibilidade mapeia uma ligadura ou uma letra de largura total para sua forma simples e tem perda, então só a adicione se o texto explicativo limitar a promessa de round-trip ao texto normalizado.
- **Pré-divida** em palavras e pontuação para que os merges permaneçam dentro de uma palavra; o padrão regex dos grandes tokenizers de produção é uma extensão opcional.
- **Treino**: conte pares adjacentes no corpus dividido ponderados pela frequência das palavras, una o par do topo no próximo id livre, registre o merge, repita até o tamanho alvo. Desempate pelo próprio par para que duas execuções produzam a mesma tabela.
- **Codificação**: case tokens especiais exatamente primeiro quando a flag de permissão estiver ligada; para texto comum parta dos bytes e aplique repetidamente o merge aplicável de menor rank.
- **Decodificação**: ids especiais mapeiam para suas strings marcadoras, todo outro id para seus bytes; junte todos os bytes, depois decodifique uma vez com substituição para um caractere parcial no final.

### Os testes

1. Round trip em uma frase que o tokenizer nunca viu.
2. Round trip em uma frase com um emoji, onde os 4 bytes do caractere podem cruzar tokens.
3. Round trip em uma frase contendo a string literal de fim de texto, com a flag desligada ela vira bytes e com a flag ligada vira o id reservado.
4. Ordem de merge: uma palavra reservada codifica para os ids registrados, e uma tabela embaralhada não.
5. Ids reservados nunca aparecem como alvos de merge e nunca colidem com ids de bytes.
6. Determinismo: treinar duas vezes no mesmo corpus produz a mesma tabela.

### A figura

Treine até vários tamanhos alvo, codifique a mesma frase reservada a cada vez e plote a contagem de tokens contra o tamanho do vocabulário. A contagem cai conforme merges cobrem pedaços maiores. Uma segunda linha com a razão de compressão, tokens sobre bytes de entrada onde 0.50 significa metade dos tokens em relação aos bytes, mostra a mesma coisa em uma unidade que transfere entre corpora.

### O que quem revisa avalia

Corretude do round trip, determinismo, separação limpa do caminho de tokens especiais em relação ao caminho de merges, qualidade dos testes e um texto explicativo que nomeia o bug encontrado pelo candidato. Velocidade não é avaliada: Python nessa escala termina bem abaixo de um segundo, e bibliotecas de produção em linguagens compiladas são de 10 a 100 vezes mais rápidas para o mesmo algoritmo.

## Follow-ups

- **Level 2:** Por que os bytes brutos ficam com os ids 0 a 255 antes de tudo? Expected: toda entrada pode então ser expressa no vocabulário antes que qualquer merge exista, então nada jamais é desconhecido.
- **Level 3:** A entrada soletra o marcador de fim de texto como texto puro. O que a flag de permissão muda? Expected: desligada, a string vira bytes e pedaços comuns; ligada, mapeia para o id reservado e é pulada pelo loop de merge.
- **Level 3:** Por que um empate nas contagens de pares precisa ser quebrado de forma determinística? Expected: duas execuções no mesmo corpus precisam gerar a mesma tabela, ou o mesmo texto recebe ids diferentes entre máquinas.
- **Level 4:** Substitua a divisão simples pelo padrão regex de produção. O que você compara? Expected: os vocabulários e os comprimentos codificados no mesmo corpus, observando como contrações, dígitos e espaços iniciais são tratados.

## Wrong answers

- "Use pontos de código Unicode como os símbolos base." Pontos de código somam centenas de milhares e deixam lacunas para caracteres nunca vistos; bytes são 256 e completos.
- "Decodifique cada token para string e junte as strings." Um token pode conter parte de um caractere multi-byte; junte os bytes primeiro e decodifique uma vez.
- "Pule a pré-divisão para obter melhor compressão." Merges então cruzam fronteiras de palavras e o vocabulário se enche de frases que não transferem.

## Taught in

O [capstone de BPE](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) define o design, os tokens especiais e os testes, a [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) adiciona normalização e a extensão de regex, e a [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) define a razão de compressão.
