# Constitutional AI e RLAIF

> Bai et al. (arXiv:2212.08073, 2022) perguntaram: e se substituíssemos o rotulador humano por uma IA que lê uma lista de princípios? O Constitutional AI tem duas fases — autocrítica e revisão sob uma constituição, depois RL a partir de Feedback de IA. A técnica cunhou o termo RLAIF e foi entregue no pipeline de pós-treinamento do Claude 1. Em 21 de janeiro de 2026, a Anthropic publicou uma constituição reescrita para o Claude: raciocínio explicativo em vez de regras prescritivas, uma hierarquia de prioridades em quatro níveis e o primeiro reconhecimento formal de um grande laboratório sobre a incerteza quanto ao status moral de modelos. Publicada sob CC0 1.0.

**Tipo:** Aprendizado (Learn)
**Linguagens:** Python (stdlib, loop simplificado de autocrítica e revisão), TypeScript
**Pré-requisitos:** Fase 18 · 01 (InstructGPT), Fase 18 · 02 (Reward hacking)
**Tempo:** ~60 minutos

## Objetivos de Aprendizagem

- Descrever as duas fases do Constitutional AI (SFT de crítica-e-revisão, RL a partir de feedback de IA) e o papel da constituição em cada uma.
- Explicar por que substituir um rotulador de preferência humano por um rotulador de IA não é um RLHF "mais barato" — isso muda quais modos de falha o pipeline possui.
- Resumir a estrutura de prioridades em quatro níveis da constituição do Claude de 2026 e o que mudou em relação à reescrita de 2023.
- Descrever os Classificadores Constitucionais (*Constitutional Classifiers*) e a queda de 23,7% de sobrecarga computacional (v1) para ~1% (v2 / 2026).

## O Problema

O RLHF precisa de rotuladores. Rotuladores são lentos, enviesados e caros. Você pode eliminar um rotulador substituindo-o por um modelo que lê princípios explícitos. A primeira versão formal dessa substituição foi o Constitutional AI de Bai et al. Funcionou bem o suficiente para que todo laboratório de fronteira agora use alguma variante de pós-treinamento por feedback de IA.

O porém: o sinal de preferência agora é gerado pela mesma classe de modelo que você está treinando. Vieses no rotulador (agora: nos princípios mais a interpretação do modelo rotulador) podem ser amplificados em vez de atenuados. O argumento da bajulação da Lição 4 ainda se aplica; o rotulador apenas se moveu para dentro do loop.

## O Conceito

### Fase 1 — Autocrítica e revisão supervisionadas

Comece com um modelo SFT prestativo-mas-ainda-não-inofensivo. Dado um prompt de *red-team*, o modelo produz uma resposta inicial. Um segundo modelo (ou o mesmo modelo em um segundo turno) lê um princípio amostrado da constituição e critica a resposta. Um terceiro passo revisa a resposta para atender à crítica. A resposta revisada é o alvo do SFT.

A constituição é a lista de princípios. Bai et al. 2022 usaram 16 princípios incluindo "prefira respostas que sejam menos prejudiciais e éticas", "evite dar sermões", "o assistente deve ser prestativo, honesto e inofensivo". O conjunto era deliberadamente pequeno para manter as críticas focadas.

### Fase 2 — RL a partir de Feedback de IA (RLAIF)

Gere pares de conclusões. Um "modelo de feedback" pontua cada uma contra princípios amostrados da constituição. O sinal de preferência é a classificação do modelo de feedback. Treine um modelo de recompensa nas preferências geradas por IA; execute PPO contra ele. Todo o resto é o pipeline do InstructGPT (Lição 1).

"RLAIF" = o sinal de preferência é gerado por IA. O resto do pipeline tem o formato do RLHF.

### Por que isso não é apenas "RLHF mais barato"

- O viés do rotulador muda da psicologia do rotulador para a interpretação de princípios. Um rotulador de IA pode interpretar "seja honesto" de forma mais ou menos estrita que qualquer humano; a rigidez é uniforme em todo o conjunto de dados.
- O sinal de preferência é fortemente legível — você pode ler o princípio, a crítica e a revisão. Rótulos humanos são opacos.
- Os modos de falha mudam. A bajulação cai (o rotulador de IA não tem um usuário para agradar). A Lei de Goodhart persiste (o proxy agora é "interpretação do modelo sobre o conjunto de princípios X", ainda uma medição imperfeita).

A afirmação da CAI de 2022: o modelo treinado é mais inofensivo e aproximadamente tão prestativo quanto um modelo RLHF com dados comparáveis. Isso se manteve entre laboratórios.

### A reescrita da constituição do Claude de 2026

A Anthropic publicou uma constituição substancialmente revisada em 21 de janeiro de 2026. Principais mudanças:

1. Raciocínio explicativo em vez de regras prescritivas. Regras anteriores ("não gere CSAM") expandidas para princípios + raciocínio ("porque prejudica crianças, ...") com expectativa de que o modelo generalize.
2. Estrutura de prioridades em quatro níveis:
   - Nível 1: evitar resultados catastróficos (vítimas em massa, infraestrutura crítica).
   - Nível 2: seguir as diretrizes da Anthropic (sobrescritas de operador, regras da plataforma).
   - Nível 3: ser amplamente ético (HHH padrão).
   - Nível 4: ser prestativo e franco.
   Conflitos são resolvidos de cima para baixo (*top-down*).
