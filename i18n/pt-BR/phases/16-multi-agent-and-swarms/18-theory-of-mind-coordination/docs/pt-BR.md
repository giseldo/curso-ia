# Teoria da Mente e Coordenação Emergente

> Li et al. (arXiv:2310.10701) mostraram que agentes LLM em um jogo cooperativo de texto exibem **Teoria da Mente (ToM) emergente de ordem superior** — raciocinando sobre o que outro agente acredita sobre as crenças de um terceiro agente —, mas falham em planejamento de longo horizonte devido ao gerenciamento de contexto e alucinação. Riedl (arXiv:2510.05174) mediu sinergia de ordem superior em uma população e descobriu que **apenas** a condição com prompt de ToM produz diferenciação ligada à identidade e complementaridade orientada a objetivos; LLMs de menor capacidade mostram apenas emergência espúria. Ou seja, a emergência da coordenação é condicional ao prompt e dependente do modelo, não gratuita. Esta lição implementa um agente mínimo com consciência de ToM, executa uma tarefa cooperativa com e sem prompting de ToM e mede o delta de coordenação contra o protocolo de Riedl 2025.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 07 (Sociedade da Mente e Debate), Fase 16 · 17 (Agentes Generativos)
**Tempo:** ~75 minutos

## O problema

A coordenação multiagente muitas vezes parece mágica: agentes dividem trabalho, antecipam uns aos outros, evitam redundância. Normalmente essa "emergência" é um artefato de engenharia de prompt — alguém disse aos agentes para "coordenarem". Remova o prompt, e a coordenação desaparece.

A descoberta de Riedl em 2025 é mais rígida: sob condições controladas, a coordenação só emerge quando agentes recebem prompts para raciocinar sobre **as mentes de outros agentes** (ToM). Sem o prompt de ToM, mesmo modelos fortes mostram padrões de coordenação que não sobrevivem a controles estatísticos. Isso importa para produção: equipes entregam recursos de "coordenação multiagente" que são dependentes de prompt e frágeis.

Esta lição trata a ToM como uma capacidade específica (raciocinar sobre crenças sobre crenças), constrói um agente mínimo com consciência de ToM e mede como é a coordenação real em comparação com a maquiagem de prompt.

## O conceito

### O que ToM significa

Psicologia do desenvolvimento: uma criança de 3 anos acha que o mundo interior de qualquer pessoa é igual ao dela. Uma criança de 5 anos entende que outras pessoas têm crenças diferentes. Uma criança de 7 anos raciocina sobre crenças sobre crenças ("ela acha que eu acho que a bola está embaixo do copo"). Essas são ToM de ordem zero, primeira e segunda ordem.

Para agentes LLM, as ordens de ToM mapeiam para:

- **Ordem zero:** nenhum modelo dos outros. O agente age apenas com base em suas próprias observações.
- **Primeira ordem:** o agente tem um modelo das crenças de cada outro agente. "Alice acredita em X."
- **Segunda ordem:** o agente modela crenças recursivas. "Alice acredita que Bob acredita em X."

Li et al. 2023 descobriram que ToM de primeira e segunda ordem emergem em agentes LLM em jogos cooperativos, mas degradam com horizonte longo e comunicação não confiável.

### O teste de Sally-Anne, em resumo

Um teste de crença falsa de 1985: Sally coloca uma bola de gude na cesta A e sai. Anne a move para a cesta B. Onde Sally vai procurar quando voltar? Uma criança com ToM de primeira ordem diz cesta A (a crença de Sally difere da realidade). Uma criança sem diz cesta B.

LLMs da era GPT-4 passam em testes estilo Sally-Anne quando formulados de forma simples. Eles falham quando a narrativa é longa, a cena muda várias vezes ou a pergunta é formulada indiretamente. Esse é o estado prático de 2026 da ToM em LLMs de produção.

### A medição de coordenação de Riedl

Riedl (arXiv:2510.05174) construiu um teste em escala populacional: N agentes, um objetivo cooperativo, condições variáveis de prompt. Medir:

1. **Diferenciação ligada à identidade.** Os agentes desenvolvem distinções estáveis de papéis ao longo do tempo?
2. **Complementaridade orientada a objetivos.** As ações dos agentes se complementam (subtarefas diferentes) em vez de se duplicarem?
3. **Sinergia de ordem superior.** Uma medida estatística de se o grupo alcança o que nenhum subconjunto conseguiria.

Resultado: apenas sob a condição de prompt de ToM todas as três métricas produzem sinal acima da linha de base. Sem prompting de ToM, as métricas oscilam perto do acaso para modelos de capacidade moderada. Modelos grandes mostram alguma coordenação sem prompting explícito de ToM, mas o efeito é menor do que com prompting explícito.

### A ilusão da coordenação

Sem controles estatísticos, a "coordenação emergente" em demonstrações frequentemente reflete:

- Engenharia de prompt que embute coordenação (prompts de sistema que dizem "trabalhem juntos").
- Viés do observador (vemos padrões que esperamos ver).
- Seleção *post-hoc* de execuções bem-sucedidas.

Sistemas de produção que vendem "coordenação emergente" sem sinal mensurável devem ser tratados como marketing. Meça antes de afirmar.

### Um agente mínimo com consciência de ToM

Estrutura:

```text
agent state:
  own_beliefs:    {fatos em que o agente acredita}
  other_models:   {other_agent_id -> {crenças_que_o_agente_atribui_a_eles}}
  actions_last_N: [histórico das ações dos outros]

observation update:
  - atualiza own_beliefs a partir da observação direta
  - atualiza other_models[agent_id] a partir de sua ação + crenças anteriores

action selection:
  - enumera ações candidatas
  - para cada uma, prevê o que cada outro agente fará a seguir dadas suas crenças modeladas
  - escolhe a ação que maximiza o resultado conjunto sob essas previsões
```

O atributo `other_models` é o estado de ToM. A ToM de primeira ordem mantém apenas um nível. A segunda ordem adiciona `other_models[i][other_models_of_j]` — o que eu acho que o agente i acha que o agente j acredita.

### Por que horizontes longos prejudicam

Li et al. documentam: limites de contexto fazem os agentes esquecerem qual crença pertence a quem. Alucinações adicionam crenças falsas aos modelos de outros agentes. Ambos produzem erros do tipo "eu achei que ele achava X" que se acumulam ao longo do tempo.

Mitigações documentadas no artigo e em acompanhamentos de 2024-2026:

- **Estado explícito de ToM no prompt.** Formato estruturado: `{agent_id: belief_list}`. Força a recuperação a preservar a associação identidade-crença.
- **Cadeias de raciocínio mais curtas.** Menos atualizações de ToM por turno reduzem o acúmulo de alucinação.
- **Armazenamento externo de ToM.** Mantenha o modelo fora do contexto do LLM; injete apenas as partes relevantes por turno.

### Onde a ToM falha em produção

- **Cenários adversariais.** Agentes com boa ToM são mais fáceis de manipular (você pode modelar o que eles modelam de você e depois explorar isso).
- **Equipes heterogêneas.** Quando os modelos são diferentes, o modelo de ToM que funciona para um oponente não generaliza.
- **Tarefas dependentes de verdade fundamental.** ToM trata de crenças; se a corretude depende de fatos, ToM pode ser uma distração.

### A coordenação que você realmente pode medir

Três sinais práticos de que a coordenação de uma equipe é real e não maquiagem de prompt:

1. **Complementaridade ao longo do tempo.** Em uma tarefa multiturno, as ações dos agentes cobrem subtarefas disjuntas?
2. **Antecipação.** A ação do agente A no turno T+1 depende de uma previsão sobre a ação de B no turno T+2 que se mostrou correta?
3. **Correção.** Quando A interpreta mal a crença de B no turno T, A corrige até o turno T+2?

Esses sinais são mensuráveis em um sistema multiagente com *logging*. Eles são a versão substantiva da narrativa de "coordenação".

```figure
sw-theory-of-mind
```

## Construa na prática

`code/main.py` implementa:

- `ToMAgent` — rastreia crenças próprias e modelos de crenças por outro agente.
- Uma tarefa cooperativa: três agentes devem coletar três fichas de três caixas; cada caixa pode conter uma ficha. Os agentes não podem se comunicar; eles inferem a intenção pelas ações uns dos outros.
- Duas configurações: `zeroth_order` (sem ToM) e `first_order` (ToM com modelo de crença de um nível).
- Medição ao longo de 200 tentativas aleatórias: taxa de conclusão, taxa de duplicação (dois agentes mirando a mesma caixa), média de turnos até a conclusão.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: agentes de ordem zero duplicam esforço a uma taxa de ~35% e concluem ~60% das tentativas em 10 turnos. Agentes de ToM de primeira ordem duplicam a ~5% e concluem ~95%. O delta é o efeito mensurável de coordenação.

## Use na prática

`outputs/skill-tom-auditor.md` é uma *skill* que audita a alegação de "coordenação emergente" de um sistema multiagente. Verifica maquiagem de prompt, significância estatística contra um controle e complementaridade medida.

## Entregue

Lista de verificação para alegações de coordenação:

- **Condição de controle.** Uma versão do seu sistema sem o prompt de coordenação. Meça ambos.
- **Teste estatístico.** A diferença entre sistema e controle é significativa em `p < 0.05` na sua métrica?
- **Medida de complementaridade.** Disjunção de ações ao longo do tempo, não apenas sucesso final.
- **Registro de casos de falha.** Quando os agentes descoordenam, como está o estado de ToM?
- **Divulgação de capacidade do modelo.** Se o efeito desaparece em modelos menores, diga isso.

## Exercícios

1. Execute `code/main.py`. Confirme que a ToM de primeira ordem reduz a taxa de duplicação em ~7x. A diferença persiste ao escalar para 5 agentes e 5 caixas?
2. Implemente ToM de segunda ordem (agente A modela o que B pensa sobre C). Ela melhora em relação à primeira ordem? Em quais tarefas?
3. Injete uma **alucinação** no estado de ToM: inverta aleatoriamente uma crença por turno. Quanto isso degrada o desempenho de primeira ordem?
4. Leia Li et al. (arXiv:2310.10701). Reproduza a descoberta de "degradação em longo horizonte": conforme os turnos crescem de 10 para 30, como muda o desempenho da sua ToM de primeira ordem?
5. Leia Riedl 2025 (arXiv:2510.05174). Implemente a estatística de sinergia de ordem superior nos seus logs de simulação. O efeito está presente sem a condição de prompt de ToM?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Teoria da Mente | "Entender a mente dos outros" | A capacidade de modelar as crenças de outro agente. Classificada por ordem (0, 1, 2+). |
| Teste de Sally-Anne | "O teste da crença falsa" | Psicologia do desenvolvimento de 1985; LLMs passam nas versões simples, falham nas complexas. |
| ToM de primeira ordem | "A acredita em X" | Modelar as crenças de outro agente sobre fatos. |
| ToM de segunda ordem | "A acredita que B acredita em X" | Modelagem recursiva um nível mais fundo. |
| Diferenciação ligada à identidade | "Papéis estáveis ao longo do tempo" | Métrica de Riedl: os papéis persistem, não são aleatórios. |
| Complementaridade orientada a objetivos | "Ações disjuntas" | Agentes miram subtarefas diferentes, não a mesma. |
| Sinergia de ordem superior | "Grupo supera qualquer subconjunto" | Medida estatística de Riedl para coordenação real. |
| Ilusão de coordenação | "Parece coordenado" | Aparência de coordenação maquiada por prompt sem sinal mensurável. |

## Leitura adicional

- [Li et al. — Theory of Mind for Multi-Agent Collaboration via Large Language Models](https://arxiv.org/abs/2310.10701) — ToM emergente em jogos cooperativos; modos de falha em longo horizonte
- [Riedl — Emergent Coordination in Multi-Agent Language Models](https://arxiv.org/abs/2510.05174) — medição em escala populacional; prompting de ToM é a condição estrutural essencial
- [Premack & Woodruff — Does the chimpanzee have a theory of mind?](https://doi.org/10.1017/S0140525X00076512) — a origem do conceito de ToM em 1978
- [Baron-Cohen, Leslie, Frith — Does the autistic child have a theory of mind?](https://doi.org/10.1016/0010-0277(85)90022-8) — o artigo de Sally-Anne (1985)
