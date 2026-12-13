# Planejamento com HTN e Busca Evolutiva

> O planejamento simbólico lida com os casos em que o plano é comprovadamente correto. A busca evolutiva de código lida com os casos em que a função de aptidão é verificável por máquina. ChatHTN (2025) e AlphaEvolve (2025) mostram o que cada um desbloqueia quando combinado com um LLM.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 02 (ReWOO e Plan-and-Execute)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar Redes de Tarefas Hierárquicas (HTN): tarefas, métodos, operadores, pré-condições, efeitos.
- Descrever o loop híbrido do ChatHTN — busca simbólica com decomposição de fallback por LLM.
- Explicar o loop evolutivo do AlphaEvolve e por que ele só funciona com um avaliador programático.
- Implementar um planejador HTN de brinquedo mais uma busca evolutiva de brinquedo em stdlib.

## O problema

ReWOO (Lição 02), Plan-and-Execute e ReAct cobrem a maior parte do planejamento de agentes. Dois casos eles não cobrem bem:

1. **Planos com corretude comprovável.** Agendamento, roteamento de voos, workflows de compliance — o plano precisa ser sólido por construção. Um plano fluente de LLM que às vezes alucina um passo é inaceitável.
2. **Otimizações com uma função de aptidão verificável por máquina.** Multiplicação de matrizes, heurísticas de escalonamento, passes de compilador — o objetivo não é "um plano correto", mas "o melhor plano".

Planejamento HTN e AlphaEvolve resolvem os dois problemas diferentes. Ambos usam LLMs como amplificadores, não substitutos.

## O conceito

### Redes de Tarefas Hierárquicas (HTN)

Uma HTN é composta por:

- **Tarefas** — compostas (a serem decompostas) e primitivas (diretamente executáveis).
- **Métodos** — formas de decompor uma tarefa composta em subtarefas, com pré-condições.
- **Operadores** — ações primitivas com pré-condições e efeitos.
- **Estado** — um conjunto de fatos.

Planejamento: dada uma tarefa objetivo e um estado inicial, encontrar uma decomposição em operadores primitivos cujas pré-condições sejam satisfeitas em sequência.

HTN é mais antigo que LLMs e ainda é a referência para planos comprovadamente corretos.

### ChatHTN (Gopalakrishnan et al., 2025)

O ChatHTN (arXiv:2505.11814) intercala HTN simbólico com consultas a LLMs:

1. Tentar decompor a tarefa composta atual com métodos existentes.
2. Se nenhum método se aplicar, perguntar ao LLM: "como você decomporia `task` no estado `s`?"
3. Traduzir a resposta do LLM em subtarefas candidatas.
4. Validar contra o schema de operadores; rejeitar decomposições inválidas.
5. Aplicar recursão.

A afirmação central do artigo: todo plano produzido é comprovadamente sólido porque sugestões do LLM só entram como decomposições candidatas, nunca como edições diretas do plano. A camada simbólica detém a corretude; o LLM expande a biblioteca de métodos.

Aprendizado online de métodos (OpenReview `gwYEDY9j2x`, continuação de 2025) adiciona um aprendiz que generaliza decomposições produzidas por LLM por regressão — reduzindo a frequência de consultas ao LLM em até 75%.

### AlphaEvolve (Novikov et al., 2025)

O AlphaEvolve (arXiv:2506.13131, DeepMind, junho de 2025) é outro bicho: busca evolutiva de código orquestrada por um ensemble de Gemini 2.0 Flash/Pro.

Loop:

1. Começar com um programa semente + um avaliador programático (retorna uma pontuação de aptidão).
2. Ensemble de LLMs propõe mutações.
3. Rodar mutações pelo avaliador.
4. Manter os melhores; mutar novamente.

Vitórias publicadas:

- Primeira melhoria sobre Strassen para multiplicação de matrizes complexas 4x4 em 56 anos (48 multiplicações escalares).
- 0,7% de computação do Google recuperada via uma heurística de escalonamento do Borg.
- Aceleração de 32% no FlashAttention em uma carga de trabalho de fronteira.

A restrição rígida: a função de aptidão precisa ser verificável por máquina. Busca evolutiva sobre respostas em prosa não converge.

### Quando usar qual

