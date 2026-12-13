# Roteamento de Modelos como Primitiva de Redução de Custos

> Um broker dinâmico avalia cada requisição (tipo de tarefa, comprimento em tokens, similaridade de embeddings, confiança) e envia consultas simples para um modelo barato, escalando as complexas para um modelo de fronteira. Também chamado de *model cascading* (cascateamento de modelos). Estudos de caso em produção mostram redução de custos de 20-60% com iso-qualidade em implantações nos EUA/Reino Unido/UE; uma melhoria de 30% na eficiência de roteamento em SaaS de alto volume se traduz em economias anuais de seis dígitos. O contexto de 2026 é que os preços de inferência de LLMs para um nível fixo de capacidade caíram cerca de 10x ao ano (estimativa LLMflation da a16z); na camada GPT-4 a queda é mais lenta, de $20/M para ~$0,40/M (cerca de 50x) do final de 2022 até 2026. A maior parte da queda vem de stacks de serving melhores (Phase 17 · 04-09), não de hardware. O roteamento é como você converte essa queda de preço em margem sem regressão do produto. O modo de falha é a deriva do modelo barato (*cheap-model drift*): a rota empurra 40% para um modelo mais fraco, a qualidade cai 3-5% em tarefas de raciocínio e ninguém percebe por um trimestre. Proteja as rotas com métricas de qualidade online, não apenas conjuntos de avaliação offline.

**Tipo:** Learn
**Linguagens:** Python (stdlib, simulador didático de roteador em cascata)
**Pré-requisitos:** Phase 17 · 01 (Managed LLM Platforms), Phase 17 · 19 (AI Gateways)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar o cascateamento de modelos (*model cascading*): barato primeiro com verificação de confiança, escalando em caso de baixa confiança.
- Enumerar os quatro sinais de roteamento (classificação de tarefa, comprimento do prompt, similaridade de embeddings com conjunto conhecido como difícil, autoconfiança na primeira passagem).
- Calcular o custo combinado esperado (*blended cost*) na divisão de roteamento alvo e tolerância a perda de qualidade.
- Nomear a métrica de monitoramento de deriva (portão de qualidade online / *online quality gate*) que detecta o avanço silencioso do modelo barato.

## O problema

Seu serviço custa $80k/mês no GPT-5. Suas análises mostram que 70% das consultas são simples: "que horas são em Paris?", "reformule esta frase". Um modelo da classe Haiku resolve isso perfeitamente a 3% do custo. 30% precisam do raciocínio do GPT-5 — programação, matemática, planejamento em múltiplas etapas.

Se você rotear os 70% para o modelo barato e os 30% para o caro, sua conta cai ~65% com a mesma qualidade de produto. Isso é roteamento. O segredo é construir o broker sem regredir a qualidade.

## O conceito

### Quatro sinais de roteamento

1. **Classificação de tarefa**: simples/complexo/geração de código/matemática/chat. Pode ser um classificador baseado em regras, um LLM pequeno (classe Haiku a $0,25/M) ou similaridade de embeddings com buckets rotulados. Saída: rota = barato / balanceado / fronteira.

2. **Comprimento do prompt**: prompts >4K tokens frequentemente precisam de modelo de fronteira para manter coerência. Prompts <500 tokens geralmente não precisam.

3. **Similaridade de embeddings com conjunto conhecido como difícil**: se a consulta estiver próxima (cosseno > 0,88) de um bucket conhecido como difícil, escale diretamente para o modelo de fronteira.

4. **Autoconfiança na primeira passagem**: envie para o modelo barato; se os log-probs do modelo mostrarem baixa confiança OU ele recusar OU gerar linguagem evasiva (*hedging*), tente novamente no modelo de fronteira. Adiciona latência P95 em ~10% do tráfego, mas economiza 50%+ nos outros 90%.

### Três padrões

**Pre-route** (classificador antecipado): ~5-10ms de latência adicionada; o mais rápido no geral.

**Cascade** (barato primeiro, escala em baixa confiança): ~1,2x de latência mediana (execução barata mais verificação), ~2x nos casos escalados. Melhor piso de qualidade.

**Ensemble route** (executa barato e fronteira em paralelo para uma amostra, modelo de recompensa escolhe): maior qualidade, maior custo; use apenas para A/B crítico.

### Implementação

AI gateways (Phase 17 · 19) expõem roteamento. O LiteLLM tem configuração `router` com fallback e roteamento por custo. O Portkey tem guardrails + roteamento. O Kong AI Gateway tem roteamento baseado em plugins. O marketplace de modelos do OpenRouter expõe uma API de recomendação.