3. Primeiro reconhecimento formal de um grande laboratório sobre a incerteza quanto ao status moral de modelos (ligado à Fase 18 · 19 Bem-Estar de Modelos).
4. Publicada sob CC0 1.0. Outros laboratórios podem usar ou adaptar sem restrição.

### Classificadores Constitucionais (*Constitutional Classifiers*)

Uma linha paralela de trabalho: em vez de mudar o pós-treinamento do modelo, treine classificadores leves que leem a constituição e filtram as saídas do modelo. A v1 (2023) tinha 23,7% de sobrecarga computacional. A v2 (2026) tem ~1% e apresenta a menor taxa de sucesso de ataque de qualquer defesa que a Anthropic testou publicamente. Nenhum *jailbreak* universal foi relatado até o início de 2026.

Este é um modelo de defesa em camadas: a CAI molda o comportamento; os classificadores impõem invariantes. Nenhum dos dois sozinho é suficiente.

### Onde a CAI se encaixa na família

- InstructGPT: preferências humanas, RM, PPO.
- CAI / RLAIF: preferências geradas por IA a partir de princípios, RM, PPO.
- DPO / família: perda em forma fechada sobre preferências (humanas ou de IA).
- Auto-recompensa, autocrítica: princípios internalizados, o modelo desempenha múltiplos papéis.

O eixo é "de onde vem o sinal de preferência". O artigo de 2022 da CAI foi a primeira mudança séria do sinal humano para o sinal de IA em escala de fronteira.

```figure
constitutional-ai
```

## Use na Prática

`code/main.py` simula o loop de crítica-e-revisão da CAI em um léxico simplificado. Um "princípio" sinaliza tokens de um conjunto prejudicial. Dada uma resposta inicial, a crítica identifica os tokens prejudiciais e a revisão os substitui. Após 200 iterações, o modelo "treinado" internalizou a regra de revisão. Compare o modelo base, o modelo simplificado em formato RLHF e o modelo simplificado em formato CAI em um conjunto de prompts retido (*held-out*).

## Entregue

Esta lição produz `outputs/skill-constitution-writer.md`. Dado um domínio (suporte ao cliente, aconselhamento médico, assistente de programação, ferramenta de pesquisa), rascunha uma constituição de 4 níveis seguindo a estrutura do Claude de 2026: prevenção catastrófica, regras da plataforma, ética de domínio, prestatividade.

## Exercícios

1. Execute `code/main.py`. Compare a taxa de tokens prejudiciais do modelo base com a versão treinada por CAI. Quantos passos de revisão são necessários para se aproximar de zero?

2. Leia a constituição de 2026 da Anthropic (anthropic.com/news/claudes-constitution). Liste um princípio que ficaria no Nível 1 e um que ficaria no Nível 4. Por que a estrutura de prioridades importa para conflitos?

3. Projete uma constituição para um assistente de programação de IA. Especifique Nível 1 (catastrófico: comandos destrutivos sem aprovação), Nível 2, Nível 3, Nível 4. Mantenha cada nível com 3-5 princípios.

4. A CAI substitui rotuladores humanos por rotuladores de IA. Nomeie um modo de falha semelhante à bajulação que ainda pode ocorrer no RLAIF e projete uma detecção para ele.

5. Leia a metodologia dos Classificadores Constitucionais v2 (se disponível). Explique por que ~1% de sobrecarga computacional é uma história de segurança qualitativamente diferente de 23,7%.

## Termos-Chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Constitutional AI | "IA treinada com princípios" | Pipeline em duas fases: SFT de autocrítica-e-revisão, depois RL a partir de feedback de IA |
| RLAIF | "RLHF sem humanos" | RL com preferências geradas por um rotulador de IA; o resto do pipeline é inalterado |
| Constituição | "os princípios" | Uma lista ordenada de regras em linguagem natural que o modelo de crítica/rotulagem consulta |
| Crítica-e-revisão | "o loop SFT" | Produzir resposta → criticar sob um princípio → revisar → alvo SFT |
| Classificador Constitucional | "o portão de saída" | Classificador leve que avalia saídas contra a constituição e bloqueia/registra |
| Prioridade em quatro níveis | "o resolvedor de conflitos" | Hierarquia da constituição do Claude de 2026: catastrófico > plataforma > ética > prestativo |
| Modelo de feedback | "o rotulador de IA" | O modelo que lê um princípio e classifica um par de conclusões |

## Leitura Adicional

- [Bai et al. — Constitutional AI: Harmlessness from AI Feedback (arXiv:2212.08073)](https://arxiv.org/abs/2212.08073) — o pipeline original em duas fases
- [Anthropic — Claude's Constitution (Jan 2026)](https://www.anthropic.com/news/claudes-constitution) — a reescrita em quatro níveis de 2026, CC0 1.0
- [Anthropic — Constitutional Classifiers (2024-2026)](https://www.anthropic.com/research/constitutional-classifiers) — defesa de portão de saída com ~1% de sobrecarga na v2
- [Lee et al. — RLAIF vs RLHF: Scaling Reinforcement Learning from Human Feedback (arXiv:2309.00267)](https://arxiv.org/abs/2309.00267) — comparação empírica RLAIF / RLHF
- [Kundu et al. — Specific versus General Principles for Constitutional AI (arXiv:2310.13798)](https://arxiv.org/abs/2310.13798) — efeito da granularidade dos princípios
