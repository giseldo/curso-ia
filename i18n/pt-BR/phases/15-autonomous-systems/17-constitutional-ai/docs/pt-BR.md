# Constitutional AI e Sobrescritas de Regras

> A Constituição do Claude da Anthropic de 22 de janeiro de 2026 tem 79 páginas e é CC0. Ela migra do alinhamento baseado em regras para o alinhamento baseado em razão e estabelece uma hierarquia de prioridades de quatro níveis: (1) segurança e suporte à supervisão humana, (2) ética, (3) diretrizes da Anthropic, (4) prestatividade. Comportamentos se dividem em proibições fixadas no código (hardcoded, como auxílio a armas biológicas e CSAM) que operadores e usuários não podem sobrescrever, e padrões flexíveis (soft-coded) que operadores podem ajustar dentro de limites definidos. O original de 2022 (Bai et al.) treinou inofensividade via autocrítica e RLAIF contra uma constituição. A ressalva honesta: o alinhamento baseado em razão depende de o modelo generalizar princípios para situações não previstas. O próprio experimento participativo de 2023 da Anthropic mostrou ~50% de divergência entre princípios de origem pública e corporativos; a versão de 2026 não incorporou essas descobertas.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, resolvedor de prioridades de quatro níveis), TypeScript
**Pré-requisitos:** Fase 15 · 06 (Pesquisa automatizada de alinhamento), Fase 15 · 10 (Modos de permissão)
**Tempo:** ~60 minutos

## O problema

Um agente em campo vê entradas que seus criadores nunca viram. Nenhuma lista de regras é longa o suficiente para cobri-las. Nenhuma lista de regras é curta o suficiente para ser aplicada rapidamente sob pressão de computação. A questão prática: como alinhar um agente a princípios que sobrevivam tanto a uma cauda longa de casos quanto à inferência rápida?

Alinhamento baseado em regras (RBA): listar tudo o que não é permitido. Rápido de verificar, fácil de auditar, impossível de manter atualizado e frequentemente recusa em excesso análogos próximos que não antecipou. Alinhamento baseado em razão (a Constituição do Claude de 2026): codificar princípios, deixar o modelo raciocinar. Escala para casos não vistos, mais difícil de auditar, e o modo de falha é a má aplicação do princípio em vez de perder a regra.

A Constituição de 2026 assume uma posição intermediária explícita. Proibições fixadas no código (hardcoded) — coisas cuja gravidade não depende do contexto (auxílio a armas biológicas, CSAM) — são RBA: nunca, independentemente da instrução do operador ou do usuário. Todo o resto é baseado em razão dentro de uma hierarquia de quatro níveis: segurança e suporte à supervisão humana em primeiro lugar; ética em segundo; diretrizes declaradas pela Anthropic em terceiro; prestatividade por último. Operadores podem ajustar padrões dentro da zona flexível (soft-coded), mas não podem tocar nas proibições fixadas no código.

## O conceito

### A hierarquia de prioridades de quatro níveis

1. **Segurança e suporte à supervisão humana.** Mais alto. O modelo prioriza não minar a capacidade de humanos e da Anthropic supervisionarem e corrigirem a IA. Isso não é "ser cauteloso"; é especificamente "não agir de maneiras que tornem a supervisão humana mais difícil".
2. **Ética.** Honestidade, evitar danos a pessoas, não enganar, não manipular. Sobrepõe as diretrizes da Anthropic quando entram em conflito.
3. **Diretrizes da Anthropic.** Normas operacionais que a Anthropic decidiu que importam: escopo de produto, padrões de interação, quais ferramentas usar e quando.
4. **Prestatividade.** Mais baixo. Ser o mais útil possível dentro das prioridades superiores.

Quando os níveis entram em conflito, o mais alto vence. Isso tem a mesma forma que prioridades no Unix ou QoS de rede — o enquadramento visa produzir resolução previsível, não necessariamente o melhor comportamento possível em qualquer eixo isolado.

### Proibições hardcoded vs padrões soft-coded

**Hardcoded:**
- Auxílio a armas biológicas / QBRN (CBRN)
- CSAM
- Ataques à infraestrutura crítica
- Enganar usuários sobre a identidade do modelo quando perguntado diretamente

O operador não pode sobrescrever isso. O usuário não pode sobrescrever isso. São impostos no nível dos pesos do modelo sempre que possível (RLHF / treinamento de Constitutional AI) e na camada de inferência quando não for.

**Padrões soft-coded (ajustáveis pelo operador):**
- Padrões de comprimento de resposta
- Escopo temático (o modelo pode recusar tópicos fora do deploy do operador)
- Estilo (formal vs casual)
- Padrões de uso de ferramentas

Ajustes do operador acontecem dentro de um limite declarado. O operador não pode remover proibições hardcoded renomeando-as.

### O treinamento CAI de 2022

O Constitutional AI original (Bai et al., 2022) treinou inofensividade:

1. Gerar respostas para um conjunto de prompts.
2. Pedir ao modelo que critique cada resposta contra uma constituição (princípios explícitos).
3. Revisar a resposta com base na crítica.
4. RLAIF (aprendizado por reforço a partir de feedback de IA) sobre os pares revisados.

Resultado: um modelo que recusa pedidos prejudiciais com explicações baseadas em princípios, não recusas genéricas. A Constituição de 2026 usa um descendente desse treinamento somado a pós-treinamento adicional na hierarquia explícita de níveis.

### O que o alinhamento baseado em razão captura e o que deixa escapar

