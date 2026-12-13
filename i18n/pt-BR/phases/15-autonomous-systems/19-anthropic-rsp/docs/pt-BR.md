# Anthropic Responsible Scaling Policy v3.0

> A RSP v3.0 entrou em vigor em 24 de fevereiro de 2026, substituindo a política de 2023. Mitigação em dois níveis: o que a Anthropic fará unilateralmente vs o que é enquadrado como recomendação para toda a indústria (incluindo padrões de segurança RAND SL-4). Adiciona Frontier Safety Roadmaps e Risk Reports como documentos permanentes em vez de entregáveis pontuais. Remove o compromisso de pausa de 2023. Introduz o limiar AI R&D-4: uma vez ultrapassado, a Anthropic deve publicar um caso afirmativo (affirmative case) identificando riscos de desalinhamento e mitigações. O Claude Opus 4.6 não o ultrapassa. A Anthropic afirma no anúncio da v3.0 que "descartar isso com confiança está se tornando difícil". A SaferAI avaliou a RSP de 2023 em 2,2; rebaixou a v3.0 para 1,9, colocando a Anthropic na categoria de RSP "fraca" ao lado da OpenAI e do DeepMind. Limiares qualitativos substituíram os compromissos quantitativos de 2023; remover a cláusula de pausa é a regressão mais acentuada.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, motor de decisão de limiar da RSP), TypeScript
**Pré-requisitos:** Fase 15 · 06 (AAR), Fase 15 · 07 (RSI)
**Tempo:** ~45 minutos

## O problema

Laboratórios de fronteira publicam políticas de escalonamento que são em parte documentos técnicos, em parte documentos de governança e em parte sinais para reguladores. A RSP v3.0 é o documento atual da Anthropic. Lê-la com atenção importa não porque a conformidade com ela seja vinculante (não é), mas porque o enquadramento molda como um laboratório concebe o risco catastrófico e como comunica trade-offs ao público.

A diferença entre a v3.0 e a v2.0 é a unidade útil. O que foi adicionado: Frontier Safety Roadmaps, Risk Reports, o limiar AI R&D-4. O que foi removido: o compromisso de pausa de 2023. O que foi reenquadrado: um cronograma de mitigação em dois níveis dividido entre unilateral da Anthropic e recomendação da indústria. Uma revisão externa — SaferAI — rebaixou a nota de 2,2 (v2) para 1,9 (v3.0). É assim que uma política de escalonamento pode ficar menos rigorosa enquanto parece mais polida.

## O conceito

### O cronograma de mitigação em dois níveis

- **Ações unilaterais da Anthropic**: o que a Anthropic fará independentemente do que outros laboratórios façam. Treinamento para acima de um limiar, medidas específicas de segurança, portões específicos de deploy.
- **Recomendações para toda a indústria**: o que a Anthropic acha que a indústria deveria fazer coletivamente. Inclui padrões de segurança RAND SL-4. Não são compromissos do lado da Anthropic; são defesa de políticas (policy advocacy).

A estrutura em dois níveis não existia na v2. Isso significa que o leitor precisa olhar em qual coluna cada compromisso vive. Uma medida de segurança na coluna de "recomendação para toda a indústria" não é uma promessa da Anthropic; é uma esperança da Anthropic.

### O limiar AI R&D-4

Este é o nível de capacidade que a RSP v3.0 nomeia como o próximo limiar importante. Especificamente: um modelo que possa automatizar uma fração substancial da pesquisa em IA a custo competitivo. Uma vez que a Anthropic acredite que um modelo o ultrapassa, ela deve publicar um caso afirmativo identificando riscos de desalinhamento e mitigações antes de continuar escalando.

O Claude Opus 4.6 não o ultrapassa segundo o anúncio da v3.0. O documento acrescenta: "descartar isso com confiança está se tornando difícil". Essa formulação importa; ela admite que o limiar está próximo o suficiente para ser uma preocupação viva, não um limite especulativo.

A Lição 6 (Pesquisa Automatizada de Alinhamento) e a Lição 7 (Autoaperfeiçoamento Recursivo) alimentam diretamente esse limiar. Pesquisadores automatizados de alinhamento cruzando barras de qualidade de pesquisa são evidência de que o limiar AI R&D-4 está se aproximando.

### Frontier Safety Roadmaps e Risk Reports

A v3.0 eleva dois tipos de artefatos a documentos permanentes:

- **Frontier Safety Roadmap**: documento prospectivo descrevendo trabalho de segurança planejado, expectativas de capacidade e pesquisa de mitigação.
- **Risk Report**: documento retrospectivo sobre modelos específicos após o lançamento, descrevendo capacidade observada e risco residual.

Ambos são públicos. Ambos são atualizados em uma cadência declarada. A utilidade é: o leitor pode acompanhar como o que a Anthropic disse que faria em um Roadmap se compara ao que ela relata em um Risk Report.

### Removendo a cláusula de pausa

A RSP de 2023 incluía um compromisso explícito de pausa: se um modelo ultrapassasse limiares específicos de capacidade, o treinamento pausaria até que as mitigações estivessem em vigor. A v3.0 substitui a pausa explícita por uma formulação mais suave (publicar um caso afirmativo, prosseguir se as mitigações forem adequadas). A SaferAI e outros analistas apontaram isso diretamente como a regressão mais forte no novo documento.

