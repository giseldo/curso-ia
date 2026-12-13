# Frameworks de Segurança de Fronteira — RSP, PF, FSF

> Três frameworks de grandes laboratórios definem a governança da indústria em 2026 para capacidades de fronteira. A Responsible Scaling Policy v3.0 da Anthropic (fevereiro de 2026) introduz Níveis de Segurança de IA em camadas (ASL-1 a ASL-5+), modelados em níveis de biossegurança, com o ASL-3 ativado em maio de 2025 para modelos relevantes para CBRN. O Preparedness Framework v2 da OpenAI (abril de 2025) define cinco critérios para capacidades monitoradas e separa Relatórios de Capacidades de Relatórios de Salvaguardas. O Frontier Safety Framework v3.0 da DeepMind (setembro de 2025) introduz Níveis de Capacidade Crítica (CCLs), incluindo um novo CCL de Manipulação Prejudicial. Todos os três agora incluem cláusulas de ajuste por concorrente permitindo adiamento se laboratórios pares lançarem sem salvaguardas comparáveis. O alinhamento entre laboratórios permanece estrutural, não terminológico: "Capability Thresholds", "High Capability thresholds" e "Critical Capability Levels" denotam construtos análogos.

**Tipo:** Learn
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 18 · 17 (WMDP), Fase 18 · 07-09 (falhas de decepção)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever a estrutura de níveis ASL da Anthropic e o que ativou o ASL-3.
- Nomear os cinco critérios do Preparedness Framework v2 da OpenAI para capacidades monitoradas.
- Descrever a estrutura de Critical Capability Level da DeepMind e o CCL de Manipulação Prejudicial.
- Explicar as cláusulas de ajuste por concorrente e por que elas importam para a dinâmica de corrida.
- Definir um caso de segurança (safety case) e descrever a estrutura de três pilares (monitoramento, ilegibilidade, incapacidade).

## O problema

As Lições 7-17 estabelecem que a decepção é possível, a capacidade de uso dual existe e a avaliação tem limites. Um laboratório com um modelo de capacidade de fronteira precisa de uma estrutura interna de governança que:
- Defina limiares para quando novas salvaguardas são necessárias.
- Defina avaliações obrigatórias antes de escalar.
- Descreva como é um caso de segurança.
- Lide com o problema da dinâmica de corrida (se concorrentes lançarem sem salvaguardas, o que você faz?).

Os três frameworks de 2025-2026 são o estado da arte — imperfeitos, em evolução e alinhados o suficiente entre laboratórios para que a questão de governança agora seja se os frameworks são adequados, não se eles existem.

## O conceito

### Anthropic Responsible Scaling Policy v3.0 (fevereiro de 2026)

Estrutura ASL:
- ASL-1: não é um modelo de fronteira (subsumido pela linha de base inferior à de fronteira).
- ASL-2: linha de base atual de fronteira; implantado com salvaguardas usuais.
- ASL-3: risco substancialmente maior de uso indevido catastrófico; capacidades relevantes para CBRN. Ativado em maio de 2025.
- ASL-4: limiar de cruzamento de AI R&D-2; modelos que conseguem automatizar pesquisa de IA de nível inicial.
- ASL-5+: AI R&D avançado; modelos que aceleram dramaticamente a escala efetiva.

Novidades na v3.0:
- Frontier Safety Roadmaps (públicos em forma redigida).
- Risk Reports (trimestrais, alguns revisados externamente).
- AI R&D é desagregado em AI R&D-2 e AI R&D-4.
- Uma vez que AI R&D-4 seja cruzado, um caso de segurança afirmativo é obrigatório, identificando riscos de desalinhamento de modelos perseguindo objetivos desalinhados.

### OpenAI Preparedness Framework v2 (15 de abril de 2025)

Cinco critérios para capacidades monitoradas:
- **Plausible (Plausível).** Existe um modelo de ameaça razoável.
- **Measurable (Mensurável).** Avaliação empírica é possível.
- **Severe (Severo).** O dano é grande.
- **Net-new (Inédito).** Não é um risco preexistente apenas escalado.
- **Instantaneous-or-irremediable (Instantâneo ou irremediável).** O dano ocorre rápido ou não pode ser desfeito.

Capacidades que atendem a todos os cinco são monitoradas. Outras não.

Outra estrutura do PF v2:
- Separa Capabilities Reports (o que o modelo consegue fazer) de Safeguards Reports (quais controles existem).
- O Safety Advisory Group revisa.
- A liderança aprova; o Safety & Security Committee do Conselho supervisiona.
- "Cláusula de ajuste": a OpenAI pode reduzir requisitos se outro laboratório lançar sem salvaguardas comparáveis.

### DeepMind Frontier Safety Framework v3.0 (setembro de 2025)

Critical Capability Levels (CCLs) por domínio:
- Bioweapon Uplift (Uplift de Armas Biológicas)
- Cyber Uplift (Uplift Cibernético)
- ML R&D Acceleration (Aceleração de P&D de ML)
- Harmful Manipulation (Manipulação Prejudicial, novo na v3.0): modelos que poderiam mudar substancialmente crenças/comportamentos em contextos de alto risco.

A v2.0 (fevereiro de 2025) adicionou uma seção de Alinhamento Enganoso (Deceptive Alignment) e níveis de segurança mais altos para CCLs de P&D de ML.

### Alinhamento entre laboratórios

