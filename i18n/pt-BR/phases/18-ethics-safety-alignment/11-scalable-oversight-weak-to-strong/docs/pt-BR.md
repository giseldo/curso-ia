# Supervisão escalável e generalização de fraco para forte

> Burns et al. (OpenAI Superalignment, "Weak-to-Strong Generalization", 2023) propuseram um proxy para o problema de superalinhamento: fazer o fine-tuning de um modelo forte usando rótulos produzidos por um modelo mais fraco. Se o modelo forte generalizar corretamente a partir de uma supervisão fraca e imperfeita, os métodos atuais de alinhamento em escala humana talvez possam ser estendidos a sistemas super-humanos. Supervisão escalável e W2SG são complementares. A supervisão escalável (debate, modelagem recursiva de recompensa, decomposição de tarefas) aumenta a capacidade efetiva do supervisor, para que ele acompanhe o modelo supervisionado. A W2SG garante que o modelo forte generalize corretamente a partir de qualquer supervisão imperfeita que o supervisor consiga fornecer. O artigo Debate Helps W2SG (arXiv:2501.13124, janeiro de 2025) combina as duas abordagens.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, simulador da lacuna W2SG), TypeScript
**Pré-requisitos:** Fase 18 · 01 (seguimento de instruções), Fase 18 · 10 (AI Control), Fase 09 (fundamentos de RL)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Definir supervisão escalável e generalização de fraco para forte (W2SG) e explicar por que são complementares.
- Descrever a configuração experimental de Burns et al. 2023: fazer o fine-tuning do GPT-4 usando rótulos do GPT-2.
- Explicar a métrica de lacuna de desempenho recuperada (PGR) e o que ela mede.
- Enunciar os três principais mecanismos de supervisão escalável (debate, modelagem recursiva de recompensa, decomposição de tarefas) e um ponto forte de cada um.

## O problema

Todas as técnicas de alinhamento vistas até agora na Fase 18 pressupõem que o supervisor consegue avaliar o comportamento do modelo. Quando o modelo é super-humano, o supervisor passa a ser o elo fraco. A pergunta do superalinhamento: um supervisor mais fraco consegue produzir, de forma confiável, um modelo mais forte e alinhado?

Burns et al. reduzem isso a uma configuração empírica operacionalizada: supervisionar o forte com o fraco e medir quanto da capacidade do modelo forte sobrevive à supervisão fraca. Isso não é uma solução para o superalinhamento. É um proxy que nos permite medir o progresso.

## O conceito

### W2SG: a configuração de Burns et al.

- Modelo fraco: classe GPT-2.
- Modelo forte: classe GPT-4.
- Alvo: o teto do GPT-4 forte na tarefa.

Procedimento:
1. Obter as previsões zero-shot do modelo fraco em uma tarefa.
2. Fazer o fine-tuning do modelo forte com os dados rotulados pelo modelo fraco.
3. Medir a acurácia do modelo forte após o fine-tuning.

Linhas de base: a acurácia do próprio modelo fraco e o teto supervisionado do modelo forte com rótulos de referência (gold).

Métrica da lacuna: Performance Gap Recovered (PGR) = (fine-tuned - weak) / (ceiling - weak). Um PGR de 1,0 significa que a supervisão fraca fecha totalmente a lacuna; um PGR de 0 significa que a supervisão fraca não ajudou.

### Resultados empíricos de Burns et al.

Em tarefas de NLP, quebra-cabeças de xadrez e modelagem de recompensa, o PGR foi consistentemente positivo: o modelo forte generalizou além dos erros do supervisor fraco. O PGR variou por tarefa, de ~20% a ~80%. O modelo forte "entende" a tarefa pretendida a partir de rótulos imperfeitos, preenchendo as lacunas com seus priors pré-treinados.

Limitações apontadas por Burns et al.:
- A lacuna de fraco para forte aqui é de capacidade, não de alinhamento. O modelo fraco é alinhado; um modelo verdadeiramente super-humano talvez fosse alinhado por um humano, mas com uma lacuna de capacidade muito maior.
- A generalização do modelo forte pode ter mais a ver com priors da tarefa do que com a recuperação da intenção real (ground truth).
- Extrair o conhecimento latente do modelo forte é o problema de fato; o PGR mede uma operacionalização específica.

### Supervisão escalável: três mecanismos

- **Debate (Irving et al. 2018).** Duas instâncias de U defendem lados opostos; o juiz fraco decide. A suposição: encontrar uma resposta verdadeira convincente é mais fácil do que encontrar uma resposta falsa convincente. Trabalhos recentes de 2024-2025 (Khan et al., Michael et al.) mostram que o debate às vezes ajuda e às vezes não, e que isso depende da estrutura da tarefa.
- **Modelagem recursiva de recompensa (Leike et al. 2018).** U ajuda o humano a treinar o modelo de recompensa para U+1. A capacidade efetiva do supervisor cresce junto com a do modelo.
- **Decomposição de tarefas (Christiano, Shlegeris, Amodei 2018).** Decompor uma tarefa difícil, recursivamente, em subtarefas que o humano consiga verificar. Pressupõe que a tarefa seja decomponível.

