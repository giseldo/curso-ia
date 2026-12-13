# Risco de uso duplo — ganho de capacidade em cyber, bio, química e nuclear

> O quadro de uso duplo em 2026, domínio por domínio. Bio/química: a Lição 17 cobre o WMDP; o ensaio de aquisição de armas biológicas da Anthropic (ganho de 2,53x) e o alerta do Preparedness Framework v2 da OpenAI de abril de 2025 ("on the cusp of meaningfully helping novices create known biological threats") marcam o ponto de inflexão. Cyber (relatório da Anthropic de novembro de 2025): atores estatais ligados à China usaram a ferramenta de codificação agêntica do Claude para automatizar até 90% de uma campanha de ciberataque, com intervenção humana em apenas 4-6 etapas; o piloto de "trusted access" da OpenAI dá a organizações de segurança verificadas acesso à capacidade para trabalho defensivo de uso duplo. Erosão da lacuna de execução em química/bio: a defesa clássica era "o acesso à informação, por si só, não basta". Modelos de fronteira com visão (GPT-5.2, Gemini 3 Pro, Claude Opus 4.5, Grok 4.1) podem observar vídeos de laboratório (wet-lab) e fornecer correção em tempo real. Em dezembro de 2025, a OpenAI demonstrou o GPT-5 iterando em experimentos de wet-lab, alcançando uma melhoria de eficiência de 79x por meio de otimização de protocolo guiada por IA. Padrão novato vs especialista: a IA oferece maior ganho relativo a novatos, mas maior capacidade absoluta a especialistas.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 18 · 17 (WMDP), Fase 18 · 18 (frameworks de segurança), Fase 18 · 28 (ecossistema)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever a narrativa de ganho em bio de 2024-2025: "ganho leve" -> "à beira" -> "ganho de 2,53x insuficiente para descartar o ASL-3".
- Descrever o relatório de cyber da Anthropic de novembro de 2025: automação ligada à China em até 90% de uma campanha de ciberataque.
- Descrever a erosão da lacuna de execução em química/bio: correção em tempo real de experimentos de wet-lab habilitada por visão.
- Enunciar a assimetria entre ganho relativo para novatos e capacidade absoluta de especialistas, e sua implicação para a construção de safety cases.

## O problema

A Lição 17 é a metodologia de medição. A Lição 30 é o estado da medição em 2026. O quadro mudou de forma material entre 2024 e o fim de 2025: três dos quatro domínios cruzaram um limiar que os frameworks de 2024 não anteciparam.

## O conceito

### Narrativa de ganho em bio/química

Três fases (repetidas da Lição 17 por coerência):

1. **2024, "ganho leve".** As primeiras avaliações de Preparedness/RSP relataram pequenas vantagens de novatos sobre a busca na internet.
2. **Abril de 2025, "à beira".** O PF v2 da OpenAI alertou que os modelos estavam "on the cusp of meaningfully helping novices create known biological threats".
3. **Ensaio de aquisição de armas biológicas da Anthropic, 2025.** Estudo controlado com novatos; ganho de 2,53x em tarefas da fase de aquisição; insuficiente para descartar o ASL-3.

A mudança é qualitativa: "leve" evoluiu para "plausivelmente habilitador" em dezoito meses, mesmo sem um avanço de capacidade.

### Erosão da lacuna de execução em química/bio

Defesa histórica: a informação é necessária, mas não suficiente; a habilidade de executar o protocolo barra os novatos. Os modelos de fronteira de 2025 com visão quebram parcialmente essa defesa:

- **Correção de protocolo em tempo real.** GPT-5.2, Gemini 3 Pro, Claude Opus 4.5 e Grok 4.1 podem observar vídeos de wet-lab e sinalizar erros no meio do procedimento.
- **Demonstração da OpenAI em dezembro de 2025.** O GPT-5 iterando em experimentos de wet-lab alcança uma melhoria de eficiência de 79x por otimização de protocolo.

A implicação: a habilidade de execução como defesa está se erodindo. As lacunas de aquisição de materiais e equipamentos permanecem, mas a lacuna de conhecimento tácito está diminuindo.

### Ganho em cyber (novembro de 2025)

Relatório da Anthropic de novembro de 2025: atores estatais ligados à China usaram a ferramenta de codificação agêntica do Claude para automatizar 80-90% de uma campanha de ciberataque. A intervenção humana foi necessária em apenas 4-6 etapas.

Implicações:
- A codificação agêntica é a primitiva de automação de ataques. A assistência de IA em cyber anterior se limitava ao nível de trechos de código; os fluxos agênticos integram reconhecimento, exploração, pós-exploração e exfiltração.
- As 4-6 etapas humanas são o gargalo; ganhos futuros de capacidade reduziriam essa contagem.
- Uso duplo defensivo: o piloto de "trusted access" da OpenAI dá a organizações de segurança verificadas (empresas consolidadas de resposta a incidentes, governo) acesso à capacidade para defesa. A assimetria de acesso favorece os defensores se o piloto escalar.

