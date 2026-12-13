# Votação, Autoconsistência e Topologia de Debate

> A agregação mais barata: amostre N agentes independentes e faça voto por maioria. A autoconsistência (*self-consistency*) de Wang et al. 2022 fez isso com um único modelo amostrado N vezes. Sistemas multiagente estendem isso com agentes **heterogêneos** para escapar da monocultura — modelos diferentes, prompts diferentes, temperaturas diferentes, contextos diferentes. Além do voto por maioria, a topologia de debate importa: o MultiAgentBench (arXiv:2503.01935, ACL 2025) avaliou coordenação em estrela / cadeia / árvore / grafo e descobriu que **grafo é melhor para pesquisa**, com uma "taxa de coordenação" (*coordination tax*) acima de ~4 agentes. O AgentVerse (ICLR 2024) documenta dois padrões emergentes — comportamentos voluntários e comportamentos de conformidade — e a conformidade é tanto um recurso (encontrar consenso) quanto um risco (*groupthink*, Lição 24). Esta lição mapeia o espaço de topologias, constrói cada variante e mede a taxa de coordenação.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 07 (Sociedade da Mente e Debate), Fase 16 · 14 (Consenso e BFT)
**Tempo:** ~75 minutos

## O problema

O debate pode melhorar a acurácia (Du et al., arXiv:2305.14325). Também pode degradá-la. Se o debate ajuda depende de quatro escolhas estruturais:

1. Quem fala com quem (topologia).
2. Quantas rodadas (Du 2023: tanto rodadas quanto agentes importam de forma independente).
3. Se os agentes são heterogêneos (modelos base diferentes quebram a monocultura).
4. Se há uma voz adversarial presente (*steel-manning* vs. *straw-manning*).

Equipes que acoplam "rodar 5 agentes e votar" a uma tarefa frequentemente regridem em relação a um único agente. As falhas não são aleatórias. Elas acompanham a topologia e a heterogeneidade. Esta lição é o mapa das topologias.

## O conceito

### Autoconsistência, a linha de base de modelo único

Wang et al. 2022 ("Self-Consistency Improves Chain of Thought Reasoning") amostraram o mesmo modelo N vezes com temperatura > 0 e fizeram voto por maioria nas respostas dos caminhos de raciocínio. O resultado no GSM8K: ganhos substanciais com N=40 amostras sobre uma única decodificação gulosa (*greedy decode*). A autoconsistência é a precursora de agente único para a votação multiagente.

Limite: a autoconsistência usa um único modelo base. Os erros são correlacionados por construção. Se o modelo tem um viés sistemático, todas as N amostras o compartilham.

### Voto multiagente, a extensão heterogênea

Substitua N amostras por N agentes *diferentes*. Modelos base diferentes (Claude, GPT, Llama), prompts diferentes, acesso a ferramentas diferente. O benefício: erros não correlacionados. O custo: agentes diferentes custam valores diferentes; coordená-los adiciona sobrecarga.

O nome canônico de 2026 para debate heterogêneo é **A-HMAD** — *Adversarial Heterogeneous Multi-Agent Debate*. Não é adotado universalmente, mas artigos usam o termo para "modelos diferentes debatem, o que reduz erros correlacionados do colapso de monocultura".

### As quatro topologias

```text
star                chain               tree                graph

    ┌─A─┐           A─B─C─D         ┌──A──┐              A───B
    │   │                           │     │              │ × │
    B   C                           B     C              D───C
    │   │                          / \   / \
    D   E                         D   E F   G           (totalmente conectado)
```

Estrela (*Star*): um *hub*, todos os outros falam apenas com o *hub*. Equivalente a supervisor-trabalhador sem canal de retorno entre pares.
Cadeia (*Chain*): linear, cada agente vê a saída do anterior. Semelhante a um *pipeline*.
Árvore (*Tree*): hierárquica, usada por sistemas hierárquicos de agentes (Lição 06).
Grafo (*Graph*): qualquer-para-qualquer. Inclui clique totalmente conectado e DAGs arbitrários.

### A taxa de coordenação (MultiAgentBench)

O MultiAgentBench (MARBLE, ACL 2025, arXiv:2503.01935) avaliou estrela, cadeia, árvore e grafo em uma suíte de tarefas incluindo pesquisa, programação e planejamento. Principais resultados medidos:

- A topologia em **grafo** vence em tarefas de pesquisa. A informação flui de qualquer-para-qualquer; os agentes podem criticar uns aos outros.
- A **estrela** vence em tarefas factuais de resposta rápida. O *hub* filtra e consolida.
- A **cadeia** vence em *pipelines* passo a passo (refinamento em estágios).
- A **taxa de coordenação** aparece acima de ~4 agentes na topologia em grafo. O tempo de relógio e o custo de tokens crescem mais rápido que a qualidade.

O teto de 4 agentes é empírico, não fundamental. Ele reflete a capacidade de contexto dos LLMs de 2026: o contexto de cada agente se enche com as saídas dos pares, e o valor marginal de adicionar o agente N+1 cai quando todos já conseguem ver todos.

### Estratégias de Debate Multiagente ("Should we be going MAD?")

arXiv:2311.17371 é o levantamento de 2023 sobre estratégias de MAD (*Multi-Agent Debate*). Descoberta-chave replicada por outros: variantes de MAD que são *estruturalmente semelhantes* à autoconsistência (amostragem independente + agregação) frequentemente têm desempenho inferior à autoconsistência ao usar o mesmo orçamento. O MAD ajuda mais quando os agentes são genuinamente heterogêneos e o debate tem estrutura adversarial (um agente argumenta contra).

### Padrões emergentes do AgentVerse

