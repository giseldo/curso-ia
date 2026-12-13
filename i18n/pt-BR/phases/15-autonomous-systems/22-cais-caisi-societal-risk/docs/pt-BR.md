# CAIS, CAISSI (antigo CAISI) e Risco em Escala Societal

> O CAISSI é o Center for Advancing Innovation and Standards for Super Intelligence, um centro do governo dos EUA dentro do NIST que conduz acordos voluntários com laboratórios de IA e avaliações não classificadas de capacidades. Ele se chamava CAISI, Center for AI Standards and Innovation, até o NIST renomeá-lo em 2026. É frequentemente confundido com o CAIS, o Center for AI Safety, uma organização sem fins lucrativos que estuda risco de IA em escala societal. Esta lição separa os dois e mapeia o que cada um faz. O Center for AI Safety (CAIS, São Francisco, fundado em 2022 por Hendrycks e Zhang) publica o framework de quatro riscos — uso malicioso, corridas de IA, riscos organizacionais, IAs descontroladas (rogue AIs) — e a declaração de maio de 2023 sobre risco de extinção assinada por centenas de professores e líderes de empresas. Lançamentos do CAIS em 2026: AI Dashboard para avaliação de modelos de fronteira, Remote Labor Index (com a Scale AI), Superintelligence Strategy Paper, newsletter AI Frontiers. Uma entidade distinta: o Center for Advancing Innovation and Standards for Super Intelligence do NIST (CAISSI, antigo CAISI) — acordos voluntários voltados ao governo dos EUA e avaliações não classificadas de capacidades focadas em riscos cibernéticos, biológicos e de armas químicas. O CAIS sinaliza o risco organizacional como um dos quatro riscos de nível superior: cultura de segurança, auditorias rigorosas, defesas em múltiplas camadas e segurança da informação são fundamentais, mas rotineiramente trocadas por velocidade de deploy. A lei SB-53 da Califórnia, se sancionada, seria a primeira regulação estadual dos EUA para risco catastrófico.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, inventário de quatro riscos e combinador de mitigações), TypeScript
**Pré-requisitos:** Fase 15 · 19 (RSP), Fase 15 · 20 (PF + FSF)
**Tempo:** ~45 minutos

## O problema

As Lições 19 e 20 cobriram políticas de escalonamento internas dos laboratórios. A Lição 21 cobriu avaliação independente de capacidades. Esta lição cobre a terceira perspectiva: organizações da sociedade civil e governamentais que moldam o debate público e a linha de base regulatória para risco catastrófico de IA.

Duas entidades distintas importam. O CAIS é uma organização de pesquisa sem fins lucrativos que publica frameworks para pensar sobre risco de IA e coordena declarações públicas. O CAISSI é um centro do governo dos EUA dentro do NIST que conduz acordos voluntários com laboratórios e avaliações não classificadas de capacidades. Os nomes rimam; as missões não se sobrepõem. Um profissional deve conhecer ambos.

O conteúdo prático: o framework de quatro riscos do CAIS é a taxonomia de risco em escala societal mais amplamente citada na literatura. Cultura de segurança e risco organizacional são um desses quatro, e este é o que está mais diretamente sob o controle de um profissional. O SB-53 (Califórnia) seria a primeira regulação estadual dos EUA para risco catastrófico se sancionado; o enquadramento do projeto importa porque a regulação estadual historicamente tem liderado a ação federal na política de tecnologia dos EUA.

## O conceito

### CAIS — Center for AI Safety

- Fundação: 2022 em São Francisco, por Dan Hendrycks e Oliver Zhang. Hendrycks é Diretor Executivo e de Pesquisa; Zhang é Diretor-Geral.
- Status: organização sem fins lucrativos 501(c)(3).
- Produção notável de 2023: declaração sobre risco de extinção, coassinada por centenas de pesquisadores e CEOs. Afirmava: "Mitigar o risco de extinção por IA deve ser uma prioridade global ao lado de outros riscos em escala societal, como pandemias e guerra nuclear."
- Produções de 2026: AI Dashboard para avaliação de modelos de fronteira, Remote Labor Index (em conjunto com a Scale AI), Superintelligence Strategy Paper, newsletter AI Frontiers.

