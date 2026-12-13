# Marcos Regulatórios — UE, EUA, Reino Unido, Coreia

> Quatro regimes regulatórios principais definem o cenário de governança de IA em 2026. EU AI Act (em vigor desde 1º de agosto de 2024) — práticas proibidas e alfabetização em IA a partir de 2 de fevereiro de 2025; obrigações de GPAI a partir de 2 de agosto de 2025; aplicabilidade plena e transparência do Artigo 50 em 2 de agosto de 2026; GPAI legado e sistemas de alto risco embarcados em 2 de agosto de 2027; penalidades de até 15M EUR ou 3% do faturamento global. Código de Prática de GPAI (10 de julho de 2025): três capítulos — Transparência, Direitos Autorais, Segurança e Proteção — 12 compromissos; fiscalização começa em agosto de 2026. UK AISI -> AI Security Institute (fevereiro de 2025): renomeação sinaliza escopo mais estreito. US AISI -> CAISI (junho de 2025): Center for AI Standards and Innovation sob o NIST; mudança para postura pró-crescimento. Lei-Quadro de IA da Coreia (aprovada em dezembro de 2024, vigente em janeiro de 2026): Artigo 12 estabelece o AISI sob o MSIT; exige representantes locais para empresas estrangeiras de IA, avaliação de risco e medidas de segurança para IA de alto impacto e generativa.

**Tipo:** Learn
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 18 · 18 (frameworks de fronteira), Fase 18 · 27 (governança de dados)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever os níveis de risco do EU AI Act (proibido, alto risco, propósito geral, risco limitado) e o cronograma de agosto de 2025 / agosto de 2026 / agosto de 2027.
- Descrever os três capítulos do Código de Prática de GPAI e quais provedores cada um vincula.
- Descrever as renomeações de 2025: UK AISI -> AI Security Institute; US AISI -> CAISI; o que cada renomeação implica sobre a direção política.
- Enunciar a disposição central da Lei-Quadro de IA da Coreia.

## O problema

Frameworks de laboratórios (Lição 18) são voluntários. Marcos regulatórios são obrigatórios. O período de 2024-2026 viu a primeira onda de regulação abrangente de IA entrar em vigor. Implantadores precisam mapear controles técnicos para obrigações regulatórias; o mapeamento difere por jurisdição.

## O conceito

### EU AI Act

**Em vigor desde 1º de agosto de 2024.** Estrutura por níveis de risco:

- **Práticas proibidas** (Artigo 5). Pontuação social, identificação biométrica remota em tempo real em público (com exceções para aplicação da lei), manipulação exploratória de grupos vulneráveis. Aplicado em 2 de fevereiro de 2025.
- **Sistemas de alto risco** (Anexo III). Emprego, educação, crédito, aplicação da lei, justiça, migração. Exigem avaliação de conformidade, gestão de risco, registro de logs e transparência.
- **Modelos de IA de Propósito Geral (GPAI)**. Aplicado em 2 de agosto de 2025. Todos os provedores de GPAI têm obrigações; GPAI com risco sistêmico (>1e25 FLOPs de computação de treinamento) têm obrigações adicionais.
- **Sistemas de risco limitado**. Obrigações de transparência sob o Artigo 50 (rotulagem de conteúdo gerado por IA). Aplicado em 2 de agosto de 2026.

Cronograma:
- 2 fev 2025: práticas proibidas + alfabetização em IA.
- 2 ago 2025: GPAI + governança.
- 2 ago 2026: aplicabilidade plena + transparência do Artigo 50 + penalidades de até 15M EUR / 3% do faturamento global.
- 2 ago 2027: GPAI legado + alto risco embarcado.

A Comissão propôs ajustar o prazo de alto risco para 16 meses no final de 2025.

### Código de Prática de GPAI

Publicado em 10 de julho de 2025. Três capítulos:

- **Transparência.** Todos os provedores de GPAI.
- **Direitos Autorais.** Todos os provedores de GPAI.
- **Segurança e Proteção.** Provedores de GPAI com risco sistêmico (estimativa de 5-15 empresas).

12 compromissos no total. Uma Força-Tarefa de Signatários presidida pelo AI Office gerencia a implementação. A fiscalização começa em 2 de agosto de 2026; até lá, aceita-se conformidade de boa-fé.

### Código de Transparência para o Artigo 50

Primeiro rascunho em 17 de dezembro de 2025. Segundo rascunho em março de 2026. Versão final em junho de 2026. Cobre rotulagem de conteúdo gerado por IA incluindo deepfakes — a camada regulatória que exige a tecnologia de marca d'água da Lição 23.

### UK AI Security Institute (fevereiro de 2025)

Renomeado de AI Safety Institute. A renomeação estreita o escopo: abandona enquadramentos de viés algorítmico e liberdade de expressão; foca em segurança de capacidades de fronteira. Abriu o código da ferramenta de avaliação Inspect (maio de 2024). Colabora com a Redwood (Lição 10) em casos de segurança de controle.

### US CAISI (junho de 2025)

