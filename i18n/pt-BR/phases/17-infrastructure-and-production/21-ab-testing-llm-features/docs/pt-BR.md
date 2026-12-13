# Testes A/B em Recursos de LLM — GrowthBook, Statsig e o Problema do "Vibe Check"

> O teste A/B tradicional não foi construído para LLMs não determinísticos. A distinção crítica: avaliações (*evals*) respondem "o modelo consegue fazer o trabalho?"; testes A/B respondem "os usuários se importam?". Ambos são necessários; lançar baseado em "vibe checks" acabou. O que testar em 2026: engenharia de prompt (redação), seleção de modelo (GPT-4 vs GPT-3.5 vs OSS; acurácia vs custo vs latência), parâmetros de geração (temperatura, top-p). Casos reais: uma variante de modelo de recompensa em chatbot gerou +70% de duração de conversa e +30% de retenção; experimentos de linha de assunto com IA da Nextdoor entregaram +1% de CTR após refinamento da função de recompensa; Khanmigo da Khan Academy iterou no eixo latência-vs-acurácia matemática. Divisão de plataformas: **Statsig** (adquirida pela OpenAI por $1,1B em setembro de 2025) — testes sequenciais, CUPED, tudo-em-um. **GrowthBook** — open-source, nativo de data warehouse, motores Bayesiano + Frequentista + Sequencial, CUPED, checagens de SRM, correções de Benjamini-Hochberg + Bonferroni. Você escolhe com base na preferência por warehouse-SQL e se "adquirida pela OpenAI" importa para a sua organização.

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, simulador didático de teste sequencial)
**Pré-requisitos:** Phase 17 · 13 (Observability), Phase 17 · 20 (Progressive Deployment)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir avaliações ("o modelo consegue fazer o trabalho") de testes A/B ("os usuários se importam").
- Enumerar três eixos testáveis (prompt, modelo, parâmetros) e escolher a métrica para cada um.
- Explicar CUPED, testes sequenciais e correções de múltiplas comparações de Benjamini-Hochberg.
- Escolher Statsig ou GrowthBook com base na postura de warehouse-SQL e posição sobre aquisição corporativa.

## O problema

Você ajustou manualmente um prompt de sistema. Parece melhor. Você coloca em produção. A conversão varia por ruído. Você culpa a métrica. Ou você lançou um modelo novo e a conversão não se moveu — o modelo degradou ou a mudança foi pequena demais para detectar? Você não sabe, porque lançou sem um A/B.

Avaliações respondem se o modelo consegue executar uma tarefa em um conjunto rotulado. Elas não respondem se os usuários preferem a saída. Apenas um experimento online controlado responde a isso, e apenas se o experimento tiver poder estatístico suficiente, controlar o não determinismo e corrigir para múltiplas comparações.

## O conceito

### Avaliações vs testes A/B

**Avaliações (*Evals*)** — offline, conjunto rotulado, juiz (rubrica, LLM-as-judge ou humano). Resposta: "A saída está correta / útil / segura nesta distribuição fixa?"

**Teste A/B** — online, usuários reais, randomizado. Resposta: "A nova variante move a métrica de nível de usuário que importa?"

Ambos são necessários. Avaliações capturam regressões antes da exposição; A/B confirma o impacto no produto depois.

### O que testar

1. **Engenharia de prompt** — redação, estrutura do prompt de sistema, exemplos. Métrica: sucesso na tarefa, retenção do usuário, custo/requisição.
2. **Seleção de modelo** — GPT-4 vs GPT-3.5-Turbo vs Llama-OSS. Métrica: acurácia (tarefa) + custo/requisição + latência P99. Multi-objetivo.
3. **Parâmetros de geração** — temperatura, top-p, max_tokens. Métrica: específica da tarefa (diversidade de saída vs determinismo).

### CUPED — redução de variância

*Controlled-experiments Using Pre-Experiment Data*. Faz regressão da variância pré-período antes de comparar o pós-período. Redução típica de variância: 30-70%. O tamanho efetivo da amostra sobe de graça.

Implementação: tanto Statsig quanto GrowthBook implementam.

### Testes sequenciais

O A/B clássico assume tamanho de amostra fixo. Testes sequenciais ("olhar e decidir") controlam a taxa de falsos positivos sob múltiplas inspeções. Procedimentos sequenciais sempre válidos (mSPRT, sequências de confiança de Howard) permitem parar mais cedo diante de vencedores claros.

### Correções de múltiplas comparações

Rodar 20 testes A/B com 95% de confiança produz um falso positivo por acaso. A correção de Bonferroni aperta $\alpha$ por teste; Benjamini-Hochberg controla a taxa de falsa descoberta (FDR). O GrowthBook implementa ambos.

### SRM — incompatibilidade de razão de amostra

O hash de atribuição randomiza usuários entre variantes. Se uma divisão 50/50 entrega 47/53, algo está quebrado — a checagem de SRM sinaliza. Ambas as plataformas implementam.

