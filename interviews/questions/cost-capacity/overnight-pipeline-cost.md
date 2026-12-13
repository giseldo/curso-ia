---
id: overnight-pipeline-cost
title: Precifique um pipeline noturno em batch com cache
card: cost-capacity
kind: estimate
level: 3
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design, screen]
tags: [batch-api, prompt-caching, cost-per-request, offline-jobs]
minutes: 12
lessons: [phases/17-infrastructure-and-production/15-batch-apis, phases/17-infrastructure-and-production/14-prompt-semantic-caching]
manuals: [vllm-101#s-run-batch-and-offline-jobs]
practice: []
cheatsheet: [llm-cost-caching, inference-load-testing]
related: [cost-capacity/batch-lane-triage, cost-capacity/cache-break-even]
updated: 2026-11-03
---

Um pipeline noturno resume 50,000 documentos, e toda chamada abre com o mesmo system prompt. Ele roda de forma síncrona contra um provedor por quatro horas e custa cerca de 2,000 dólares por noite. Estime quanto o mesmo job custa na batch API com o system prompt em cache e diga quando você o moveria para sua própria GPU.

## Short answer

O batch dá um desconto fixo de 50 por cento nos tokens de entrada e saída, e o prompt de sistema em cache deixa a entrada repetida cerca de dez vezes mais barata após a primeira gravação. Empilhados, o exemplo resolvido da lição chega a cerca de 180 dólares por noite, perto de 9 por cento da fatura síncrona, com três mudanças de configuração. Mova o job para sua própria GPU quando ele rodar toda noite em alta utilização e o prefixo compartilhado for curto, de modo que nenhum dos dois descontos tenha muito onde atuar, e dimensione essa execução aumentando a concorrência até a vazão parar de crescer.

## Full answer

### As três faturas

A lição escreve a fatura síncrona sem cache como a contagem de documentos vezes os tokens de entrada e saída de cada chamada em tarifa cheia, com um prompt compartilhado de cerca de 4000 tokens e uma saída de cerca de 200 tokens por documento.

1. **Síncrono, sem cache.** Toda chamada paga pelo prompt inteiro e pela saída inteira.
2. **Síncrono, com cache.** O system prompt é gravado uma vez, e as 49999 chamadas restantes o leem a cerca de um décimo do preço de entrada.
3. **Batch, com cache.** Tudo o que está acima, mais o desconto de 50 por cento nas leituras, na gravação e na saída.

A conclusão da lição: batch mais cache chega a cerca de 10 por cento da fatura síncrona sem cache, e seu pipeline resolvido cai de 2,000 dólares noturnos para cerca de 180.

### O que a estimativa esconde

- Tokens de saída recebem apenas o desconto de batch. O caching reutiliza o estado de atenção do prompt e não faz nada pelos tokens gerados, então um job com saídas longas e prompt curto economiza muito menos.
- A primeira chamada de um batch paga o adicional de gravação no cache. Perto de dezenas de milhares de leituras, isso é ruído. Se o batch rodar por mais tempo que a vida útil do cache, a variante de uma hora com sua gravação 2x vale a pena assim que as leituras passam de cinco.
- Verifique os campos de uso em uma amostra dos resultados. Um batch cujas requisições deram todas miss no cache mostra gravações e nenhuma leitura, e então o segundo desconto nunca aconteceu.
- O retorno é prometido em até 24 horas e típico em poucas horas. Uma noite é mais curta que a promessa, então o prazo da manhã só se sustenta no retorno típico. Envie o batch com um dia de antecedência ou mantenha um fallback síncrono para um lote atrasado.

### Quando sua própria GPU vence

O exercício da lição pede o tamanho de prefixo compartilhado em que batch mais cache supera uma GPU reservada rodando à noite. Sua própria GPU vence quando três condições valem: o job mantém uma GPU reservada ocupada toda noite, o prefixo compartilhado é curto, então há pouco para colocar em cache, e as saídas são longas, então o desconto de batch é a única alavanca do lado do provedor. Residência de dados pode decidir sozinha.

### Como dimensionar a execução em infraestrutura própria

A receita do manual do vLLM para um job offline: passe a lista inteira de prompts para a classe de motor offline em uma única chamada, ou rode o comando batch em um arquivo de requisições, e aumente a concorrência até a vazão parar de crescer. Na placa dele, a saída cresceu até 273.9 tokens por segundo com 32 requisições simultâneas e caiu para 241.4 com 64, porque o pool encheu e a GPU sofreu throttling. Aumente o orçamento de tokens acima de 8,192 para throughput, porque um primeiro token lento não custa nada quando ninguém está esperando, e acompanhe a contagem em execução contra o uso de cache para ver qual limite trava.

## Follow-ups

- **Level 3:** Qual dos dois descontos se aplica aos tokens de saída? Expected: apenas o desconto de batch. O caching reduz o preço da entrada repetida e não faz nada pelos tokens gerados.
- **Level 3:** A primeira chamada em cada batch paga uma taxa extra de escrita no cache. Isso muda a estimativa? Expected: não nesse volume. Uma gravação a um quarto a mais contra dezenas de milhares de leituras a um décimo do preço.
- **Level 4:** Quando uma GPU reservada vence batch mais cache? Expected: quando o job mantém a GPU ocupada toda noite, o prefixo compartilhado é curto e as saídas são longas, então os dois descontos têm pouco onde atuar. O exercício da lição calcula o tamanho de prefixo de equilíbrio.
- **Level 4:** Como encontrar a concorrência certa para o job na sua própria GPU? Expected: passe a lista inteira para o motor offline ou comando batch, aumente a concorrência até os tokens de saída por segundo pararem de crescer e aumente o orçamento de tokens. A placa do manual teve pico perto de 32 requisições simultâneas.

## Wrong answers

- "Batch sozinho leva você a um décimo do custo." Batch sozinho cai pela metade. O outro fator é o prompt compartilhado em cache.
- "Caching economiza o mesmo na saída e na entrada." O cache reutiliza o estado de atenção do prompt. Todo token de saída é gerado e cobrado integralmente, menos o desconto de batch.
- "Batch é lento demais para um job noturno." A promessa é um dia e o retorno típico é de horas. Envie um dia antes ou mantenha um fallback síncrono para o caso raro de atraso.

## Taught in

A [lição de batch APIs](../../../phases/17-infrastructure-and-production/15-batch-apis/) empilha os dois descontos no pipeline noturno, a [lição de economia de caching](../../../phases/17-infrastructure-and-production/14-prompt-semantic-caching/) dá os preços de gravação e leitura do cache, e a [seção de jobs batch do vLLM 101](../../../manuals/vllm-101/sections/3-6-run-batch-and-offline-jobs.md) encontra o teto de throughput de uma execução auto-hospedada.
