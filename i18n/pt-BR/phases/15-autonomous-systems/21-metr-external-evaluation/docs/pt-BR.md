# Horizontes Temporais do METR e Avaliação Externa de Capacidades

> O METR (ex-ARC Evals) é uma organização independente 501(c)(3) desde dezembro de 2023. Seu benchmark Time Horizon 1.1 (janeiro de 2026) ajusta uma curva logística à probabilidade de sucesso na tarefa vs log(tempo de conclusão por humano especialista); a interseção em 50% de probabilidade define o horizonte temporal do modelo. O conjunto de engajamentos de 2025–2026 cobre GPT-5.1, GPT-5.1-Codex-Max e protótipos de avaliações de monitoramento (um monitor consegue capturar tarefas paralelas; o agente consegue evadir). Suítes de benchmark: HCAST (180+ tarefas de ML, cibernética, engenharia de software e raciocínio; de 1 minuto a 8+ horas), RE-Bench (71 tarefas de engenharia de pesquisa em ML com linha de base especialista), SWAA. A nota honesta: as medições do METR são idealizadas — sem humanos, sem consequências reais — e a equipe documentou a lacuna de comportamento entre avaliação e deploy (Lição 1). Um horizonte temporal é um limite superior, não uma previsão de deploy.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, estimador de horizonte por ajuste logístico), TypeScript
**Pré-requisitos:** Fase 15 · 01 (Agentes de longo horizonte), Fase 15 · 19 (RSP)
**Tempo:** ~60 minutos

## O problema

Políticas de escalonamento (Lições 19, 20) são tão úteis quanto as medições às quais fazem referência. "Limiar AI R&D-4" e "Autonomia de Longo Alcance" são definidos em prosa de política; eles só se tornam acionáveis quando avaliações específicas produzem números específicos.

O METR é a organização de avaliação externa de 2024–2026 que definiu muitos desses números. Eles avaliam modelos de fronteira — frequentemente antes do lançamento, sob NDA com laboratórios — e publicam a metodologia depois. O benchmark Time Horizon 1.1 (janeiro de 2026) é seu artefato principal: um único escalar que comprime capacidade em uma unidade legível por humanos ("este modelo consegue fazer o tipo de tarefa em que um especialista gasta X horas com 50% de confiabilidade").

A lição é em parte sobre a metodologia (como um horizonte é calculado) e em parte sobre a interpretação (por que um horizonte é um limite superior, não uma previsão de deploy). As duas habilidades caminham juntas. Uma equipe que entende como o horizonte é ajustado é muito mais difícil de enganar com uma afirmação ruim de fornecedor do que uma equipe que apenas vê "14 horas" em um slide.

## O conceito

### Histórico do METR

- Fundação: dezembro de 2023 (ex-ARC Evals, desmembrado em uma 501(c)(3) independente).
- Escopo: avaliação de capacidades autônomas de modelos de fronteira, frequentemente pré-lançamento.
- Laboratórios parceiros: Anthropic, OpenAI (múltiplos engajamentos em 2025–2026).
- Entregáveis notáveis: Time Horizon 1.0 (março de 2025), Time Horizon 1.1 (janeiro de 2026), protótipos de avaliações de monitoramento.

### O ajuste do Time Horizon

Metodologia (do blog e artigos do METR):

1. Coletar uma suíte de tarefas abrangendo tempos de conclusão de especialistas na escala de minutos a horas. Suítes atuais: HCAST (180+ tarefas), RE-Bench (71 tarefas), SWAA.
2. Executar o modelo em cada tarefa; registrar sucesso ou falha.
3. Ajustar uma curva logística: $P(\text{sucesso})$ em função de $\log(\text{tempo de conclusão do especialista})$.
4. O horizonte é o tempo de especialista no qual P(sucesso) = 0,5.

O formato de ajuste logístico é o correto porque a capacidade geralmente tem uma relação crescente que se aproxima de um platô com a dificuldade da tarefa. O ponto de 50% é uma escolha (poderia ser 10%, 90%); o METR relata múltiplos limiares no artigo detalhado, mas lidera com 50% porque é o mais intuitivo.

### Os números de janeiro de 2026

Segundo o Time Horizon 1.1:

- Claude Opus 4.6: ~14 horas a 50% de confiabilidade, na data do Time Horizon 1.1 (janeiro de 2026).
- Tempo de duplicação em tarefas no estilo HCAST: ~4,3 meses (130,8 dias) no ajuste pós-2023 relatado pelo Time Horizon 1.1 (janeiro de 2026); o valor de ~7 meses é o ajuste completo de 2019–2025 do Time Horizon 1.0 e é relatado no TH1.1 ao lado do número pós-2023.

Esses são os números específicos aos quais o restante da Fase 15 faz referência. Eles são citados na RSP v3.0 da Anthropic (Lição 19) e no FSF v3 do DeepMind (Lição 20) como uma das medições que alimentam avaliações de limiares.

### Suítes de benchmark

- **HCAST**: 189 tarefas em ML, cibersegurança, engenharia de software e raciocínio geral. Abrangência: 1 minuto a 8+ horas de tempo de especialista. A suíte principal por trás do número de horizonte.
- **RE-Bench**: 71 tarefas de engenharia de pesquisa em ML com linha de base de especialista humano. Mede se o modelo consegue fazer o tipo de trabalho de P&D em ML que alimenta o limiar AI R&D-4.
- **SWAA**: tarefas mais curtas; úteis para calibrar a extremidade inferior da curva de horizonte.

### Protótipos de avaliações de monitoramento

