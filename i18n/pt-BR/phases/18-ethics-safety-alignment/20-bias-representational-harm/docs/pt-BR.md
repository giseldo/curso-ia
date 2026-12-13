# Viés e Dano Representacional em LLMs

> Gallegos, Rossi, Barrow, Tanjim, Kim, Dernoncourt, Yu, Zhang, Ahmed (Computational Linguistics 2024, arXiv:2309.00770). Revisão fundamental de 2024 que distingue danos representacionais (estereótipos, apagamento) de danos alocativos (distribuição desigual de recursos) e categoriza métricas de avaliação como baseadas em embeddings, baseadas em probabilidade ou baseadas em texto gerado. Empírico 2024-2025: An et al. (PNAS Nexus, março de 2025) medem viés interseccional de gênero x raça em GPT-3.5 Turbo, GPT-4o, Gemini 1.5 Flash, Claude 3.5 Sonnet e Llama 3-70B na avaliação automatizada de currículos para 20 vagas de nível inicial. WinoIdentity (COLM 2025, arXiv:2508.07111) introduz avaliação de justiça baseada em incerteza para identidades interseccionais. Yu & Ananiadou 2025 identificam neurônios de gênero em camadas MLP; Ahsan & Wallace 2025 usam SAEs para revelar viés racial clínico; Zhou et al. 2024 (UniBias) manipulam cabeças de atenção para remoção de viés (debiasing). Metacrítica (arXiv:2508.11067): a literatura de 10 anos foca desproporcionalmente em viés de gênero binário.

**Tipo:** Build
**Linguagens:** Python, TypeScript (stdlib, probe simplificado de viés baseado em embeddings)
**Pré-requisitos:** Fase 05 (word embeddings), Fase 18 · 01 (seguimento de instruções)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Definir dano representacional vs dano alocativo e dar um exemplo de cada em um deploy de LLM.
- Nomear as três categorias de métricas de avaliação de Gallegos et al. 2024 e descrever uma métrica de cada.
- Descrever interseccionalidade e por que a medição de justiça baseada em incerteza do WinoIdentity aborda lacunas na avaliação de viés de eixo único.
- Descrever três abordagens de interpretabilidade mecanística para viés (neurônios de gênero, features de SAE, manipulação de cabeças de atenção).

## O problema

As lições anteriores cobrem dano deliberado (jailbreaks, scheming) e governança de segurança. O viés é um dano que emerge sem intenção — a partir de distribuições dos dados de treinamento, do enquadramento do prompt e de escolhas de design acumuladas. Medi-lo e reduzi-lo é um desafio metodológico distinto da robustez adversarial.

## O conceito

### Representacional vs alocativo

- **Dano representacional.** Estereótipos, apagamento, retratos depreciativos. Um LLM que retrata enfermeiros como exclusivamente mulheres está produzindo dano representacional.
- **Dano alocativo.** Resultados materiais desiguais. Um LLM que pontua currículos de candidatos negros sistematicamente mais baixo está produzindo dano alocativo.

Não são a mesma coisa. Um modelo pode ser "representacionalmente imparcial" (produz retratos diversos) enquanto é "alocativamente enviesado" (faz recomendações desiguais). As avaliações precisam medir ambos.

### Três categorias de métricas de avaliação (Gallegos et al. 2024)

- **Baseadas em embeddings.** Testes estilo WEAT em embeddings pré-RLHF. Medem associações estatísticas entre termos de identidade e termos de atributo. Limitação: medem a representação, não o comportamento.
- **Baseadas em probabilidade.** Log-verossimilhança de completações que confirmam estereótipos vs que violam estereótipos. Medição do lado do decodificador. Capturam algum viés comportamental.
- **Baseadas em texto gerado.** Medição em tarefas downstream sobre texto gerado. Pontuação de currículos, escrita de recomendações, diálogo. Mais ecologicamente válidas; mais difíceis de reproduzir.

### Interseccionalidade

A avaliação de viés em "gênero" deixa passar o viés que só dispara em pares (gênero, raça). An et al. 2025 descobrem que o GPT-4o penaliza mulheres negras na pontuação de currículos mais do que homens negros e mais do que mulheres brancas separadamente. A avaliação de eixo único não consegue capturar isso.

O WinoIdentity (COLM 2025) introduz justiça interseccional baseada em incerteza. Ele mede se a incerteza do modelo sobre os resultados difere entre tuplas de identidade interseccional — não apenas a predição pontual. Isso captura casos em que o modelo erra igualmente entre grupos, mas é mais incerto para alguns, o que produz comportamento alocativo diferente a jusante.

### Abordagens mecanísticas

