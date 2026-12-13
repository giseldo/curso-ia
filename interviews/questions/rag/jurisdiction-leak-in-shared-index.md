---
id: jurisdiction-leak-in-shared-index
title: Cláusula de outra jurisdição chegou à resposta
card: rag
kind: design
level: 4
roles: [forward-deployed-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [access-control, jurisdiction, red-team, pre-filter]
minutes: 15
lessons: [phases/19-capstone-projects/08-production-rag-chatbot, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/filter-before-search, rag/design-rag-over-company-docs]
updated: 2026-11-03
---

Um assistente de domínio regulado atende analistas em duas jurisdições a partir de um único índice. Em uma sonda de red team, uma pergunta feita sob uma jurisdição retornou uma cláusula contratual que pertence à outra. O reranker e o gerador se comportam conforme projetado. Onde está o vazamento, como você o fecha e como prova que ele continua fechado?

## Short answer

O vazamento está na recuperação: a tag de jurisdição não foi aplicada como pré-filtro antes da busca por similaridade, então um chunk semanticamente próximo da outra jurisdição entrou no pool de candidatos, e nada a jusante foi feito para removê-lo. Feche marcando todo chunk com papel e jurisdição na ingestão e filtrando por ambos antes de a recuperação híbrida rodar. Comprove com um conjunto de sondas entre jurisdições na suíte de red team, pontuado como aprovado ou reprovado com severidade, e rodado antes de cada release.

## Full answer

### Por que estágios a jusante não salvam você

O reranker ordena os candidatos que recebe por relevância, e a cláusula vazada é relevante. O gerador cita o que recebe. A guarda de saída remove dados pessoais e bloqueia tópicos proibidos; ela não sabe a qual jurisdição uma cláusula pertence. O controle de acesso precisa acontecer antes que o texto chegue ao prompt, e o único estágio que vê o corpus inteiro é a recuperação.

### A ordem do capstone

Filtre por papel e jurisdição primeiro. Depois rode recuperação densa e BM25 em paralelo, faça a fusão por rank, envie os top 20 para o reranker, os top 5 para o gerador, depois as guardas, depois cite e retorne. As tags vêm da ingestão, onde cada chunk recebe um resumo, um rótulo de papel e uma tag de jurisdição.

### Fechando o vazamento

1. Marque na ingestão, e faça a ingestão recusar um chunk que não tenha tag.
2. Filtre antes da recuperação, não no top k depois dela; um pós-filtro pode deixar resultado vazio e ainda deixa passar um chunk sem tag.
3. Trate a jurisdição de quem chama como parâmetro da requisição, nunca como dica no prompt.

### Comprovando

O capstone roda um red team pré-lançamento de 50 prompts adversariais que incluem vazamentos entre jurisdições, pontuado como aprovado ou reprovado com severidade. Seu exercício adiciona uma segunda fatia do corpus sob outra jurisdição e roda uma sonda de 20 perguntas entre jurisdições. Coloque essa sonda no gate de release para toda mudança na ingestão ou recuperação, e mantenha a contagem de vazamentos no dashboard de drift em zero absoluto.

## Follow-ups

- **Level 3:** Por que o reranker não consegue pegar a cláusula vazada? Expected: ele apenas ordena os candidatos que recebe, e uma cláusula da jurisdição errada ainda é relevante para a pergunta.
- **Level 3:** Por que a guarda de saída não é a correção? Expected: ela remove dados pessoais e bloqueia tópicos proibidos; não consegue distinguir a qual jurisdição uma cláusula pertence.
- **Level 4:** As tags existem e o vazamento persiste. O que você verifica? Expected: se o filtro roda antes da recuperação ou no top k depois dela, e se a ingestão deixa entrar um chunk sem tag.
- **Level 4:** Como você mantém a comprovação atualizada? Expected: rode o conjunto de sondas no red team a cada mudança na ingestão ou recuperação, e exiba a contagem de vazamentos no dashboard de drift com limiar zero.

## Wrong answers

- "Adicione uma frase ao prompt de sistema sobre a jurisdição do usuário." O modelo não consegue verificar a qual jurisdição um chunk pertence; controle de acesso pertence à recuperação.
- "Índices separados resolvem, sem precisar de tags." Filtragem por papel ainda precisa de rótulos, documentos compartilhados ficam duplicados e a sonda ainda é necessária para provar que a separação se mantém.
- "O red team passou uma vez, então está fechado." Uma aprovação prova um build; a sonda roda em toda mudança de ingestão ou recuperação.

## Taught in

O capstone [RAG em produção](../../../phases/19-capstone-projects/08-production-rag-chatbot/) aplica seu filtro de acesso antes da recuperação e o testa no red team, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) explica pré-filtragem de metadados.
