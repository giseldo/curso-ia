# Tokenizer BPE do zero

> Bytes entram, ids saem, e os ids voltam aos mesmos bytes. Construa o tokenizer de onde todo modelo de texto moderno ainda parte.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lições da Fase 04, lições de transformer da Fase 07
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Treinar um vocabulário Byte-Pair Encoding a partir de um corpus de texto bruto, mesclando repetidamente o par adjacente de símbolos mais frequente.
- Implementar uma tabela de merges determinística e aplicá-la a texto novo para produzir um fluxo de ids de subpalavras.
- Fazer o round-trip de qualquer entrada UTF-8 para ids e de volta, sem perda de informação.
- Reservar e proteger tokens especiais (`<|endoftext|>`, `<|pad|>`) para que sobrevivam ao treinamento e à decodificação.
- Argumentar por que um alfabeto em nível de byte é o piso certo para um tokenizer de uso geral.

```figure
cap-bpe-merge
```

## O contexto

Um modelo de linguagem nunca vê texto. Ele vê inteiros. O mapa de uma string para uma lista de inteiros e de volta é o tokenizer. Se essa camada estiver errada, toda curva de perda do treinamento estará medindo a coisa errada.

A família dominante de tokenizers de subpalavras para modelos de texto gerais é o Byte-Pair Encoding. A ideia é pequena. Comece de um alfabeto conhecido. Encontre o par adjacente de símbolos que mais aparece no corpus de treinamento. Mescle-o em um novo símbolo. Repita até o vocabulário atingir o tamanho-alvo. Codificar texto novo reutiliza a mesma lista de merges na mesma ordem.

Vamos construir a variante em nível de byte. O alfabeto são os 256 bytes brutos, não os pontos de código Unicode. Essa escolha é o que permite ao tokenizer lidar com qualquer entrada UTF-8 sem recorrer a um token desconhecido.

## O pipeline

```mermaid
flowchart LR
    A[raw corpus text] --> B[byte split per word]
    B --> C[count adjacent pair frequencies]
    C --> D{pair table empty?}
    D -- no --> E[merge most frequent pair]
    E --> F[append merge to merge table]
    F --> G[grow vocabulary by one id]
    G --> C
    D -- yes --> H[final vocab + merges]
    H --> I[encode new text]
    H --> J[decode ids back to bytes]
```

O lado do treinamento e o lado da inferência compartilham a tabela de merges. Esse compartilhamento é o contrato. Se você mudar a ordem dos merges na inferência, vai decodificar um fluxo de ids diferente.

## O alfabeto de bytes

Os primeiros 256 ids são reservados para os bytes brutos 0x00 a 0xFF. Isso garante que toda string de entrada possa ser expressa no vocabulário antes de qualquer merge acontecer. Depois do bloco de bytes, reservamos uma pequena faixa para tokens especiais. O loop de treinamento nunca propõe esses ids como alvos de merge, porque os mantemos totalmente fora do fluxo pré-tokenizado.

O pré-tokenizer divide o corpus em fronteiras de espaço em branco e pontuação antes de o treinamento enxergá-lo. Sem essa divisão, o passo de merge do BPE aprenderia felizmente merges que cruzam fronteiras de palavras, e o vocabulário se encheria de frases comuns inteiras. Com a divisão, os merges ficam dentro de uma palavra e o resultado generaliza.

## O loop de treinamento

A cada passo de treinamento, o loop faz três coisas. Percorre todas as palavras do corpus e conta com que frequência cada par adjacente de símbolos atuais aparece, ponderado pela frequência da própria palavra. Escolhe o par com a maior contagem. Reescreve toda ocorrência desse par como um único símbolo novo, cujo id é o próximo slot livre do vocabulário. Depois registra o merge.