- Anthropic: "Capability Thresholds".
- DeepMind: "Critical Capability Levels".
- OpenAI: "High Capability thresholds".

Sem terminologia padrão na indústria. Estruturalmente alinhados: cada um dos três frameworks define limiares de capacidade em camadas com critérios de avaliação publicados. Todos os três incluem cláusulas de ajuste por concorrente (de 2025 em diante).

### Casos de segurança (Safety cases)

Um caso de segurança é um argumento escrito de que um deploy é aceitavelmente seguro sob premissas de pior caso. A estrutura padrão mira três pilares:

- **Monitoramento (Monitoring).** Conseguimos detectar mau comportamento se ele ocorrer?
- **Ilegibilidade (Illegibility).** O modelo carece da capacidade de executar um plano coerente para causar dano?
- **Incapacidade (Incapability).** O modelo carece da capacidade de causar o dano em questão?

Diferentes casos de segurança miram diferentes pilares. Para um caso CBRN ASL-3, a incapacidade (via desaprendizado) é o alvo principal. Para alinhamento enganoso, monitoramento e ilegibilidade são os alvos. Para uplift cibernético, todos os três são relevantes.

### O problema da dinâmica de corrida

Cláusulas de ajuste por concorrente são controversas. Críticos argumentam que elas criam uma corrida para o fundo: se todos os três laboratórios reduzirem requisitos quando um concorrente desertar, o equilíbrio se desloca para a deserção. Defensores argumentam que a alternativa (salvaguardas unilaterais) produz resultados piores se o laboratório desertor for menos consciente sobre segurança.

UK AISI, US CAISSI (anteriormente CAISI) e EU AI Office (Lição 24) são as contrapartes externas de governança. Os frameworks dos laboratórios são voluntários; os marcos regulatórios estão emergindo.

### Onde isso se encaixa na Fase 18

As Lições 17-18 são a camada de medição e governança sobre as análises de decepção e red-team. As Lições 19-24 cobrem bem-estar de modelos, viés, privacidade, marca d'água e estrutura regulatória. A Lição 28 mapeia o ecossistema de pesquisa (MATS, Redwood, Apollo, METR) que operacionaliza as avaliações.

```figure
al-asl-ladder
```

## Use na prática

Sem código para esta lição. Leia as três fontes primárias: RSP v3.0, PF v2, FSF v3.0. Mapeie a estrutura de níveis de cada laboratório para os outros e identifique um limiar que cada laboratório define e os outros não.

## Entregue

Esta lição produz `outputs/skill-framework-diff.md`. Dado um framework de segurança ou nota de lançamento, ele compara as definições de limiares do framework, as avaliações exigidas e a estrutura do caso de segurança contra RSP v3.0, PF v2 e FSF v3.0, sinalizando lacunas entre laboratórios.

## Exercícios

1. Leia RSP v3.0, PF v2 e FSF v3.0. Compile uma tabela com o limiar CBRN de cada laboratório, o limiar de AI R&D de cada um e a avaliação pré-deploy exigida por cada um.

2. A cláusula de ajuste por concorrente está nos três frameworks (2025+). Escreva um parágrafo argumentando a favor dela; escreva um parágrafo argumentando contra. Identifique a premissa da qual cada posição depende.

3. Projete um caso de segurança para um modelo que cruza o limiar AI R&D-4 da Anthropic. Nomeie a evidência que cada um dos três pilares (monitoramento, ilegibilidade, incapacidade) exige.

4. O FSF v3.0 da DeepMind introduz um CCL de Manipulação Prejudicial. Proponha três medições empíricas que indicariam que um modelo cruzou esse limiar.

5. Leia "Common Elements of Frontier AI Safety Policies" (2025) da METR. Nomeie as três convergências mais fortes entre laboratórios e as duas maiores divergências.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| RSP | "o framework da Anthropic" | Responsible Scaling Policy; níveis ASL; v3.0 fevereiro de 2026 |
| PF | "o framework da OpenAI" | Preparedness Framework; cinco critérios; v2 abril de 2025 |
| FSF | "o framework da DeepMind" | Frontier Safety Framework; CCLs; v3.0 setembro de 2025 |
| ASL-3 | "análogo ao nível de biossegurança 3" | Nível da Anthropic para capacidades relevantes para CBRN; ativado em maio de 2025 |
| CCL | "nível de capacidade crítica" | Construto de limiar da DeepMind; por domínio |
| Caso de segurança | "o argumento formal" | Argumento escrito de que o deploy é aceitavelmente seguro sob pior caso U |
| Cláusula de ajuste | "margem para deserção de concorrente" | Disposição do framework para reduzir requisitos se concorrentes lançarem sem salvaguardas comparáveis |

## Leitura complementar

- [Anthropic — Responsible Scaling Policy v3.0 (fevereiro de 2026)](https://www.anthropic.com/responsible-scaling-policy) — níveis ASL, roadmaps, desagregação de AI R&D
- [OpenAI — Updating the Preparedness Framework (15 de abril de 2025)](https://openai.com/index/updating-our-preparedness-framework/) — cinco critérios, cláusula de ajuste
- [DeepMind — Strengthening our Frontier Safety Framework (setembro de 2025)](https://deepmind.google/blog/strengthening-our-frontier-safety-framework/) — CCL v3.0, Manipulação Prejudicial
- [METR — Common Elements of Frontier AI Safety Policies (2025)](https://metr.org/blog/2025-03-26-common-elements-of-frontier-ai-safety-policies/) — comparação entre laboratórios
