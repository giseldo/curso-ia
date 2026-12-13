---
id: judge-grades-its-own-work
title: Fidelidade alta, mas revisores acham fatos inventados
card: rag
kind: debug
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [faithfulness, llm-judge, rag-eval, bias]
minutes: 10
lessons: [phases/19-capstone-projects/68-rag-eval-precision-recall, phases/05-nlp-foundations-to-advanced/13-question-answering]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [rag/diagnose-from-the-metric-table, rag/faithfulness-vs-relevance]
updated: 2026-11-03
---

Seu score de fidelidade vem de um modelo que lê cada afirmação junto ao contexto buscado e diz sim ou não. O score ficou perto do topo por um mês, mas revisores continuam encontrando fatos inventados em amostras de respostas. O gerador e o juiz são o mesmo modelo. O que está acontecendo e o que você muda?

## Short answer

Um juiz da mesma família do gerador avalia a própria saída como mais fiel do que ela é, então o número fica alto enquanto as amostras mostram a verdade. Troque o juiz para uma família de modelo diferente ou avalie uma amostra manualmente, e adicione uma revisão em nível de amostra, porque uma checagem por frase pode passar enquanto a resposta inteira induz ao erro.

## Full answer

### Como a métrica é construída

A avaliação divide a resposta em afirmações em formato de frase, pergunta ao juiz se cada afirmação é sustentada pelo contexto recuperado e reporta a fração aprovada. A lição traz um juiz substituto determinístico baseado em sobreposição de tokens para a avaliação rodar offline, e troca por uma chamada de modelo em produção. A lição de perguntas e respostas detalha o formato usado em produção: implicação lógica (entailment) entre cada afirmação e o contexto, sem necessidade de resposta gabarito.

### Dois pontos cegos

1. **Viés do juiz.** Um modelo julga a saída da sua própria família como mais fiel do que é. A regra da lição: use uma família de modelo diferente para o juiz em relação ao gerador, ou avalie uma amostra manualmente.
2. **Checagens micro perdem afirmações macro.** Cada frase pode estar sustentada enquanto a resposta como um todo tira uma conclusão que o contexto não sustenta. Adicione uma revisão qualitativa em nível de amostra em cima da métrica automatizada.

### O que mudar

- Troque a família do juiz, depois meça a discordância entre o juiz antigo e o novo no mesmo fixture. O exercício da lição faz o mesmo entre o juiz mock e um modelo real.
- Avalie manualmente uma amostra fixa toda semana e trate-a como o conjunto de calibração para o score automatizado.
- Considere fidelidade graduada com três valores, sem suporte, parcialmente suportada e totalmente suportada, em vez de sim ou não.
- Mantenha a relevância da resposta ao lado da fidelidade. Uma resposta ancorada para a pergunta errada é forte em uma métrica e fraca na outra.

## Follow-ups

- **Level 3:** Como você dimensiona o problema do juiz antes de mudar qualquer coisa? Expected: avalie manualmente uma amostra de afirmações e meça a discordância entre o juiz e os rótulos humanos.
- **Level 3:** Cada frase individual passa, mas o texto completo induz ao erro. Qual checagem pega isso? Expected: uma revisão qualitativa em nível de amostra além da métrica por afirmação.
- **Level 4:** Por que um score alto de fidelidade pode conviver com uma resposta inútil? Expected: a fidelidade compara a resposta com o contexto e não com a pergunta, então uma resposta ancorada e fora do tópico pontua alto em fidelidade e baixo em relevância.
- **Level 4:** A equipe quer o modelo mais forte disponível como juiz, e ele também é o gerador. O que você diz? Expected: escolha o juiz pela independência primeiro; um juiz forte da própria família continua enviesado, então use outra família e mantenha uma amostra de calibração avaliada por humanos.

## Wrong answers

- "O score é alto, então os revisores estão errados." O score é a opinião de um modelo sobre a saída da sua própria família; as respostas amostradas são a verdade de referência.
- "Deixe o juiz mais rigoroso que o problema some." Um prompt ou limiar mais rígido não remove um viés pela própria família do juiz; só outra família ou uma amostra humana faz isso.
- "Substitua fidelidade por relevância da resposta." Elas medem coisas diferentes; relevância pergunta se a resposta atende à pergunta e não diz nada sobre ancoragem.

## Taught in

A lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) nomeia o viés do juiz e a lacuna de afirmações macro, e a lição [question answering](../../../phases/05-nlp-foundations-to-advanced/13-question-answering/) descreve a fidelidade baseada em entailment em produção.
