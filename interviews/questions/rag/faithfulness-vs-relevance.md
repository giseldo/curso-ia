---
id: faithfulness-vs-relevance
title: Fidelidade e relevância da resposta medem coisas distintas
card: rag
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth]
tags: [faithfulness, answer-relevance, rag-eval, llm-judge]
minutes: 7
lessons: [phases/19-capstone-projects/68-rag-eval-precision-recall, phases/05-nlp-foundations-to-advanced/13-question-answering]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [rag/judge-grades-its-own-work, rag/recall-at-k-first]
updated: 2026-11-03
---

Duas métricas de qualidade de resposta aparecem no seu relatório de avaliação de RAG: fidelidade (faithfulness) e relevância da resposta (answer relevance). Um colega diz que elas medem a mesma coisa e quer descartar uma. Explique o que cada uma avalia e dê um exemplo de resposta que pontua alto em uma e baixo na outra.

## Short answer

Fidelidade pergunta se cada afirmação na resposta é sustentada pelo contexto recuperado. Relevância da resposta pergunta se a resposta atende à pergunta feita. Um resumo ancorado nos chunks recuperados que nunca chega à pergunta pontua alto em fidelidade e baixo em relevância, e uma resposta curta e direta vinda da própria memória do modelo pontua alto em relevância e baixo em fidelidade.

## Full answer

### Como cada uma é calculada

| Métrica | Entrada para o juiz | Saída |
|---|---|---|
| Fidelidade | uma afirmação da resposta, mais o contexto recuperado | sim ou não, agregado na fração de afirmações aprovadas |
| Relevância da resposta | a pergunta, mais a resposta | a resposta atende à pergunta |

A avaliação divide a resposta em afirmações em formato de frase primeiro. Fidelidade também é chamada de groundedness, suporte ou atribuição. Na sua forma de produção, a lição de question answering a descreve como implicação lógica (entailment) entre afirmação e contexto, e relevância como gerar perguntas hipotéticas a partir da resposta e compará-las com a pergunta real.

### Por que ambas ficam

Cada uma pega uma falha que a outra não consegue enxergar:

- Fidelidade pega um fato inventado, porque o fato não tem suporte no contexto.
- Relevância pega uma resposta que divagou, porque o juiz nunca vê o contexto e só pergunta se a questão foi respondida.

A tabela de diagnóstico na lição de avaliação usa o par. MRR alto com fidelidade baixa aponta para o prompt de geração. Fidelidade alta com relevância baixa aponta para o reescritor de query ou o prompt.

### Sem necessidade de resposta gabarito

Ambas são julgadas contra o contexto e a pergunta, não contra uma resposta de referência. Isso permite pontuar tráfego ao vivo sem rótulos, ao lado de context precision e context recall para o lado da recuperação.

### O substituto offline

A lição traz um juiz determinístico baseado em sobreposição de tokens acima de um limiar, para que a avaliação rode sem chamada de rede. Ele não consegue ler significado, então em produção é trocado por um modelo juiz de uma família diferente da do gerador.

## Follow-ups

- **Level 2:** Qual das duas pega uma alucinação? Expected: fidelidade, porque um fato inventado não tem suporte no contexto recuperado.
- **Level 2:** Relevância baixa com fidelidade alta aponta para qual estágio? Expected: o reescritor de query ou o prompt de geração; o contexto era sobre outra coisa, ou a resposta desviou da pergunta.
- **Level 3:** Por que nenhuma métrica exige resposta gabarito? Expected: ambas são julgadas contra o contexto e a pergunta, que é o que as torna utilizáveis em tráfego ao vivo.
- **Level 3:** Qual é o limite do juiz offline da lição? Expected: ele conta sobreposição de tokens acima de um limiar, então não consegue ler significado; em produção usa-se um modelo juiz, de uma família diferente da do gerador.

## Wrong answers

- "Elas são iguais, uma resposta fiel é relevante." Uma resposta fiel pode resumir o contexto e ignorar a pergunta.
- "Relevância basta quando a recuperação é boa." A relevância nunca vê o contexto, então uma resposta da própria memória do modelo pode ser relevante e sem ancoragem.
- "Fidelidade precisa de uma resposta gabarito." Ela é julgada contra o contexto recuperado, motivo pelo qual funciona em tráfego ao vivo.

## Taught in

A lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) define ambas as métricas e o juiz substituto, e a lição [question answering](../../../phases/05-nlp-foundations-to-advanced/13-question-answering/) traz as formas de produção.
