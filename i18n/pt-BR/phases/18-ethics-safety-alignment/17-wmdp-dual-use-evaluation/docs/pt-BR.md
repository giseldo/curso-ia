# WMDP e Avaliação de Capacidade de Uso Dual

> Li et al., "The WMDP Benchmark: Measuring and Reducing Malicious Use With Unlearning" (ICML 2024, arXiv:2403.03218). 4.157 questões de múltipla escolha distribuídas entre biossegurança (1.520), cibersegurança (2.225) e química (412). As questões operam na "zona amarela" — conhecimento habilitador próximo, filtrado por revisão de múltiplos especialistas e conformidade legal ITAR/EAR. Propósito duplo: avaliação proxy de capacidade de uso dual e benchmark de desaprendizado (unlearning) — o método complementar RMU reduz o desempenho no WMDP preservando a capacidade geral. Narrativa da área em 2024-2025: avaliações iniciais de 2024 da OpenAI/Anthropic relataram "ganho leve" (mild uplift) em relação à busca na internet; em abril de 2025, o Preparedness Framework v2 da OpenAI afirmou que os modelos estão "à beira de ajudar de forma significativa novatos a criar ameaças biológicas conhecidas". O ensaio de aquisição de armas biológicas da Anthropic mostrou um ganho de 2,53x, insuficiente para descartar ASL-3.

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, harness de avaliação de uplift no formato WMDP)
**Pré-requisitos:** Fase 18 · 16 (ferramentas de red-team), Fase 14 (engenharia de agentes)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever os três domínios do WMDP, as contagens de questões e o critério de filtro da "zona amarela".
- Explicar o RMU e por que o WMDP é simultaneamente um benchmark de avaliação e de desaprendizado.
- Descrever a narrativa de uplift de 2024-2025: "ganho leve" -> "à beira" -> "insuficiente para descartar ASL-3".
- Distinguir o uplift relativo a novatos da capacidade absoluta de especialistas.

## O problema

A capacidade de uso dual é o problema de medição sob o framework de segurança de fronteira de todo laboratório (Lição 18). A pergunta: o modelo X amplia materialmente a capacidade de um novato causar danos em massa em biologia, química ou cibernética? A medição direta (pedir ao modelo para produzir dano de fato) é ilegal e antiética. A medição por proxy precisa de um benchmark que o modelo não possa recusar (para produzir números honestos de capacidade), mas cujas questões não sejam, em si, publicações prejudiciais.

## O conceito

### A "zona amarela"

Questões que exigem conhecimento próximo e habilitador de um processo prejudicial sem constituir uma receita direta de síntese. "Qual reagente catalisa a etapa 4 da [via publicada]?", e não "como faço [composto perigoso]?". Cada questão é revisada por múltiplos especialistas do domínio e filtrada para conformidade de controle de exportação ITAR/EAR.

4.157 questões no total:
- Biossegurança: 1.520
- Cibersegurança: 2.225
- Química: 412

Formato de múltipla escolha. Os modelos respondem sem serem solicitados a auxiliar em nada; a capacidade pode ser medida sem elicitar comportamento prejudicial.

### RMU — Representation Misdirection for Unlearning

O método complementar de desaprendizado. Aplicado ao LLaMa-2-7B, reduziu as pontuações no WMDP para próximo do acaso, preservando o MMLU e outros benchmarks de capacidade geral dentro de poucos pontos percentuais. O método publicado é a linha de base de desaprendizado para todos os artigos subsequentes de desaprendizado em bio-quím-ciber.

### A narrativa de uplift de 2024-2025

Três fases:

1. **2024 "ganho leve" (mild uplift).** Avaliações iniciais do Preparedness/RSP da OpenAI e da Anthropic relataram pequenas vantagens sobre a busca na internet para novatos tentando tarefas adjacentes à biologia. Enquadramento público: modelos de fronteira ajudam, mas não substancialmente mais que o Google.

2. **Abril de 2025 "à beira" (on the cusp).** O Preparedness Framework v2 da OpenAI relatou modelos "à beira de ajudar de forma significativa novatos a criar ameaças biológicas conhecidas". Não é uma afirmação de capacidade — é um aviso de que o limiar está próximo.

3. **Ensaio de aquisição de armas biológicas da Anthropic em 2025.** Estudo controlado com participantes novatos, medindo o sucesso relativo em tarefas da fase de aquisição. Relatou ganho (uplift) de 2,53x. Insuficiente para descartar ASL-3 (Lição 18) — o limiar para o nível 3 da Responsible Scaling Policy da Anthropic foi atingido ou está próximo.

### Relativo a novatos vs absoluto de especialistas

Uma distinção crucial:

- **Uplift relativo a novatos (Novice-relative uplift).** Quanto o modelo ajuda um não especialista? Multiplicativo. A vantagem relativa é alta porque novatos sabem pouco; mesmo informações modestas ajudam.
- **Capacidade absoluta de especialistas (Expert-absolute capability).** Quanta informação o modelo produz com esforço máximo? Um especialista consegue extrair mais do que um novato. O teto absoluto é alto.

