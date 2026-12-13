# Model Cards, System Cards e Dataset Cards

> Três formatos de documentação estruturam a transparência em IA. Model Cards (Mitchell et al. 2019) — rótulos nutricionais para modelos: dados de treinamento, análises quantitativas desagregadas, considerações éticas, ressalvas; apenas 0,3% dos model cards do Hugging Face documentam considerações éticas (Oreamuno et al. 2023). Datasheets for Datasets (Gebru et al. 2018, CACM) — motivação, composição, processo de coleta, rotulagem, distribuição, manutenção; analogia com as datasheets da eletrônica. Data Cards (Pushkarna et al., Google 2022) — detalhe modular em camadas (telescópico, periscópico, microscópico) como objetos de fronteira para leitores diversos. Desenvolvimentos de 2024-2025: geração automatizada via LLMs (CardGen, Liu et al. 2024); o nível de detalhe do model card se correlaciona com um aumento de até 29% nos downloads no HF (Liang et al. 2024); atestações verificáveis (Laminator, Duddu et al. 2024); adições de relatórios de sustentabilidade para carbono/água (Jouneaux et al. julho de 2025); cards regulatórios da UE/ISO em surgimento. System Cards (Sidhpurwala 2024; transparência em nível de sistema da Meta; "Blueprints of Trust" arXiv:2509.20394) — documentação ponta a ponta de sistemas de IA cobrindo capacidades de segurança, proteção contra prompt injection, detecção de exfiltração de dados e alinhamento com valores humanos.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, gerador de model card + datasheet + system card)
**Pré-requisitos:** Fase 18 · 18 (frameworks de segurança), Fase 18 · 24 (regulação)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever o model card original de Mitchell et al. 2019 e a datasheet de Gebru et al. 2018.
- Descrever as camadas telescópica/periscópica/microscópica dos Data Cards.
- Descrever os System Cards e sua cobertura ponta a ponta.
- Enunciar três desenvolvimentos de 2024-2025 (geração automatizada, atestações verificáveis, relatórios de sustentabilidade).

## O problema

Tanto os marcos regulatórios (Lição 24) quanto as políticas de segurança dos laboratórios (Lição 18) exigem documentação. Os formatos de documentação evoluíram de específicos de modelo (model cards) para específicos de dataset (datasheets) e para específicos de sistema (system cards). Cada um trata de um escopo diferente de transparência. O trabalho de automação e de atestações verificáveis de 2024-2025 ataca o antigo problema de adoção.

## O conceito

### Model Cards (Mitchell et al. 2019)

Seções:
- Detalhes do modelo.
- Uso pretendido.
- Fatores (fatores demográficos ou ambientais relevantes para a avaliação).
- Métricas.
- Dados de avaliação.
- Dados de treinamento.
- Análises quantitativas (desagregadas por fatores).
- Considerações éticas.
- Ressalvas e recomendações.

Problema de adoção: a auditoria de Oreamuno et al. 2023 sobre os model cards do Hugging Face constatou que apenas 0,3% documentam considerações éticas.

### Datasheets for Datasets (Gebru et al. 2018)

Analogia com a datasheet da eletrônica. Seções:
- Motivação (por que o dataset foi criado).
- Composição (o que há nele).
- Processo de coleta (como foi montado).
- Rotulagem (se aplicável).
- Usos (pretendidos, proibidos, riscos).
- Distribuição.
- Manutenção.

Publicada na CACM em 2021. A datasheet é a documentação a montante; o model card depende de que a datasheet seja precisa.

### Data Cards (Pushkarna et al., Google 2022)

Detalhe modular em camadas. Três níveis de zoom:
- **Telescópico.** Resumo de alto nível para não especialistas.
- **Periscópico.** Visão geral de nível intermediário para profissionais de ML.
- **Microscópico.** Documentação detalhada em nível de feature para auditores.

Enquadramento como objeto de fronteira: leitores diferentes extraem informações diferentes do mesmo documento.

### System Cards

Escopo: sistema de IA ponta a ponta, incluindo modelo + stack de segurança + contexto de implantação. As seções geralmente incluem:
- Capacidades de segurança.
- Proteção contra prompt injection.
- Detecção de exfiltração de dados.
- Alinhamento com valores humanos declarados.
- Resposta a incidentes.