| Classe de problema | Use | Por quê |
|--------------------|-----|---------|
| Agendamento com restrições rígidas | HTN + ChatHTN | Solidez comprovável |
| Otimização de compilador | AlphaEvolve | Aptidão verificável por máquina |
| Execução de tarefas multi-passo | ReAct / ReWOO | LLM no loop, sem garantias formais |
| Melhoria de código com testes | AlphaEvolve | Testes são o avaliador |
| Automação vinculada a políticas | HTN | Pré-condições codificam políticas |

### Onde esse padrão dá errado

- **HTN sem operadores.** Sem schemas de pré-condição/efeito a alegação de solidez colapsa. O "LLM sugere decomposição" do ChatHTN exige o schema para rejeitar movimentos inválidos.
- **AlphaEvolve sem um avaliador real.** "Pergunte ao LLM se o código está melhor" não é uma função de aptidão. O avaliador precisa ser determinístico e rápido.
- **Superengenharia.** A maioria das tarefas de agente não precisa de nenhum dos dois. Recorra primeiro a ReAct ou ReWOO.

```figure
htn-tree-expand
```

## Construa na prática

`code/main.py` implementa dois exemplos de brinquedo:

- Um planejador HTN em stdlib com operadores, métodos, pré-condições, efeitos e um `LLMFallback` que entra em ação quando nenhum método casa com uma tarefa composta. O "LLM" é um decompositor roteirizado para que o planejador rode offline.
- Uma busca evolutiva em stdlib sobre programas aritméticos: desenvolver expressões cuja saída minimize `|f(x) - target|` em um conjunto de teste. O avaliador é determinístico.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra o planejador HTN decompondo uma tarefa composta (com um fallback de LLM no meio do plano) e o loop evolutivo convergindo para uma expressão alvo.

## Use na prática

- **Planejadores HTN** — `pyhop`, `SHOP3`, ou construa o seu para imposição de políticas específicas de domínio.
- **ChatHTN** — código de pesquisa; o padrão (simbólico + fallback de LLM) porta de forma limpa para qualquer planejador HTN.
- **AlphaEvolve** — artigo da DeepMind; o padrão (ensemble + avaliador) é reprodutível. OpenEvolve e forks open-source semelhantes estão surgindo.
- **Frameworks de agentes** — nenhum entrega HTN ou AlphaEvolve de primeira classe ainda. Construa como um subagente ou um worker em segundo plano.

## Entregue

`outputs/skill-hybrid-planner.md` gera um esqueleto de planejador híbrido (HTN ou evolutivo) com o papel do LLM explicitamente escopado.

## Exercícios

1. Estenda o planejador HTN com backtracking: quando a pós-condição de um operador falhar em runtime, reverta e tente o próximo método.
2. Adicione um cache de métodos de LLM ao ChatHTN: quando o LLM decompor a tarefa `T` no padrão de estado `P`, armazene o resultado. Re-cheque a biblioteca de métodos primeiro na próxima chamada.
3. Troque o avaliador da busca evolutiva por uma suíte de testes real. Evolua uma função de ordenação que passe em 20 casos de teste; relate gerações até a convergência.
4. Leia as notas de design de avaliador do AlphaEvolve. Projete um avaliador para um domínio de seu interesse (otimização de consulta SQL, minimização de suíte de testes, YAML de deploy).
5. Combine: use HTN para decompor uma tarefa composta em subtarefas e depois use busca evolutiva no operador primitivo de cada subtarefa. Onde isso brilha e onde vira superengenharia?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| HTN | "Planejador hierárquico" | Decomposição de tarefas com operadores, pré-condições, efeitos |
| Método | "Regra de decomposição" | Forma de quebrar uma tarefa composta em subtarefas |
| Operador | "Ação primitiva" | Passo concreto com pré-condição e efeito |
| ChatHTN | "LLM + HTN" | Planejador simbólico pergunta ao LLM quando nenhum método casa |
| AlphaEvolve | "Busca evolutiva de código" | Ensemble de LLMs muta código; avaliador determinístico seleciona |
| Função de aptidão | "Avaliador" | Pontuação determinística e verificável por máquina sobre saídas |
| Aprendizado online de métodos | "Decomposição de LLM em cache" | Armazenar + generalizar planos de LLM para cortar custo de consultas |

## Leitura adicional

- [Gopalakrishnan et al., ChatHTN (arXiv:2505.11814)](https://arxiv.org/abs/2505.11814) — planejador híbrido simbólico + LLM
- [Novikov et al., AlphaEvolve (arXiv:2506.13131)](https://arxiv.org/abs/2506.13131) — busca evolutiva de código com mutações de LLM
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — quando recorrer a um planejador vs um loop simples
