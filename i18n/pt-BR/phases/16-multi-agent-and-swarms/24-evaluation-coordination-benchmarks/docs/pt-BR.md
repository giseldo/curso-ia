# Avaliação e benchmarks de coordenação

> Cinco benchmarks de 2025–2026 cobrem o espaço de avaliação multiagente. **MultiAgentBench / MARBLE** (ACL 2025, arXiv:2503.01935) avalia topologias estrela/cadeia/árvore/grafo com KPIs baseados em marcos (*milestones*); **grafo é o melhor para pesquisa**, e o planejamento cognitivo adiciona ~3% de alcance de marcos. **COMMA** avalia coordenação multimodal com informação assimétrica; modelos estado da arte incluindo GPT-4o têm dificuldade para superar uma linha de base aleatória. **MedAgentBoard** (arXiv:2505.12371) cobre quatro categorias de tarefas médicas e frequentemente conclui que multiagente não domina LLM único. **AgentArch** (arXiv:2509.10769) avalia arquiteturas de agentes corporativos combinando uso de ferramentas + memória + orquestração. **SWE-bench Pro** ([arXiv:2509.16941](https://arxiv.org/abs/2509.16941)) tem 1.865 problemas em 41 repositórios abrangendo apps de negócio, serviços B2B e ferramentas de desenvolvimento; modelos de fronteira pontuam ~23% no Pro contra 70%+ no Verified — um choque de realidade sobre contaminação. Claude Opus 4.7 (abril de 2026) é reportado em **64,3%** no Pro com coordenação explícita de equipes de agentes (nenhuma fonte primária da Anthropic publicada ainda — trate como preliminar); Verdent (scaffold de agente) atinge **76,1% pass@1** no Verified ([relatório técnico do Verdent](https://www.verdent.ai/blog/swe-bench-verified-technical-report)). **AAAI 2026 Bridge Program WMAC** (https://multiagents.org/2026/) é o ponto focal da comunidade em 2026. Esta lição se baseia nas métricas do MARBLE, executa uma varredura de topologia vs métrica e fixa a regra "apenas passar no SWE-bench Verified não é evidência de generalização".

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 15 (Topologia de votação e debate), Fase 16 · 23 (Modos de falha)
**Tempo:** ~75 minutos

## O problema

Quando um artigo afirma "nosso sistema multiagente é melhor", a pergunta é: melhor do que o quê, em quê, medido como? A era 2023–2024 da avaliação multiagente era um caos — cada um escolhia suas próprias métricas, suas próprias linhas de base e seus próprios conjuntos de tarefas. Os benchmarks de 2025–2026 impuseram estrutura.

Sem benchmarks compartilhados, você não consegue comparar dois sistemas multiagente de forma significativa. Pior: sem benchmarks retidos (*hold-out*), modelos de fronteira podem contaminar. O SWE-bench Verified tornou-se parcialmente contaminado nos corpora de treinamento em meados de 2025; as pontuações de fronteira inflaram; o Pro foi projetado como um choque de realidade não contaminado.

Esta lição enumera os cinco benchmarks canônicos de 2026, nomeia o que cada um mede e ensina você a ler afirmações de benchmark com ceticismo.

## O conceito

### MultiAgentBench (MARBLE) — ACL 2025

arXiv:2503.01935. Avalia quatro topologias de coordenação (estrela, cadeia, árvore, grafo) em tarefas de pesquisa, codificação e planejamento. KPIs baseados em marcos rastreiam o progresso parcial em vez de apenas o sucesso final.

Resultados medidos:

- Topologia em **Grafo** é melhor para cenários de pesquisa; suporta crítica de qualquer para qualquer (*any-to-any*).
- **Cadeia** é melhor para codificação por refinamento passo a passo.
- **Estrela** é melhor para consolidação factual rápida.
- **Taxa de coordenação (*coordination tax*)** aparece após ~4 agentes em grafo.
- **Planejamento cognitivo** adiciona ~3% de alcance de marcos entre topologias.

Use quando: você quiser comparar topologias de coordenação em igualdade de condições. O repositório MARBLE (https://github.com/ulab-uiuc/MARBLE) fornece o avaliador.

### COMMA — informação assimétrica multimodal

Cobre tarefas em que agentes têm diferentes modalidades de observação e precisam coordenar sem compartilhamento completo de informações. O resultado reportado é desconfortável: modelos de fronteira incluindo GPT-4o têm dificuldade para superar uma **linha de base aleatória** na colaboração agente-agente no COMMA. O sinal é que modalidades multiagente são subtreinadas e subavaliadas — LLMs lidam razoavelmente com cooperação em modalidade única; a coordenação multimodal colapsa.

Use quando: seu sistema tiver coordenação multimodal ou com informação assimétrica. O resultado nulo do COMMA é um aviso para medir antes de afirmar.

### MedAgentBoard — teste de estresse de domínio

arXiv:2505.12371. Quatro categorias de tarefas médicas: diagnóstico, planejamento de tratamento, geração de laudos, comunicação com o paciente. Compara multiagente vs LLM único vs sistemas convencionais baseados em regras.

Conclusão: multiagente NÃO domina LLM único na maioria das categorias. A vantagem multiagente é estreita — a decomposição de tarefas ajuda quando as subtarefas são claramente separáveis (diagnóstico + tratamento); prejudica quando o overhead de coordenação excede o ganho de especialização (geração de laudos).

Use quando: seu domínio tiver linhas de base bem definidas de LLM único. Se a lição do MedAgentBoard generalizar, muitos sistemas multiagente propostos têm engenharia excessiva.

### AgentArch — arquiteturas corporativas

arXiv:2509.10769. Cenários corporativos com uso de ferramentas, memória e orquestração em camadas. O benchmark isola a contribuição de cada camada: quanto ajuda adicionar ferramentas? Adicionar memória? Adicionar orquestração multiagente?

Use quando: você estiver projetando uma stack de agentes corporativos e precisar justificar cada camada. O AgentArch ajuda a evitar comprar recursos cujo valor você não consegue medir.

### SWE-bench Pro — o choque de realidade

arXiv:2509.16941. 1.865 problemas em 41 repositórios abrangendo apps de negócio, serviços B2B e ferramentas de desenvolvimento. Projetado para ser **não contaminado** com cortes de treinamento posteriores. Modelos de fronteira pontuam ~23% no Pro contra 70%+ no Verified. A diferença é o sinal de contaminação.

Pontuações de abril de 2026:
- Claude Opus 4.7 no Pro: **64,3%** (reportado com coordenação explícita de equipes de agentes; nenhuma fonte primária da Anthropic publicada ainda — trate como preliminar).
- Verdent (scaffold de agente) no Verified: **76,1% pass@1** ([relatório técnico](https://www.verdent.ai/blog/swe-bench-verified-technical-report)).
- Pontuações brutas de fronteira no Pro sem scaffolding de agente: ~23–35% ([artigo do SWE-bench Pro](https://arxiv.org/abs/2509.16941)).

A conclusão: "superamos o SWE-bench Verified" não é mais evidência de capacidade. O Pro é o teste de entrada atual. O scaffolding de equipe de agentes produz ganhos mensuráveis no Pro (delta de ~30–40 pontos), o que é um dos argumentos empíricos mais fortes para coordenação multiagente em 2026.

### AAAI 2026 WMAC

AAAI 2026 Bridge Program — Workshop on Multi-Agent Coordination (https://multiagents.org/2026/). O ponto focal da comunidade em 2026 para pesquisa de IA multiagente. Artigos aceitos e anais do workshop são o veículo canônico para avaliar novos métodos; prefira afirmações aceitas no WMAC em vez de preprints do arXiv para decisões de produção.

### Leia afirmações de benchmark com ceticismo — o checklist de 2026

Quando alguém afirma um resultado multiagente:

1. **Qual benchmark, qual split?** SWE-bench Verified vs Pro faz muita diferença. Um número reportado no split errado não vale nada.
2. **Checagem de contaminação.** O benchmark foi lançado após a data de corte de treinamento do modelo? Se não, trate com cautela.
3. **Comparação com linha de base.** Vs linha de base de LLM único, vs aleatório, vs trabalho multiagente anterior. Não "vs versão não ajustada do mesmo sistema".
4. **Significância estatística.** N execuções, p-valor, intervalo de confiança. Modelos de fronteira têm alta variância; execuções únicas enganam.
5. **Diversidade de tarefas.** Uma tarefa ou muitas? Generalização importa para produção.
6. **Divulgação de custo.** Tokens por tarefa, tempo de relógio (*wall-clock*). Uma solução de 90% a um custo 20x maior é uma decisão de negócio, não uma afirmação de capacidade.

### O que nenhum dos benchmarks mede bem

- **Coordenação de longo horizonte.** Dias de interação em tempo de relógio. Todos os benchmarks atuais rodam curto.
- **Resiliência adversarial.** O que acontece quando um agente é malicioso ou comprometido?
- **Deriva em produção.** Benchmarks são estáticos; distribuições de produção mudam.
- **Desempenho normalizado por custo.** A maioria dos benchmarks reporta acurácia bruta, não acurácia por dólar.

Construir seu próprio benchmark interno para o eixo que realmente importa para você costuma ser a jogada certa.

```figure
a5-bench-gap
```

## Construa na prática

`code/main.py` é um passo a passo não interativo:

- Simula 3 sistemas multiagente em uma tarefa simples.
- Calcula métricas de marco no estilo MARBLE para cada um.
- Executa uma checagem de contaminação retendo tarefas de um conjunto de "treinamento".
- Compara explicitamente com uma linha de base aleatória.
- Imprime um scorecard de afirmações de benchmark.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: scorecard de sistema com acurácia bruta, alcance de marcos, custo por tarefa, delta vs linha de base aleatória e uma nota de checagem de contaminação.

## Use na prática

`outputs/skill-benchmark-reader.md` lê qualquer afirmação de benchmark multiagente e aplica o checklist de escrutínio. Saída: uma nota e ressalvas.

## Entregue

Disciplina de avaliação em produção:

- **Construa um benchmark interno** que reflita sua distribuição real de produção. Benchmarks públicos informam, mas não substituem.
- **Inclua uma linha de base aleatória** em toda comparação. Se você não consegue superar o aleatório por uma margem grande em uma tarefa de coordenação, a tarefa pode estar mal formulada.
- **Reporte custo junto com acurácia.** Custo em tokens e tempo de relógio. Equipes de operação precisam de ambos.
- **Reconstrua o benchmark trimestralmente.** A distribuição de produção muda; benchmarks obsoletos enganam.
- **Evite overfitting em benchmarks publicados.** Se sua equipe está otimizando especificamente para números do SWE-bench Pro, vocês vão regredir em produção.

## Exercícios

1. Execute `code/main.py`. Identifique qual dos três sistemas simulados tem o melhor custo por marco. Ele coincide com o sistema de maior acurácia bruta?
2. Leia MultiAgentBench (arXiv:2503.01935). Para o seu próprio domínio de tarefa, decida qual das quatro topologias o MARBLE recomendaria. Justifique com os resultados do artigo.
3. Leia o artigo do SWE-bench Pro. O que especificamente o torna resistente à contaminação? A mesma técnica poderia ser aplicada a outros benchmarks importantes para você?
4. Leia a conclusão do COMMA sobre coordenação multimodal. Projete uma tarefa simples de coordenação multimodal que você poderia adicionar ao seu benchmark interno. O que contaria como um sinal útil?
5. Aplique o checklist de afirmações de benchmark ao resultado principal de um artigo multiagente recente. Que nota você daria à afirmação?

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| MARBLE | "MultiAgentBench" | ACL 2025; topologias estrela/cadeia/árvore/grafo com KPIs de marco. |
| COMMA | "Benchmark multimodal" | Coordenação multimodal com info assimétrica; modelos de fronteira sofrem vs aleatório. |
| MedAgentBoard | "Teste de estresse de domínio" | Quatro categorias médicas; frequentemente conclui que multiagente não domina LLM único. |
| AgentArch | "Benchmark corporativo" | Ferramentas + memória + orquestração em camadas. |
| SWE-bench Pro | "Resistente à contaminação" | 1.865 problemas, 41 repos; ~23% vs 70%+ no Verified (o sinal de contaminação). |
| Alcance de marcos | "Crédito parcial" | Benchmarks que recompensam progresso, não apenas sucesso final. |
| Contaminação | "Benchmark vazou no treino" | Pós-lançamento, benchmarks entram em corpora de treino; pontuações inflam. |
| WMAC | "AAAI 2026 Bridge Program" | Workshop on Multi-Agent Coordination; ponto focal da comunidade. |

## Leitura complementar

- [MultiAgentBench / MARBLE](https://arxiv.org/abs/2503.01935) — benchmark de topologia com KPIs de marco
- [MARBLE repository](https://github.com/ulab-uiuc/MARBLE) — implementação de referência
- [MedAgentBoard](https://arxiv.org/abs/2505.12371) — teste de estresse de domínio; multiagente frequentemente não domina
- [AgentArch](https://arxiv.org/abs/2509.10769) — arquiteturas de agentes corporativos
- [SWE-bench leaderboards](https://www.swebench.com/) — pontuações Verified e Pro para modelos de fronteira
- [AAAI 2026 WMAC](https://multiagents.org/2026/) — o ponto focal da comunidade em 2026
