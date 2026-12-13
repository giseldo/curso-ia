# Ecossistema de pesquisa em alinhamento — MATS, Redwood, Apollo, METR

> Cinco organizações definem a camada de pesquisa em alinhamento fora dos laboratórios em 2026. MATS (ML Alignment & Theory Scholars): 527+ pesquisadores desde o fim de 2021, 180+ artigos, 10 mil+ citações, índice h 47; a turma do verão de 2024 se constituiu como 501(c)(3) com ~90 bolsistas e 40 mentores; 80% dos ex-alunos anteriores a 2025 trabalham com segurança, com 200+ na Anthropic, DeepMind, OpenAI, UK AISI, RAND, Redwood, METR e Apollo. Redwood Research: laboratório de alinhamento aplicado fundado por Buck Shlegeris; introduziu o AI Control (Lição 10); colabora com o UK AISI em safety cases de controle. Apollo Research: avaliações de scheming pré-implantação para laboratórios de fronteira; autora de In-Context Scheming (Lição 8) e Towards Safety Cases for AI Scheming. METR (Model Evaluation and Threat Research): avaliações de capacidade baseadas em tarefas, estudos de horizonte de tempo de tarefas autônomas; "Common Elements of Frontier AI Safety Policies" compara os frameworks dos laboratórios. Eleos AI Research: avaliações de bem-estar de modelos pré-implantação (Lição 19); conduziu a avaliação de bem-estar do Claude Opus 4.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 18 · 01-27 (lições anteriores da Fase 18)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Identificar as cinco organizações do ecossistema de pesquisa em alinhamento fora dos laboratórios e o produto principal de cada uma.
- Descrever a escala do MATS (bolsistas, artigos, índice h) e seu papel como pipeline de talentos.
- Descrever a agenda de AI Control da Redwood e sua parceria com o UK AISI.
- Descrever a metodologia de avaliação baseada em tarefas da METR.

## O problema

Os laboratórios de fronteira (Lição 18) produzem avaliações de segurança internamente e publicam resultados selecionados. O ecossistema fora dos laboratórios é onde as avaliações são validadas, onde novos modos de falha são descobertos primeiro e onde o talento é formado. Entender o ecossistema ajuda a interpretar quais achados de pesquisa são considerados confiáveis, e por quem.

## O conceito

### MATS (ML Alignment & Theory Scholars)

Iniciado no fim de 2021. Programa de mentoria em pesquisa; os bolsistas passam 10-12 semanas com um pesquisador sênior em um problema específico de alinhamento.

Escala (2026):
- 527+ pesquisadores desde a criação.
- 180+ artigos publicados.
- 10 mil+ citações.
- Índice h 47.
- Verão de 2024: 90 bolsistas + 40 mentores; constituído como 501(c)(3).

Resultados de carreira: ~80% dos ex-alunos anteriores a 2025 trabalham com segurança. 200+ na Anthropic, DeepMind, OpenAI, UK AISI, RAND, Redwood, METR e Apollo.

### Redwood Research

Laboratório de alinhamento aplicado. Fundado por Buck Shlegeris. Introduziu a agenda de AI Control (Lição 10). Colabora com o UK AISI em safety cases de controle. Aconselha a DeepMind e a Anthropic no design de avaliações.

Artigos canônicos: Greenblatt, Shlegeris et al., "AI Control" (arXiv:2312.06942, ICML 2024); Alignment Faking (Greenblatt, Denison, Wright et al., arXiv:2412.14093, em conjunto com a Anthropic).

Estilo: modelos de ameaça específicos, adversários de pior caso, protocolos concretos que podem ser submetidos a testes de estresse.

### Apollo Research

Avaliações de scheming pré-implantação para laboratórios de fronteira. Autora de In-Context Scheming (Lição 8, arXiv:2412.04984). Parceira na colaboração de treinamento anti-scheming da OpenAI em 2025. Produz Towards Safety Cases for AI Scheming (2024).

Estilo: avaliações em cenários agênticos em que a decepção pode emergir; decomposição em três pilares (desalinhamento, direcionamento a objetivos, consciência situacional).

### METR (Model Evaluation and Threat Research)

Avaliações de capacidade baseadas em tarefas. Estudos de horizonte de tempo de conclusão de tarefas autônomas. "Common Elements of Frontier AI Safety Policies" (metr.org/common-elements, 2025) compara os frameworks dos laboratórios.

Coautora, com a Apollo, do esboço de safety case para AI Scheming.

Estilo: avaliações de tarefas de longo horizonte, medição empírica de capacidade, síntese de frameworks.