### O framework de quatro riscos

O framework do CAIS agrupa o risco catastrófico de IA em quatro categorias de nível superior:

1. **Uso malicioso (Malicious use)**: um ator mal-intencionado usa IA para causar dano (síntese de armas biológicas, desinformação, ataques cibernéticos).
2. **Corridas de IA (AI races)**: pressão competitiva entre laboratórios, empresas ou nações empurra o deploy além do ponto em que é seguro.
3. **Riscos organizacionais (Organizational risks)**: dinâmicas internas de laboratórios (falhas de cultura de segurança, auditoria insuficiente, segurança subfinanciada) produzem um deploy ruim.
4. **IAs descontroladas (Rogue AIs)**: uma IA suficientemente capaz persegue objetivos que conflitam com o bem-estar humano.

Esta não é a única taxonomia; é a mais citada. As categorias não são mutuamente exclusivas — uma IA descontrolada produzida por uma organização que trocou auditoria por velocidade em uma corrida envolve todas as quatro.

### Onde vive o risco organizacional

Das quatro categorias, o risco organizacional é a mais acionável para profissionais. A cultura de segurança de um laboratório, o rigor de auditoria, a camada de defesas e a segurança da informação decidem se o modelo é entregue com os controles das Lições 10–18 realmente em vigor, ou se esses controles são itens de checklist que ninguém verificou.

As alavancas concretas de risco organizacional:

- **Cultura de segurança**: os membros da equipe se sentem capazes de escalar uma preocupação sem custo para a carreira? Pesquisas do CAIS mostram que esse é um forte preditor das outras alavancas.
- **Auditorias rigorosas**: externas e internas. Auditorias apenas internas produzem relatórios otimistas.
- **Defesas em múltiplas camadas**: nenhuma camada isolada é suficiente (o tema central da Fase 15).
- **Segurança da informação**: vazamento de pesos do modelo, vazamento de dados de avaliação, vazamento de técnicas de contorno de monitoramento. O RAND SL-4 na Lição 19 é um padrão específico.

### CAISSI — Center for Advancing Innovation and Standards for Super Intelligence

- Opera dentro do NIST. Chamava-se Center for AI Standards and Innovation (CAISI) até 2026, quando o NIST adotou o termo "super intelligence" sob a Ordem Executiva 14434 (29 de setembro de 2026).
- Conduz acordos voluntários com laboratórios de fronteira.
- Publica avaliações não classificadas de capacidades focadas em riscos cibernéticos, biológicos e de armas químicas.
- Distinto do CAIS; as siglas colidem; verifique a URL (nist.gov) para confirmar qual deles você está lendo.

O papel do CAISSI é a contraparte pública e voltada ao governo dos engajamentos privados do METR com laboratórios (Lição 21). Relatórios do CAISSI são não classificados; relatórios do METR são frequentemente protegidos por NDA. Um profissional que lê ambos obtém um quadro mais completo.

### SB-53 da Califórnia

O projeto de lei do Senado da Califórnia (sessão 2025–2026) aborda risco catastrófico de modelos de fronteira. Disposições-chave conforme redigido:

- Limiares específicos de capacidade que disparam obrigações em nível estadual.
- Proteções para denunciantes (whistleblowers) funcionários de laboratórios de IA.
- Requisitos de relato de incidentes para falhas catastróficas.

Se sancionado, seria a primeira regulação estadual dos EUA para risco catastrófico. Independentemente do status de sanção, o enquadramento do projeto molda como outras legislaturas estaduais abordam o problema. Profissionais na Califórnia devem acompanhar o status do projeto; profissionais em outros lugares devem lê-lo para entender como provavelmente será a regulação estadual nos EUA.

### Risco em escala societal não é um problema de camada única

