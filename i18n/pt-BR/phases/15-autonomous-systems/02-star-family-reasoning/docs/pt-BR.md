# STaR, V-STaR, Quiet-STaR — Raciocínio autoaprendido

> O menor loop de autoaprimoramento possível fica dentro da justificativa (*rationale*). Um modelo gera uma cadeia de pensamento (*chain of thought*), mantém aquelas que chegam às respostas corretas e faz fine-tuning nelas. Isso é o STaR. O V-STaR adiciona um verificador para que a seleção em tempo de inferência seja melhor. O Quiet-STaR leva a justificativa até cada token. Todos os três funcionam. Nenhum deles é mágica — o loop preserva qualquer atalho que por acaso tenha chegado à resposta certa.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, simulador de loop de bootstrap)
**Pré-requisitos:** Fase 13 · 01-03 (Raciocínio e CoT), Fase 15 · 01 (enquadramento de longo horizonte)
**Tempo:** ~60 minutos

## O problema

A maneira direta de ensinar um modelo a raciocinar é coletar rastros de raciocínio escritos por humanos. Isso é caro, lento e limitado pela quantidade de cadeias de pensamento de alta qualidade que os humanos estão dispostos a escrever.

O STaR (Self-Taught Reasoner, Zelikman et al., 2022) pergunta: e se o modelo escrever suas próprias justificativas e avaliá-las contra respostas conhecidas? O loop é:

1. Amostrar um rastro de raciocínio mais a resposta.
2. Se a resposta final estiver correta, manter o rastro.
3. Fazer fine-tuning nos rastros mantidos.
4. Repetir.

Funciona. GSM8K e CommonsenseQA melhoraram sem novas anotações humanas. Mas o loop tem um viés embutido: qualquer justificativa que produziu a resposta certa é retida, independentemente de o raciocínio em si ser sólido. O V-STaR (Hosseini et al., 2024) corrige isso com um verificador aprendido; o Quiet-STaR (Zelikman et al., 2024) generaliza a ideia para justificativas internas por token.

## O conceito

### STaR: bootstrap no que funcionou

Comece com um modelo base com alguma capacidade fraca de raciocínio. Em cada problema de treinamento, amostre uma justificativa mais a resposta. Se a resposta corresponder ao rótulo, mantenha a tripla (problema, justificativa, resposta). Faça fine-tuning do modelo no conjunto mantido. Repita.

Um detalhe importa. Se o modelo nunca consegue acertar um problema, o loop não consegue aprender com ele. O STaR adiciona a **racionalização**: para problemas em que o modelo falha, injete a resposta correta como dica e peça novamente ao modelo para produzir uma justificativa que leve a ela. Justificativas racionalizadas são adicionadas ao conjunto de treinamento.

Resultado no artigo original (Zelikman et al., 2022): um modelo base GPT-J melhorou no GSM8K de 5,8% para 10,7% por meio de rodadas repetidas de STaR com racionalização — cerca de 5 pontos percentuais absolutos. No CommonsenseQA, o GPT-J 6B treinado com STaR atingiu 72,5%, comparável a um GPT-3 175B com fine-tuning (~73%) — um modelo aproximadamente 30x maior treinado em justificativas anotadas manualmente.

### V-STaR: treinar um verificador com DPO

O STaR descarta as justificativas incorretas. Hosseini et al. (2024) observaram que elas também são dados: cada par de (justificativa, "isto está correto") pode treinar um verificador. Eles usam Direct Preference Optimization (DPO) sobre soluções corretas e incorretas para construir um ranqueador. Em tempo de inferência, amostram-se N justificativas e escolhe-se a melhor opção segundo o verificador.

Delta relatado: +4 a +17 pontos percentuais sobre linhas de base anteriores de autoaprimoramento no GSM8K e MATH, com a maior parte do ganho vindo do uso do verificador para seleção em tempo de inferência, e não de fine-tuning adicional do gerador.

### Quiet-STaR: justificativas internas por token

Zelikman et al. (2024) perguntaram: e se o modelo aprender a gerar uma curta justificativa interna em cada posição de token, não apenas entre o problema e a resposta? O Quiet-STaR treina um modelo para emitir um "pensamento" oculto antes de cada token previsto e, em seguida, mistura a previsão consciente do pensamento com a previsão de linha de base por meio de um peso aprendido.

Resultado: o Mistral 7B obteve melhorias absolutas zero-shot no GSM8K de 5,9% para 10,9% e no CommonsenseQA de 36,3% para 47,2% sem fine-tuning específico para a tarefa. O modelo aprendeu "quando pensar" — tokens difíceis recebem justificativas internas mais longas; tokens fáceis quase não recebem nenhuma.

### Por que todos os três compartilham uma preocupação de segurança

Todos os três métodos usam a resposta final como sinal de gradiente. Uma justificativa que chega à resposta certa por meio de raciocínio falho — explorando um atalho, adivinhando ou usando um padrão que não generaliza — é reforçada positivamente. Em problemas dentro da distribuição, o atalho funciona. Em problemas fora da distribuição (OOD), ele quebra silenciosamente.

O verificador do V-STaR mitiga isso aprendendo a ranquear justificativas, mas o verificador é treinado no mesmo conjunto de rótulos. Ele pode aprender a preferir um raciocínio errado bem formatado em vez de uma incerteza honesta. O design mais seguro é combinar dados no estilo STaR com (a) modelos de recompensa supervisionados por processo (recompensando passos intermediários, não apenas respostas) e (b) avaliação OOD reservada que quebre atalhos simples.