### Statsig vs GrowthBook

**Statsig**:
- Adquirida pela OpenAI por $1,1B (setembro de 2025). Hospedada, SaaS.
- Testes sequenciais, CUPED, populações reservadas (*held-out*).
- Tudo-em-um: feature flags + experimentação + observabilidade.
- Melhor encaixe: equipe já quer um produto empacotado, não se importa com a propriedade da OpenAI.

**GrowthBook**:
- Open-source (MIT); nativo de data warehouse (lê diretamente do Snowflake/BigQuery/Redshift).
- Múltiplos motores: Bayesiano, Frequentista, Sequencial.
- CUPED, SRM, correções Bonferroni, BH.
- Auto-hospedado ou nuvem gerenciada.
- Melhor encaixe: empresa focada em warehouse-SQL, equipe de dados controla a camada de métricas, quer OSS.

### O não determinismo complica o poder estatístico

O mesmo prompt produz saídas variadas. Cálculos tradicionais de poder assumem observações IID. Com o não determinismo de LLMs, o tamanho efetivo da amostra é menor que o nominal. Multiplique o tamanho de amostra necessário por ~1,3-1,5x como margem de segurança.

### Resultados de casos reais

- Variante de modelo de recompensa em chatbot: +70% duração de conversa, +30% retenção.
- Linhas de assunto Nextdoor: +1% CTR após refinamento da função de recompensa.
- Khanmigo da Khan Academy: troca iterativa entre latência vs acurácia matemática.

### O antipadrão: lançar no "vibe check"

Todo engenheiro sênior consegue citar um recurso que foi lançado porque "parece melhor" sem A/B. A maioria deles regrediu métricas de produto que a equipe não notou por meses. O A/B é a função forçadora.

### Números que você deve lembrar

- Statsig adquirida pela OpenAI: $1,1B, setembro de 2025.
- GrowthBook: open-source MIT; Bayesiano + Frequentista + Sequencial.
- Redução de variância CUPED: 30-70%.
- Não determinismo de LLM → +30-50% de margem no tamanho da amostra.

```figure
mx-sequential-test
```

## Use na prática

`code/main.py` simula um teste A/B sequencial com fronteiras fixas e sequenciais. Mostra como o sequencial permite parar mais cedo.

## Entregue

Esta lição produz `outputs/skill-ab-plan.md`. Dados mudança de recurso, carga de trabalho e linha de base, escolhe plataforma, portões e tamanho de amostra.

## Exercícios

1. Execute `code/main.py`. Para um ganho esperado de 5% com linha de base de 3% de conversão, qual é o tamanho da amostra para 80% de poder?
2. Escolha Statsig ou GrowthBook para um cliente on-prem regulado de saúde.
3. Projete um A/B que testa GPT-4 vs GPT-3.5 no custo por ticket resolvido. Qual é a métrica primária, a métrica de guarda (*guardrail*) e a secundária?
4. Seu canary passa, mas o A/B mostra -1,2% de conversão. Você lança? Escreva os critérios de escalonamento.
5. Aplique CUPED com uma covariável pré-período que explica 60% da variância pós-período (correlação ao quadrado 0,6). Calcule o ganho no tamanho efetivo da amostra.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Eval | "teste offline" | Avaliação de capacidade do modelo em conjunto rotulado |
| A/B test | "experimento" | Comparação randomizada ao vivo com usuários |
| CUPED | "redução de variância" | Regressão pré-período para reduzir variância |
| Sequential test | "teste que pode espiar" | Procedimento sempre válido que permite parada antecipada |
| Multiple comparison | "erro da família" | Rodar muitos testes infla falsos positivos |
| Bonferroni | "correção rígida" | Divide $\alpha$ pelo número de testes |
| Benjamini-Hochberg | "BH FDR" | Controle da taxa de falsa descoberta, menos conservador |
| SRM | "divisão ruim" | Sample ratio mismatch; bug de atribuição |
| Statsig | "da OpenAI" | Tudo-em-um comercial, adquirida em 2025 |
| GrowthBook | "o OSS" | Plataforma MIT nativa de warehouse |
| mSPRT | "teste sequencial de razão de probabilidade" | Procedimento sequencial clássico |

## Leitura complementar

- [GrowthBook — How to A/B Test AI](https://blog.growthbook.io/how-to-a-b-test-ai-a-practical-guide/)
- [Statsig — Beyond Prompts: Data-Driven LLM Optimization](https://www.statsig.com/blog/llm-optimization-online-experimentation)
- [Statsig vs GrowthBook comparison](https://www.statsig.com/perspectives/ab-testing-feature-flags-comparison-tools)
- [Deng et al. — CUPED](https://www.exp-platform.com/Documents/2013-02-CUPED-ImprovingSensitivityOfControlledExperiments.pdf)
- [Howard — Confidence Sequences](https://arxiv.org/abs/1810.08240)