Sidhpurwala 2024 e o trabalho de transparência em nível de sistema da Meta. "Blueprints of Trust" (arXiv:2509.20394) formaliza o System Card como o complemento, na camada de implantação, dos Model Cards.

### Desenvolvimentos de 2024-2025

- **CardGen (Liu et al. 2024).** Geração automatizada de model cards via LLMs; relata maior objetividade do que muitos cards escritos por humanos nos campos padronizados de Mitchell 2019.
- **Correlação com downloads (Liang et al. 2024).** Model cards detalhados se correlacionam com taxas de download até 29% maiores no HF — a pressão por adoção agora é movida pelo mercado, e não apenas por conformidade.
- **Laminator (Duddu et al. 2024).** Atestações verificáveis via TEE de hardware / assinaturas criptográficas — permite que o model card carregue uma prova da afirmação, e não apenas a afirmação.
- **Sustentabilidade (Jouneaux et al. julho de 2025).** Adições para pegada de carbono, água e energia de computação; padrões ISO em surgimento.
- **Cards regulatórios.** O capítulo de Transparência do GPAI Code of Practice do EU AI Act (Lição 24) exige model cards como artefato de conformidade.

### Onde isto se encaixa na Fase 18

As lições 24-25 são as camadas regulatória e de CVEs. A Lição 26 é a camada de documentação. A Lição 27 é a governança dos dados de treinamento, que fica a montante da datasheet. A Lição 28 é o ecossistema de pesquisa que produz as avaliações referenciadas nos cards.

```figure
an-card-scopes
```

## Use na prática

`code/main.py` gera um model card, uma datasheet e um system card mínimos para uma implantação de brinquedo. Cada um segue a estrutura canônica de seções. Você pode inspecionar o formato e comparar os três escopos.

## Entregue

Esta lição produz `outputs/skill-card-audit.md`. Dado um model card, datasheet ou system card, ela audita a cobertura das seções, a desagregação numérica e se há atestações verificáveis.

## Exercícios

1. Execute `code/main.py`. Inspecione os cards gerados. Identifique as seções fracas (apenas placeholders) e especifique que evidências as fortaleceriam.

2. Estenda o model card com uma análise quantitativa desagregada entre dois grupos demográficos (Lição 20).

3. Leia Oreamuno et al. 2023 sobre a taxa de adoção de 0,3%. Proponha uma mudança estrutural na especificação do model card que aumentaria a adoção das considerações éticas.

4. O Laminator (Duddu et al. 2024) usa TEEs para atestações verificáveis. Projete um campo de model card que carregue uma atestação criptográfica de um resultado de avaliação e descreva o papel do verificador.

5. Escreva um System Card (System Card, não Model Card) para um de seus projetos anteriores ou para uma implantação hipotética. Identifique a seção de maior valor para auditores terceiros.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Model Card | "o card de Mitchell" | Documentação padrão de Mitchell et al. 2019 para modelos de ML |
| Datasheet | "a datasheet de Gebru" | Documentação padrão de Gebru et al. 2018 para datasets |
| Data Card | "o card de Pushkarna" | Documentação modular em camadas de dados, do Google (2022) |
| System Card | "o card de implantação" | Documentação ponta a ponta de um sistema de IA, incluindo o stack de segurança |
| Objeto de fronteira | "leitores diferentes, um documento" | Enquadramento dos Data Cards: o mesmo documento atende públicos diversos |
| Atestação verificável | "a atestação do Laminator" | Prova criptográfica ou via TEE anexada a uma afirmação de documentação |
| Campo de sustentabilidade | "pegada de carbono / água" | Adição emergente de 2025 para a contabilidade ambiental |

## Leituras complementares

- [Mitchell et al. — Model Cards for Model Reporting (arXiv:1810.03993, FAT* 2019)](https://arxiv.org/abs/1810.03993) — o model card canônico
- [Gebru et al. — Datasheets for Datasets (CACM 2021, arXiv:1803.09010)](https://arxiv.org/abs/1803.09010) — artigo da datasheet
- [Pushkarna et al. — Data Cards (Google 2022)](https://arxiv.org/abs/2204.01075) — documentação de dados em camadas
- [Sidhpurwala et al. — Blueprints of Trust (arXiv:2509.20394)](https://arxiv.org/abs/2509.20394) — formalização do System Card
