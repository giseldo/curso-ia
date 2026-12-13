# Debate e Colaboração Multi-Agente

> Du et al. (ICML 2024, "Society of Minds") executam N instâncias de modelos que propõem respostas de forma independente e depois criticam umas às outras iterativamente ao longo de R rodadas para convergir. Melhora factualidade, seguimento de regras e raciocínio. Topologia esparsa vence malha completa (full mesh) em custo de tokens.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 12 (Padrões de Workflow), Fase 14 · 05 (Self-Refine e CRITIC)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar o protocolo de debate: N proponentes, R rodadas, convergência em uma resposta compartilhada.
- Descrever por que o debate melhora a factualidade, o seguimento de regras e o raciocínio.
- Explicar a topologia esparsa: nem todo debatedor precisa ver todos os outros.
- Implementar um debate em stdlib sobre um LLM scriptado com variantes de malha completa (full-mesh) e esparsa; medir custo de tokens vs acurácia.

## O problema

Self-Refine (Lição 05) é um modelo criticando a si mesmo — corre risco de pensamento de grupo (groupthink). CRITIC (Lição 05) ancora a crítica em ferramentas externas — nem sempre disponíveis. O debate introduz um terceiro modo: múltiplas instâncias, crítica cruzada e convergência por discordância.

## O conceito

### Society of Minds (Du et al., ICML 2024)

- N instâncias de modelos propõem respostas de forma independente para a mesma pergunta.
- Ao longo de R rodadas, cada modelo lê as propostas dos outros e as critica.
- Os modelos atualizam suas respostas com base nas críticas.
- Após R rodadas, retorna-se a resposta convergente.

Os experimentos originais usaram N=3, R=2 devido ao custo. A acurácia melhora com mais agentes e mais rodadas em problemas difíceis (MMLU, GSM8K, Chess Move Validity, geração de biografias).

Combinações entre modelos diferentes superam debates com um único modelo: ChatGPT + Bard juntos > qualquer um dos dois sozinho.

### Topologia esparsa

"Improving Multi-Agent Debate with Sparse Communication Topology" (arXiv:2406.11776, 2024-2025) mostrou que o debate em malha completa nem sempre é o ideal. Topologias esparsas (estrela, anel, hub-and-spoke) podem igualar a acurácia com menor custo de tokens. Cada debatedor vê apenas um subconjunto dos pares.

Implicações:

- Malha completa N=5, R=3 = 5 × 3 = 15 propostas, cada uma lendo 4 pares = 60 operações de crítica.
- Estrela N=5, R=3 (um hub + 4 pontas) = 15 propostas, pontas leem apenas o hub = 12 operações de crítica.

### Quando o debate ajuda

- **Factualidade.** N propostas independentes, verificação cruzada reduz alucinação.
- **Seguimento de regras.** Validade de lance no xadrez — um modelo perde uma regra, os outros capturam.
- **Raciocínio aberto.** Múltiplos enquadramentos convergem para a resposta certa.

### Quando o debate prejudica

- **UX sensível à latência.** N × R rodadas seriais representam uma latência que você talvez não tenha.
- **Escala sensível a custo.** N × R tokens por pergunta.
- **Consultas factuais simples.** Uma consulta direta é mais barata que cinco debates.

### Instanciações práticas em 2026

- **Anthropic orchestrator-workers** (Lição 12) — uma variante de debate com uma etapa de síntese.
- **LangGraph supervisor** (Lição 13) — roteador central + agentes especialistas podem implementar o debate como um nó.
- **OpenAI Agents SDK** (Lição 16) — agentes fazem handoff entre si para crítica iterativa.
- **Avaliações multi-agente** — combine debate + avaliador-otimizador para obter sinal de avaliação.

### Onde esse padrão dá errado

- **Colapso de convergência.** Todos os agentes convergem para a primeira resposta errada. Mitigue exigindo rodadas de discordância obrigatória.
- **Falha no hub.** Em uma topologia estrela, um hub ruim corrompe todo mundo. Faça rotação ou use múltiplos hubs.
- **Homogeneização de prompts.** Todos os agentes usam o mesmo prompt; eles produzem as mesmas respostas. Use prompts e/ou modelos diversos.

```figure
debate-converge
```

## Construa na prática

`code/main.py` implementa o debate em stdlib:

- Classe `Debater` (LLM scriptado com deriva de opinião por debatedor).
- Executores `FullMeshDebate` e `SparseDebate`.
- Três perguntas: uma factual, uma baseada em regras, uma de raciocínio.
- Métricas: resposta convergente, rodadas até a convergência, total de operações de crítica.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: acurácia e custo por protocolo; a topologia esparsa iguala a malha completa em 2 de 3 perguntas com custo menor.

## Use na prática

- **Anthropic orchestrator-workers** para debates simples de 2–3 workers.
- **LangGraph** para debate multi-rodada com estado e checkpointing.
- **Customizado** para pesquisa ou garantias especializadas de corretude.

## Entregue

`outputs/skill-debate.md` cria a estrutura de um debate multi-agente com topologia, N, R e regra de convergência configuráveis.

## Exercícios

1. Implemente uma regra de "discordância forçada": na rodada 1, cada debatedor deve produzir uma proposta distinta. Meça o efeito na velocidade de convergência.
2. Adicione uma agregação ponderada por confiança: debatedores retornam `(answer, confidence)`; o agregador pondera pela confiança. Isso ajuda?
3. Troque um "agente" por um LLM scriptado diferente, com opiniões diferentes. A heterogeneidade melhora a acurácia?
4. Meça o custo de tokens para malha completa vs esparsa nas suas 3 perguntas. Plote custo vs acurácia.
5. Leia o artigo Society of Minds. Porte seu exemplo simplificado para N=5, R=3. O que quebra? O que melhora?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Debate | "Crítica multi-agente" | N proponentes, R rodadas de crítica cruzada, convergência |
| Malha completa (Full mesh) | "Todo mundo lê todo mundo" | Cada debatedor lê todos os pares a cada rodada |
| Topologia esparsa | "Visão limitada dos pares" | Debatedores leem apenas um subconjunto dos pares |
| Hub-and-spoke | "Topologia em estrela" | Um debatedor central, N-1 pontas leem apenas o hub |
| Convergência | "Acordo" | Debatedores convergem para uma resposta compartilhada |
| Society of Minds | "Artigo de debate de Du et al." | Método de debate multi-agente do ICML 2024 |

## Leitura complementar

- [Du et al., Improving Factuality and Reasoning in Language Models through Multiagent Debate (arXiv:2305.14325)](https://arxiv.org/abs/2305.14325) — debate multi-agente canônico
- [Sparse Communication Topology (arXiv:2406.11776)](https://arxiv.org/abs/2406.11776) — resultados de topologia esparsa
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — orchestrator-workers como variante de debate
- [Madaan et al., Self-Refine (arXiv:2303.17651)](https://arxiv.org/abs/2303.17651) — contraparte de autocrítica em modelo único
