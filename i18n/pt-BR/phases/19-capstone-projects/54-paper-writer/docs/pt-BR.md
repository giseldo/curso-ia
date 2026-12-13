# Escritor de Artigos

> Um esqueleto LaTeX é um contrato entre o pesquisador e o tipógrafo. Se o contrato for quebrado, o documento não compila, e a falha é ruidosa. Construa o esqueleto primeiro, depois preencha-o.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 19 lições 50-53
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Tratar um artigo de pesquisa como um artefato estruturado com um grafo de seções conhecido, e não como um documento de formato livre.
- Gerar um esqueleto LaTeX que declara seu resumo (abstract), seções, espaços reservados (slots) para figuras e chaves bibliográficas antes que qualquer prosa seja escrita.
- Injetar figuras a partir de saídas de experimentos (caminhos e legendas) no esqueleto por meio de um mecanismo de slots determinístico.
- Conectar um gerador de prosa simulado (mocked) que preenche cada seção a partir de um esboço estruturado, permitindo testar o harness sem um modelo.
- Emitir um único `paper.tex`, um `references.bib` e um manifesto que lista cada figura referenciada e cada citação utilizada.

```figure
ch-paper-skeleton
```

## Por que um esqueleto primeiro

Um rascunho que começa como prosa acumula dívida estrutural. A introdução ganha três parágrafos que deveriam estar em trabalhos relacionados. Uma figura é referenciada antes de ser definida. A bibliografia acaba com três chaves para o mesmo artigo. Quando o autor percebe, o custo de reescrever é maior do que o custo de escrever.

Um esqueleto inverte isso. A estrutura é declarada antecipadamente como dados. Seções são slots com nomes e ordem. Figuras são slots com ids e legendas. Chaves bibliográficas são declaradas no topo com as entradas para as quais apontam. A prosa é gerada nesses slots um de cada vez. O harness pode validar, antes que qualquer prosa seja escrita, se cada figura tem um slot, se cada citação tem uma entrada e se cada seção aparece no sumário.

Essa é a mesma disciplina que lições anteriores aplicaram a planos, chamadas de ferramentas e traces. A estrutura é o contrato.

## O formato de Paper

```mermaid
flowchart TB
    Paper[Paper] --> Meta[metadata]
    Paper --> Sections[lista de sections]
    Paper --> Figures[lista de figures]
    Paper --> Bib[lista de bibliography]
    Meta --> Title[title]
    Meta --> Authors[authors]
    Meta --> Abstract[abstract]
    Sections --> Sec1[Section: id, title, body, cites]
    Figures --> Fig1[Figure: id, path, caption, label]
    Bib --> Entry1[BibEntry: key, fields]
```

Cada campo é um dado simples em Python. O renderizador é uma função pura de `Paper` para uma string LaTeX. O harness pode inspecionar o artigo antes da renderização: contar seções, listar arquivos de figuras ausentes, verificar se cada `\cite{key}` possui uma `BibEntry` correspondente.

## O contrato de renderização

O renderizador garante três propriedades. Primeiro, cada slot de figura no esqueleto emite um bloco `\begin{figure}` com um rótulo estável na forma `fig:<id>`. Segundo, cada seção emite um `\section{}` com um rótulo estável na forma `sec:<id>` para que as referências cruzadas funcionem. Terceiro, a bibliografia emite um bloco `\bibliography` cujo `references.bib` contém exatamente as entradas declaradas no artigo, nem mais nem menos.

Violar qualquer uma dessas regras é um erro de renderização, não um aviso. O esqueleto é o contrato; uma renderização que descarta silenciosamente uma figura é uma quebra de contrato.

## Injeção de figuras a partir de experimentos

As lições anteriores desta trilha produziram saídas de experimentos como manifestos JSON. Cada manifesto carrega uma lista de artefatos com caminhos e legendas curtas. O escritor de artigos lê esse manifesto e produz registros `Figure`.