### Eleos AI Research

Avaliações de bem-estar de modelos pré-implantação. Conduziu a avaliação de bem-estar do Claude Opus 4 documentada na seção 5.3 do system card. Fornece a verificação metodológica externa para as afirmações relacionadas a bem-estar da Lição 19.

### O fluxo

O MATS forma pesquisadores. Os egressos vão para a Anthropic, DeepMind, OpenAI (equipes de segurança dos laboratórios) ou para Redwood, Apollo, METR, Eleos (avaliação externa). Os avaliadores externos fazem parcerias com laboratórios e com o UK AISI / CAISSI (antigo CAISI). As publicações realimentam o ecossistema e chegam ao MATS para a próxima turma.

### Por que essa camada importa

Avaliações de fonte única não são confiáveis: laboratórios que avaliam seus próprios modelos têm um conflito de interesse estrutural. Avaliadores externos podem levantar e validar modos de falha que o laboratório talvez subnotifique. O artigo Sleeper Agents de 2024 (Lição 7) foi Anthropic + Redwood; Alignment Faking foi Anthropic + Redwood; In-Context Scheming foi Apollo; Anti-Scheming foi Apollo + OpenAI. A estrutura multiorganizacional é o controle de qualidade.

### Onde isto se encaixa na Fase 18

As lições 7-11 referenciam trabalhos da Redwood e da Apollo; a Lição 18 referencia a comparação de frameworks da METR; a Lição 19 referencia a Eleos. A Lição 28 é o mapa organizacional explícito do ecossistema em que o restante da Fase se apoia.

```figure
sae-features
```

## Use na prática

Sem código. Leia o "Common Elements of Frontier AI Safety Policies" da METR como exemplo de como a síntese externa agrega valor ao trabalho interno de políticas dos laboratórios.

## Entregue

Esta lição produz `outputs/skill-ecosystem-map.md`. Dada uma afirmação ou avaliação de alinhamento, ela identifica a organização, o veículo de publicação e o estilo metodológico, e confere com organizações contrapartes conhecidas.

## Exercícios

1. Escolha um artigo das lições 7-15 e identifique as organizações envolvidas. Confira os autores com ex-alunos do MATS e com afiliações atuais do ecossistema.

2. Leia o "Common Elements of Frontier AI Safety Policies" da METR. Identifique as três convergências entre laboratórios que eles enfatizam e as duas maiores divergências.

3. Os resultados de carreira do MATS são ~80% em segurança. Argumente se essa pressão de seleção é adaptativa (forma o campo) ou enviesada (filtra posições heterodoxas).

4. Redwood e Apollo fazem trabalhos de controle/scheming, mas com estilos diferentes. Escolha um modo de falha e descreva como cada uma o investigaria.

5. A Eleos AI é a única organização exclusivamente dedicada ao bem-estar de modelos. Projete uma hipotética segunda organização focada em uma questão adjacente ao bem-estar (liberdade cognitiva, corporificação robótica etc.) e articule sua metodologia.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| MATS | "o programa de mentoria" | ML Alignment & Theory Scholars; 527+ pesquisadores desde 2021 |
| Redwood Research | "o laboratório de controle" | Alinhamento aplicado; autores do AI Control; parceiro do UK AISI |
| Apollo Research | "as avaliações de scheming" | Avaliações de scheming pré-implantação para laboratórios de fronteira |
| METR | "as avaliações de horizonte de tarefas" | Avaliações de capacidade baseadas em tarefas; síntese de frameworks |
| Eleos AI | "o laboratório de bem-estar" | Avaliações de bem-estar de modelos pré-implantação |
| Pipeline de talentos | "MATS -> laboratórios" | Egressos do MATS vão para Anthropic, DM, OpenAI, Redwood, Apollo, METR |
| Avaliação externa | "verificação de fora do laboratório" | Avaliação não feita pelo produtor do modelo; agrega credibilidade |

## Leituras complementares

- [MATS (ML Alignment & Theory Scholars)](https://www.matsprogram.org/) — o programa de mentoria
- [Redwood Research](https://www.redwoodresearch.org/) — artigos de AI Control
- [Apollo Research](https://www.apolloresearch.ai/) — avaliações de scheming
- [METR — Common Elements of Frontier AI Safety Policies](https://metr.org/blog/2025-03-26-common-elements-of-frontier-ai-safety-policies/) — comparação de frameworks
- [Eleos AI Research](https://www.eleosai.org/research) — metodologia de bem-estar de modelos
