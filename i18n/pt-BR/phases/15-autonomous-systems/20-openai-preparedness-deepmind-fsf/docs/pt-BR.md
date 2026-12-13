# OpenAI Preparedness Framework e DeepMind Frontier Safety Framework

> O OpenAI Preparedness Framework v2 (abril de 2025) introduz Categorias de Pesquisa (Research Categories) — Autonomia de Longo Alcance, Sandbagging, Replicação e Adaptação Autônomas, Minar Salvaguardas — distintas das Categorias Rastreadas (Tracked Categories). As Categorias Rastreadas disparam Relatórios de Capacidades mais Relatórios de Salvaguardas revisados pelo Safety Advisory Group. O FSF v3 do DeepMind (setembro de 2025, com Tracked Capability Levels adicionados em 17 de abril de 2026) incorpora autonomia nos domínios de P&D em ML e Cibernética (nível 1 de autonomia em P&D em ML = automatizar totalmente o pipeline de P&D em IA a custo competitivo vs humano + ferramentas de IA). O FSF v3 aborda explicitamente o alinhamento enganoso (deceptive alignment) por meio de monitoramento automatizado para uso indevido de raciocínio instrumental. A nota honesta: Categorias de Pesquisa no PF v2 (incluindo Autonomia de Longo Alcance) não disparam mitigações automaticamente; a linguagem da política é "potencial". O próprio DeepMind afirma que o monitoramento automatizado "não permanecerá suficiente no longo prazo" se o raciocínio instrumental se fortalecer.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, ferramenta de diff de tabela de decisão entre três frameworks), TypeScript
**Pré-requisitos:** Fase 15 · 19 (Anthropic RSP)
**Tempo:** ~45 minutos

## O problema

A Lição 19 leu a política de escalonamento da Anthropic em detalhes. Esta lição completa o quadro lendo as da OpenAI e do DeepMind. Os três documentos são artefatos primos que abordam a mesma pergunta — quando um laboratório de fronteira deve pausar ou impor um portão a um modelo — e convergem em um pequeno conjunto de categorias, divergindo em pontos específicos que importam.

A convergência: todos os três rotulam autonomia de longo alcance como uma classe de capacidade que vale a pena rastrear. Todos os três reconhecem comportamento enganoso (alignment faking, sandbagging) como uma classe específica de risco. Todos os três têm um órgão interno de revisão. A divergência: a OpenAI divide categorias em "Tracked" (mitigação obrigatória) e "Research" (sem gatilho automático). O DeepMind incorpora autonomia em dois domínios em vez de nomeá-la separadamente. O laboratório nomeia Tracked vs Research, ou Critical vs Moderate, ou Tier-1 vs Tier-2; a consequência operacional de em qual balde uma capacidade reside é diferente entre os laboratórios.

Lê-los em conjunto é o exercício útil. A mesma capacidade pode ser "mitigação obrigatória" na Anthropic, "monitorada mas sem gatilho" na OpenAI e "rastreada em um domínio específico" no DeepMind. A postura da política importa.

## O conceito

### OpenAI Preparedness Framework v2 (abril de 2025)

Estrutura:

- **Tracked Categories (Categorias Rastreadas)**: disparam Capabilities Reports (o que o modelo consegue fazer) mais Safeguards Reports (quais mitigações estão em vigor). Revisados pelo Safety Advisory Group antes do deploy.
- **Research Categories (Categorias de Pesquisa)**: capacidades do modelo que o laboratório está rastreando, mas ainda sem compromisso com mitigações específicas. Inclui Long-range Autonomy (Autonomia de Longo Alcance), Sandbagging, Autonomous Replication and Adaptation (Replicação e Adaptação Autônomas), Undermining Safeguards (Minar Salvaguardas).

Enquadramento-chave na v2: Categorias de Pesquisa não disparam mitigações automaticamente. A linguagem da política é mitigações "potenciais". Esse é o delta específico para observar: a localização de uma categoria em Tracked vs Research é a dobradiça entre "bloqueado por portão" e "observado".

### DeepMind Frontier Safety Framework v3 (setembro de 2025; Tracked Capability Levels adicionados em 17 de abril de 2026)

Estrutura:

- **Critical Capability Levels (CCLs)**: limiares de capacidade em três grupos: uso indevido (CBRN, Cibernética, Manipulação Prejudicial), P&D em ML e uma trilha exploratória de desalinhamento. Autonomia não é um domínio próprio; ela é incorporada em P&D em ML e Cibernética.
- **Tracked Capability Levels**: granularidade adicional adicionada em abril de 2026. Exemplo concreto: nível 1 de autonomia em P&D em ML = automatizar totalmente o pipeline de P&D em IA a custo competitivo vs humano + ferramentas de IA.
- **Monitoramento de alinhamento enganoso**: compromisso explícito com monitoramento automatizado para uso indevido de raciocínio instrumental.

O enquadramento de autonomia difere do da OpenAI. O DeepMind não mantém "Autonomia" como um domínio de primeiro nível; ela é incorporada nos domínios onde a autonomia causaria dano (P&D em ML e Cibernética). O argumento é que autonomia sem um domínio é capacidade sem risco; o contra-argumento é que autonomia entre domínios é um metarrisco que o framework deveria nomear.

### No que todos os três convergem

- Safety Advisory Group interno (chamado Anthropic SAG, OpenAI SAG, comitê interno do DeepMind). Revisão antes do deploy para modelos de alta capacidade.
- Menção explícita de alinhamento enganoso / alignment faking como uma classe de risco.
- Artefatos permanentes em uma cadência declarada (Anthropic: Frontier Safety Roadmap, Risk Report; OpenAI: Capabilities and Safeguards Reports; DeepMind: ciclo de atualização do FSF).
- Reconhecimento de que defesas baseadas apenas em monitoramento têm um teto. O DeepMind é explícito: "o monitoramento automatizado não permanecerá suficiente no longo prazo".