Open-source: RouteLLM (LMSYS), Prompt Mule. Comercial: Not Diamond.

### A curva de preços de 2026

| Classe do modelo | Final de 2022 | 2026 | Mudança |
|------------------|---------------|------|---------|
| Qualidade nível GPT-4 | ~$20/M | ~$0,40/M | 50x mais barato |
| Fronteira (GPT-5, Claude 4) | — | ~$3-10/M | nova camada |

A maior parte da melhoria é eficiência de serving — as lições centrais em Phase 17 · 04-09 transformadas em quedas de custo no lado do provedor. O roteamento permite capturar esses ganhos na camada de aplicação em vez de esperar que todos os seus usuários migrem para a camada barata.

### Deriva é o risco real

Sua rota envia 40% para o modelo barato. Ao longo de seis meses, a distribuição de tarefas muda (usuários ficam mais sofisticados, fazem perguntas mais longas). O roteador não percebe porque seu classificador foi treinado nos dados do Q1. A qualidade cai silenciosamente. Ninguém reclama alto o suficiente. Você descobre em um benchmark de concorrente que perdeu.

Proteja as rotas por métricas de qualidade online:

- Thumbs-up / thumbs-down do usuário por rota.
- LLM-judge automatizado em uma amostra reservada (5%) por rota.
- Taxa de escalonamento: se o cascade estiver subindo de rota >30%, o modelo barato está sendo sobre-roteado.
- Taxa de recusa por rota.

### Números que você deve lembrar

- Economia com roteamento em 2026 com iso-qualidade: 20-60% em estudos de caso.
- Queda de preço de LLMs em nível fixo de capacidade: ~10x ao ano (estimativa LLMflation da a16z); cerca de 50x no total na camada GPT-4 de 2022 a 2026.
- Nível GPT-4 2022 vs 2026: ~$20/M → ~$0,40/M.
- Impacto de latência do cascade: ~1,2x na mediana, ~2x nos casos escalados (~10% do tráfego).

```figure
model-cascade-router
```

## Use na prática

`code/main.py` simula pre-route, cascade e ensemble em uma carga de trabalho mista. Reporta custo combinado, perda de qualidade e taxa de escalonamento.

## Entregue

Esta lição produz `outputs/skill-router-plan.md`. Dados a carga de trabalho e o orçamento de qualidade, escolhe um padrão de roteamento e sinais.

## Exercícios

1. Execute `code/main.py`. Em qual piso de acurácia o cascade supera o pre-route?
2. Sua base de usuários é 30% enterprise (consultas complexas), 70% plano gratuito (simples). Projete a divisão de roteamento. Qual métrica online a protege?
3. Uma rota reduz a qualidade em 2%, mas economiza 40%. Isso deve ir para produção? Depende do produto — argumente os dois lados.
4. Implemente uma verificação de confiança usando logprobs das APIs da OpenAI / Anthropic. Com qual limiar você começa?
5. Ao longo de seis meses, a taxa de escalonamento sobe de 8% para 22%. Diagnostique três causas e a correção para cada uma.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Model routing | "broker de custo" | Escolha dinâmica de modelo por requisição |
| Model cascade | "barato-primeiro escala" | Executa barato, cai para fronteira em baixa confiança |
| Pre-route | "classifica antes" | Classificador antecipado; sem reexecução |
| Ensemble route | "escolha em paralelo" | Executa múltiplos, modelo de recompensa escolhe o melhor |
| Escalation rate | "% que subiu de rota" | Fração das requisições do cascade que escalaram |
| RouteLLM | "roteador do LMSYS" | Biblioteca de roteador OSS |
| Not Diamond | "roteador comercial" | Produto SaaS de roteamento de modelos |
| Drift | "avanço do barato" | Mudança de distribuição sem o roteador perceber |
| Online quality gate | "verificação ao vivo" | LLM-judge automatizado amostrando tráfego ao vivo |

## Leitura complementar

- [AbhyashSuchi — Model Routing LLM 2026 Best Practices](https://web.archive.org/web/20260413143335/https://abhyashsuchi.in/model-routing-llm-2026-best-practices/)
- [Lukas Brunner — Rise of Inference Optimization 2026](https://dev.to/lukas_brunner/the-rise-of-inference-optimization-the-real-llm-infra-trend-shaping-2026-4e4o)
- [RouteLLM paper / code](https://github.com/lm-sys/RouteLLM)
- [Not Diamond — model routing](https://www.notdiamond.ai/)
- [OpenRouter](https://openrouter.ai/) — gateway multi-modelo com primitivas de roteamento.