O argumento de política para a mudança: limiares quantitativos em 2023 revelaram-se inatingíveis pelos benchmarks de capacidade da era de 2026 porque os próprios benchmarks foram reescalonados. O contra-argumento: uma cláusula de pausa em uma política de escalonamento é um mecanismo de compromisso; removê-la remove a credibilidade da política.

### O rebaixamento da SaferAI

A SaferAI é uma organização independente que avalia documentos no estilo RSP. Sua avaliação pública: a RSP de 2023 da Anthropic obteve 2,2 (em uma escala em que 4,0 é a melhor RSP atual e 1,0 é nominal). A v3.0 obteve 1,9. Isso moveu a Anthropic de "moderada" para "fraca", juntando-se à OpenAI e ao DeepMind na categoria fraca.

Os fatores de rebaixamento segundo a SaferAI:
- Limiares qualitativos substituíram os quantitativos.
- Compromisso de pausa removido.
- Mitigações do limiar AI R&D-4 são descritas como "caso afirmativo" em vez de medidas específicas.
- Mecanismos de revisão dependem do Safety Advisory Group da Anthropic, com supervisão independente limitada.

### O que esta lição não é

Esta não é uma lição de conformidade. A RSP v3.0 não é uma regulação; nada força a Anthropic a segui-la. A lição está em ler o documento com a especificidade e o ceticismo que ele merece. Políticas de escalonamento são o principal sinal público que laboratórios de fronteira emitem sobre postura de risco catastrófico. Lê-las bem é uma habilidade prática para qualquer pessoa cujo trabalho dependa de capacidades de fronteira.

```figure
a5-rsp-ladder
```

## Use na prática

`code/main.py` implementa um pequeno motor de decisão que espelha o formato de avaliação de limiar da RSP: dado um modelo candidato e um conjunto de medições de capacidade, retorna se o limiar AI R&D-4 foi ultrapassado, as seções necessárias do caso afirmativo e se o deploy pode prosseguir. É intencionalmente simples; o objetivo é tornar explícita a lógica do documento.

## Entregue

`outputs/skill-scaling-policy-review.md` analisa uma política de escalonamento (Anthropic, OpenAI, DeepMind ou interna) contra a referência v3.0: estrutura em dois níveis, limiares, compromissos de pausa, revisão independente.

## Exercícios

1. Execute `code/main.py`. Alimente três modelos sintéticos em diferentes níveis de capacidade. Confirme que o avaliador de limiar se comporta conforme esperado e produz o template correto de caso afirmativo.

2. Leia a RSP v3.0 na íntegra (32 páginas). Identifique cada compromisso que vive no nível "recomendação para toda a indústria". Quais desses compromissos teriam sido "unilaterais da Anthropic" na v2?

3. Leia a metodologia de avaliação de RSP da SaferAI. Reproduza a nota 1,9 para a v3.0 aplicando a rubrica deles ao documento. Qual linha da rubrica mais impulsionou o rebaixamento?

4. O compromisso de pausa de 2023 foi removido. Proponha um compromisso substituto que preserve a credibilidade da política enquanto reconhece o problema de reescalonamento de benchmarks de 2026.

5. Compare a RSP v3.0 ao OpenAI Preparedness Framework v2 (Lição 20). Escolha uma área onde a v3.0 é mais forte. Escolha uma área onde o Preparedness Framework é mais forte.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| RSP | "Política de escalonamento da Anthropic" | Responsible Scaling Policy; v3.0 em vigor em 24 de fev de 2026 |
| AI R&D-4 | "Limiar de automação de pesquisa" | Capacidade de automatizar pesquisa substancial de IA a custo competitivo |
| Caso afirmativo | "Justificativa de segurança" | Argumento publicado de que riscos foram identificados e mitigações são adequadas |
| Frontier Safety Roadmap | "Plano futuro" | Documento permanente sobre trabalho de segurança planejado e capacidades esperadas |
| Risk Report | "Retrospectiva de um modelo" | Documento permanente sobre capacidade observada e risco residual após lançamento |
| Mitigação em dois níveis | "Unilateral vs indústria" | Compromissos da Anthropic vs recomendações da indústria, separados |
| Compromisso de pausa | "Cláusula de 2023" | Promessa explícita de pausar treinamento; removida na v3.0 |
| Nota da SaferAI | "Nota independente de RSP" | Rubrica de terceiros; v3.0 obteve 1,9 (v2 obteve 2,2) |

## Leitura complementar

- [Anthropic — Responsible Scaling Policy v3.0](https://anthropic.com/responsible-scaling-policy/rsp-v3-0) — a política completa de 32 páginas.
- [Anthropic — RSP v3.0 announcement](https://www.anthropic.com/news/responsible-scaling-policy-v3) — resumo das mudanças em relação à v2.
- [Anthropic — Frontier Safety Roadmap](https://anthropic.com/responsible-scaling-policy/roadmap) — documento permanente vinculado a partir da RSP v3.0.
- [Anthropic — Risk Report: February 2026](https://www.anthropic.com/feb-2026-risk-report) — retrospectiva sobre o Claude Opus 4.6, o modelo de fronteira quando foi publicado.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — conecta o AI R&D-4 à autonomia medida.
