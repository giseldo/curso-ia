---
id: tokenizer-drift-ci
title: Os pesos não mudaram e a pontuação caiu
card: tokenization-decoding
kind: debug
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [debugging, design-review]
tags: [tokenizer-drift, normalization, prefix-space, ci, evaluation]
minutes: 10
lessons: [phases/05-nlp-foundations-to-advanced/19-subword-tokenization, phases/10-llms-from-scratch/02-building-a-tokenizer]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/chat-template-garbage, tokenization-decoding/pre-tokenization-regex]
updated: 2026-11-03
---

Após uma atualização rotineira de dependência, uma pontuação de avaliação de um modelo implantado caiu drasticamente. Nenhum peso do modelo mudou. Dê um plano de diagnóstico que comece no tokenizer e o controle que você adiciona para que isso não aconteça de novo.

## Short answer

Um modelo treinado com um vocabulário e servido com outro recebe ids diferentes para o mesmo texto e produz lixo, então primeiro faça o hash do arquivo do tokenizer nos dois ambientes e compare. Se os hashes coincidirem, verifique as configurações que mudam ids sem mudar o vocabulário: se tokens especiais são adicionados, se um espaço de prefixo é adicionado e a etapa de normalização, porque um espaço inicial ou uma ligadura que normaliza diferente desloca tokens inteiros. Depois congele o hash do tokenizer no CI e mantenha ids de token de referência para um corpus fixo para que qualquer mudança falhe um teste antes de ir ao ar.

## Full answer

### Passo um: o arquivo

A tabela de merges e o vocabulário são o tokenizer. Uma atualização de biblioteca pode baixar um arquivo diferente, ou resolver o nome de um modelo para uma revisão mais nova. Compare o hash do arquivo do tokenizer no ambiente de avaliação com aquele com que o modelo foi treinado.

### Passo dois: as configurações ao redor do arquivo

| Setting | What changes | Symptom |
|---|---|---|
| Add special tokens | a begin-of-text id appears or disappears at the start | every position shifts by one |
| Add prefix space | the first word gets a word-initial id or a word-internal id | the first token of every prompt differs |
| Normalization | a ligature such as the two-letter "fi" becomes two characters, or a fullwidth letter becomes ASCII | the same word gets different pieces in the two environments |
| Pre-tokenizer engine | the Unicode-aware pattern falls back to ASCII classes | non-Latin text splits differently |

Cada um desses é um padrão que uma versão de biblioteca pode alterar. Nenhum deles toca no arquivo de vocabulário, então o hash sozinho não os pega.

### Passo três: prove

Pegue uma amostra fixa de prompts da avaliação. Codifique-os nos dois ambientes e faça o diff das listas de ids. A primeira posição que difere diz qual configuração mudou. Decodifique os ids divergentes para ver os pedaços.

### Os controles

1. Fixe o arquivo do tokenizer por hash na implantação e falhe o build quando ele mudar.
2. Armazene ids de token de referência para um corpus fixo que cubra inglês, escritas não latinas, código, emoji e um prompt com espaço inicial; o teste codifica o corpus e compara.
3. Garanta um round trip, codificar e depois decodificar, no mesmo corpus. Compare contra o texto que o normalizador configurado produz e exija igualdade exata em bytes para o texto que o normalizador deixa inalterado.
4. Registre as configurações do tokenizer junto aos pesos, para que a configuração de serving não possa divergir da de treino.

### O plano de validação da lição

Média de tokens por palavra em um conjunto reservado, taxa de desconhecidos, razão de compressão e igualdade no round-trip. Esses quatro números, acompanhados ao longo do tempo, mostram drift antes de uma avaliação.

## Follow-ups

- **Level 3:** Como um espaço de prefixo muda os ids? Expected: o espaço faz parte do token de início de palavra, então com ele a primeira palavra recebe um id e sem ele outro, e o deslocamento pode continuar pelos merges.
- **Level 3:** O que a normalização de compatibilidade faz e quando ela é prejudicial? Expected: ela mapeia caracteres de compatibilidade para suas formas simples, como uma ligadura para duas letras ou uma letra de largura total para ASCII; ela tem perda, então código ou texto que depende da forma exata muda de significado.
- **Level 4:** Os hashes coincidem e os ids ainda diferem apenas em texto não latino. O que mudou? Expected: o motor de pré-tokenizer; o ambiente sem o módulo ciente de Unicode recuou para o padrão ASCII.
- **Level 4:** Projete a barreira no CI em duas frases. Expected: um teste que codifica um corpus multilíngue fixo e compara contra ids de referência armazenados e um hash armazenado do tokenizer; qualquer diferença falha o build e imprime a primeira posição divergente.

## Wrong answers

- "Os pesos não mudaram, então o modelo é o mesmo." O modelo são os pesos e o mapeamento de texto para ids; mude o mapeamento e o modelo vê entradas diferentes.
- "Retreine o modelo no novo tokenizer." Uma correção de várias semanas para um bug de configuração; restaure o tokenizer e as configurações da época do treino.
- "Passe tudo para minúsculas para que a normalização não importe." Isso muda os ids novamente e joga fora informação com a qual o modelo foi treinado.

## Taught in

A [lição de tokenização por subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) lista as armadilhas de drift e espaço em branco e o plano de validação, e a [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) cobre normalização e os motores de regex.