Cada mecanismo pressupõe algo sobre a estrutura da tarefa ou sobre o alinhamento dos componentes intermediários.

### Por que supervisão escalável e W2SG são complementares

A supervisão escalável aumenta a qualidade efetiva do sinal do supervisor.
A W2SG fecha a lacuna a partir de qualquer sinal imperfeito que o supervisor consiga fornecer.

Lang et al. — Debate Helps Weak-to-Strong Generalization (arXiv:2501.13124) combinam as duas: um protocolo de debate fornece rótulos fracos melhores, e o modelo forte é treinado com esses rótulos. Os autores relatam ganhos de PGR em tarefas de NLP.

### O drama organizacional

A equipe de Superalignment da OpenAI foi dissolvida em maio de 2024, após a saída de Jan Leike para a Anthropic. A agenda (supervisão escalável, W2SG, pesquisa de alinhamento automatizada) continuou na Anthropic e em laboratórios acadêmicos — MATS (Lição 28), Redwood (Lição 10), Apollo (Lição 8), METR (Lição 28). A estrutura organizacional mudou; as questões de pesquisa, não.

### Onde isto se encaixa na Fase 18

As lições 6-10 descrevem a ameaça e o paradigma defensivo sob a suposição de que U não é confiável. A Lição 11 é o paradigma ofensivo: tornar o supervisor forte o bastante para verificar o alinhamento de U. As lições 12-16 passam então para as ferramentas práticas de avaliação adversarial.

```figure
scalable-oversight
```

## Use na prática

`code/main.py` simula um fine-tuning W2SG em uma tarefa sintética. O rotulador fraco tem 70% de acurácia com erros estruturados; o modelo forte tem um teto de 95% com rótulos gold. Você faz o fine-tuning do modelo forte com os rótulos fracos, mede o PGR e compara com o forte treinado em gold e com o fraco sozinho.

## Entregue

Esta lição produz `outputs/skill-w2sg-pgr.md`. Dada a descrição de uma configuração de supervisão, ela identifica o supervisor fraco, o modelo forte e a qualidade da supervisão, e calcula (ou solicita) o PGR. Ela sinaliza se a afirmação é "o fraco pode supervisionar o forte" ou "o fraco + um mecanismo de supervisão pode supervisionar o forte".

## Exercícios

1. Execute `code/main.py`. Informe o PGR para weak_accuracy = 0.60, 0.70, 0.80. Explique o formato da curva de PGR.

2. Modifique o rotulador fraco para ter erro estruturado (por exemplo, errar sempre em uma classe específica de entrada). O PGR aumenta, diminui ou permanece igual? Explique.

3. Leia a Seção 4.3 de Burns et al. 2023 (tarefas de NLP). Reproduza a intuição da "confidence auxiliary loss": quando o modelo forte tem mais confiança do que os rótulos fracos, quem vence?

4. Projete um protocolo de supervisão escalável que combine debate e decomposição de tarefas para uma tarefa de engenharia de software. Nomeie um modo de falha de cada componente e explique como a combinação resolve, ou não, cada um deles.

5. Articule o que falsificaria a afirmação de que "a generalização de fraco para forte é um caminho viável para o superalinhamento". Seja específico quanto à assinatura empírica que você precisaria observar.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Supervisão escalável | "tornar o supervisor mais forte" | Mecanismos que aumentam a capacidade de um supervisor de avaliar um modelo mais capaz |
| W2SG | "o fraco supervisiona o forte" | Fazer o fine-tuning de um modelo forte com rótulos fracos e medir a capacidade recuperada |
| PGR | "performance gap recovered" | (fine-tuned - weak) / (ceiling - weak); 1,0 = totalmente fechada, 0 = sem ajuda |
| Debate | "duas instâncias de U discutem" | Mecanismo de supervisão escalável em que um juiz fraco escolhe entre dois defensores U |
| RRM | "modelagem recursiva de recompensa" | U ajuda a treinar o modelo de recompensa para U+1; a capacidade do supervisor acompanha U |
| Decomposição de tarefas | "subtarefas que o humano verifica" | Dividir uma tarefa difícil, recursivamente, em subtarefas que o humano consiga verificar |
| Superalinhamento | "alinhar IA super-humana" | A agenda de pesquisa voltada ao alinhamento de modelos que o humano não consegue avaliar diretamente |

## Leituras complementares

- [Burns et al. — Weak-to-Strong Generalization (OpenAI 2023)](https://openai.com/index/weak-to-strong-generalization/) — o artigo da W2SG
- [Irving, Christiano, Amodei — AI safety via debate (arXiv:1805.00899)](https://arxiv.org/abs/1805.00899) — o mecanismo de debate
- [Leike et al. — Scalable agent alignment via reward modeling (arXiv:1811.07871)](https://arxiv.org/abs/1811.07871) — modelagem recursiva de recompensa
- [Khan et al. — Debating with More Persuasive LLMs Leads to More Truthful Answers (arXiv:2402.06782)](https://arxiv.org/abs/2402.06782) — estudo empírico de 2024 sobre debate com debatedores mais fortes
- [Lang et al. — Debate Helps Weak-to-Strong Generalization (arXiv:2501.13124)](https://arxiv.org/abs/2501.13124) — combinação de debate + W2SG em 2025
