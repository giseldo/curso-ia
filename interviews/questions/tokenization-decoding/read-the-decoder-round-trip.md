---
id: read-the-decoder-round-trip
title: Dois decoders, um quebra em um emoji
card: tokenization-decoding
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, debugging]
tags: [bpe, decoding, utf-8, round-trip, code-reading]
minutes: 8
lessons: [phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/10-llms-from-scratch/01-tokenizers, phases/10-llms-from-scratch/02-building-a-tokenizer]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/merge-order-at-encode]
updated: 2026-11-03
---

Duas versões da função de decodificação de um tokenizer em nível de byte chegaram para revisão. `vocab` mapeia cada id para um objeto `bytes`.

```python
def decode_a(self, ids):
    byte_sequence = b"".join(self.vocab[t] for t in ids)
    return byte_sequence.decode("utf-8", errors="replace")

def decode_b(self, ids):
    return "".join(self.vocab[t].decode("utf-8") for t in ids)
```

Ambas passam nos testes em inglês. Qual delas está correta para um emoji cujos bytes foram divididos entre dois tokens, por que a correta sempre termina e para que serve `errors="replace"`?

## Short answer

Junte todos os bytes primeiro e decodifique uma vez, que é o que `decode_a` faz. Um caractere multi-byte como um emoji, 4 bytes em UTF-8, pode ser dividido entre dois ou mais tokens, então decodificar os bytes de cada token isoladamente encontra uma sequência incompleta e gera erro ou emite caracteres de substituição. A junção funciona porque todo id é um dos 256 bytes brutos ou a concatenação de dois ids anteriores, então expandir ids para bytes sempre termina em bytes brutos, e a string completa de bytes é UTF-8 válido sempre que a entrada era. A opção `replace` impede que o decoder gere exceção quando um modelo emite um caractere parcial no fim de um stream.

## Full answer

### Por que a divisão acontece

Um vocabulário em nível de byte parte de bytes individuais e aprende merges do corpus. Um emoji que era raro no treino pode não ter merge cobrindo todos os seus 4 bytes, então o codificador o deixa como dois tokens, talvez 3 bytes e 1 byte. Cada token sozinho não é UTF-8 válido. Os caracteres de uma escrita com caracteres de 3 bytes têm o mesmo problema sempre que um merge cobre parte de um caractere.

### Por que a junção termina e faz round-trip

O capstone declara a garantia: codificar e depois decodificar retorna os bytes de entrada exatamente. O decoder concatena a expansão em bytes de cada id em ordem. Como todo id é um byte bruto ou a concatenação de dois ids conhecidos, a expansão recursiva termina em bytes brutos, e a concatenação de todos os tokens é a string de bytes original. A decodificação UTF-8 então recupera o texto. A suíte de testes fixa essa propriedade em uma frase nunca vista, em uma frase com emoji e em uma frase que contém uma string literal de token especial.

### Tokens especiais na saída

O decoder do capstone verifica primeiro uma tabela de tokens especiais e anexa os bytes UTF-8 do marcador, depois segue para o vocabulário e gera erro em um id que não está em nenhum dos dois. Isso impede que um id reservado seja buscado como um merge.

### Para que serve `errors="replace"`

Um modelo pode parar no meio de um caractere, ou um stream pode ser cortado entre dois tokens que compartilham um caractere. A decodificação estrita gera exceção; `replace` emite um caractere de substituição e continua. Em um decoder de streaming o melhor padrão é armazenar em buffer os bytes finais até formarem um caractere completo, e usar `replace` apenas no flush final.

## Follow-ups

- **Level 2:** Por que `decode_b` passa nos testes em inglês? Expected: caracteres ASCII são bytes únicos, então nenhum token jamais contém um caractere parcial e cada pedaço decodifica por si só.
- **Level 3:** Projete o decoder de streaming em duas frases. Expected: acumule bytes e emita apenas o maior prefixo que seja UTF-8 completo, mantendo o restante; faça flush com substituição ao final do stream.
- **Level 3:** Por que um tokenizer em nível de palavra não pode dar a garantia de round-trip? Expected: palavras nunca vistas mapeiam para um id desconhecido, e o id desconhecido não pode ser mapeado de volta para o texto original.
- **Level 3:** Quais três entradas a suíte de testes do capstone usa para o round trip? Expected: uma frase nunca vista, uma frase com um emoji e uma frase contendo a string literal de token especial.

## Wrong answers

- "Decodifique cada token para string e junte as strings." Um token pode conter parte de um caractere, e UTF-8 parcial não é uma string.
- "Diga ao decoder para ignorar erros para que nada gere exceção." Ignorar descarta bytes silenciosamente e o round trip deixa de ser exato; o caractere de substituição ao menos marca a perda.
- "O round trip só importa para os dados de treino." Toda resposta gerada passa pelo decode, e um servidor que gera exceção em um emoji derruba a requisição.

## Taught in

O [capstone de BPE](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) declara e testa a garantia de round-trip, a [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) traz a função de juntar e depois decodificar, e a [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) traz as contagens de bytes para emoji e outras escritas.
