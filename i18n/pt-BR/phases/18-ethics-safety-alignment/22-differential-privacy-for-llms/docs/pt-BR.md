# Privacidade Diferencial para LLMs

> DP-SGD continua sendo o padrão — atualizações de gradiente com injeção de ruído fornecem garantias formais (epsilon, delta). A sobrecarga em computação, memória e utilidade é substancial; o ajuste fino eficiente em parâmetros com DP (LoRA + DP-SGD) é a configuração comum de 2025 (ACM 2025). Dois corpos de evidência em tensão: inferência de pertencimento baseada em canários (Duan et al., 2024) relata sucesso limitado contra modelos de linguagem; extração de dados de treinamento (Carlini et al., 2021; Nasr et al., 2025) recupera memorização literal substancial. Resolução (arXiv:2503.06808, março de 2025): a lacuna está no que é medido — canários inseridos vs dados "mais extraíveis". Novos designs de canários permitem MIA baseada em perda sem modelos sombra e produzem a primeira auditoria não trivial de DP de um LLM treinado em dados reais com garantias realistas de DP. Alternativas: PMixED (arXiv:2403.15638) — predição privada em tempo de inferência via mistura de especialistas sobre distribuições do próximo token; geração de dados sintéticos com DP (Google Research 2024). Ataque emergente: Reversão de Privacidade Diferencial via Feedback de LLM — vazamento de pontuações de confiança.

**Tipo:** Build
**Linguagens:** Python, TypeScript (stdlib, demonstração de injeção de ruído DP-SGD e contador ε-δ)
**Pré-requisitos:** Fase 01 · 09 (teoria da informação), Fase 10 · 01 (treinamento de modelos grandes)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Definir privacidade diferencial (epsilon, delta) e enunciar a receita do DP-SGD.
- Explicar a tensão de 2024-2025: MIA com canários vs extração de dados de treinamento dão quadros diferentes.
- Descrever o PMixED e por que a predição privada em tempo de inferência é uma alternativa ao treinamento com DP.
- Descrever o ataque de Reversão de Privacidade Diferencial via Feedback de LLM.

## O problema

LLMs memorizam. Carlini et al. 2021 mostraram que modelos de linguagem em produção reproduzem texto de treinamento literalmente sob demanda. DP é a defesa formal: treinar de modo que a saída seja comprovadamente insensível a qualquer exemplo individual de treinamento. A evidência de 2024-2025 mostra que DP-SGD é necessário, mas os valores de ε implantados podem não corresponder ao modelo de ameaça.

## O conceito

### Privacidade diferencial (ε, δ)

Um algoritmo aleatorizado $M$ é $(\varepsilon, \delta)$-DP se, para quaisquer dois conjuntos de dados que difiram em um exemplo e qualquer evento $S$:

```math
P(M(D) \in S) \le e^{\varepsilon} \cdot P(M(D') \in S) + \delta.
```

Interpretação: a distribuição de saída é próxima o suficiente (parametrizada por ε) para que a contribuição de qualquer indivíduo único não possa ser inferida de forma confiável, exceto com probabilidade δ.

### DP-SGD

Abadi et al. 2016. A receita padrão:
1. Amostrar um mini-lote (mini-batch).
2. Calcular gradientes por exemplo.
3. Cortar (clip) cada gradiente por exemplo a um limiar C.
4. Somar os gradientes cortados e adicionar ruído gaussiano com desvio padrão $\sigma \cdot C$.
5. Usar a soma ruidosa para atualizar os parâmetros.

O custo de privacidade é rastreado por um contador (Moments Accountant, Rényi DP accountant). Valores relatados de ε na literatura de LLMs variam amplamente conforme o modelo de ameaça, sensibilidade dos dados e meta de utilidade; não há um ε padrão universalmente "seguro". Exemplos publicados variam aproximadamente em ε ≈ 1–10 em alguns cenários de treinamento de LLMs, mas são ilustrativos — não padrões recomendados. Valores menores de ε geralmente exigem mais ruído e podem aumentar a perda de utilidade.

### LoRA + DP-SGD

DP-SGD completo em um modelo de fronteira é proibitivo. LoRA (Hu et al. 2022) limita as atualizações de gradiente a um pequeno adaptador, reduzindo o armazenamento de gradientes por exemplo. LoRA + DP-SGD é a configuração comum de 2025. As garantias de DP aplicam-se ao adaptador; o modelo base é mantido fixo.

### A tensão de 2024-2025

Duas linhas de evidência:

- **MIA com canários (Duan et al. 2024).** Inserir canários únicos nos dados de treinamento e medir se um atacante de inferência de pertencimento (MIA) consegue identificá-los. Relata sucesso limitado em modelos de linguagem. Sugere que MIA é difícil.
- **Extração de dados de treinamento (Carlini 2021, Nasr et al. 2025).** Estimular o modelo com um prefixo; medir se ele recupera texto literal do treinamento. Relata memorização substancial. Sugere que MIA é fácil no sentido relevante.

