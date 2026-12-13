---
id: rag-or-fine-tune
title: Recuperação ou fine-tuning para a wiki de políticas
card: rag
kind: concept
level: 1
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth]
tags: [rag, fine-tuning, freshness, auditability]
minutes: 6
lessons: [phases/11-llm-engineering/06-rag]
manuals: []
practice: []
cheatsheet: [rag]
related: [rag/recall-at-k-first]
updated: 2026-11-03
---

Uma equipe de produto quer um assistente que responda a perguntas sobre a wiki interna de políticas. Um engenheiro propõe ajustar o modelo (fine-tuning) nas páginas da wiki. Outro propõe buscar as páginas na hora da pergunta e colar os trechos encontrados no prompt. Qual você escolhe, e em qual caso ainda ajustaria o modelo?

## Short answer

Escolha recuperação para conhecimento. O modelo nunca muda, o repositório de documentos atualiza em minutos e você pode mostrar as passagens por trás de cada resposta. O ajuste fino serve quando você precisa de um estilo, um tom ou um padrão de raciocínio que um prompt não alcança, não quando precisa de fatos.

## Full answer

### Por que a recuperação vence em fatos

A lição compara os dois em cinco pontos:

| Ponto | Modelo ajustado | Recuperação |
|---|---|---|
| Custo | uma rodada de treino custa de $1,000 a mais de $100,000 | uma query custa de $0.01 a $0.10 pelo embedding e pela chamada ao modelo |
| Atualização | obsoleto até o próximo treino | reindexe a página alterada e a próxima query já a vê |
| Auditoria | sem como rastrear um fato até uma página | as passagens recuperadas são visíveis e podem ser retornadas |
| Ancoragem | o modelo ainda inventa fatos livremente | o prompt diz ao modelo para responder apenas a partir das passagens |
| Privacidade | as páginas ficam gravadas nos pesos | as páginas ficam no seu próprio repositório |

O ajuste fino muda os pesos de forma definitiva. A recuperação muda o contexto para uma requisição. Para fatos, um contexto temporário é o que você quer.

### O único caso para ajuste fino

Quando o objetivo é como o modelo escreve ou raciocina, e prompting não chega lá, o ajuste fino é a ferramenta certa. Uma voz fixa, um formato da casa ou um hábito de raciocínio vivem melhor nos pesos do que em uma instrução longa.

### O formato do sistema

A recuperação roda em duas fases. A fase de indexação divide cada página em chunks, gera o embedding de cada chunk e armazena os vetores com o texto. A fase de consulta gera o embedding da pergunta, encontra os top k chunks, monta um prompt a partir deles e chama o modelo. A lição orça k entre 5 e 10 chunks e de 2,500 a 5,000 tokens de texto recuperado por query.

## Follow-ups

- **Level 1:** Uma página de política muda. O que acontece em cada abordagem? Expected: com recuperação você reindexa aquela página e a próxima resposta usa o texto novo; com um modelo ajustado o fato antigo permanece até você treinar de novo.
- **Level 2:** Um revisor jurídico pergunta de qual página veio uma resposta. Qual abordagem consegue mostrar? Expected: recuperação, porque as passagens que entraram no prompt são conhecidas e podem ser retornadas com a resposta.
- **Level 2:** Por que a história de privacidade é diferente? Expected: com recuperação as páginas ficam no seu repositório e apenas os chunks correspondentes vão ao modelo para uma chamada; com ajuste fino o conteúdo fica dentro dos pesos do modelo que você implanta.
- **Level 3:** A resposta está errada mesmo com a passagem certa no repositório. Qual estágio você verifica primeiro? Expected: recuperação, com recall at k, porque o modelo não consegue usar uma passagem que a busca não retornou.

## Wrong answers

- "Ajuste o modelo, porque assim ele passa a saber os documentos." Os pesos guardam uma cópia que fica obsoleta, e nada na saída diz de qual página um fato veio.
- "Recuperação é sempre melhor." Um estilo fixo, um tom ou um padrão de raciocínio são aprendidos melhor por ajuste fino do que por um prompt.
- "Pule a busca e coloque a wiki inteira no prompt." A lição orça de 2,500 a 5,000 tokens de texto recuperado por query; uma wiki inteira não cabe, e texto não relacionado dilui o prompt.

## Taught in

A lição [RAG](../../../phases/11-llm-engineering/06-rag/) compara as duas abordagens e constrói as fases de indexação e consulta.