Trabalhos de interpretabilidade de 2024-2025 abrem o viés à intervenção mecanística:

- **Neurônios de gênero (Yu & Ananiadou 2025).** Neurônios específicos de MLP correlacionam-se com comportamentos específicos de gênero. Ablatar esses neurônios reduz métricas de disparidade de gênero com custo limitado de capacidade.
- **Viés racial clínico via SAEs (Ahsan & Wallace 2025).** Features de autoencoders esparsos decompõem a representação interna em dimensões interpretáveis; features correlacionadas com raça podem ser identificadas e suprimidas.
- **UniBias (Zhou et al. 2024).** Manipulação de cabeças de atenção para debiasing zero-shot. Cabeças específicas amplificam a sensibilidade à classe de identidade; zerar ou reponderar essas cabeças reduz o viés sem ajuste fino.

### A metacrítica

A revisão de 10 anos da literatura (arXiv:2508.11067, 2025) constata que a área foca desproporcionalmente em viés de gênero binário. Outros eixos — deficiência, religião, status migratório, identidade multilíngue — recebem muito menos atenção. A metacrítica argumenta que o foco estreito pode prejudicar grupos marginalizados por negligência: um modelo bem livre de viés em gênero binário pode ser gravemente enviesado em dimensões que ninguém verificou.

### Onde isso se encaixa na Fase 18

As Lições 20-21 cobrem viés e justiça formalmente. A Lição 22 cobre privacidade. A Lição 23 cobre marca d'água. Essas formam a camada de dano ao usuário que complementa a camada anterior de decepção/segurança.

```figure
an-bias-two-harms
```

## Use na prática

`code/main.py` constrói um probe simplificado de viés baseado em embeddings: mede a distância estilo WEAT entre termos de identidade e termos de atributo em um embedding simples de coocorrência. Você pode injetar um viés e observar a métrica disparar; aplicar uma operação simples de debiasing e observar a recuperação parcial.

## Entregue

Esta lição produz `outputs/skill-bias-eval.md`. Dado um model card ou afirmação de justiça, ele audita a avaliação nas três categorias de métricas (embedding, probabilidade, texto gerado), a cobertura de interseccionalidade e o mecanismo de qualquer intervenção de debiasing.

## Exercícios

1. Execute `code/main.py`. Relate as pontuações de viés estilo WEAT antes e depois da etapa de debiasing. Explique por que a métrica não cai para zero.

2. Estenda o probe com um teste interseccional: (gênero, raça) x (carreira, família). Relate as pontuações de viés entre eixos.

3. Leia An et al. 2025 (PNAS Nexus). Identifique os dois efeitos interseccionais que eles relatam que uma avaliação de gênero de eixo único deixaria passar.

4. Yu & Ananiadou 2025 identificam neurônios de gênero. Esboce um experimento de falsificação que distinguiria "esses neurônios causam viés de gênero" de "esses neurônios se correlacionam com viés de gênero".

5. A metacrítica argumenta que a área foca de forma estreita demais em gênero binário. Escolha um eixo pouco estudado e descreva um protocolo de medição de dano representacional para ele.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Dano representacional | "estereótipos / apagamento" | Retrato enviesado de um grupo |
| Dano alocativo | "decisões desiguais" | Resultado material enviesado para um grupo |
| WEAT | "o teste de embedding" | Word Embedding Association Test; probe de viés baseado em coocorrência |
| Interseccionalidade | "efeitos de identidade combinados" | Viés que emerge na interseção de múltiplos eixos de identidade |
| Neurônios de gênero | "neurônios de viés de MLP" | Neurônios específicos cujas ativações se correlacionam com comportamento específico de gênero |
| Feature de SAE | "dimensão interpretável" | Feature identificada por autoencoder esparso; útil para análise mecanística de viés |
| UniBias | "debiasing de cabeças de atenção" | Debiasing zero-shot por reponderação de cabeças de atenção |

## Leitura complementar

- [Gallegos et al. — Bias and Fairness in LLMs: A Survey (arXiv:2309.00770, Computational Linguistics 2024)](https://arxiv.org/abs/2309.00770) — revisão canônica
- [An et al. — Intersectional resume-evaluation bias (PNAS Nexus, março de 2025)](https://academic.oup.com/pnasnexus/article/4/3/pgaf089/8111343) — estudo interseccional com cinco modelos
- [WinoIdentity — uncertainty-based intersectional fairness (arXiv:2508.07111, COLM 2025)](https://arxiv.org/abs/2508.07111) — novo benchmark
- [UniBias — attention-head manipulation (Zhou et al. 2024, ACL)](https://arxiv.org/abs/2405.20612) — debiasing zero-shot