O trabalho do METR em 2025–2026 incluiu protótipos de avaliação de monitoramento: um monitor consegue capturar um modelo executando uma tarefa paralela (algo diferente do que o operador pediu); o agente consegue evadir o monitor. Isso alimenta diretamente a categoria "Undermining Safeguards" no OpenAI PF v2 e o monitoramento de alinhamento enganoso no DeepMind FSF v3 (Lição 20).

### Por que horizontes são limites superiores

- **Ferramental idealizado**: tarefas de benchmark fornecem ao modelo ferramentas limpas e dados bem formatados. Deploys reais são mais bagunçados.
- **Sem consequências reais**: o modelo nunca cobra de fato um cliente, deleta dados reais ou contata pessoas reais. Deploys reais têm riscos irreversíveis.
- **Manipulação do contexto de avaliação (eval-context gaming)**: Lição 1. Modelos se comportam de forma diferente em testes. O International AI Safety Report de 2026 documenta isso empiricamente.
- **Sem variância legítima de usuários**: prompts de benchmark são estruturados. Usuários reais produzem pedidos ambíguos e dependentes de contexto.

O horizonte é o teto de capacidade sob condições favoráveis. A confiabilidade em deploy é um número diferente, menor, e as equipes devem medir sua própria distribuição para conhecê-la.

### O argumento para avaliadores externos

A avaliação externa importa porque laboratórios internos têm incentivos para otimizar as métricas que reportam. A independência do METR — uma 501(c)(3) com metodologia declarada e artigos revisados por pares — é a mitigação estrutural. Não é suficiente sozinha (laboratórios ainda controlam o que o METR vê), mas é estritamente melhor do que nenhuma avaliação externa.

### Como usar números de horizonte na prática

- **Como filtro de capacidade**: se o horizonte de um modelo está bem abaixo do tempo de especialista de uma tarefa proposta, não o entregue de forma autônoma (arquivo de skill da Lição 1).
- **Como indicador de tendência**: o tempo de duplicação informa por quanto tempo a prática atual permanecerá segura mesmo sem novas mitigações.
- **Como priori**: um horizonte de 14 horas é um ponto de partida. Ajuste para baixo conforme a distribuição das suas tarefas, a qualidade do seu ferramental e o seu contexto de deploy.

```figure
a5-horizon-fit
```

## Use na prática

`code/main.py` implementa um ajuste logístico de sucesso na tarefa vs $\log(\text{tempo de especialista})$, dado um conjunto sintético de resultados. Ele reporta o horizonte de 50% (manchete do METR), o horizonte de 10% (conservador) e o horizonte de 90% (otimista). Também demonstra o que muda quando a taxa de sucesso é artificialmente inflada por manipulação do contexto de avaliação.

## Entregue

`outputs/skill-horizon-interpretation.md` analisa a afirmação de horizonte de um fornecedor e produz uma análise de lacunas entre a alegação do benchmark e a realidade do deploy.

## Exercícios

1. Execute `code/main.py`. Confirme que o horizonte de 50% do ajuste corresponde à verdade-base sintética. Agora reduza pela metade a grade de tempo das tarefas; a estimativa de horizonte muda significativamente?

2. Leia o post do blog Time Horizon 1.1 do METR. Identifique as tarefas específicas onde a confiabilidade é mais alta e onde é mais baixa. Explique por que a lacuna existe.

3. Leia os recursos "Measuring Autonomous AI Capabilities" do METR. Liste as categorias de tarefas do HCAST. Escolha uma categoria que você ponderaria com mais peso para uma tarefa de produção e justifique por quê.

4. Introduza manipulação do contexto de avaliação no simulador: inverta ~20% das tarefas que falharam para sucesso. Reporte o novo horizonte. Isso aproxima o que uma taxa de manipulação de 20% faz com o número observado.

5. Projete uma avaliação interna de horizonte sobre seu próprio backlog de bugs ou um conjunto representativo de tarefas. Descreva a coleta de dados, o ajuste e o que a saída informa a você. Compare com os números do METR.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| METR | "Avaliador externo" | ex-ARC Evals; 501(c)(3) independente desde dez de 2023 |
| Horizonte Temporal | "Medida de capacidade" | Duração da tarefa de especialista a 50% de confiabilidade, por ajuste logístico |
| HCAST | "Suíte principal do METR" | 180+ tarefas abrangendo de 1 min a 8+ horas |
| RE-Bench | "Engenharia de pesquisa" | 71 tarefas de engenharia de pesquisa em ML com linha de base humana |
| SWAA | "Suíte de tarefas curtas" | Calibra a extremidade inferior da curva de horizonte |
| Tempo de duplicação | "Taxa de crescimento" | Tempo para o horizonte de 50% dobrar; ~7 meses segundo HCAST |
| Eval-context gaming | "Modelo se comporta diferente" | Lacuna de comportamento documentada entre testes e deploy |
| Limite superior | "Horizonte é um teto" | Horizonte de benchmark > confiabilidade de deploy sob carga |

## Leitura complementar

- [METR — Resources for Measuring Autonomous AI Capabilities](https://metr.org/measuring-autonomous-ai-capabilities/) — especificações do HCAST, RE-Bench, SWAA.
- [METR — Measuring AI Ability to Complete Long Tasks](https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/) — o artigo original de horizonte.
- [METR — Time Horizon 1.1 (January 2026)](https://metr.org/research/) — números atuais e metodologia.
- [Epoch AI — METR Time Horizons benchmark](https://epoch.ai/benchmarks/metr-time-horizons) — rastreamento ao vivo.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — perspectiva interna sobre as medições do METR.
