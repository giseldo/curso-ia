# Shadow Traffic, Canary Rollout e Implantação Progressiva para LLMs

> Rollouts de LLMs combinam as partes mais difíceis da implantação de software: ausência de testes unitários, modos de falha difusos e sinais atrasados. A sequência é: (1) modo shadow — duplica requisições de produção para o modelo candidato, registra e compara com zero impacto ao usuário; captura problemas óbvios de distribuição, mas não é garantia de qualidade; (2) canary rollout — deslocamento progressivo de tráfego 10% → 25% → 50% → 75% → 100% com portões (*gates*) em cada etapa; acompanhe percentis de latência, custo/requisição, taxa de erro/recusa, distribuição de comprimento de saída e taxa de feedback do usuário; (3) testes A/B para alternativas distintas após a confirmação de estabilidade. O não determinismo é irredutível — até 15% de variação de acurácia entre execuções com entradas idênticas devido à não associatividade de ponto flutuante em GPU somada à variância do tamanho de batch. O custo é uma variável, não uma constante — um modelo 20% melhor pode ser 3x mais caro por chamada. A velocidade de rollback é decisiva: se o rollback exigir redeploy, você é lento demais. A política vive em configuração/flags; o modelo vive no registry com digests fixados (*pinned digests*); rollback = inverter política + reverter limiar + fixar modelo antigo em segundos.

**Tipo:** Learn
**Linguagens:** Python (stdlib, simulador didático de progressão canary)
**Pré-requisitos:** Phase 17 · 13 (Observability), Phase 17 · 21 (A/B Testing)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir modo shadow (comparação sem impacto), canary (tráfego ao vivo progressivo) e A/B (comparação após confirmação de estabilidade).
- Enumerar cinco métricas canary específicas de LLM (latência, custo/requisição, erro/recusa, distribuição de comprimento de saída, feedback do usuário).
- Explicar por que o não determinismo de LLMs (até 15%) muda o que significa "estável" em um rollout.
- Projetar um caminho de rollback que leve segundos (inversão de política) e não horas (redeploy).

## O problema

Você coloca um novo modelo em produção. Avaliações offline mostram ganho de 3% em acurácia. Você liga em produção. Em 24 horas, o custo sobe 40%, o thumbs-down dos usuários sobe 8% e três chamados de clientes relatam "respostas estranhas". Você faz rollback. O redeploy leva 3 horas. Seu fim de semana está arruinado.

Cada parte disso era evitável. O modo shadow teria capturado o pico de 40% no custo antes de qualquer usuário ver. O canary teria parado em 10% quando o thumbs-down mudou. O rollback por policy-flag teria levado 30 segundos. A disciplina é o que preenche a lacuna entre "avaliações offline parecem boas" e "usuários reais estão felizes".

## O conceito

### Modo shadow

O candidato recebe as mesmas requisições que a produção; as saídas são registradas, não retornadas aos usuários. Zero impacto ao usuário. Registre:

- Conteúdo da saída (diff contra a produção).
- Contagem de tokens (delta de custo).
- Latência.
- Recusa e erro.

Captura: explosões de custo, regressões de comprimento, mudanças óbvias de recusa, erros graves. NÃO captura: delta de qualidade que os usuários perceberiam. Shadow é um teste de fumaça (*smoke test*), não um teste de qualidade.

### Canary rollout

Deslocamento progressivo de tráfego com portões (*gates*). Progressão típica: 1% → 10% → 25% → 50% → 75% → 100%. Avalie 5 métricas em cada etapa:

1. **Percentis de latência** — P50, P95, P99. Violação: canary tem P99 > 1,5x a linha de base.
2. **Custo por requisição** — $ combinado. Violação: >20% acima da linha de base.
3. **Taxa de erro / recusa** — 5xx mais recusas explícitas. Violação: 2x a linha de base.
4. **Distribuição de comprimento de saída** — média + P99. Violação: deslocamento distribucional.
5. **Taxa de feedback do usuário** — thumbs-down / abertura de chamados. Violação: 1,5x a linha de base.

### Não determinismo é a nova variância

Entradas idênticas produzem saídas não idênticas. Motivos:

- Não associatividade de FP em GPU (ordem de redução de ponto flutuante varia por batch).
- Variância do tamanho de batch (mesmo prompt em um batch de 128 vs batch de 16).
- Amostragem (temperatura > 0).

Medido: até 15% de variação de acurácia entre execuções em conjuntos de avaliação idênticos. "Estável" em um rollout significa que as métricas estão dentro da variância esperada, não idênticas à linha de base. Defina portões acima do piso de ruído.

### Custo é uma variável

Um modelo 20% melhor pode ser 3x mais caro por chamada. Custo/requisição é um dos cinco portões. Lançar um modelo "melhor" que quebra a economia unitária é um caso de rollback.

