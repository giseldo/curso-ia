# O panorama de agentes autônomos de programação (2026)

> O SWE-bench Verified foi de 4% para 80,9% em menos de três anos. O mesmo Claude Sonnet 4.5 pontuou 43,2% no SWE-agent v1 e 59,8% no Cline autônomo — o *scaffolding* ao redor do modelo agora importa tanto quanto o próprio modelo. O OpenHands (anteriormente OpenDevin) é a plataforma mais ativa sob licença MIT e seu loop CodeAct executa ações em Python diretamente em um *sandbox*, em vez de chamadas de ferramenta em JSON. Os números de manchete escondem um problema metodológico: 161 das 500 tarefas do SWE-bench Verified exigem apenas uma alteração de 1–2 linhas, e o SWE-bench Pro (tarefas de 10+ linhas) fica em 23–59% para os mesmos modelos de fronteira.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, comparação CodeAct vs. chamadas de ferramenta em JSON)
**Pré-requisitos:** Fase 14 · 07 (Uso de ferramentas), Fase 15 · 01 (Agentes de longo horizonte)
**Tempo:** ~45 minutos

## O problema

"Qual agente de programação é o melhor?" é a pergunta errada. A pergunta certa é: em uma distribuição de tarefas que corresponde ao meu trabalho, com o *scaffolding* que vou executar em produção, qual confiabilidade ponta a ponta eu obtenho?

Entre 2022 e 2026, a área aprendeu que o *scaffolding* — a camada de recuperação, o planejador, o *sandbox*, o loop de edição e verificação, o formato de feedback — é estruturalmente determinante. O Claude Sonnet 4.5 no SWE-agent v1 pontuou 43,2% no SWE-bench Verified; o mesmo modelo dentro do *scaffold* autônomo do Cline pontuou 59,8%. 16,6 pontos absolutos de diferença, mesmos pesos. O modelo base é um componente; o loop é o produto.

O problema complementar é que a saturação dos benchmarks esconde regressões. O SWE-bench Verified está perto da saturação, e a cauda de tarefas fáceis (161 de 500 tarefas exigindo ≤2 linhas) puxa as pontuações de topo para cima. A qualidade no mundo real é melhor medida em distribuições como o SWE-bench Pro (alterações de 10+ linhas), onde os mesmos líderes ainda ficam entre 23–59%.

## O conceito

### SWE-bench, em um parágrafo

O SWE-bench (Jimenez et al.) pega issues reais do GitHub com patches de referência (*ground-truth*) e pede a um agente que produza um patch que faça a suíte de testes passar. O SWE-bench Verified (OpenAI, 2024) é um subconjunto de 500 tarefas curado por humanos, com as tarefas ambíguas e quebradas removidas. O SWE-bench Pro é o sucessor mais difícil — tarefas que exigem 10+ linhas de alteração, onde os agentes de fronteira atuais ficam em 23–59%.

### O que a curva 2022 → 2026 realmente mostra

- **2022**: modelos de pesquisa em ~4% no SWE-bench bruto.
- **2024**: GPT-4 + *scaffolding* no estilo Devin em ~14%; SWE-agent em ~12%.
- **2025**: Claude 3.5/3.7 Sonnet dentro do Aider e SWE-agent avançam para a faixa de 40–55%.
- **2026**: Claude Sonnet 4.5 e concorrentes de fronteira em 70–80%+ no SWE-bench Verified. O leaderboard da Epoch AI acompanha isso ao vivo.

A inclinação veio de três fontes compostas: melhores modelos base, melhor *scaffolding* (CodeAct, reflexão, loops de verificação) e melhores benchmarks (Verified removendo ruído).

### CodeAct vs. chamadas de ferramenta em JSON

O OpenHands (All-Hands-AI, arXiv:2407.16741, anteriormente OpenDevin) fez uma aposta arquitetural específica: em vez de o modelo emitir chamadas de ferramenta em JSON que um host decodifica e executa, o modelo emite código Python e um kernel no estilo Jupyter o executa em um *sandbox*. O agente pode iterar sobre arquivos, encadear ferramentas e capturar suas próprias exceções dentro de uma única ação.

O *tradeoff*:

- **Chamadas de ferramenta em JSON**: cada ação é um turno; fácil de auditar; composicionalidade limitada; seguro por padrão porque cada chamada passa por um validador explícito.
- **CodeAct**: uma ação pode ser um programa inteiro; composicional; exige um *sandbox* endurecido (o OpenHands usa isolamento via Docker); modos de falha incluem qualquer coisa que o runtime do *sandbox* permita.

Ambas as arquiteturas estão em produção. O CodeAct é dominante em plataformas abertas (OpenHands, smolagents). As chamadas de ferramenta em JSON permanecem dominantes em serviços gerenciados (Anthropic Managed Agents, OpenAI Assistants), onde o provedor controla o executor.

### *Scaffolds* no panorama de 2026

| Scaffold | Licença | Modelo de execução | Propriedade notável |
|---|---|---|---|
| OpenHands (OpenDevin) | MIT | CodeAct em Docker | Plataforma aberta mais ativa; fluxo de eventos reproduzível |
| SWE-agent | MIT | Agent-Computer Interface (ACI) | Primeiro *scaffold* ponta a ponta no SWE-bench |
| Aider | Apache-2 | edição via diff em repositório local | *Scaffold* mínimo, forte estabilidade contra regressões |
| Cline | Apache-2 | Agente VS Code com política de ferramentas | *Scaffold* aberto com maior pontuação no Sonnet 4.5 |
| Devin (Cognition) | Proprietário | VM gerenciada + planejador | Primeira categoria de produto "engenheiro de software de IA" |
| Claude Code | Proprietário | Modos de permissão + rotinas | A Lição 10 cobre o loop do agente em detalhes |