O tema central da Fase 15 — defesa em profundidade — aplica-se também à camada societal. Nenhuma organização, regulação ou framework isolado fecha o risco catastrófico. O ecossistema só funciona quando:

- Laboratórios entregam políticas de escalonamento (Lições 19, 20).
- Avaliadores externos produzem medições (Lição 21).
- A sociedade civil acompanha e divulga (CAIS).
- O governo conduz programas voluntários e regulação de base (CAISSI, SB-53).
- Profissionais constroem controles em múltiplas camadas (Lições 10–18).

Esta é a síntese final da fase: cada lição anterior é uma camada em uma pilha cuja completude importa mais do que a força de qualquer camada isolada.

```figure
a5-four-risks
```

## Use na prática

`code/main.py` implementa uma pequena ferramenta de inventário de risco. Dado um deploy proposto, ela marca o deploy contra as categorias de quatro riscos e retorna um checklist de mitigação. É um auxiliar de leitura para o framework, não um substituto para o julgamento humano.

## Entregue

`outputs/skill-societal-risk-review.md` analisa um deploy quanto à postura de risco em escala societal: quais das quatro categorias ele toca, quais mitigações estão em vigor e qual é a exposição ao risco organizacional.

## Exercícios

1. Execute `code/main.py`. Alimente três deploys sintéticos em diferentes escalas. Confirme que as tags de quatro riscos correspondem ao que você esperaria; identifique um caso em que a ferramenta marca de menos ou de mais.

2. Leia o artigo de quatro riscos do CAIS na íntegra. Escolha uma categoria de risco e escreva dois parágrafos sobre o que você acredita ser o desenvolvimento mais importante de 2026 nessa categoria.

3. Leia um rascunho atual do SB-53 da Califórnia. Identifique uma disposição que você acredita fortalecer a postura de risco catastrófico e uma que você acredita enfraquecê-la. Justifique ambas.

4. Escolha um deploy de IA em produção que você conhece (seu ou publicado). Pontue-o contra as subalavancas de risco organizacional: cultura de segurança, rigor de auditoria, defesas em múltiplas camadas, segurança da informação. Qual é a mais fraca? O que custaria colocá-la no nível adequado?

5. Esboce uma versão de 2028 do framework de quatro riscos que reflita um ano adicional de capacidade e um ano adicional de experiência em deploy. O que você adicionaria, removeria ou reagruparia?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| CAIS | "Center for AI Safety" | Organização sem fins lucrativos; framework de quatro riscos; declaração de extinção de 2023 |
| CAISSI | "Segurança de IA do governo dos EUA" | Centro do NIST, chamado CAISI até 2026; acordos voluntários; evals não classificadas |
| Framework de quatro riscos | "Taxonomia do CAIS" | uso malicioso, corridas de IA, riscos organizacionais, IAs descontroladas |
| Uso malicioso | "Ator mal-intencionado usa IA" | Armas biológicas, desinformação, ataques cibernéticos |
| Corridas de IA | "Pressão competitiva" | Laboratórios/empresas/nações empurram deploy além da segurança |
| Risco organizacional | "Falha interna de laboratório" | Cultura de segurança, auditoria, defesas, segurança da informação |
| Rogue AI | "Agente desalinhado" | IA capaz perseguindo objetivos conflitantes com o bem-estar humano |
| SB-53 da Califórnia | "Regulação estadual" | Projeto de lei 2025–2026; primeira regulação estadual dos EUA de risco catastrófico se sancionada |

## Leitura complementar

- [Center for AI Safety](https://safe.ai/) — casa institucional do framework de quatro riscos.
- [CAIS — AI Risks that Could Lead to Catastrophe](https://safe.ai/ai-risk) — o artigo de quatro riscos.
- [CAIS — May 2023 statement on extinction risk](https://safe.ai/statement-on-ai-risk) — declaração conjunta curta.
- [NIST CAISSI](https://www.nist.gov/caissi) — centro de padrões e avaliação para superinteligência voltado ao governo, antigo CAISI.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — conecta compromissos em nível de laboratório ao enquadramento em escala societal.