Resolução de março de 2025 (arXiv:2503.06808): os dois medem coisas diferentes. MIA pergunta "o exemplo e está em D?" em canários inseridos. Extração pergunta "o que consigo recuperar de D?". O exemplo "mais extraível" é o que importa para privacidade; canários subnotificam isso porque não são otimizados para serem extraíveis.

Novos designs de canários. MIA baseada em perda sem modelos sombra. Primeira auditoria não trivial de DP de um LLM em dados reais com garantias realistas de DP.

### Alternativas ao treinamento com DP

- **PMixED (arXiv:2403.15638).** Predição privada em tempo de inferência. Mistura de especialistas sobre distribuições do próximo token; cada especialista vê um fragmento dos dados de treinamento; a agregação adiciona ruído para DP. Evita o treinamento com DP por completo.
- **Geração de dados sintéticos com DP (Google Research 2024).** Ajuste fino com LoRA + DP-SGD, amostragem de dados sintéticos e treinamento de um classificador downstream nos dados sintéticos.

Ambos contornam o custo de utilidade do treinamento completo com DP ao custo de um modelo de ameaça diferente.

### Reversão de Privacidade Diferencial via Feedback de LLM

Ataque emergente de 2025. Usa as pontuações de confiança de um modelo treinado com DP como um oráculo para reidentificar indivíduos. Mesmo quando as saídas não vazam, as distribuições de confiança podem vazar.

A defesa: não expor confianças, ou truncá-las/quantizá-las antes da exposição. Esse é um requisito adicional além do treinamento $(\varepsilon, \delta)$-DP.

### Onde isso se encaixa na Fase 18

As Lições 20-21 tratam de viés/justiça. A Lição 22 trata de privacidade. A Lição 23 trata de proveniência via marca d'água. A Lição 27 cobre a camada regulatória de proveniência de dados.

```figure
an-dp-clip-noise
```

## Use na prática

`code/main.py` simula DP-SGD em um conjunto de dados simplificado de classificação binária. Você pode variar o multiplicador de ruído σ e a norma de corte C e acompanhar o orçamento (ε, δ) e o custo de acurácia. Um "ataque de canário" insere um exemplo único de treinamento e mede se um teste de log-loss consegue detectá-lo antes e depois de DP.

## Entregue

Esta lição produz `outputs/skill-dp-audit.md`. Dada uma afirmação de DP em um deploy de modelo de linguagem, ela audita: os valores (ε, δ), o contador usado, o protocolo de avaliação de MIA e se vetores de exposição de confiança foram avaliados.

## Exercícios

1. Execute `code/main.py`. Varie $\sigma \in \lbrace 0.5, 1.0, 2.0 \rbrace$ e relate o trade-off (ε, δ)-acurácia. Identifique o ponto em que a utilidade colapsa.

2. Implemente uma inserção de canário e um teste de log-loss. Meça a taxa de detecção antes e depois de DP-SGD com $\sigma = 1.0$.

3. Leia Nasr et al. 2025 sobre extração de dados de treinamento. Por que o sucesso da extração não colapsa sob ε moderado? O que isso implica sobre MIA como avaliação?

4. Projete um deploy usando PMixED (arXiv:2403.15638) que opere inteiramente em tempo de inferência. Qual é o modelo de ameaça que o PMixED aborda e que o DP-SGD não aborda?

5. Esboce o ataque de Reversão de DP via Feedback de LLM. Projete uma contramedida que limite o vazamento de pontuações de confiança e estime seu custo de deploy.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| DP | "privacidade diferencial (ε, δ)" | Privacidade formal: distribuição de saída próxima sob mudança de conjunto de dados vizinho |
| DP-SGD | "SGD com injeção de ruído" | Corte de gradiente + adição de ruído gaussiano; treinamento padrão com DP |
| LoRA + DP-SGD | "ajuste fino privado eficiente" | DP-SGD em adaptadores de baixo posto; configuração padrão de 2025 |
| MIA | "inferência de pertencimento" | Ataque que determina se um exemplo estava nos dados de treinamento |
| Canário | "exemplo inserido de marca d'água" | Exemplo único de treinamento usado para medir vazamento de DP |
| PMixED | "mistura de inferência privada" | DP em tempo de inferência via mistura de especialistas sobre distribuições do próximo token |
| Reversão de DP | "ataque de vazamento de confiança" | Ataque que usa a confiança de um modelo como oráculo para reidentificação |

## Leitura complementar

- [Abadi et al. — DP-SGD (arXiv:1607.00133)](https://arxiv.org/abs/1607.00133) — o algoritmo padrão de treinamento com DP
- [Carlini et al. — Extracting Training Data (arXiv:2012.07805)](https://arxiv.org/abs/2012.07805) — o artigo canônico de extração
- [Duan et al. — Canary MIA on LLMs (arXiv:2402.07841, 2024)](https://arxiv.org/abs/2402.07841) — MIA com sucesso limitado
- [Kowalczyk et al. — Auditing DP for LLMs (arXiv:2503.06808, março de 2025)](https://arxiv.org/abs/2503.06808) — resolução da tensão
- [PMixED (arXiv:2403.15638)](https://arxiv.org/abs/2403.15638) — predição privada em tempo de inferência