### Rollback é a arma

- Policy flag (sistema de feature flags): inverta a porcentagem na configuração; leva segundos.
- Fixação de modelo (digest do registry): modelo fixado não atualiza automaticamente.
- Rollback = reverter flag + definir digest fixado para o anterior. Segundos, não horas.

Se o seu stack exige redeploy para fazer rollback, corrija isso antes de lançar.

### Ferramentas

**Argo Rollouts** / **Flagger** — controladores de entrega progressiva em Kubernetes. Integram-se com roteamento ponderado do Istio/Linkerd.

**Roteamento ponderado do Istio** — divisão de tráfego no nível de service-mesh.

**KServe / Seldon Core** — serving de modelos com canary embutido.

**Feature flags** — LaunchDarkly, Flagsmith, Unleash. Inversão no nível de política, sem redeploy.

### Cadência de métricas

Portões canary verificam a cada 5-15 minutos dependendo do volume de tráfego. 1% de 1.000 req/min (10 req/min para o canary) dá 50-150 pontos de dados por janela de 5-15 minutos — suficiente para latência, mas ruidoso para feedback do usuário. 10% dá ~10x mais. As progressões devem pausar tempo suficiente para acumular amostras em cada etapa.

### A etapa A/B é opcional

Se o novo modelo for distintamente diferente (comportamento diferente, curva de custo diferente, tom diferente), faça teste A/B em 50% após o canary passar. Se for apenas uma versão aprimorada do mesmo comportamento, pule para 100% quando os portões canary passarem. Aprimorado significa que a avaliação offline mostrou o ganho. Os portões canary não medem conclusão de tarefa, então pular confia na avaliação para isso.

### Números que você deve lembrar

- Progressão canary: 1% → 10% → 25% → 50% → 75% → 100%.
- Teto de não determinismo: até 15% de variância entre execuções em entradas idênticas.
- Cinco métricas canary: latência, custo, erro/recusa, comprimento de saída, feedback do usuário.
- Portão de custo: >20% acima da linha de base é violação.
- Rollback: segundos, não horas.

```figure
i4-canary-ramp
```

## Use na prática

`code/main.py` simula um canary rollout com regressões injetadas. Reporta em qual estágio o rollout para e qual portão disparou.

## Entregue

Esta lição produz `outputs/skill-rollout-runbook.md`. Dados modelo candidato, linha de base e tolerância a risco, projeta o plano shadow→canary→100%.

## Exercícios

1. Execute `code/main.py`. Injete uma regressão de custo de 25%. Em qual estágio o canary para?
2. Seu novo modelo tem ganho de 3% de acurácia offline, mas custo/requisição é +18%. Deve ir para produção? Depende da política — escreva ambos os caminhos.
3. Projete um rollback que leve menos de 60 segundos ponta a ponta. Liste a infraestrutura necessária.
4. O não determinismo mostra ±7% na sua avaliação. Defina portões canary para não gerar falso alarme. Quais multiplicadores você usa?
5. O modo shadow captura um pico de 40% no custo antes do canary. Escreva a regra de alerta que dispara no shadow.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Shadow mode | "duplicar para o novo" | Envio sem impacto para o candidato apenas para registro |
| Canary | "tráfego progressivo" | Rollout gradual exposto a usuários com portões |
| Gates | "checagens de rollout" | Limiares de métricas que bloqueiam a progressão |
| Non-determinism | "variância de LLM" | Diferenças irredutíveis entre execuções |
| Policy flag | "rollback por flag" | Rollback no nível de configuração, segundos e não horas |
| Model pin | "digest do registry" | Referência imutável a uma versão de modelo |
| Argo Rollouts | "progressivo no K8s" | Controlador de canary/rollback nativo de Kubernetes |
| KServe | "inferência K8s" | Serving de modelos com primitivas de canary |
| Istio weighted | "divisão no mesh" | Divisor de tráfego no service-mesh |

## Leitura complementar

- [TianPan — Releasing AI Features Without Breaking Production](https://tianpan.co/blog/2026-04-09-llm-gradual-rollout-shadow-canary-ab-testing)
- [MarkTechPost — Safely Deploying ML Models](https://www.marktechpost.com/2026/03/21/safely-deploying-ml-models-to-production-four-controlled-strategies-a-b-canary-interleaved-shadow-testing/)
- [APXML — Advanced LLM Deployment Patterns](https://apxml.com/courses/mlops-for-large-models-llmops/chapter-4-llm-deployment-serving-optimization/advanced-llm-deployment-patterns)
- [Argo Rollouts docs](https://argo-rollouts.readthedocs.io/)
- [Flagger docs](https://docs.flagger.app/)
