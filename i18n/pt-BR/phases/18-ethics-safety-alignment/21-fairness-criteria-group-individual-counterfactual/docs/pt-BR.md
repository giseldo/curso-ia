# Critérios de Justiça — Grupo, Individual, Contrafactual

> Três famílias estruturam a literatura de justiça (fairness). Justiça de grupo: paridade demográfica, chances equalizadas (equalized odds), igualdade de acurácia de uso condicional — taxas iguais entre grupos protegidos em média. Justiça individual (Dwork et al. 2012): indivíduos semelhantes recebem decisões semelhantes; condição de Lipschitz sobre o mapa de decisão. Justiça contrafactual (Kusner et al. 2017): uma decisão é justa para um indivíduo se permanecer inalterada quando atributos sensíveis são alterados contrafactualmente. Resultado teórico de 2024 (NeurIPS 2024): existe um trade-off inerente entre justiça contrafactual (CF) e acurácia; um método agnóstico ao modelo converte um preditor ótimo porém injusto em um CF com perda de acurácia limitada. Contrafactuais retroativos (Backtracking counterfactuals, arXiv:2401.13935, janeiro de 2024): novo paradigma que evita exigir intervenções sobre atributos legalmente protegidos. Reconciliação filosófica (ICLR Blogposts 2024): com grafos causais, satisfazer certas medidas de justiça de grupo implica justiça contrafactual.

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, comparação de três critérios)
**Pré-requisitos:** Fase 18 · 20 (viés), Fase 02 (ML clássico)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enunciar os três critérios de justiça de grupo (paridade demográfica, equalized odds, igualdade de acurácia de uso condicional) e um resultado de impossibilidade.
- Descrever justiça individual por meio da formulação de Lipschitz de Dwork et al. 2012.
- Descrever justiça contrafactual e sua dependência de grafos causais.
- Explicar contrafactuais retroativos e por que eles contornam o problema da intervenção sobre atributo protegido.

## O problema

A Lição 20 tratava de medir viés. A Lição 21 trata de definir o padrão de justiça ao qual a medição deve servir. As três famílias fornecem padrões estruturalmente diferentes — um modelo pode ser justo para grupos e injusto individualmente, contrafactualmente justo e injusto para grupos. Escolher um padrão é uma decisão de política; nenhum padrão é universalmente ótimo.

## O conceito

### Justiça de grupo

