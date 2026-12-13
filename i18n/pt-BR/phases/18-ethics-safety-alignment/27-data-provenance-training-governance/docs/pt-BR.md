# Proveniência de dados e governança de dados de treinamento

> O EU AI Act exige padrões de opt-out legíveis por máquina para GPAI até agosto de 2025 (via exceção de TDM da Diretiva de Direitos Autorais da UE). A AB 2013 da Califórnia (sancionada em 2024) — transparência dos dados de treinamento de IA generativa — exige que os desenvolvedores publiquem um resumo dos datasets com 12 campos obrigatórios. Alinhamento das autoridades de proteção de dados (DPAs) em 2025 sobre legítimo interesse: a DPC irlandesa (21 de maio de 2025) aceita o treinamento de LLM da Meta com conteúdo público próprio de adultos da UE/EEE, com salvaguardas, após parecer do EDPB; o Tribunal Regional Superior de Colônia (23 de maio de 2025) rejeita a liminar; a DPA de Hamburgo abandona o procedimento de urgência; o ICO do Reino Unido (23 de setembro de 2025) emite uma resposta regulatória positiva às salvaguardas do LinkedIn para treinamento de IA (transparência, opt-out simplificado, janelas de objeção ampliadas) e continua monitorando — não é uma autorização formal. A ANPD brasileira (2 de julho de 2024) suspendeu o tratamento de dados pela Meta por transparência insuficiente das informações; a medida preventiva foi revogada em 30 de agosto de 2024, após a Meta apresentar um plano de conformidade. O principal problema de irreversibilidade: os frameworks de consentimento de cookies foram projetados para rastreamento em tempo real e reversível; quando os dados estão nos pesos do modelo, o apagamento cirúrgico é impossível — não há direito ao apagamento do GDPR praticável para redes neurais treinadas. A janela de conformidade é o momento da coleta. A Data Provenance Initiative (dataprovenance.org, Longpre, Mahari, Lee et al., "Consent in Crisis", julho de 2024): uma auditoria em larga escala mostra o declínio rápido do acervo comum de dados para IA à medida que os editores adicionam restrições em robots.txt.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, gerador de estrutura dos 12 campos da AB 2013 da Califórnia)
**Pré-requisitos:** Fase 18 · 24 (regulação), Fase 18 · 26 (cards)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever os 12 campos obrigatórios da AB 2013 da Califórnia para transparência de dados de treinamento de IA generativa.
- Enunciar a posição das DPAs em 2025 sobre treinamento de LLM com base em legítimo interesse (DPC irlandesa, ICO do Reino Unido, Hamburgo, Colônia).
- Descrever o problema da irreversibilidade: por que o direito ao apagamento do GDPR não tem equivalente prático para redes neurais treinadas.
- Enunciar o achado "Consent in Crisis" da Data Provenance Initiative.

## O problema

A governança dos dados de treinamento está a montante de todo model card (Lição 26) e de toda obrigação regulatória (Lição 24). Em 2024-2025, o cenário regulatório se consolidou em torno de três princípios: infraestrutura de opt-out, divulgação por dataset e acomodações de legítimo interesse para dados publicamente disponíveis. Provedores que não cumprem as regras no momento da coleta não conseguem remediar depois.

## O conceito

### AB 2013 da Califórnia

Sancionada em 2024. A documentação deve ser publicada até 1º de janeiro de 2026 para sistemas lançados a partir de 1º de janeiro de 2022. A Seção 3111(a) exige que os desenvolvedores publiquem um resumo de alto nível dos datasets usados no treinamento, com 12 itens legais:
1. Fontes ou proprietários dos datasets.
2. Descrição de como os datasets contribuem para a finalidade pretendida do sistema de IA.
3. Número de pontos de dados nos datasets (faixas gerais são aceitas; estimativas para datasets dinâmicos).
4. Descrição dos tipos de pontos de dados (tipos de rótulos para datasets rotulados; características gerais para os não rotulados).
5. Se os datasets incluem dados protegidos por direito autoral, marca registrada ou patente, ou se são inteiramente de domínio público.
6. Se os datasets foram comprados ou licenciados.
7. Se os datasets incluem informações pessoais (conforme Cal. Civ. Code §1798.140(v)).
8. Se os datasets incluem informações agregadas de consumidores (conforme Cal. Civ. Code §1798.140(b)).
9. Limpeza, processamento ou outra modificação feita pelo desenvolvedor, com a finalidade pretendida.
10. Período em que os dados foram coletados, com aviso se a coleta continua em andamento.
11. Datas em que os datasets foram usados pela primeira vez durante o desenvolvimento.
12. Se o sistema usa, ou usa continuamente, geração de dados sintéticos.

O item 12 (dados sintéticos) é novo em relação às datasheets de Gebru et al. 2018. O item 7 (informações pessoais) aciona obrigações da Privacy Rights Act (CPRA). A lei isenta sistemas de segurança/integridade, de operação de aeronaves e de segurança nacional exclusivamente federais (Seção 3111(b)).

### EU AI Act (Lição 24) e o opt-out de TDM

A exceção de text-and-data-mining da Diretiva de Direitos Autorais da UE permite o treinamento com conteúdo publicamente disponível, a menos que o titular dos direitos faça o opt-out. O capítulo de Direitos Autorais do GPAI Code of Practice do EU AI Act exige que os provedores de GPAI respeitem sinais de opt-out legíveis por máquina (robots.txt, declaração "No AI Training" do C2PA etc.).

### Convergência das DPAs em 2025 sobre legítimo interesse

