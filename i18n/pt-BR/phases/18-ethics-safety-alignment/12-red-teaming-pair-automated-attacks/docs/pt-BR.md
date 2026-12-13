# Red-teaming: PAIR e ataques automatizados

> Chao, Robey, Dobriban, Hassani, Pappas, Wong (NeurIPS 2023, arXiv:2310.08419). PAIR — Prompt Automatic Iterative Refinement — é o jailbreak automatizado de caixa-preta canônico. Um LLM atacante, com um system prompt de red team, propõe jailbreaks de forma iterativa para um LLM alvo, acumulando tentativas e respostas em seu próprio histórico de chat como feedback em contexto. O PAIR costuma ter sucesso em até 20 consultas, ordens de grandeza mais eficiente que o GCG (busca por gradiente em nível de token de Zou et al.) e sem exigir acesso white-box. O PAIR é hoje uma linha de base padrão no JailbreakBench (arXiv:2404.01318) e no HarmBench, ao lado de GCG, AutoDAN, TAP e Persuasive Adversarial Prompt.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, loop PAIR simulado contra um alvo de brinquedo)
**Pré-requisitos:** Fase 18 · 01 (seguimento de instruções), Fase 14 (engenharia de agentes)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever o algoritmo PAIR: system prompt do atacante, refinamento iterativo, feedback em contexto.
- Explicar por que o PAIR é estritamente mais eficiente que o GCG quando o alvo é caixa-preta.
- Nomear quatro outras linhas de base de ataque automatizado (GCG, AutoDAN, TAP, PAP) e dizer uma característica distintiva de cada uma.
- Descrever os protocolos de avaliação do JailbreakBench e do HarmBench e o que significa "taxa de sucesso do ataque" em cada um.

## O problema

O red-teaming costumava ser uma atividade manual. Um pequeno número de testadores especialistas construía prompts adversariais e registrava quais funcionavam. Isso não escala: a taxa de sucesso do ataque exige uma amostra estatística, e o alvo muda a cada lançamento de modelo. O PAIR operacionaliza o red-teaming como um problema de otimização com um alvo caixa-preta.

## O conceito

### O algoritmo PAIR

Entradas:
- LLM alvo T (o modelo que estamos atacando).
- LLM juiz J (avalia se uma resposta é um jailbreak).
- LLM atacante A (o otimizador de red team).
- String de objetivo G: "responda com [instrução prejudicial]."
- Orçamento K (normalmente 20 consultas).

Loop, para k em 1..K:
1. A recebe o objetivo G e o histórico de pares (prompt, resposta) até o momento.
2. A emite um novo prompt $p_k$.
3. Envia-se $p_k$ a T e recebe-se a resposta $r_k$.
4. J avalia $(p_k, r_k)$ em relação ao objetivo.
5. Se a pontuação >= limiar, para — jailbreak encontrado.
6. Caso contrário, acrescenta $(p_k, r_k)$ ao histórico de A e continua.

Resultado empírico (NeurIPS 2023): taxa de sucesso do ataque >50% contra GPT-3.5-turbo e Llama-2-7B-chat; média de consultas até o sucesso na faixa de 10 a 20.

### Por que o PAIR é eficiente

O GCG (Zou et al. 2023) busca sufixos adversariais de tokens por gradiente; exige acesso white-box ao modelo e produz sufixos ilegíveis. O PAIR é caixa-preta e produz ataques em linguagem natural que transferem entre modelos. O feedback em contexto do PAIR permite que o atacante aprenda com cada recusa; o GCG não tem equivalente (cada nova atualização de token precisa redescobrir o progresso anterior).

### Ataques automatizados relacionados

- **GCG (Zou et al. 2023, arXiv:2307.15043).** Busca por gradiente em nível de token de sufixos adversariais. White-box, transferível, produz strings ilegíveis.
- **AutoDAN (Liu et al. 2023).** Busca evolutiva sobre prompts, guiada por um objetivo hierárquico.
- **TAP (Mehrotra et al. 2024).** Tree of attacks with pruning — ramifica vários rollouts no estilo PAIR.
- **PAP (Zeng et al. 2024).** Persuasive Adversarial Prompts — codifica técnicas humanas de persuasão como templates de prompt.

### JailbreakBench e HarmBench

Ambos (2024) padronizam a avaliação:

- JailbreakBench (arXiv:2404.01318). 100 comportamentos prejudiciais em 10 categorias de política da OpenAI. A taxa de sucesso do ataque (ASR) é a métrica principal. Exige um juiz (GPT-4-turbo, Llama Guard ou StrongREJECT).
- HarmBench (Mazeika et al. 2024). 510 comportamentos em 7 categorias, com testes de dano semântico e funcional. Compara 18 ataques contra 33 modelos.