```mermaid
sequenceDiagram
    participant Corpus
    participant PairCount
    participant MergeTable
    participant Vocab
    Corpus->>PairCount: count adjacent pairs
    PairCount->>MergeTable: pick top pair (a,b)
    MergeTable->>Vocab: assign new id = a+b
    MergeTable->>Corpus: rewrite every (a,b) to new id
    Corpus->>PairCount: recount for next step
```

O custo de cada passo é linear no tamanho do corpus expresso como uma lista de sequências de símbolos. Para um milhão de palavras e um vocabulário-alvo de dez mil ids, o loop termina em segundos, porque as sequências de símbolos encolhem conforme os merges são aplicados.

## Codificando texto novo

A inferência não chama o contador de merges. Ela aplica a tabela de merges na mesma ordem em que foi aprendida. Para uma palavra nova, o encoder parte da divisão em bytes. Varre a sequência atual em busca do merge de menor rank (o mais antigo que se aplica). Executa esse merge. Varre de novo. O loop termina quando nenhum merge da tabela se aplica à sequência atual.

A ordenação por rank é a propriedade que torna a codificação determinística e consistente com o comportamento do treinamento sobre a mesma entrada. Um merge aprendido primeiro fica no topo da tabela e é aplicado primeiro. Se dois merges puderem se aplicar na mesma posição, vence o de menor rank.

## Tokens especiais

Tokens especiais são ids que o fluxo de bytes nunca consegue produzir. Nós os reservamos manualmente. Dois bastam para esta lição.

- `<|endoftext|>` separa documentos durante o pré-treinamento. Ele diz ao modelo: "um novo documento começa aqui, não deixe o contexto do anterior vazar para cá."
- `<|pad|>` completa sequências curtas para que um batch seja um tensor retangular. A máscara de perda o esconde durante o treinamento.

O encoder aceita uma flag para permitir tokens especiais na entrada. Com a flag desligada, as strings `<|endoftext|>` e `<|pad|>` são tokenizadas como os bytes que as soletram. Com a flag ligada, as strings literais são mapeadas para seus ids reservados e não ficam sujeitas a nenhum merge.

## Garantia de round-trip

Codificar e depois decodificar deve devolver exatamente os bytes de entrada. O decoder concatena a expansão em bytes de cada id, em ordem. Como todo id é um byte bruto ou a concatenação de dois ids previamente conhecidos, a expansão recursiva sempre termina em bytes brutos. A decodificação então devolve a string UTF-8 que esses bytes formam.

A suíte de testes desta lição verifica essa propriedade em uma frase inédita, em uma frase com um emoji Unicode e em uma frase que contém um token literal `<|endoftext|>`.

## O que esta lição não faz

Ela não constrói um pré-tokenizer baseado em regex, no estilo dos maiores tokenizers de produção. O pré-tokenizer aqui é uma divisão simples por espaço em branco e pontuação. É suficiente para produzir merges sensatos em um corpus de treinamento pequeno, e o contrato com o restante da cadeia de lições permanece o mesmo. A próxima lição trata o tokenizer como uma caixa-preta e constrói o dataset de janela deslizante sobre ele.

Ela não paraleliza o contador de pares. Um loop em Python sobre um corpus de alguns milhares de palavras termina em bem menos de um segundo. Para corpora maiores, o passo óbvio é contar os pares por palavra em paralelo e depois reduzir.

## Como ler o código

`main.py` define quatro objetos. `BPETokenizer` guarda o vocabulário, a tabela de merges e a tabela de tokens especiais. `train` é o loop de treinamento. `encode` é o caminho de inferência. `decode` é a concatenação de bytes. A demo no final treina um tokenizer pequeno em um corpus embutido, codifica uma frase reservada, decodifica os ids de volta e imprime ambos. Os testes em `code/tests/test_bpe.py` fixam a propriedade de round-trip, a reserva de tokens especiais e a ordem dos merges.

Execute a demo. Depois mude o tamanho de vocabulário-alvo na demo de 300 para 600 e observe como o comprimento codificado da frase reservada diminui. Essa curva é a curva de compressão do BPE.
