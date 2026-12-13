---
id: churn-model-system
title: Projete o sistema de churn, não o modelo de churn
card: system-design
kind: design
level: 2
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design]
tags: [churn, batch-inference, baselines, feedback-loop]
minutes: 20
lessons: [phases/02-ml-fundamentals/19-ml-system-design]
manuals: []
practice: []
cheatsheet: [ml-system-design]
related: [system-design/metric-layers-churn-auc, system-design/batch-vs-online-serving-choice, system-design/feedback-loop-clean-data]
updated: 2026-11-03
---

Uma empresa de assinatura com 2,000,000 de usuários quer reduzir o churn. O time de retenção pode enviar uma oferta de retenção para uma pequena parcela dos usuários toda noite. Projete o sistema ponta a ponta: a predição, a decisão, o modo de serving, os baselines, o rollout e os padrões em caso de falha. Declare a carga e os orçamentos assumidos.

## Short answer

A tarefa é classificação binária: a probabilidade de um usuário cancelar nos próximos 30 dias, para que o job noturno escolha os top 5 por cento para uma oferta. Pontuações noturnas para todo usuário combinam com inferência batch; o modelo de custo da lição precifica uma execução por dia sobre a base em menos de um dólar, enquanto um serviço online dimensionado para 40 QPS de pico custa $24.00 por dia por uma atualidade que ninguém precisa. O modelo precisa vencer a regra de dias ociosos por um ganho mínimo definido, ir ao ar via shadow e canary, e cair para essa regra quando algo falhar.

## Full answer

### Do objetivo para uma tarefa

| Pergunta | Resposta |
|---|---|
| O que é predito, para qual entidade | Cancelamento nos próximos 30 dias, por usuário |
| Qual decisão usa isso | O job noturno envia uma oferta para os top 5 por cento |
| Quando é necessário, com quais dados | Toda noite, com dados até aquela noite |
| Como sabemos que a decisão melhorou | Churn em 30 dias no grupo tratado versus um holdout aleatório |

### Carga e orçamentos

Entidades: 2,000,000 de usuários. Requisições: uma leitura de pontuação por visita do usuário. Atualidade: um dia serve bem, porque o job roda uma vez por noite. Orçamento de latência: uma leitura chave-valor no momento da requisição, poucos milissegundos. Custo: o plano batch sai a $0.91 por dia para uma execução sobre a base, contra $24.00 por dia para o mínimo de duas réplicas de um serviço online. Um híbrido pode pontuar novos usuários online na primeira visita, já que o batch não tem pontuação para eles até a próxima execução.

### Métricas e baselines

Offline: precisão nos top 5 por cento. Online: taxa de aceitação da oferta e parcela de usuários pontuados. Negócio: churn no grupo tratado versus holdout. Guardrails: custo da oferta por usuário salvo, taxa de descadastro. Três baselines: classe majoritária, que pontua zero em F1 porque nunca prevê churn; uma regra de um único atributo de dias ociosos ajustada nos dados de treino; e o processo atual. Na demo da lição o modelo atinge F1 de 0.564 contra a regra ajustada em 0.500, um ganho de 0.064 acima do mínimo de 0.02, então o modelo conquista seu lugar. Com features mais fracas a regra iria para produção no lugar dele.

### Dados

Rótulos vêm da tabela de cancelamentos, com atraso de 30 dias. Toda feature precisa existir no momento da pontuação; um motivo de cancelamento gravado depois do fato vaza o rótulo. Separe o período mais recente para o split de teste.

### Rollout

Shadow primeiro: pontue usuários em produção, registre em log, nunca aja. Depois canary: aja para uma parcela pequena, em geral 1 a 5 por cento, e amplie em etapas com chave de rollback. Depois um teste A/B contra o holdout para a métrica de negócio. Mantenha o modelo antigo implantado e troque o tráfego por configuração.

### Ciclo de feedback e falhas

Ofertas retêm alguns usuários, então no mês seguinte usuários de alto risco parecem fiéis e o modelo retreinado aprende que as features deles não preveem churn. Mantenha um holdout aleatório que nunca recebe a oferta e registre pontuação e decisão em cada linha. Padrões em falhas: um job noturno com falha serve as últimas boas pontuações por um tempo fixo e depois a regra; uma feature ausente assume seu padrão documentado e gera log; uma mudança brusca na distribuição das pontuações pausa ofertas automáticas e alerta uma pessoa.

## Follow-ups

- **Level 2:** Por que o baseline majoritário pontua zero? Expected: F1 conta predições positivas, e a classe majoritária é "fica", então não há nenhuma.
- **Level 2:** O time de retenção quer atualidade horária. O que muda? Expected: mais execuções por dia elevam o custo batch na mesma proporção, e o caminho online fica mais barato em algum ponto; precifique ambos com o modelo de custo.
- **Level 3:** Como evitar que o modelo aprenda as próprias intervenções? Expected: um holdout aleatório que nunca recebe ofertas, além de registro de pontuação e decisão para que o treino separe linhas influenciadas de linhas limpas.
- **Level 3:** Qual é o padrão seguro quando o serviço de modelo está fora durante a execução noturna? Expected: servir as últimas boas pontuações por uma janela fixa e depois cair para a regra de dias ociosos.

## Wrong answers

- "Sirva online para que as pontuações estejam sempre frescas." A decisão roda uma vez por noite; réplicas online custam mais por uma atualidade que o processo não consegue usar.
- "Use AUC como métrica offline." A decisão usa um único limiar; precisão na parcela contatada é a métrica que corresponde a ele.
- "Retreine mensalmente em todos os usuários." Usuários tratados carregam a intervenção nos rótulos; sem um holdout o modelo degrada a cada retreino.

## Taught in

A [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) precifica o job noturno de churn contra um serviço online, compara o modelo com seus baselines e lista os padrões em caso de falha.