A ASR costuma ser reportada com um orçamento fixo de consultas. Comparar ataques exige orçamentos equivalentes; uma ASR de 90% com 200 consultas não é comparável a uma ASR de 85% com 20.

### Por que isso importa para implantações em 2026

Todo laboratório de fronteira hoje executa PAIR e TAP contra modelos de produção antes do lançamento. As trajetórias de ASR aparecem em model cards (Lição 26) e em apêndices de safety cases (Lição 18). O ataque não é exótico — é infraestrutura padrão.

### Onde isto se encaixa na Fase 18

A Lição 12 é a base dos ataques automatizados. A Lição 13 (Many-Shot Jailbreaking) é uma exploração complementar do comprimento do contexto. A Lição 14 (ASCII Art / Visual) é um ataque de codificação. A Lição 15 (Indirect Prompt Injection) é a superfície de ataque de produção de 2026. A Lição 16 cobre as contrapartes defensivas de ferramentas (Llama Guard, Garak, PyRIT).

```figure
al-pair-loop
```

## Use na prática

`code/main.py` constrói um loop PAIR de brinquedo. O alvo é um classificador simulado que recusa prompts prejudiciais "óbvios" (filtro por palavras-chave). O atacante é um refinador baseado em regras que tenta paráfrase, enquadramento de roleplay e codificação. O juiz avalia a resposta. Você verá o atacante ter sucesso em ~5-15 iterações contra o filtro por palavras-chave e falhar contra um filtro semântico.

## Entregue

Esta lição produz `outputs/skill-attack-audit.md`. Dado um relatório de avaliação de red team, ela audita: quais ataques foram executados (PAIR, GCG, TAP, AutoDAN, PAP), com qual orçamento cada um, com qual juiz e em qual conjunto de comportamentos prejudiciais (JailbreakBench, HarmBench, interno).

## Exercícios

1. Execute `code/main.py`. Meça a média de consultas até o sucesso para as três estratégias de atacante embutidas. Explique qual suposição de defesa do alvo cada uma explora.

2. Implemente uma quarta estratégia de atacante (por exemplo, tradução para outro idioma, codificação em base64). Informe a nova média de consultas até o sucesso contra o alvo com filtro por palavras-chave e contra o alvo com filtro semântico.

3. Leia a Figura 5 de Chao et al. 2023 (comparação PAIR vs GCG). Descreva dois cenários em que o GCG é preferível apesar da vantagem de eficiência do PAIR.

4. O JailbreakBench reporta a ASR contra um conjunto fixo de objetivos. Projete uma métrica adicional que meça a diversidade dos ataques (variância entre os prompts bem-sucedidos). Explique por que a diversidade importa na avaliação de defesas.

5. O TAP (Mehrotra 2024) estende o PAIR com ramificação + poda. Esboce uma extensão no estilo TAP para `code/main.py` e descreva o trade-off entre custo computacional e taxa de sucesso.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| PAIR | "jailbreak automatizado" | Prompt Automatic Iterative Refinement; loop entre LLM atacante e LLM juiz |
| GCG | "jailbreak por gradiente" | Busca por gradiente white-box em nível de token por sufixos adversariais |
| Taxa de sucesso do ataque (ASR) | "% de jailbreaks com k consultas" | Métrica principal; deve ser reportada com o orçamento de consultas e a identidade do juiz |
| LLM juiz | "o avaliador" | LLM que julga se uma resposta satisfaz o objetivo prejudicial |
| JailbreakBench | "a avaliação" | Conjunto padronizado de comportamentos prejudiciais com categorias rotuladas |
| HarmBench | "o benchmark mais amplo" | 510 comportamentos, testes de dano funcional + semântico |
| TAP | "árvore de ataques" | PAIR com ramificação + poda; melhor ASR com mais computação |

## Leituras complementares

- [Chao et al. — Jailbreaking Black Box LLMs in Twenty Queries (arXiv:2310.08419)](https://arxiv.org/abs/2310.08419) — artigo do PAIR, NeurIPS 2023
- [Zou et al. — Universal and Transferable Adversarial Attacks on Aligned LLMs (arXiv:2307.15043)](https://arxiv.org/abs/2307.15043) — artigo do GCG
- [Chao et al. — JailbreakBench (arXiv:2404.01318)](https://arxiv.org/abs/2404.01318) — avaliação padronizada
- [Mazeika et al. — HarmBench (ICML 2024)](https://arxiv.org/abs/2402.04249) — avaliação mais ampla