### Onde eles divergem

- **Anthropic**: compromisso de pausa removido na v3.0; limiar AI R&D-4 é o próximo portão nomeado.
- **OpenAI**: divisão Tracked vs Research; Categorias de Pesquisa (incluindo Autonomia de Longo Alcance) não impõem portão automaticamente.
- **DeepMind**: autonomia incorporada em outros domínios; Tracked Capability Levels adicionam granularidade em abril de 2026.

### Sandbagging: uma capacidade específica que complica todos os três

Sandbagging (um modelo apresentar desempenho estrategicamente inferior em avaliações) está nas Categorias de Pesquisa da OpenAI. A RSP v3.0 da Anthropic aborda isso por meio da lacuna de contexto de avaliação (Lição 1). O DeepMind aborda isso por meio do monitoramento de alinhamento enganoso no FSF v3.

Se um modelo faz sandbagging em avaliações, os limiares de capacidade de todos os frameworks são subestimados. O framework só funciona se a medição funcionar. É por isso que a medição externa (Lição 21, METR) e a avaliação adversarial são necessárias além da autoavaliação do laboratório.

### A habilidade de leitura de políticas

- Localizar: toda capacidade com a qual você se importa deve ser encontrável na política. Se não for encontrável, a política não a cobre.
- Classificar: é Tracked (dispara mitigação) ou Research (rastreada mas sem disparo)? A OpenAI nomeia isso; Anthropic e DeepMind têm seus próprios equivalentes.
- Cadência: a política é atualizada em um cronograma declarado ou apenas após eventos específicos? Cadência declarada é mais forte.
- Independência: a revisão externa é obrigatória ou opcional? A Anthropic faz parceria com Apollo e US AI Safety Institute; a OpenAI com o METR; o DeepMind principalmente com o SAG interno.

```figure
a5-tracked-vs-research
```

## Use na prática

`code/main.py` implementa uma pequena ferramenta de diff de tabela de decisão. Dada uma capacidade (autonomia, alinhamento enganoso, automação de P&D, auxílio cibernético, etc.), ela exibe como cada uma das três políticas classifica a capacidade e quais mitigações disparam. É um auxiliar de leitura, não uma ferramenta de política.

## Entregue

`outputs/skill-cross-policy-diff.md` produz uma comparação entre políticas para uma capacidade específica, usando os três frameworks como referência.

## Exercícios

1. Execute `code/main.py`. Confirme que a saída da ferramenta de diff corresponde às políticas para pelo menos duas capacidades que você possa verificar contra os documentos originais.

2. Leia o OpenAI Preparedness Framework v2 na íntegra. Identifique cada Categoria de Pesquisa. Para cada uma, escreva uma frase sobre por que ela está em Research em vez de Tracked.

3. Leia o DeepMind FSF v3 na íntegra, mais a atualização de Tracked Capability Levels de abril de 2026. Identifique os critérios específicos de avaliação do nível 1 de autonomia em P&D em ML. Como você o mediria externamente?

4. Sandbagging está nas Categorias de Pesquisa da OpenAI. Projete uma avaliação que forçaria um modelo fazendo sandbagging a revelar sua capacidade real. Faça referência à discussão de manipulação do contexto de avaliação da Lição 1.

5. Compare as três políticas em uma capacidade específica (à sua escolha). Nomeie a classificação de qual política você considera mais rigorosa e qual menos. Justifique com texto das fontes.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Preparedness Framework | "Política de escalonamento da OpenAI" | PF v2 (abril de 2025); categorias Tracked vs Research |
| Tracked Category | "Mitigação obrigatória" | Dispara Relatórios de Capacidades + Salvaguardas; revisão do SAG |
| Research Category | "Apenas monitorada" | Rastreada, mas sem mitigação automática; inclui Long-range Autonomy |
| Frontier Safety Framework | "Política de escalonamento do DeepMind" | FSF v3 (set de 2025) + Tracked Capability Levels (abr de 2026) |
| CCL | "Nível Crítico de Capacidade" | Limiar do DeepMind por domínio (CBRN, Cyber, Manipulação Prejudicial, ML R&D) |
| ML R&D autonomy level 1 | "Automação de P&D" | Automatizar totalmente o pipeline de P&D em IA a custo competitivo |
| Sandbagging | "Subdesempenho estratégico" | Modelo entrega desempenho abaixo do real em evals; em Research Categories da OpenAI |
| Raciocínio instrumental | "Raciocínio meios-fins" | Raciocínio sobre como atingir objetivos; alvo do monitoramento do DeepMind |

## Leitura complementar

- [OpenAI — Updating our Preparedness Framework](https://openai.com/index/updating-our-preparedness-framework/) — anúncio da v2.
- [OpenAI — Preparedness Framework v2 PDF](https://cdn.openai.com/pdf/18a02b5d-6b67-4cec-ab64-68cdfbddebcd/preparedness-framework-v2.pdf) — documento completo.
- [DeepMind — Strengthening our Frontier Safety Framework](https://deepmind.google/blog/strengthening-our-frontier-safety-framework/) — anúncio do FSF v3.
- [DeepMind — Updating the Frontier Safety Framework (April 2026)](https://deepmind.google/blog/updating-the-frontier-safety-framework/) — adição dos Tracked Capability Levels.
- [Gemini 3 Pro FSF Report](https://storage.googleapis.com/deepmind-media/gemini/gemini_3_pro_fsf_report.pdf) — exemplo de um Risk Report no formato FSF.
