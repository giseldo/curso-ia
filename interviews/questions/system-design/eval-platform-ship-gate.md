---
id: eval-platform-ship-gate
title: Projete o gate que decide se um modelo vai ao ar
card: system-design
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [eval-gate, manifest, regression, contamination, reproducibility]
minutes: 20
lessons: [phases/10-llms-from-scratch/13-building-complete-llm-pipeline]
manuals: []
practice: []
cheatsheet: [llm-pipeline-capstone, llm-evaluation]
related: [system-design/pipeline-rollback-plan, system-design/finetune-pipeline-design, system-design/rag-service-company-docs]
updated: 2026-11-03
---

Um time treina e alinha modelos em um pipeline multiestágio e envia o resultado para serving. Projete a plataforma de avaliação que decide se um artefato pode ir ao ar: o que ela lê, o que é um gate, quais dois gates pegam a maioria dos desastres, como ela lida com um gate reprovado e como um terceiro reproduz uma decisão.

## Short answer

A plataforma lê um manifesto que descreve a execução por completo, com seed, revisão de código e hash de entrada e saída para cada estágio, e avalia gates numéricos escritos antes do início da execução. Um gate de regressão cobra do modelo novo o desempenho do anterior nos benchmarks centrais e pega bugs de treino; um gate de orçamento de KL limita o quanto a política alinhada derivou da referência e pega alinhamento exagerado. Um gate reprovado retém a execução para um revisor nomeado cujo override é registrado no manifesto, e qualquer pessoa pode reproduzir a decisão porque o relatório de avaliação é endereçado por conteúdo e o hash dos dados de avaliação faz parte dele.

## Full answer

### O que a plataforma lê

O manifesto é o arquivo único que descreve a execução o suficiente para reproduzi-la: versão do pipeline, seed, revisão de código e, por estágio, receita, hash de entrada, hash de saída, tempo de relógio e custo. O hash de saída de um estágio é o hash de entrada do próximo, então um artefato corrompido ou trocado interrompe o pipeline antes de qualquer avaliação. Artefatos são tipados: um relatório de avaliação carrega pontuações de benchmarks, diffs de regressão e o hash dos dados de avaliação, de modo que um relatório não pode ser confundido com um checkpoint nem anexado ao modelo errado.

### Gates

Todo gate é um limiar numérico escrito antes de o treino começar, por exemplo um benchmark central pelo menos igual ao baseline mais 0.5, um benchmark de código pelo menos igual ao baseline mais 1.0, um benchmark de veracidade sem queda, uma taxa de recusa de segurança de no máximo 0.05, uma KL em relação à referência de no máximo 25.0 e um custo total de no máximo 50000. Nada de gates "parece bom" e nada de aprovações subjetivas. Se todo gate passar, o artefato é marcado como publicável; se qualquer um falhar, a execução é retida.

### Os dois gates que mais importam

- Regressão: o novo modelo precisa ser pelo menos tão bom quanto o anterior no conjunto central. Isso pega bugs de treino, misturas ruins de dados e tokenizadores quebrados.
- Orçamento de KL: a política alinhada não pode derivar além de um limite definido em relação à referência. Isso pega alinhamento que exagerou e empurrou o modelo para um comportamento estreito.

Todo pipeline de produção tem os dois.

### Contaminação

Um gate que compara o hash dos dados de avaliação com os shards de treino por correspondência exata ou sobreposição longa de n-gramas, e reprova quando a sobreposição passa de uma fração pequena, mantém honesto um ganho de benchmark. O exercício da lição de pipeline define essa fração em 0.1% com correspondência de 13-gramas.

### Retenções, overrides e reprodução

Uma execução retida é um ponto de decisão, não uma falha. Um revisor nomeado aprova o rollback ou faz o override, e o override é gravado no manifesto com o nome. A reprodução funciona porque o manifesto, o relatório de avaliação endereçado por conteúdo e o hash dos dados de avaliação identificam as entradas exatas; um colega em outro continente roda o gate contra os mesmos hashes e precisa obter o mesmo veredito. Reproduzível não é determinístico: pesos podem diferir em nível de pequenos arredondamentos entre execuções, então a reprodução verifica hashes e métricas principais, não tensores idênticos bit a bit.

### Onde a plataforma se encaixa

O gate roda após a avaliação e após a quantização, porque pesos quantizados precisam passar nos mesmos limiares do modelo completo. Os três comandos são plan, run e gate; plan é gratuito e pega limiares ausentes e hashes defasados antes de gastar computação.

## Follow-ups

- **Level 3:** Por que os limiares precisam ser escritos antes da execução? Expected: um limiar escolhido depois de ver as pontuações é ajustado para aprovar o modelo; um gate só é um gate se puder reprovar.
- **Level 3:** Uma mudança no conjunto de avaliação invalida o quê? Expected: apenas a decisão de envio; o hash dos dados de avaliação muda, o relatório é recalculado e os artefatos de treino continuam válidos.
- **Level 4:** O modelo quantizado passa em todos os gates exceto no índice de recusas por segurança, que subiu um pouco. O que você publica? Expected: nada sem um override registrado; o gate existe para o artefato de serving, e a receita da lição mantém avaliações de segurança em uma quantização de maior precisão onde deltas importam.
- **Level 4:** Como a plataforma impede que um modelo treinado no estágio errado chegue ao gate? Expected: artefatos tipados e assinaturas de estágio tipadas, de modo que um checkpoint ajustado por preferência não entra no caminho supervisionado e a incompatibilidade falha no tempo de plan.

## Wrong answers

- "Peça para um revisor olhar amostras e aprovar." Aprovações subjetivas não são gates; um gate é um número que pode falhar, e o papel do revisor é o override registrado.
- "Rode o treino de novo para confirmar um resultado." Pré-treino custa semanas; a reprodução verifica hashes e métricas contra o manifesto.
- "Um benchmark basta se for o certo." O conjunto de regressão e o orçamento de KL pegam falhas diferentes, e um gate de segurança pega uma terceira.

## Taught in

A [lição de pipeline completo de LLM](../../../phases/10-llms-from-scratch/13-building-complete-llm-pipeline/) define o manifesto, os artefatos tipados, o gate de avaliação e as regras de override e reprodução.