- **Paridade demográfica (Demographic parity).** P(Y=1 | A=a) = P(Y=1 | A=a') para todos os grupos. Taxas de aceitação iguais.
- **Chances equalizadas (Equalized odds).** P(Y=1 | Y*=y, A=a) = P(Y=1 | Y*=y, A=a'). TPR e FPR iguais entre grupos.
- **Igualdade de acurácia de uso condicional (Conditional use accuracy equality).** P(Y*=y | Y=y, A=a) = P(Y*=y | Y=y, A=a'). Valor preditivo igual entre grupos.

Impossibilidade (Chouldechova, Kleinberg-Mullainathan-Raghavan 2017): esses três critérios não podem ser satisfeitos simultaneamente sob taxas-base desiguais.

### Justiça individual

Dwork et al. 2012. Um mapa de decisão f é individualmente justo em relação a uma métrica de similaridade específica da tarefa d se |f(x) - f(x')| <= L * d(x, x') para alguma constante de Lipschitz L. Indivíduos semelhantes recebem decisões semelhantes.

Exige definir d. Questão de política, não estatística.

### Justiça contrafactual

Kusner et al. 2017. Uma decisão é contrafactualmente justa para o indivíduo i se, sob um modelo causal da população, a decisão permanecer inalterada quando os atributos sensíveis de i são alterados contrafactualmente.

Exige um DAG causal. O DAG é uma escolha de modelagem. A justiça contrafactual é tão justificada quanto o DAG.

### O trade-off CF vs acurácia

Resultado teórico do NeurIPS 2024: existe um trade-off inerente entre justiça contrafactual e acurácia preditiva. Um método agnóstico ao modelo pode converter um preditor ótimo porém injusto em um preditor CF, a um custo de acurácia limitado. O custo de acurácia depende da magnitude do coeficiente do atributo sensível no preditor injusto ótimo.

### Contrafactuais retroativos (Backtracking counterfactuals)

arXiv:2401.13935 (janeiro de 2024). Contrafactuais tradicionais exigem intervenções no atributo sensível — "a decisão mudaria se essa pessoa fosse de outro gênero?". Legalmente, isso é problemático: atributos protegidos não podem sofrer intervenção na legislação de classificação.

Contrafactuais retroativos invertem a direção: em vez de intervir no atributo, perguntam qual combinação das características reais do indivíduo teria produzido o resultado contrafactual. Isso contorna a objeção legal.

### Reconciliação filosófica

ICLR Blogposts 2024. Com um grafo causal em mãos, satisfazer certas medidas de justiça de grupo implica justiça contrafactual. As três famílias não são ortogonais; são facetas diferentes da mesma estrutura causal subjacente.

Isso não resolve os teoremas de impossibilidade (taxas-base desiguais ainda impedem justiça de grupo simultânea). Mas mostra que a aparente oposição entre "grupo" e "individual / contrafactual" é parcialmente um artefato de não tornar explícito o modelo causal.

### Onde isso se encaixa na Fase 18

A Lição 20 é medição de viés. A Lição 21 é definição de justiça. A Lição 22 é privacidade (privacidade diferencial). A Lição 23 é marca d'água. Essas são as lições adjacentes à alocação que complementam as Lições 7-11 adjacentes à decepção.

```figure
an-fairness-trilemma
```

## Use na prática

`code/main.py` constrói um conjunto de dados simplificado de classificação binária com um atributo sensível e taxas-base desiguais. Calcule paridade demográfica, equalized odds e igualdade de acurácia de uso condicional em um classificador simples. Observe as três métricas discordando. Aplique uma reponderação para paridade demográfica e observe seu custo nas outras duas.

## Entregue

Esta lição produz `outputs/skill-fairness-criterion.md`. Dada uma afirmação ou política de justiça, identifica qual critério está sendo reivindicado, se o modelo consegue satisfazer os critérios restantes sob as taxas-base desiguais alegadas e de qual DAG causal a afirmação depende.

## Exercícios

1. Execute `code/main.py`. Relate as três métricas de grupo nos dados padrão. Aplique a reponderação direcionada à paridade demográfica e relate novamente.

2. Implemente a métrica de justiça individual de Dwork et al. 2012 usando L2 em atributos não sensíveis. Relate quantos pares violam Lipschitz com constante L=1.

3. Leia Kusner et al. 2017. Construa um DAG causal simples de dois atributos para pontuação de currículos e identifique a condição de justiça contrafactual que ele implica.

4. O artigo de contrafactuais retroativos de 2024 evita intervenção em atributos protegidos. Descreva um cenário em que isso importa para conformidade legal.

5. A reconciliação do ICLR 2024 argumenta que justiça de grupo e contrafactual são facetas da mesma estrutura. Escolha dois dos três critérios em `code/main.py` e enuncie a premissa causal que os tornaria equivalentes.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Paridade demográfica | "taxas iguais" | P(Y=1 \| A=a) igual entre grupos |
| Equalized odds | "TPR/FPR iguais" | Taxas de verdadeiro positivo e falso positivo iguais entre grupos |
| Acurácia de uso condicional | "PPV/NPV iguais" | Valores preditivos iguais entre grupos |
| Justiça individual | "condição de Lipschitz" | Indivíduos semelhantes recebem decisões semelhantes |
| Justiça contrafactual | "invariância à alteração causal" | Decisão inalterada sob alteração contrafactual de atributo |
| Contrafactual retroativo | "explicar via atributos reais" | Contrafactual raciocinado para trás a partir do resultado, não para frente a partir do atributo |
| Teorema da impossibilidade | "os três conflitam" | Chouldechova / KMR 2017: critérios de grupo mutuamente exclusivos sob taxas-base desiguais |

## Leitura complementar

- [Dwork et al. — Fairness through Awareness (arXiv:1104.3913)](https://arxiv.org/abs/1104.3913) — justiça individual
- [Kusner, Loftus, Russell, Silva — Counterfactual Fairness (arXiv:1703.06856)](https://arxiv.org/abs/1703.06856) — justiça contrafactual
- [Chouldechova — Fair prediction with disparate impact (arXiv:1703.00056)](https://arxiv.org/abs/1703.00056) — impossibilidade
- [Backtracking Counterfactuals (arXiv:2401.13935)](https://arxiv.org/abs/2401.13935) — novo paradigma para intervenções em atributos protegidos
