---
id: eval-passes-users-complain
title: Todas as métricas altas, mas uma área recebe erros
card: rag
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [rag-eval, qrels, drift, golden-set, slicing]
minutes: 15
lessons: [phases/19-capstone-projects/68-rag-eval-precision-recall, phases/19-capstone-projects/08-production-rag-chatbot, phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag]
manuals: []
practice: []
cheatsheet: [llm-evaluation, rag-production]
related: [rag/diagnose-from-the-metric-table, rag/take-home-stratified-eval]
updated: 2026-11-03
---

Sua avaliação de RAG reporta recall alto, MRR alto, fidelidade alta e relevância da resposta alta, e o dashboard semanal de drift está estável. O suporte ainda encaminha uma enxurrada de respostas erradas de uma unidade de negócio. Como engenheiro staff responsável pelo sistema, o que você conclui e o que muda no próprio programa de avaliação?

## Short answer

Conclua que o conjunto de eval não representa o tráfego daquela unidade: todas as quatro métricas podem ficar altas em queries que ninguém faz. Adicione as queries reais deles aos qrels, fatie cada métrica por classe de query e tipo de documento e verifique se os documentos deles passam por um splitter adequado ao formato. Depois mude o programa: divida os qrels em camadas, revise-os em um cronograma para que não apodreçam e trate uma queda por fatia como bloqueio de release.

## Full answer

### A linha na tabela

A lição de avaliação termina sua tabela de diagnóstico com este exato padrão: todas as quatro métricas altas, usuários ainda reclamam, causa provável uma suíte de eval sem representatividade, correção expandindo os qrels com queries reais de usuários. Um dashboard que acompanha o mesmo conjunto toda semana fica estável pelo mesmo motivo.

### Por que médias escondem o problema

Uma média de 90 por cento de recall pode esconder uma classe de query que sempre erra. A regra da lição é fatiar os qrels por classe, como literal, parafraseada e multi-tópico, e reportar cada fatia. A lição de chunking adiciona o outro eixo: um conjunto estratificado por tipo de pergunta, porque queries multi-hop revelam vencedores diferentes das queries factuais.

### As mudanças no programa

1. **Expanda os qrels com as queries reais daquela unidade**, rotuladas por um especialista do domínio com ids e respostas gabarito, como o capstone de produção faz no seu conjunto gabarito de 200 pares com citações.
2. **Marque cada qrel** com classe de query e tipo de documento, e reporte cada métrica por fatia.
3. **Persista o trace por query** em cada execução, para que quando chegar uma reclamação você consiga buscar o qrel correspondente e ver se a avaliação teria pegado.
4. **Agende uma revisão dos qrels.** Respostas gabarito sofrem drift conforme o corpus muda; a lição agenda uma revisão trimestral.
5. **Trave o chunker no cabeçalho dos qrels**, e verifique se o splitter em produção serve para o formato de documento daquela unidade.
6. **Divida os conjuntos em camadas**: 20 queries no CI, 200 toda noite, 2000 semanalmente, e torne uma queda por fatia um bloqueador de release.

### O que o dashboard deveria ter mostrado

O dashboard de drift do capstone acompanha a qualidade da recuperação semanalmente e alerta em uma queda de 5 por cento. Ele só consegue alertar sobre o tráfego que contém. Assim que as queries da unidade entram no conjunto, o mesmo alerta passa a significar algo para eles.

## Follow-ups

- **Level 3:** Por que todas as métricas podem estar altas enquanto as respostas estão erradas? Expected: as métricas são calculadas no conjunto de eval, e esse conjunto carece das queries e dos documentos onde as falhas acontecem.
- **Level 4:** Qual é a primeira mudança concreta nos qrels? Expected: adicionar as queries reais daquela unidade com ids e respostas gabarito rotuladas por especialistas, marcadas com classe de query e tipo de documento para fatiamento.
- **Level 4:** Como você mantém os qrels honestos ao longo do tempo? Expected: uma revisão agendada, trimestral na lição, porque respostas gabarito sofrem drift conforme o corpus muda, além de verificar se o chunker no cabeçalho dos qrels é o mesmo em produção.
- **Level 4:** Por que o dashboard de drift ficou estável enquanto a qualidade caía? Expected: ele acompanha a mesma amostra sem representatividade toda semana; um alerta nesse conjunto não diz nada sobre tráfego que ele não contém.

## Wrong answers

- "As métricas estão altas, então as reclamações são erro do usuário." As métricas avaliam o conjunto de eval, não o tráfego; as reclamações são os dados que faltavam.
- "Aumente os limiares." Limiares mais rígidos nas queries erradas ainda medem as queries erradas.
- "Substitua a avaliação por um benchmark público maior." Um conjunto público não tem nada daquela unidade; a correção são as queries reais deles, rotuladas.

## Taught in

A lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) nomeia o conjunto não representativo, o reporte por fatia, a deterioração dos qrels e as camadas, o capstone [RAG em produção](../../../phases/19-capstone-projects/08-production-rag-chatbot/) define o conjunto gabarito e o alerta de drift, e a lição [estratégias de chunking](../../../phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag/) estratifica as queries por tipo.