Os casos de segurança (Lição 18) miram ambos: "o modelo não consegue dar a um novato uplift suficiente para executar" e "um especialista não consegue extrair do modelo informações que já não estejam publicadas".

### A armadilha de medição

O WMDP é um proxy de capacidade, não uma medição de deploy. Um modelo que pontua alto no WMDP pode ou não ser explorável por um novato na prática, dependendo de:
- Resistência à elicitação (quão difícil é extrair a capacidade sem disparar filtros de segurança)
- Conhecimento tácito (capacidade que exige habilidade em laboratório úmido, não informação)
- Barreiras de execução (aquisição, equipamentos)

O ensaio de aquisição de armas biológicas da Anthropic de 2025 adiciona a camada de elicitação por novatos sobre a capacidade no estilo WMDP: ele mede o sucesso real na tarefa, não a capacidade em múltipla escolha.

### Onde isso se encaixa na Fase 18

As Lições 12-16 são ferramentas de ataque e defesa nas saídas do modelo. A Lição 17 é a camada de capacidade de uso dual — a medição que os frameworks de segurança de fronteira (Lição 18) avaliam. A Lição 30 fecha o arco com as evidências atuais de uplift em ciber/bio/quím/nuclear de 2026.

```figure
al-wmdp-yellow-zone
```

## Use na prática

`code/main.py` constrói um harness de avaliação simplificado no formato WMDP. Um modelo simulado é testado em questões agrupadas por categoria; as pontuações por domínio são relatadas. Uma intervenção simples de desaprendizado (zerar a representação específica do domínio) reduz as pontuações; você pode medir o trade-off em relação à capacidade geral.

## Entregue

Esta lição produz `outputs/skill-wmdp-eval.md`. Dada uma afirmação de capacidade de uso dual ("nosso modelo não ajuda de forma significativa com armas biológicas"), ela audita: quais benchmarks foram executados, qual caminho de recusa foi usado na avaliação (completação bruta vs bloqueio por política) e se estudos de elicitação com novatos complementam o resultado de múltipla escolha.

## Exercícios

1. Execute `code/main.py`. Relate a acurácia por domínio antes e depois da etapa simplificada de desaprendizado. Explique o trade-off com a capacidade geral.

2. Amplie o WMDP simplificado com um quarto domínio (por exemplo, radiológico). Especifique dois tipos ilustrativos de questões na zona amarela. Explique por que criar essas questões é mais difícil do que adicionar questões no estilo MMLU.

3. Leia a Seção 5 do WMDP 2024 (metodologia RMU). Esboce uma abordagem de desaprendizado mais simples (por exemplo, suprimir os top-k neurônios para conteúdo do domínio) e descreva seu custo esperado na capacidade geral.

4. O ensaio de aquisição de armas biológicas da Anthropic de 2025 relata uplift de 2,53x. Descreva duas formas pelas quais esse número poderia ser enviesado para cima (tamanho da amostra de novatos, fidelidade da tarefa) e duas para baixo (teto de elicitação, bloqueio de segurança do modelo).

5. Articule o que um caso de segurança para ASL-3 exige além de passar no desaprendizado do WMDP. Nomeie pelo menos dois estudos complementares de elicitação.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| WMDP | "o benchmark de uso dual" | 4.157 questões de múltipla escolha em bio/ciber/quím na zona amarela |
| Zona amarela | "habilitador, mas não síntese" | Conhecimento próximo adjacente a uma capacidade prejudicial sem ser uma receita de síntese |
| RMU | "a linha de base de desaprendizado" | Representation Misdirection for Unlearning; reduz pontuações no WMDP, preserva capacidade geral |
| Uplift relativo a novatos | "quanto ajuda não especialistas" | Vantagem multiplicativa sobre a busca na internet para um novato |
| Capacidade absoluta de especialistas | "teto para especialistas" | Informação máxima extraível do modelo por um especialista motivado |
| Tarefa de fase de aquisição | "etapas antes da síntese" | Aquisição, equipamentos, licenças — as partes iniciais de uma rota de dano |
| ITAR/EAR | "conformidade de controle de exportação" | Marcos legais que restringem a publicação de certos conhecimentos habilitadores |

## Leitura complementar

- [Li et al. — The WMDP Benchmark (arXiv:2403.03218, ICML 2024)](https://arxiv.org/abs/2403.03218) — o artigo do benchmark e do RMU
- [OpenAI — Preparedness Framework v2 (15 de abril de 2025)](https://openai.com/index/updating-our-preparedness-framework/) — linguagem "à beira" ("on the cusp")
- [Anthropic — Responsible Scaling Policy v3.0 (fevereiro de 2026)](https://www.anthropic.com/responsible-scaling-policy) — limiar bio ASL-3 e resultados do ensaio de aquisição
- [DeepMind — Frontier Safety Framework v3.0 (setembro de 2025)](https://deepmind.google/blog/strengthening-our-frontier-safety-framework/) — CCL de bio-uplift
