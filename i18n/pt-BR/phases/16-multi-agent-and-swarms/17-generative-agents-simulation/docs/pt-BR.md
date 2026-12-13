# Agentes Generativos e Simulação Emergente

> Park et al. 2023 (UIST '23, arXiv:2304.03442) povoaram **Smallville**, um *sandbox* de 25 agentes, com uma arquitetura em três partes: **fluxo de memória (*memory stream*)** (registro em linguagem natural), **reflexão (*reflection*)** (sínteses de nível mais alto que o agente gera sobre seu próprio fluxo) e **plano (*plan*)** (comportamento em nível de dia e depois subplanos). O resultado marcante foi a emergência da festa de Dia dos Namorados: uma agente semeada com "quer dar uma festa de Dia dos Namorados", sem roteiro adicional, gerou convites espalhados pela população, coordenou encontros, e a festa aconteceu — a partir de 24 agentes que começaram sem conhecimento algum dela. Estudos de ablação mostram que todos os três componentes são necessários para a credibilidade. As falhas documentadas são erros de normas espaciais (entrar em lojas fechadas, compartilhar banheiros individuais). Esta é a arquitetura de referência para simulações de agentes e avaliação social multiagente em 2026.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo Primitivo), Fase 16 · 13 (Memória Compartilhada)
**Tempo:** ~75 minutos

## O problema

A maioria dos sistemas multiagente são equipes rigidamente roteirizadas: planejador planeja, programador programa, revisor revisa. Isso funciona para tarefas bem definidas. Não captura o comportamento emergente e não roteirizado que surge quando agentes têm memória, prioridades e um mundo aberto. Pesquisa, simulação de sociedade e cada vez mais IA de jogos precisam desse segundo tipo.

A arquitetura de Smallville é o benchmark para isso. Até Park 2023, as melhores simulações de agentes eram seguidoras rasas de roteiros; depois dele, o padrão é a norma para agentes generativos em mundos abertos. Se você constrói uma simulação de agentes em 2026, ou está usando os três componentes de Smallville ou justificando explicitamente por que não está.

## O conceito

### Os três componentes

**Fluxo de memória (*Memory stream*).** Um registro *append-only* de observações, ações, reflexões e planos. Cada entrada tem um *timestamp*, um tipo, uma descrição (linguagem natural) e metadados derivados: **recência**, **importância** (autoavaliada de 1 a 10 pelo agente) e **relevância** (similaridade de cosseno com a consulta atual).

```text
[2026-02-14 09:12:03] observation: Isabella Rodriguez asked me if I like jazz
[2026-02-14 09:14:22] reflection:   I enjoy long conversations about music
[2026-02-14 10:05:00] plan:         Attend Isabella's Valentine's Day party tonight
```

A recuperação de memória combina as três pontuações: `score = w_recency * e^(-decay * age) + w_importance * importance + w_relevance * cos_sim`. As *top-k* entradas entram no prompt atual.

**Reflexão (*Reflection*).** Periodicamente (a cada N memórias ou em eventos importantes), o agente gera sínteses de ordem superior a partir de memórias recentes. As entradas de reflexão voltam para o fluxo e são recuperáveis como qualquer outra memória. É assim que os agentes constroem "entendimentos" — o equivalente da arquitetura a crenças de longo prazo.

**Plano (*Plan*).** Decomposição de cima para baixo. Primeiro, um plano em nível de dia em linhas gerais ("ir trabalhar, jantar com Klaus"). Depois, planos em nível de hora. Depois, planos em nível de ação. Os planos são revisáveis: quando uma observação contradiz um plano, o agente replaneja o segmento afetado.

### Por que todos os três importam (ablação)

Park et al. executaram ablações removendo observação, reflexão e plano separadamente. Cada ablação prejudica a credibilidade:

- Sem **observação**, o agente perde o contexto e age com base em crenças desatualizadas.
- Sem **reflexão**, o agente não consegue formar crenças de ordem superior; as interações permanecem rasas.
- Sem **plano**, o comportamento se torna ruído reativo; os objetivos se dissipam.

As pontuações de credibilidade dadas por avaliadores humanos são mais altas com todos os três; remover qualquer um produz uma regressão mensurável.

### A emergência do Dia dos Namorados

Uma agente, Isabella Rodriguez, é semeada com o objetivo "quer dar uma festa de Dia dos Namorados no Hobbs Cafe em 14 de fev às 17h". Os outros 24 agentes não recebem tal semente. Ao longo de dias simulados:

1. O plano de Isabella inclui convidar pessoas.
2. Cada convite se torna uma observação no fluxo de memória de um vizinho.
3. A reflexão desse vizinho gera crenças: "Isabella está dando uma festa."
4. O plano do vizinho incorpora "ir à festa em 14 de fev."
5. Vizinhos contam a outros vizinhos. O convite se espalha sem coordenação central.
6. Às 17h de 14 de fev, vários agentes convergem no Hobbs Cafe.

Isso é emergência no sentido técnico: um comportamento em nível de sistema (uma festa) surgiu de interações locais (convites bilaterais + planejamento individual) sem um orquestrador central.

### Os modos de falha documentados

Park et al. documentam explicitamente:

- **Erros de normas espaciais.** Agentes entram em lojas fechadas. Agentes tentam usar o mesmo banheiro individual. Agentes comem em cômodos não destinados a refeições. O modelo não infere normas sociofísicas apenas a partir do ambiente.
- **Estouro de memória.** Execuções profundas de simulação fazem o custo de recuperação de memória crescer. Remédio prático: compactação periódica de memória (resumir e podar) e decaimento em entradas de baixa importância.
- **Alucinação de reflexão.** Reflexões podem inventar relacionamentos que não existem no fluxo de memória. Mitigação: incluir IDs das memórias de origem nos prompts de reflexão e verificar no momento da recuperação.

Estes são modos de falha relevantes para produção: qualquer simulação de agentes de 2026 os herda.

### Regras de implementação dos três componentes

1. **A memória é *append-only*.** Nunca mute uma entrada de memória. Correções são novas entradas.
2. **Pontuações de importância são baratas.** Chame o LLM para avaliar a importância de 1 a 10 no momento da escrita. Faça cache da pontuação.
3. **A recuperação é ranqueada, não filtrada.** *Top-k* pela pontuação combinada; não use filtros rígidos (que perdem contexto).
4. **A reflexão roda periodicamente.** Dispare quando a soma de importância das memórias não processadas exceder um limiar (ex.: 150).
5. **Planos são revisáveis.** Quando uma nova observação contradiz um plano, regenere apenas o segmento afetado, não o plano inteiro.

### Agentes generativos além de Smallville

A literatura de acompanhamento de 2024-2026 estende a arquitetura:

- **Simulação social multiagente para pesquisa de políticas / mercado.** Populações estilo Smallville simulam o comportamento de usuários em resposta a recursos. Mais rápido que testes A/B; a acurácia é contestada.
- **IA de NPCs para jogos.** RPGs com agentes Smallville produzem enredos emergentes em vez de missões roteirizadas.
- **Benchmarks de avaliação de agentes generativos.** Em vez de acurácia em tarefas, a métrica se torna credibilidade + coerência de comportamento em execuções longas.

A arquitetura é a referência. Extensões trocam componentes (banco vetorial para memória, reflexão aumentada por recuperação, plano neurosimbólico), mas mantêm a estrutura em três partes.

### Por que isso importa para a engenharia multiagente

Smallville é a prova de conceito de que a emergência multiagente é barata quando os componentes estão certos. A arquitetura agora foi replicada em modelos de código aberto (LLMs menores perdem credibilidade gradualmente, não bruscamente). Qualquer sistema de produção que precise de **comportamento social emergente** usa esse formato. Qualquer sistema que precise de **execução rígida de tarefas** usa os padrões de supervisor / papéis / primitivas do início desta fase.

```figure
a5-memory-reflection
```

## Construa na prática

`code/main.py` implementa os três componentes em Python stdlib com políticas de agentes roteirizadas (sem LLM real). A demonstração reproduz a emergência da festa de Dia dos Namorados em miniatura:

- `MemoryStream` — registro *append-only* com recuperação por recência/importância/relevância.
- `reflect(stream)` — reflexão roteirizada sobre memórias recentes de alta importância.
- `plan(agent_state)` — planos em nível de dia e hora com base nas crenças atuais.
- Cenário: 5 agentes. O Agente 1 começa com "dar festa às 17h". Ao longo de *ticks* simulados, o convite se espalha e os agentes convergem.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: rastro *tick* a *tick*. No *tick* final, pelo menos 3 dos 5 agentes mostram a festa em seu plano e convergem no local da festa. A única semente produziu a chegada coordenada sem nenhum orquestrador.

## Use na prática

`outputs/skill-simulation-designer.md` projeta uma simulação de agentes generativos: número de agentes, esquema de memória, cadência de reflexão, horizonte de planejamento e métrica de avaliação.

## Entregue

Regras para simulações em produção:

- **A memória é o banco de dados.** Escolha um armazenamento real (banco vetorial, Postgres) em escala. Stdlib em memória é para protótipos.
- **Registre o rastro de recuperação.** Para cada ação, registre as *top-k* memórias que a impulsionaram. Essa é sua capacidade de depuração.
- **Faça orçamento de tokens por agente.** Recuperar + refletir + planejar por *tick* de cada agente custa $O(k)$ chamadas de LLM. N agentes × T *ticks* × chamadas por *tick* podem engolir seu orçamento.
- **Compacte a memória periodicamente.** Resuma e pode entradas de baixa importância. A política de retenção é uma decisão de projeto, não um detalhe.
- **Detecte violações de normas espaciais / sociais** explicitamente. A arquitetura não as aprende.

## Exercícios

1. Execute `code/main.py`. Confirme que 3+ agentes convergem na festa. Aumente os agentes para 10 — a emergência ainda acontece?
2. Remova a etapa de reflexão. Como fica o comportamento? Relacione com o resultado de ablação em Park 2023.
3. Introduza um objetivo concorrente semeado ("Klaus quer dar uma palestra de pesquisa às 17h"). Os agentes se dividem ou um objetivo domina? O que determina isso?
4. Adicione restrições espaciais: o Hobbs Cafe comporta no máximo 4 agentes. A simulação lida com o excesso de forma graciosa ou cai no padrão de falha do "banheiro individual"?
5. Leia Park et al. (arXiv:2304.03442) Seção 6 (experimentos de comportamento emergente). Identifique um comportamento não reproduzível na sua miniatura. Qual componente da arquitetura você precisaria aprimorar?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Fluxo de memória | "O diário do agente" | Registro *append-only* de observações, ações, reflexões, planos. |
| Recência | "Quão nova é a memória" | Pontuação com decaimento exponencial por idade. |
| Importância | "Quanto o agente se importa" | Autoavaliada de 1 a 10 no momento da escrita. Em cache. |
| Relevância | "Quão relacionada à consulta atual" | Similaridade de cosseno (baseada em *embeddings*). |
| Reflexão | "Crença de ordem superior" | Síntese gerada a partir de memórias recentes, reingerida como uma nova memória. |
| Plano | "Decomposição dia/hora/ação" | Árvore de planos de cima para baixo. Revisável quando observações contradizem. |
| Smallville | "O sandbox de Park 2023" | Simulação de 25 agentes que produziu a emergência do Dia dos Namorados. |
| Credibilidade | "A métrica de qualidade" | Pontuação de avaliador humano indicando se o comportamento parece o de um agente plausível. |

## Leitura adicional

- [Park et al. — Generative Agents: Interactive Simulacra of Human Behavior](https://arxiv.org/abs/2304.03442) — a arquitetura de referência
- [Página do artigo na UIST '23](https://dl.acm.org/doi/10.1145/3586183.3606763) — veículo de publicação
- [Código liberado de Smallville](https://github.com/joonspk-research/generative_agents) — implementação de referência em Python
- [Hayes-Roth 1985 — A Blackboard Architecture for Control](https://www.sciencedirect.com/science/article/abs/pii/0004370285900639) — trabalho anterior para agentes com memória estruturada