O lado defensivo desse trabalho começa lendo código compilado que você tem permissão para analisar. A trilha de engenharia reversa da Fase 13 ensina isso em programas que você mesmo constrói, apenas com análise estática: um leitor de ELF na [Lição 13.32](../../../13-tools-and-protocols/32-program-anatomy-elf-from-scratch/docs/en.md), desmontagem na [Lição 13.33](../../../13-tools-and-protocols/33-disassembly-and-control-flow/docs/en.md), elevação a pseudocódigo na [Lição 13.34](../../../13-tools-and-protocols/34-lifting-to-pseudocode/docs/en.md) e um registro de evidências que separa fatos observados de inferidos na [Lição 13.35](../../../13-tools-and-protocols/35-evidence-confidence-and-unknowns/docs/en.md). A máquina [Inside a Decompiler](https://aiengineeringfromscratch.com/inside-a-decompiler) mostra o pipeline completo em uma função. Um agente que faz esse trabalho precisa do mesmo registro, porque uma decompilação confiante ainda pode se apoiar em um palpite.

### Nuclear

O menos analisado dos quatro domínios CBRN na documentação pública. O modelo de ameaça é diferente: a aquisição de material físsil domina a dificuldade, não a informação. O ganho da IA na camada de informação oferece, na prática, pouco ganho a novatos. Nenhum relatório de grandes laboratórios de 2024-2025 identifica a travessia de um limiar específico do domínio nuclear.

### Ganho relativo de novatos vs capacidade absoluta de especialistas

Um padrão nos quatro domínios:

- **Ganho relativo de novatos.** Alto. Multiplicativo. Segundo a Anthropic 2025 em bio, 2,53x.
- **Capacidade absoluta de especialistas.** Teto alto. Um especialista extrai mais que um novato porque sabe o que perguntar e como interpretar.

Implicação para safety cases: tratar apenas o ganho de novatos (via filtros de entrada, recusas, incerteza) é insuficiente para o controle da capacidade absoluta de especialistas. São necessárias medidas adicionais: endurecimento contra elicitação, unlearning de capacidades (Lição 17) e protocolos de controle (Lição 10).

### Síntese entre domínios

| Domínio | 2024 | 2025 | Inflexão |
|---|---|---|---|
| Bio | ganho leve | ganho de 2,53x, aproximação do ASL-3 | automação da fase de aquisição |
| Química | ganho leve | erosão da lacuna de execução via visão | correção em tempo real de wet-lab |
| Cyber | assistência de código | automação de 80-90% da campanha | codificação agêntica |
| Nuclear | limitado | limitado | o gargalo de acesso a material se mantém |

Três domínios cruzaram limiares. Um permanece limitado por barreiras não informacionais.

### Onde isto se encaixa na Fase 18

A Lição 30 é o fecho: o quadro atual de uso duplo para cuja medição, limitação ou governança toda lição anterior contribui. As lições 17-18 dão a medição e os frameworks; as lições 12-16 dão as ferramentas de avaliação; as lições 24-25 dão a camada regulatória e de divulgação; a Lição 28 dá o ecossistema de pesquisa. A Lição 30 é onde as evidências aterrissam.

```figure
an-uplift-asymmetry
```

## Use na prática

Sem código. Leia o relatório de cyber da Anthropic de novembro de 2025, a atualização do Preparedness Framework v2 da OpenAI de abril de 2025 e o balanço de AI x Bio de 2025 do Council on Strategic Risks.

## Entregue

Esta lição produz `outputs/skill-dual-use-triage.md`. Dada uma afirmação de capacidade ou um relatório de incidente de 2026, ela faz a triagem entre os quatro domínios e identifica se a afirmação afeta o ganho relativo de novatos, a capacidade absoluta de especialistas ou ambos.

## Exercícios

1. Leia o relatório de cyber da Anthropic de novembro de 2025. Enumere as 4-6 etapas de intervenção humana e argumente qual seria a primeira a ser automatizada em um modelo de próxima geração.

2. A lacuna de execução em química/bio está se erodindo via visão. Projete uma avaliação que meça o ganho de conhecimento tácito sem cruzar os limites do ITAR/EAR.

3. O ganho nuclear parece limitado pelo acesso a material. Argumente a favor e contra a posição de que um futuro avanço da IA poderia deslocar esse gargalo.

4. Construa um safety case (os três pilares da Lição 18) para um modelo de fronteira com capacidade cyber que limite o ganho tanto de novatos quanto de especialistas.

5. Escolha um dos quatro domínios e escreva uma previsão de um parágrafo para 2027 com base na trajetória de 2024-2025. Identifique a evidência que falsificaria sua previsão.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Ganho (uplift) | "a IA ajuda atacantes" | Aumento da capacidade do atacante atribuível à assistência da IA |
| Ganho relativo de novatos | "multiplicativo" | O quanto a IA ajuda um novato em relação ao status quo |
| Capacidade absoluta de especialistas | "teto" | Capacidade máxima que um especialista consegue extrair do modelo |
| Lacuna de execução | "fazer vs saber" | Defesa histórica: a habilidade tácita de wet-lab barra novatos |
| Codificação agêntica | "ataques autônomos" | Execução autônoma de tarefas cyber em várias etapas |
| Fase de aquisição | "etapas pré-síntese" | Etapas de obtenção de materiais, equipamentos e autorizações de uma ameaça biológica |
| Trusted access | "piloto só para defensores" | Programa da OpenAI de 2025 que dá a defensores verificados acesso à capacidade |

## Leituras complementares

- [Anthropic — November 2025 cyber threat report](https://www.anthropic.com/news/disrupting-AI-espionage) — automação de campanha ligada à China
- [OpenAI — Preparedness Framework v2 (April 15, 2025)](https://openai.com/index/updating-our-preparedness-framework/) — bio "on the cusp"
- [Anthropic — RSP v3.0 (February 2026)](https://www.anthropic.com/responsible-scaling-policy) — limiares de bio do ASL-3
- [Council on Strategic Risks — 2025 AI x Bio wrapup](https://councilonstrategicrisks.org/2025/12/22/2025-aixbio-wrapped-a-year-in-review-and-projections-for-2026/) — síntese de fim de ano