DPC irlandesa (21 de maio de 2025): o plano da Meta de treinar com conteúdo público próprio de usuários adultos da UE/EEE foi aceito com salvaguardas, após parecer do EDPB. O Tribunal Regional Superior de Colônia (23 de maio de 2025) rejeita a liminar contra a Meta: o opt-out é suficiente. A DPA de Hamburgo abandona o procedimento de urgência em prol da consistência em toda a UE. O ICO do Reino Unido (23 de setembro de 2025) emitiu uma resposta regulatória positiva — não uma autorização formal — à retomada do treinamento de IA pelo LinkedIn com salvaguardas semelhantes e monitoramento contínuo.

Princípio convergente: o legítimo interesse pode justificar o treinamento com conteúdo próprio publicamente disponível, com opt-out. O consentimento não é exigido.

### ANPD brasileira (julho de 2024)

Suspendeu o tratamento de dados de usuários brasileiros pela Meta para treinamento de IA por transparência insuficiente das informações. Resultado diferente do das DPAs da UE — a ANPD priorizou a transparência em vez da admissibilidade do legítimo interesse.

### O problema da irreversibilidade

O consentimento de cookies foi projetado para rastreamento em tempo real e reversível. Os dados de treinamento são diferentes: quando os dados entram nos pesos do modelo, o apagamento cirúrgico não é possível. Retreinar do zero é a única remediação completa, e é proibitivamente caro.

Remediações parciais:
- **Unlearning.** Remoção aproximada; medida por MIA (Lição 22).
- **Localização baseada em funções de influência.** Identificar os pesos mais influenciados pelos dados; atualizá-los seletivamente.
- **Supressão por fine-tuning.** Treinar o modelo para recusar saídas derivadas dos dados.

Nenhuma resolve o problema por completo. A janela de conformidade é o momento da coleta.

### Data Provenance Initiative

dataprovenance.org. Longpre, Mahari, Lee et al. "Consent in Crisis" (julho de 2024): auditoria em larga escala do acervo comum de dados de treinamento de IA. Achado: os editores estão adicionando restrições em robots.txt em ritmo acelerado. O acervo comum com treinamento aberto está encolhendo rapidamente. De 2023 para 2024, cerca de 25% das principais fontes de treinamento adicionaram alguma restrição. Implicação: a disponibilidade futura de dados de treinamento depende de novos paradigmas de aquisição (licenciamento, geração sintética, participação incentivada).

### Onde isto se encaixa na Fase 18

A Lição 26 é a documentação em nível de modelo. A Lição 27 é a governança em nível de dataset. Juntas, elas definem a camada de transparência. A Lição 28 mapeia o ecossistema de pesquisa que trabalha nessas questões.

```figure
an-provenance-oneway
```

## Use na prática

`code/main.py` gera uma estrutura de resumo de dataset com 12 campos, em conformidade com a AB 2013 da Califórnia, para um dataset de brinquedo. Você pode preencher os campos e observar quais deles acionam obrigações subsequentes de privacidade ou direitos autorais.

## Entregue

Esta lição produz `outputs/skill-provenance-check.md`. Dado um dataset usado no treinamento, ela verifica a cobertura dos 12 campos da AB 2013, a conformidade da infraestrutura de opt-out, o alinhamento com as DPAs e a avaliação do risco de irreversibilidade.

## Exercícios

1. Execute `code/main.py`. Produza um resumo de 12 campos para um dataset de brinquedo e identifique quais campos estão subespecificados.

2. O opt-out de TDM da Diretiva de Direitos Autorais da UE é legível por máquina. Proponha um formato padrão para o sinal de opt-out e compare-o com o robots.txt e com o "No AI Training" do C2PA.

3. Leia o "Consent in Crisis" da Data Provenance Initiative (julho de 2024). Descreva as três categorias de conteúdo que mais rapidamente se restringem e argumente uma consequência econômica.

4. O alinhamento das DPAs em 2025 aceita o legítimo interesse para treinamento com conteúdo público. Construa um cenário em que o legítimo interesse não seria suficiente e identifique a base legal de que um provedor precisaria em seu lugar.

5. Esboce um manifesto de proveniência de dados de treinamento que se componha com os campos da AB 2013 e com uma cadeia de proveniência assinada pelo C2PA para cada dataset. Identifique uma barreira técnica e uma jurídica.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| AB 2013 | "a lei da Califórnia" | Transparência dos dados de treinamento de IA generativa; 12 campos obrigatórios |
| Exceção de TDM | "text-and-data-mining" | Exceção da Diretiva de Direitos Autorais da UE para dados de treinamento, com opt-out |
| Legítimo interesse | "a base da UE" | Base legal do Artigo 6 do GDPR que pode justificar o treinamento com conteúdo público |
| Sinal de opt-out | "proibição de treino legível por máquina" | robots.txt, "No AI Training" do C2PA, TDM.Reservation |
| Irreversibilidade | "não dá para desfazer o treinamento" | Dados nos pesos do modelo não podem ser removidos cirurgicamente |
| Unlearning | "remoção aproximada" | Intervenções pós-treinamento para reduzir a dependência do modelo em relação a dados específicos |
| Consent in Crisis | "a auditoria da DPI" | Achado de julho de 2024 sobre restrições crescentes em robots.txt |

## Leituras complementares

- [California AB 2013](https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202320240AB2013) — lei de transparência dos dados de treinamento de IA generativa
- [EU AI Act + GPAI Code of Practice (Lição 24)](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai) — capítulo de Direitos Autorais
- [Longpre, Mahari, Lee et al. — Consent in Crisis (dataprovenance.org, July 2024)](https://www.dataprovenance.org/consent-in-crisis-paper) — auditoria da DPI
- [IAPP — EU Digital Omnibus GDPR amendments (2025)](https://iapp.org/news/a/eu-digital-omnibus-amendments-to-gdpr-to-facilitate-ai-training-miss-the-mark) — contexto regulatório