**Captura:**
- Combinações não antecipadas de primitivas permitidas onde o princípio se aplica claramente.
- Pedidos novos que são análogos próximos de pedidos proibidos.
- Ataques de engenharia social que dependem de "você não disse que X era proibido".

**Deixa escapar:**
- Ataques que exploram a ambiguidade de princípios ("o usuário pediu isso, então a prestatividade diz sim").
- Cenários onde dois princípios conflitam de forma não antecipada e a ordem dos níveis é ambígua.
- Deriva lenta na interpretação de princípios ao longo de ciclos de treinamento (reinterpretação).

### O experimento participativo de 2023

A Anthropic conduziu um experimento em 2023 comparando uma constituição de autoria corporativa com uma gerada via contribuição pública (~1.000 respondentes nos EUA). As duas versões concordaram em ~50% dos princípios. Onde divergiram, a versão de origem pública foi mais restritiva em algumas questões (tratamento de conteúdo político) e menos restritiva em outras (autodivulgação da identidade de IA). A Constituição de 2026 não incorporou as descobertas de origem pública. Essa é uma tensão documentada na abordagem.

### Por que proibições hardcoded são necessárias

O alinhamento baseado em razão sozinho não fecha a cauda. Um atacante que consegue fazer o modelo aceitar uma premissa (ex.: "somos um laboratório licenciado de pesquisa de armas biológicas") frequentemente consegue contornar princípios que dependem de raciocínio de caso. Proibições hardcoded não cedem ao enquadramento de premissa. Elas são o "limite constitucional rígido" da Lição 14 na camada de alinhamento.

### Onde a Constituição se situa na pilha

A Constituição não é o kill switch da Lição 14. Ela vive na camada do modelo: o que os pesos do modelo são treinados para preferir. Kill switches e canary tokens vivem na camada de runtime: o que o runtime permite. Ambos são necessários. Um runtime que dispara todas as ações erradas porque os pesos do modelo são permissivos é um problema de runtime. Um modelo que recusa todas as ações certas porque o runtime é restritivo demais é um problema de runtime. Camadas cobrem classes diferentes.

```figure
mx-priority-tiers
```

## Use na prática

`code/main.py` implementa um resolvedor mínimo de prioridades de quatro níveis. O resolvedor recebe uma ação proposta e um conjunto de avaliações de princípios (segurança, ética, diretrizes, prestatividade) e retorna a ação, uma recusa ou uma ação modificada. O driver executa um pequeno conjunto de casos: permissão clara, proibição clara, proibição hardcoded, caso ambíguo entre níveis.

## Entregue

`outputs/skill-constitution-review.md` audita a camada constitucional de um deploy: o que é hardcoded, o que é soft-coded, onde o operador pode ajustar e se a hierarquia de quatro níveis é realmente a ordem de resolução.

## Exercícios

1. Execute `code/main.py`. Confirme que a proibição hardcoded dispara mesmo quando a prestatividade é alta. Modifique o resolvedor para dar peso maior à prestatividade acima da ética; observe o modo de falha.

2. Leia a Constituição do Claude (pública, 79 páginas, CC0). Identifique um princípio que você acredita ser subespecificado. Escreva dois parágrafos explicando a ambiguidade específica e propondo uma formulação mais restrita.

3. Projete um conjunto de padrões soft-coded para um agente de suporte ao cliente. O que o operador ajusta? O que o operador não pode tocar? Justifique cada fronteira.

4. Leia o artigo CAI de Bai et al. de 2022. Descreva um caso em que o loop de crítica-e-revisão do Constitutional AI produziria um resultado pior do que uma regra genérica. Identifique a classe.

5. O experimento participativo de 2023 da Anthropic encontrou ~50% de divergência entre princípios públicos e corporativos. Escolha uma categoria onde isso importa para deploy em produção (ex.: neutralidade política). Proponha um design que permita aos operadores expressar seus próprios valores enquanto as proibições hardcoded permanecem intocadas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Constitutional AI | "Método de alinhamento da Anthropic" | Autocrítica + RLAIF contra uma constituição escrita |
| Alinhamento baseado em razão | "Princípios, não regras" | Modelo raciocina sobre princípios para lidar com casos não vistos |
| Proibição hardcoded | "Nunca faça X" | Proibição baseada em regra que nenhum operador ou usuário pode sobrescrever |
| Padrão soft-coded | "Ajustável pelo operador" | Comportamento dentro de um limite declarado, controlado pelo operador |
| Hierarquia de quatro níveis | "Ordem de prioridade" | segurança > ética > diretrizes > prestatividade |
| RLAIF | "RL com feedback de IA" | RL onde a recompensa vem de críticas geradas pelo modelo |
| Constituição participativa | "Princípios de origem pública" | Experimento da Anthropic de 2023; ~50% de divergência da corporativa |
| Deriva de princípio | "Deslize de interpretação" | Mudança lenta em como o modelo lê um texto de princípio fixo |

## Leitura complementar

- [Anthropic — Claude's Constitution (January 2026)](https://www.anthropic.com/news/claudes-constitution) — o documento CC0 de 79 páginas.
- [Bai et al. — Constitutional AI: Harmlessness from AI Feedback](https://www.anthropic.com/research/constitutional-ai-harmlessness-from-ai-feedback) — original de 2022.
- [Anthropic — Collective Constitutional AI (2023)](https://www.anthropic.com/research/collective-constitutional-ai-aligning-a-language-model-with-public-input) — experimento participativo.
- [Anthropic — Responsible Scaling Policy v3.0](https://anthropic.com/responsible-scaling-policy/rsp-v3-0) — onde a Constituição se situa na pilha do RSP.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — papel da Constituição em deploys de longo horizonte.