### Comparação

| Método | Sinal de treinamento | Custo de inferência | Desperdício de dados | Modo de falha conhecido |
|---|---|---|---|---|
| STaR | manter (justificativa, resposta) se correta | 1x | descarta todas as justificativas incorretas | justificativas por atalho |
| STaR + racionalização | acima + novas tentativas com dica da resposta correta | 1x | menor | justificativas racionalizadas podem ser implausíveis |
| V-STaR | STaR + verificador DPO de ambas as classes | Nx (best-of-N) | mínimo | verificador pode reforçar erro confiante |
| Quiet-STaR | justificativa por token + peso de mistura | 1,5-3x | mínimo | ainda é gradiente condicionado à resposta |

### Onde isso se encaixa na stack de 2026

O STaR é antigo. Mas o padrão reaparece em todo lugar em 2025-2026. RL em problemas matemáticos verificáveis (DeepSeek-R1, Kimi-k1.5, o1) é o sinal de gradiente condicionado à resposta do STaR em grande escala. Modelos de recompensa de processo (Lightman et al., 2023; "Let's verify step by step" da OpenAI) são a alternativa supervisionada por processo. O AlphaEvolve (Lição 3) é o STaR para código, com um avaliador de programas em vez de um rótulo. A Darwin Godel Machine (Lição 4) é o STaR para o próprio *scaffolding* do agente.

Entender o STaR faz tudo isso fazer sentido. É o loop de autoaprimoramento mínimo viável.

```figure
reflection-loop
```

## Use na prática

`code/main.py` executa um loop STaR simulado em uma tarefa aritmética simples. Você pode observar:

- Como a acurácia sobe ao longo das rodadas de bootstrap.
- Como os atalhos entram sorrateiramente: o simulador inclui uma classe de justificativa "preguiçosa" que acerta a resposta 40% das vezes, mas generaliza mal. Observe se o STaR as mantém.
- Como um verificador (no estilo V-STaR) ajuda na inferência, mas não consegue podar completamente os atalhos introduzidos durante o treinamento.

## Entregue

`outputs/skill-star-loop-reviewer.md` ajuda você a auditar um pipeline proposto de raciocínio autoaprendido antes de treinar nele.

## Exercícios

1. Execute o simulador. Defina a frequência de atalhos para zero e depois para 0,4. Quanto a acurácia final diverge entre as duas execuções, mesmo que ambas atinjam >90% na distribuição de treinamento?

2. Adicione um teste OOD reservado ao simulador. Extraia problemas de uma distribuição diferente e avalie o modelo com bootstrap nos conjuntos dentro da distribuição e OOD. Quantifique a lacuna.

3. Leia a Seção 3 do artigo do Quiet-STaR (arXiv:2403.09629). Explique o token de "fim de pensamento" (*end-of-thought*) e a cabeça de peso de mistura (*mixing-weight head*) em três frases cada.

4. Compare o filtro manter-se-correto do STaR a uma alternativa supervisionada por processo que recompensa cada passo da justificativa de forma independente. Identifique a diferença no custo de rotulagem e a diferença plausível de qualidade.

5. Projete uma avaliação que capture justificativas por atalho em um modelo implantado. Ela não precisa ser perfeita — precisa quebrar os atalhos mais simples que um loop STaR reforçaria.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| STaR | "Self-Taught Reasoner" | Fazer fine-tuning em justificativas geradas pelo modelo que acertam as respostas; repetir |
| Racionalização | "Tentativa com dica" | Injetar a resposta correta e pedir novamente uma justificativa nos problemas em que o modelo base falha |
| V-STaR | "Verifier STaR" | Treinar um verificador com DPO em justificativas corretas e incorretas, usá-lo para seleção em tempo de inferência |
| Quiet-STaR | "Justificativas por token" | Gerar pensamentos ocultos em cada posição de token; misturar com a previsão de linha de base |
| Gradiente condicionado à resposta | "Sinal baseado em resultado" | O loop de treinamento recompensa respostas finais, não passos de raciocínio |
| Modelo de recompensa de processo | "Verificador em nível de passo" | Modelo de recompensa treinado na corretude por passo, não no resultado — contrasta com o STaR |
| Justificativa por atalho (*Shortcut rationale*) | "Resposta certa, raciocínio errado" | Uma justificativa que chega ao rótulo por meio de um padrão que não generaliza; o STaR mantém estas |

## Leitura adicional

- [Zelikman et al. (2022). STaR: Bootstrapping Reasoning With Reasoning](https://arxiv.org/abs/2203.14465) — o artigo original.
- [Hosseini et al. (2024). V-STaR: Training Verifiers for Self-Taught Reasoners](https://arxiv.org/abs/2402.06457) — adiciona um verificador DPO para seleção em tempo de inferência.
- [Zelikman et al. (2024). Quiet-STaR: Language Models Can Teach Themselves to Think Before Speaking](https://arxiv.org/abs/2403.09629) — justificativas internas por token.
- [Lightman et al. (2023). Let's Verify Step by Step](https://arxiv.org/abs/2305.20050) — modelos de recompensa de processo, o sinal de gradiente alternativo.
- [DeepSeek-R1 paper (arXiv:2501.12948)](https://arxiv.org/abs/2501.12948) — RL em tarefas verificáveis, STaR escalado para treinamento de fronteira.
