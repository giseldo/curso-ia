---
id: pipeline-rollback-plan
title: Escreva o plano de rollback antes de iniciar o treino
card: system-design
kind: tradeoff
level: 4
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [rollback, manifest, content-addressed, reproducibility]
minutes: 20
lessons: [phases/10-llms-from-scratch/13-building-complete-llm-pipeline]
manuals: []
practice: []
cheatsheet: [llm-pipeline-capstone]
related: [system-design/eval-platform-ship-gate, system-design/finetune-pipeline-design]
updated: 2026-11-03
---

Um pipeline de treino de doze estágios vai do tokenizador ao servidor de inferência, e o estágio de pré-treino custa semanas e milhões de dólares. Antes de a execução começar você precisa escrever o que acontece quando cada estágio falha. Apresente o plano, explique como o orquestrador calcula o que reexecutar e diga o que "reproduzir a execução" pode e não pode prometer.

## Short answer

Classifique os estágios pelo custo de reexecução: tokenizador, avaliação, quantização e servidor são baratos e rodam de novo em horas; ajuste supervisionado e alinhamento levam dias, então o checkpoint base é mantido e apenas esses estágios rodam de novo; e o pré-treino leva semanas e um orçamento na casa dos milhões, então o plano é o último bom checkpoint mais os estágios posteriores revisados. O conjunto de reexecução sai do grafo de dependências tipado e com hashes: invalide o estágio que falhou e todo descendente. Uma reprodução promete os mesmos hashes de código, receita e dados de origem e as mesmas métricas principais, não pesos idênticos bit a bit nem os mesmos hashes de saída.

## Full answer

### Três classes de custo

| Classe | Estágios | Plano em falha |
|---|---|---|
| Barato, horas | Tokenizador, avaliação, quantização, servidor de inferência | Reexecutar |
| Médio, dias | SFT, DPO, refinamento constitucional | Manter o modelo base, reexecutar alinhamento |
| Caro, semanas e milhões | Pré-treino | Último bom checkpoint mais estágios posteriores revisados |

Escrever isso antes da execução garante que ninguém improvise às quatro da manhã com um time exausto.

### Como o conjunto de reexecução é calculado

Todo estágio tem entradas e saídas tipadas, e o hash de saída de um estágio é o hash de entrada do próximo. Uma falha no estágio SFT invalida ele e todo descendente: modelo de recompensa, política DPO, política refinada, relatório de avaliação, pesos quantizados e servidor, isto é, dos estágios seis ao doze. Uma falha na quantização invalida apenas quantização e servidor. O orquestrador lê o grafo do manifesto, então o conjunto de rollback é calculado, não lembrado. Uma mudança no tokenizador invalida tudo à jusante; uma mudança no conjunto de avaliação invalida apenas a decisão de envio.

### Por que hashes tornam isso seguro

Artefatos vivem em um store imutável endereçado por hash de conteúdo, nunca por um nome como latest. Uma reexecução parcial verifica se cada saída esperada já existe no hash certo e pula o estágio se existir. É também assim que um rollback parcial economiza a maior parte do tempo de relógio: estágios um a oito ficam em cache enquanto nove a doze rodam de novo. O exercício da lição de pipeline mede exatamente essa economia.

### O que reproduzir significa

Reproduzível: o mesmo manifesto, código e infraestrutura entregam um checkpoint com métricas posteriores equivalentes. Determinístico: saída idêntica bit a bit. Ordem de redução distribuída, não determinismo de kernels e arredondamento em precisão mista tornam o treino moderno reproduzível, mas não determinístico; pesos diferem em nível próximo de 1e-5 entre execuções enquanto as métricas não se movem. O remédio é registrar hash de entrada, hash de saída e métricas principais por estágio. Se os hashes de código, receita e dados de origem e as métricas principais batem, a execução foi reproduzida mesmo quando um artefato de peso e os hashes de entrada depois dele ganham novos valores, e um diff em nível de bit é a ferramenta errada de depuração. A regra da lição de que hash de entrada, hash de saída e métricas batem vale por completo para estágios com saída determinística, como tokenizador e dados de avaliação; para um artefato de peso, que não pode ser idêntico bit a bit, as métricas sustentam a verificação.

### Orçamento como parte do plano

A estimativa de custo pré-execução usa seis vezes parâmetros vezes tokens para a computação de treino, dividido por throughput de pico e utilização, à tarifa de aluguel. Se a estimativa exceder o gate de custo o pipeline recusa iniciar. Após cada estágio o orçamento restante é reverificado, de modo que um estouro em um estágio altera o gate do próximo em vez de ser descoberto quando o dinheiro acabou.

## Follow-ups

- **Level 3:** Por que não nomear artefatos por string de versão? Expected: dois artefatos podem compartilhar um nome e diferir no conteúdo; o hash é a identidade, e um nome como latest é uma armadilha.
- **Level 4:** O modelo de recompensa e a política DPO dependem ambos do checkpoint de SFT. O que pode rodar em paralelo e o que precisa esperar? Expected: os dois podem rodar juntos após o SFT; a política refinada espera pelos dois, e seu hash de entrada precisa ser uma combinação determinística de ambas as saídas.
- **Level 4:** Um checkpoint corrompido é descoberto após o término do alinhamento. Qual plano se aplica? Expected: a classe cara; pegue o último bom checkpoint de pré-treino e reexecute os estágios médios e baratos, nunca o pré-treino completo.
- **Level 4:** Um colega relata que a reprodução dele tem pesos diferentes. A execução está quebrada? Expected: não por si só; compare os hashes de código, receita e dados de origem e as métricas principais, e apenas uma divergência ali significa que a execução não foi reproduzida.

## Wrong answers

- "Reexecute do início por segurança." O estágio caro custa semanas; o grafo tipado diz exatamente quais estágios estão inválidos.
- "Mantenha o arquivo de checkpoint latest e sobrescreva a cada passo." Um nome mutável não pode ser verificado nem reproduzido; endereçamento por conteúdo é o que torna o conjunto de rollback confiável.
- "Se os pesos não são idênticos bit a bit, o pipeline não é reproduzível." Treino distribuído não é determinístico; reprodutibilidade é definida nos hashes de código, receita e dados de origem e nas métricas.

## Taught in

A [lição de pipeline completo de LLM](../../../phases/10-llms-from-scratch/13-building-complete-llm-pipeline/) traz as três classes de custo, a regra de descendentes, o store endereçado por conteúdo e a distinção entre reproduzível e determinístico.