```mermaid
flowchart LR
    Exp[experiment.json] --> Reader[read_experiment_manifest]
    Reader --> Figs[Lista de Figure]
    Figs --> Paper[Paper.figures]
    Paper --> Render[render_latex]
    Render --> Out[paper.tex]
```

A injeção é determinística. Os ids das figuras são derivados do nome do experimento mais um contador monotônico. As legendas vêm do manifesto. Os caminhos são normalizados em relação ao diretório de saída do artigo para que o LaTeX compile mesmo quando as saídas do experimento estiverem em outro lugar no disco.

## O gerador de prosa simulado

A lição não chama um modelo. Um `MockProseGenerator` lê o formato de um esboço e emite prosa de forma determinística. O formato do esboço é uma string curta por seção. O gerador expande essa string em dois parágrafos curtos com o título da seção entrelaçado. A prosa gerada menciona figuras e citações exatamente quando o esboço as declara.

Isso é suficiente para testar todo o comportamento do escritor. Uma implementação real trocaria o gerador por uma chamada de modelo. O harness ao redor dele não muda. Esse é o valor de declarar o gerador de prosa como um callable: o teste substitui por um determinístico, a produção substitui por um modelo, e o restante do pipeline é idêntico.

## A saída do manifesto

O escritor emite três arquivos no diretório de saída.

```mermaid
flowchart TB
    Writer[PaperWriter.write] --> Tex[paper.tex]
    Writer --> Bib[references.bib]
    Writer --> Man[manifest.json]
    Man --> F[figuras referenciadas]
    Man --> C[citações usadas]
    Man --> S[seções renderizadas]
```

O manifesto é o que um avaliador ou loop crítico downstream lê. Ele não faz parse de LaTeX; ele lê o manifesto. A próxima lição, o loop crítico, recebe esse manifesto como entrada e produz uma lista de feedback. É por isso que o manifesto faz parte do contrato e o LaTeX não.

## Portões de validação

O escritor executa quatro portões (gates) antes de gravar qualquer arquivo.

1. Cada id de figura é único dentro do artigo.
2. O campo `cites` de cada seção referencia uma chave bibliográfica declarada no artigo.
3. O resumo (abstract) não está vazio.
4. O título não está vazio.

Um portão que falha levanta `PaperValidationError` com um motivo preciso. O harness expõe o motivo como o modo de falha. Não há escrita parcial: ou todos os três arquivos são emitidos, ou nenhum.

## Como ler o código

`code/main.py` define `Paper`, `Section`, `Figure`, `BibEntry`, `PaperValidationError`, `MockProseGenerator`, `PaperWriter` e uma função `render_latex`. O método `write` recebe um diretório de saída e emite `paper.tex`, `references.bib` e `manifest.json`. O auxiliar `read_experiment_manifest` converte uma lista de manifestos de experimentos em registros `Figure`.

`code/tests/test_paper_writer.py` cobre: renderização de esqueleto sem seções, renderização completa com duas seções e duas figuras, portão de citação ausente, portão de id de figura duplicado, conteúdo do manifesto e o contrato de string LaTeX (cada seção emite um `\section{}`, cada figura emite um `\begin{figure}`).

## Indo além

Duas extensões que uma implementação real vai querer. Primeiro, renderização multi-formato: o mesmo formato `Paper` compila para Markdown para posts de blog e HTML para prévias. O renderizador se torna uma estratégia em `Paper`. Segundo, enriquecimento de citações: o escritor busca entradas BibTeX a partir de uma chave de citação, dado um cache local de DOIs. Ambos agregam valor, ambos podem ser adicionados sem tocar no contrato do esqueleto.

O esqueleto é a aposta. Seções, figuras e citações declaradas como dados, prosa gerada em slots, manifesto emitido junto com o LaTeX. Todas as outras melhorias se compõem em cima disso.