A administração Trump transforma o AI Safety Institute do NIST no Center for AI Standards and Innovation. Mudança para "políticas de IA pró-crescimento", conforme as declarações do vice-presidente Vance na Cúpula de Ação em IA de Paris. Ênfase reduzida na avaliação pré-deploy; ênfase em padrões e apoio à inovação. Contrapeso doméstico à postura regulatória do EU AI Act. Em 2026, o NIST renomeou-o novamente para Center for Advancing Innovation and Standards for Super Intelligence (CAISSI).

### Lei-Quadro de IA da Coreia (Korean AI Framework Act)

Aprovada em dezembro de 2024. Promulgada em janeiro de 2025. Vigente em janeiro de 2026. Consolida 19 projetos de lei de IA separados.

O Artigo 12 estabelece um AISI sob o Ministry of Science and ICT (MSIT). Exige:
- Representantes locais para empresas estrangeiras de IA operando na Coreia.
- Avaliação de risco para sistemas de IA de "alto impacto".
- Medidas de segurança para IA generativa e IA de alto impacto.

Primeira jurisdição asiática com uma regulação horizontal abrangente de IA.

### Dinâmicas entre jurisdições

- UE: estrita, baseada em níveis de risco, penalidades pesadas. Referência para regulação adjacente à privacidade.
- EUA: favorável à inovação, descentralizada, estados (ex.: California AB 2013 — Lição 27) preenchem lacunas federais.
- Reino Unido: foco estreito em segurança, infraestrutura forte de avaliação.
- Coreia: liderada pelo MSIT, focada em provedores estrangeiros.

Filosofias regulatórias concorrentes. Implantadores em múltiplas jurisdições precisam cumprir a mais estrita, que em 2026 é tipicamente o EU AI Act.

### Onde isso se encaixa na Fase 18

A Lição 18 é governança voluntária dos laboratórios; a Lição 24 é regulatória; a Lição 25 é uma classe emergente de CVEs para sistemas de IA; as Lições 26-27 cobrem documentação (cards) e governança de dados de treinamento.

```figure
an-eu-act-timeline
```

## Use na prática

Sem código. Leia as fontes primárias do EU AI Act: o texto do regulamento, o Código de Prática de GPAI e o framework Inspect do UK AISI. Mapeie seu deploy para as obrigações aplicáveis em cada jurisdição.

## Entregue

Esta lição produz `outputs/skill-regulatory-map.md`. Dada uma descrição de deploy, ele mapeia as jurisdições aplicáveis, as classificações de nível em cada uma, as obrigações por jurisdição e a estrutura de prazos.

## Exercícios

1. Leia o EU AI Act (Regulamento 2024/1689) e o Código de Prática de GPAI (10 de julho de 2025). Identifique três obrigações que se aplicam a todo provedor de GPAI e três que se aplicam apenas a GPAI com risco sistêmico.

2. Um deploy é feito por uma empresa dos EUA, roda em infraestrutura da UE e atende usuários coreanos. Quais três jurisdições têm regras aplicáveis e qual regra prevalece em cada questão substantiva?

3. A renomeação do UK AI Security Institute estreita o escopo. Argumente a favor e contra o enquadramento mais estreito. Identifique a premissa política da qual cada posição depende.

4. O enquadramento "pró-crescimento" do CAISI é uma ruptura com o modelo de instituto de segurança de IA de 2022-2024. Identifique duas mudanças políticas mensuráveis que decorreriam desse enquadramento.

5. A Lei-Quadro de IA da Coreia exige representantes locais para provedores estrangeiros. Descreva as implicações operacionais para uma empresa da Bay Area que atende usuários coreanos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| EU AI Act | "a regulação" | Regulação horizontal de IA baseada em níveis de risco; em vigor ago 2024 |
| GPAI | "IA de propósito geral" | Grandes modelos fundacionais; subconjunto de risco sistêmico tem obrigações adicionais |
| Artigo 50 | "obrigações de transparência" | Rotulagem de conteúdo gerado por IA; aplica-se em ago 2026 |
| UK AISI | "AI Security Institute" | Renomeado fev 2025; foco mais estreito em segurança de fronteira |
| CAISI | "centro dos EUA para padrões de IA" | Renomeado jun 2025 de AI Safety Institute; postura pró-crescimento; renomeado CAISSI em 2026 |
| Korean AI Framework Act | "regulação horizontal do MSIT" | Primeira lei abrangente de IA da Ásia; vigente em jan 2026 |
| GPAI de risco sistêmico | "o limiar de 1e25 FLOP" | Nível de obrigações adicionais; estimativa de 5-15 empresas vinculadas |

## Leitura complementar

- [Texto do EU AI Act (Regulamento 2024/1689)](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai) — o regulamento e o cronograma
- [GPAI Code of Practice (10 de julho de 2025)](https://digital-strategy.ec.europa.eu/en/library/final-version-general-purpose-ai-code-practice) — código em três capítulos
- [UK AI Security Institute (renomeado fev 2025)](https://www.gov.uk/government/organisations/ai-security-institute) — página oficial
- [CSET — South Korea AI Framework Act Analysis (2025)](https://cset.georgetown.edu/publication/south-korea-ai-law-2025/) — análise do marco coreano