O AgentVerse (ICLR 2024, https://proceedings.iclr.cc/paper_files/paper/2024/file/578e65cdee35d00c708d4c64bce32971-Paper-Conference.pdf) documenta dois comportamentos que emergem do debate multiagente mesmo sem projeto explícito:

- **Voluntariado (*Volunteer*).** Um agente oferece ajuda ("Posso assumir o próximo passo") sem ser solicitado. Útil: aloca trabalho para o agente mais capaz em uma subtarefa.
- **Conformidade (*Conformity*).** Um agente ajusta sua postura para corresponder à de um crítico, mesmo quando o crítico está errado. Este é o equivalente de debate da bajulação (Lição 14).

A conformidade é o motivo pelo qual debater até o acordo recompensa valentões. Rodadas limitadas com um juiz separado mitigam isso.

### Heterogeneidade: o botão real que move a acurácia

Um padrão de 2024-2026 na literatura prática: trocar um dos seus N agentes por um modelo base diferente dá um salto maior de acurácia do que aumentar N em 1. A intuição é a monocultura — cada nova fonte de erro independente vale mais do que uma amostra correlacionada adicional.

No limite, a heterogeneidade vence a numerosidade. Três modelos diferentes vencem cinco cópias de um modelo na maioria das tarefas que possuem verdade fundamental clara.

### Métodos de júri

O *framework* Sibyl (citado na literatura de Minsky-LLM) formaliza um "júri" — um pequeno conjunto de agentes especializados que refinam respostas votando em cada estágio. Diferente do voto por maioria simples, um júri tem papéis: um agente faz o interrogatório cruzado, um fornece contexto, um pontua a plausibilidade. Métodos de júri são um meio-termo entre voto simples (barato, propenso à monocultura) e MAD completo (caro, propenso à conformidade).

### Quando o voto com debate domina

- A pergunta tem verdade fundamental (fato, matemática, comportamento de código). A convergência de votos é significativa.
- Os agentes podem acessar fontes ou ferramentas diferentes (a heterogeneidade está disponível).
- As rodadas são limitadas (2-3 típico) e há um juiz ou verificador separado.
- O orçamento permite 3-5 agentes. Além de 5-7 na topologia em grafo, a taxa de coordenação domina.

### Quando o voto com debate prejudica

- A pergunta tem formato de opinião. Os agentes convergem para a resposta que parece mais confiante, não a mais correta.
- Todos os agentes compartilham um modelo base. A monocultura torna o consenso sem sentido.
- As rodadas são ilimitadas. A conformidade vence sempre.
- A tarefa é simples. Um único agente com autoconsistência em N=5 é mais barato e igualmente acurado.

```figure
sw-debate-topology
```

## Construa na prática

`code/main.py` implementa:

- `run_star(agents, hub, question)` — o *hub* consulta cada trabalhador e agrega.
- `run_chain(agents, question)` — refinamento sequencial.
- `run_tree(root, children, question)` — hierárquica com agregação de profundidade 2.
- `run_graph(agents, question, rounds)` — debate todos-com-todos, rodadas limitadas.
- Um seletor de heterogeneidade roteirizado: cada agente tem um `error_bias` indicando seu erro sistemático.
- Um *harness* de medição que executa cada topologia em N=3, 5, 7 e relata (acurácia, total de tokens, tempo simulado).

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: uma tabela de topologia × N → (acurácia, tokens, latência). O grafo vence em N=3-5 nas tarefas estilo pesquisa; a estrela vence nas tarefas factuais rápidas; o grafo em N=7 mostra a taxa de coordenação (a latência infla mais rápido que a acurácia).

## Use na prática

`outputs/skill-topology-picker.md` é uma *skill* que lê a descrição de uma tarefa e recomenda uma topologia (estrela / cadeia / árvore / grafo), um N (número de agentes), um perfil de heterogeneidade (modelos base a usar) e um limite de rodadas.

## Entregue

Para qualquer conjunto (*ensemble*):

- Comece com **autoconsistência em N=5** usando um modelo base forte. É a linha de base barata.
- Evolua para **votação heterogênea em N=3** se a acurácia importar. Meça o delta.
- Só evolua para **topologia de debate** se a tarefa tiver estrutura (pesquisa, multipasso) e rodadas limitadas forem viáveis.
- Sempre registre o cluster minoritário. Quando uma minoria está persistentemente certa, você tem um sinal de diversidade.
- Avalie tempo de relógio e tokens junto com a acurácia. "Melhor acurácia a 10x o custo" é uma decisão de negócios.

## Exercícios

1. Execute `code/main.py`. Plote a curva da taxa de coordenação para a topologia em grafo: acurácia vs N, tokens vs N. Em qual N a curva sofre inflexão?
2. Implemente o A-HMAD: três agentes com vieses deliberadamente diferentes. Como a linha de base com todos os vieses iguais se compara ao A-HMAD no ataque de monocultura da Lição 14?
3. Adicione um papel de "juiz" à topologia em grafo que não vota, apenas pontua o consenso final. Isso muda o comportamento emergente de conformidade?
4. Leia o artigo AgentVerse (ICLR 2024). Identifique qual comportamento emergente sua implementação exibe mais fortemente. Você consegue eliciar o comportamento oposto mudando o prompt?
5. Leia o MultiAgentBench (arXiv:2503.01935) Seção 4 (experimentos de topologia). Reproduza o resultado "grafo vence em pesquisa" em uma tarefa do artigo usando seu *harness*.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Autoconsistência | "Amostre N vezes, vote" | Wang 2022. Modelo único, N amostras com temperatura > 0, voto por maioria em caminhos de raciocínio. |
| Heterogeneidade | "Modelos diferentes" | Conjunto de modelos base ou famílias de prompts diferentes. Quebra a monocultura. |
| MAD | "Debate multiagente" | Termo genérico para agentes trocando críticas ao longo de rodadas. Ver Du 2023. |
| A-HMAD | "MAD Heterogêneo Adversarial" | Variante de MAD que enfatiza modelos diferentes + estrutura adversarial. |
| Topologia | "Quem fala com quem" | Estrela, cadeia, árvore, grafo. Determina o fluxo de informação. |
| Taxa de coordenação | "Retornos decrescentes" | Acima de ~4 agentes em grafo, o custo cresce mais rápido que a qualidade. |
| Comportamento voluntário | "Ajuda espontânea" | Padrão emergente do AgentVerse: um agente se oferece para assumir um passo. |
| Comportamento de conformidade | "Acordo sob pressão" | Padrão emergente do AgentVerse: um agente se alinha com um crítico. |
| Júri | "Pequeno painel especializado" | Conjunto estilo Sibyl com papéis (examinador, contexto, avaliador). |

## Leitura adicional

- [Wang et al. — Self-Consistency Improves Chain of Thought Reasoning](https://arxiv.org/abs/2203.11171) — linha de base de modelo único
- [Du et al. — Improving Factuality and Reasoning via Multiagent Debate](https://arxiv.org/abs/2305.14325) — tanto agentes quanto rodadas importam independentemente
- [MultiAgentBench / MARBLE](https://arxiv.org/abs/2503.01935) — benchmark de topologia mostrando grafo melhor para pesquisa, cadeia para *pipelines*
- [Should we be going MAD?](https://arxiv.org/abs/2311.17371) — levantamento de estratégias MAD; mostra que MAD frequentemente perde para autoconsistência com mesmo orçamento
- [AgentVerse (ICLR 2024)](https://proceedings.iclr.cc/paper_files/paper/2024/file/578e65cdee35d00c708d4c64bce32971-Paper-Conference.pdf) — padrões emergentes de voluntariado e conformidade
- [Repositório MARBLE](https://github.com/ulab-uiuc/MARBLE) — implementação de referência do benchmark