### Por que o *scaffolding* domina

Uma execução de programação é uma trajetória de longo horizonte (Lição 1). A confiabilidade se acumula ao longo dos passos. Três lugares onde o *scaffolding* ganha pontos:

1. **Recuperação**: encontrar os arquivos certos para ler é o gargalo silencioso. A ACI do SWE-agent, o índice de arquivos do OpenHands e o *repo-map* do Aider atacam todos esse ponto.
2. **Loop de verificação**: rodar testes, ler *stack traces* e tentar novamente representa um delta de 10+ pontos no SWE-bench.
3. **Contenção de falhas**: um *sandbox* que faz *rollback* em caso de erro evita danos compostos. O mesmo modelo com e sem um loop de verificação parece dois produtos diferentes.

### Saturação de benchmarks e a distribuição real

Os autores do OpenHands e a Epoch AI sinalizam ambos que o SWE-bench Verified tem uma cauda fácil: 161 de 500 tarefas precisam apenas de 1–2 linhas de alteração. Pontuações altas são impulsionadas em parte por essa cauda. O SWE-bench Pro restringe a alterações de 10+ linhas e retorna pontuações na faixa de 23–59% mesmo para sistemas de fronteira. Sua distribuição em produção é quase certamente mais próxima do Pro do que do Verified.

Implicação para escolher um agente: execute um subconjunto no estilo Pro do seu próprio *backlog* de bugs. A pontuação que importa é a pontuação em tarefas representativas do que você entrega.

```figure
a5-scaffold-delta
```

## Use na prática

`code/main.py` compara dois *scaffolds* de agente simples em uma mini distribuição fixa de tarefas:

1. Um *scaffold* de **chamada de ferramenta em JSON** que realiza uma ação por turno.
2. Um *scaffold* **CodeAct** que pode emitir um pequeno trecho em Python por ação.

Ambos usam um "modelo" *stub* (regras determinísticas) para que a comparação isole o *scaffold* da qualidade do modelo. A saída mostra que o *scaffold* CodeAct resolve mais tarefas em menos turnos ao custo de um raio de impacto (*blast radius*) maior por ação.

## Entregue

`outputs/skill-scaffold-audit.md` ajuda você a auditar um *scaffold* de agente de programação proposto antes da adoção: qualidade de recuperação, presença de verificador, isolamento de *sandbox* e adequação entre benchmark e distribuição.

## Exercícios

1. Execute `code/main.py`. Quantos turnos cada *scaffold* leva no mesmo conjunto de tarefas? Qual é o raio de impacto por ação de cada um?

2. Leia o artigo do OpenHands (arXiv:2407.16741). O artigo argumenta que o CodeAct supera chamadas de ferramenta em JSON em tarefas complexas. Identifique um modo de falha que o artigo reconhece e escreva uma frase sobre quando esse modo dominaria em produção.

3. Escolha uma tarefa do seu *backlog* de bugs que exigiria 10+ linhas de alteração em dois arquivos. Estime a probabilidade de sucesso ponta a ponta para um modelo de fronteira sob (a) chamadas de ferramenta em JSON e (b) CodeAct. Justifique a diferença.

4. O SWE-bench Verified tem 161 tarefas de arquivo único e 1–2 linhas. Construa uma pontuação que as exclua. Como o leaderboard se reorganiza?

5. Leia "Introducing SWE-bench Verified" (OpenAI). Explique a metodologia específica usada para remover tarefas ambíguas e cite uma categoria que a curadoria deixaria escapar.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| SWE-bench | "Benchmark de programação" | Issues reais do GitHub com patches de referência e suítes de testes |
| SWE-bench Verified | "Subconjunto limpo" | 500 tarefas curadas por humanos, cauda mais fácil presente |
| SWE-bench Pro | "Subconjunto mais difícil" | Alterações de 10+ linhas; fronteira fica em 23–59% |
| CodeAct | "Código como ação" | O agente emite Python; kernel estilo Jupyter executa em *sandbox* |
| Chamada de ferramenta em JSON | "Function calling" | Cada ação é um payload JSON estruturado validado antes da execução |
| Scaffold | "Framework de agente" | Recuperação + planejador + executor + loop de verificação ao redor do modelo base |
| ACI (Agent-Computer Interface) | "Formato do SWE-agent" | Conjunto de comandos projetado para ergonomia de LLM, não shells humanos |
| Loop de verificação | "Testar e tentar novamente" | Rodar testes, ler saída, revisar patch; maior ganho de confiabilidade fora do modelo |

## Leitura adicional

- [Jimenez et al. — SWE-bench](https://www.swebench.com/) — o benchmark original e a metodologia.
- [OpenAI — Introducing SWE-bench Verified](https://openai.com/index/introducing-swe-bench-verified/) — como o subconjunto curado foi construído.
- [Wang et al. — OpenHands: An Open Platform for AI Software Developers](https://arxiv.org/abs/2407.16741) — arquitetura CodeAct e design de fluxo de eventos.
- [Epoch AI — SWE-bench leaderboard](https://epoch.ai/benchmarks) — pontuações acompanhadas ao vivo.
- [Anthropic — Measuring agent autonomy](https://www.anthropic.com/research/measuring-agent-autonomy) — enquadramento de confiabilidade de agentes de programação de longo horizonte.
