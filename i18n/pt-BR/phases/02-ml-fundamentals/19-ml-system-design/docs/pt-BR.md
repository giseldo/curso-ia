# Design de Sistemas de ML — Do Problema ao Modelo em Produção

> Um modelo é uma parte de um sistema. O design decide o que o modelo prevê, quem age sobre ele, quanto custa e o que acontece quando ele falha.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 2, Lições 09 (Avaliação de Modelos) e 13 (Pipelines de ML)
**Tempo:** ~110 minutos

## Objetivos de aprendizagem

- Enquadrar um problema de negócio como uma tarefa de ML com uma previsão, uma decisão que a utiliza e uma razão pela qual regras não são suficientes
- Separar métricas offline, online, de negócio e de proteção (guardrail), e comparar cada modelo contra baselines triviais e heurísticas
- Estimar o custo diário, a latência e a obsolescência (staleness) de inferência em lote (batch) e online a partir de números de tráfego
- Escolher um padrão de lançamento (shadow, canary, teste A/B) e um padrão seguro (safe default) para cada modo de falha
- Identificar loops de feedback nos quais o modelo altera os dados que treinam sua próxima versão
- Escrever um documento de design de ML e pontuá-lo contra um checklist fixo

## O problema

Uma empresa de assinaturas pede "um modelo de churn". Um cientista de dados treina um classificador gradient-boosted e relata uma AUC de 0.91. Três meses depois, ninguém o usa.

As razões não têm nada a ver com o algoritmo. Ninguém decidiu qual ação uma pontuação dispara. As pontuações chegam uma vez por semana, mas a equipe de retenção liga para os clientes todos os dias. O rótulo veio de uma tabela de cancelamentos que também armazenava o motivo do cancelamento, então uma feature continha a resposta. Ninguém comparou o modelo com a regra que a equipe de suporte já usava: ligar para qualquer pessoa inativa por duas semanas.

Cada uma dessas falhas aconteceu antes do início do treinamento. São falhas de design, e um documento de design de uma página pergunta sobre cada uma delas. Esta lição ensina as decisões desse documento. Você constrói um kit de ferramentas que precifica inferência em lote e online, compara um modelo com seus baselines e pontua um documento de design contra um checklist.

## O conceito

### De uma meta de negócio a uma tarefa de ML

Uma meta de negócio não é uma tarefa de ML. Você a transforma em uma com quatro perguntas:

1. O que exatamente o modelo prevê e para qual entidade (usuário, pagamento, loja, item)?
2. Qual decisão usa a previsão e quem ou o que toma essa decisão?
3. Quando a previsão é necessária e quais dados existem nesse momento?
4. Como você saberá que a decisão melhorou?

| Meta de negócio | Previsão | Decisão que a utiliza | Tarefa de ML |
|---|---|---|---|
| Reduzir churn | Probabilidade de um usuário cancelar nos próximos 30 dias | Enviar uma oferta de retenção para os top 5% todas as noites | Classificação binária |
| Cortar perdas com fraude | Probabilidade de um pagamento ser fraude | Aprovar, revisar ou bloquear em até 100 ms | Classificação binária |
| Manter prateleiras abastecidas | Unidades vendidas por loja por dia na próxima semana | Quantidade de pedido para cada loja | Previsão (Forecasting) |
| Mostrar itens relevantes | Pontuação de relevância para um par (usuário, item) | Ordem dos itens no feed | Ranqueamento (Ranking) |

A segunda coluna precisa de mais cuidado. "Prever churn" deixa o horizonte, a entidade e a ação em aberto. "Prever se este usuário cancela nos próximos 30 dias, para que o job desta noite possa escolher quem recebe uma oferta" fixa todos os três.

### Quando não usar ML

A Regra #1 nas Regras de Machine Learning do Google diz para não ter medo de lançar um produto sem machine learning. Machine learning precisa de dados, e uma heurística simples muitas vezes leva você parte do caminho. Não use ML nestes casos:

- Uma regra curta atinge a meta e permanece correta. Uma regra é mais barata de executar, testar e explicar.
- Você não tem rótulos e nenhuma forma prática de coletá-los.
- Ninguém age sobre a previsão, então uma previsão melhor não muda nada.
- Os dados que existem no momento da previsão não contêm o sinal.
- Um erro é inaceitável e nenhuma pessoa pode verificar a saída.
- Construir e operar o sistema custa mais do que as melhores decisões valem.

Quando uma regra fica longa e frágil, o ML começa a valer a pena. A Regra #3 do mesmo guia prefere ML a uma heurística complexa, porque um modelo aprendido é mais fácil de atualizar e manter.

### Três camadas de métricas

Você mede um sistema de ML em três camadas, além de um conjunto de limites:

| Camada | Quando você pode medir | Exemplo de churn |
|---|---|---|
| Métrica offline | Antes do lançamento, em dados passados retidos | F1 no limiar da oferta, precisão nos top 5% |
| Métrica online | Durante o lançamento, em tráfego ao vivo | Taxa de aceitação da oferta, parcela de usuários pontuados, distribuição de pontuações |
| Métrica de negócio | Semanas após o lançamento, com um experimento | Taxa de churn de 30 dias no grupo tratado versus um grupo de controle |
| Métrica de proteção (Guardrail) | O tempo todo | Custo da oferta por usuário salvo, taxa de cancelamento de inscrição, latência p99 |

```mermaid
flowchart LR
    A[Métrica offline<br/>dados retidos] --> B[Métrica online<br/>tráfego ao vivo]
    B --> C[Métrica de negócio<br/>resultado do experimento]
    G[Guardrails<br/>não podem piorar] -.-> B
    G -.-> C
```

As camadas frequentemente discordam. Uma métrica offline pontua dados passados, e o passado não continha o seu modelo. Uma métrica online depende de como as pessoas reagem à decisão. Uma métrica de negócio se move lentamente e carrega ruído de todo o resto na empresa.

Escolha a métrica offline que corresponde à decisão. Se o job contata os top 5% dos usuários, meça a precisão nos top 5%. A AUC faz a média sobre todos os limiares, incluindo limiares que você nunca usa. A Regra #2 do mesmo guia diz para projetar e implementar métricas primeiro, antes de decidir o que o sistema de ML fará.

### Baselines

Um valor de métrica não significa nada sozinho. Um F1 de 0.56 é bom se a melhor alternativa atinge 0.30 e ruim se uma regra atinge 0.60. Compare cada modelo com três tipos de baseline:

- **Baseline trivial.** Sempre prever a classe majoritária, ou sempre prever a média do treinamento. Usamos essa verificação na lição de avaliação de modelos.
- **Baseline heurístico.** Uma regra do conhecimento de domínio, ou um limiar de uma única feature que você ajusta nos dados de treinamento.
- **Sistema atual.** O que quer que tome a decisão hoje, mesmo quando é uma pessoa com uma planilha.

O ganho (lift) é a pontuação do modelo menos a pontuação do baseline mais forte. Defina um ganho mínimo antes de olhar os resultados e torne-o grande o suficiente para pagar pelo sistema extra. O baseline trivial geralmente é fraco. O baseline heurístico é o difícil de vencer.

### Requisitos de dados e rótulos

Responda a estas perguntas antes de treinar:

- **Fonte do rótulo.** Qual tabela ou evento define o rótulo e quem é o responsável por ela?
- **Atraso do rótulo (Label delay).** Quanto tempo após a previsão o resultado verdadeiro chega? Estornos de fraude podem chegar semanas após o pagamento. Rótulos de churn chegam ao final do horizonte de 30 dias.
- **Qualidade do rótulo.** Quem atribui o rótulo e com que frequência ele está errado?
- **Disponibilidade no momento da previsão.** Cada feature existe no momento da previsão? Uma feature que o sistema grava após o resultado vaza o rótulo para o treinamento.
- **Volume por classe.** Quantos exemplos positivos existem? Duzentos positivos limitam você a modelos simples.
- **Divisão temporal.** Separe o período mais recente. Dividimos os dados por tempo na lição de séries temporais pelo mesmo motivo.

### Orçamentos de latência, vazão e custo

Três números limitam todo design de inferência (serving):

- **Orçamento de latência.** A latência p99 é o tempo abaixo do qual permanecem 99 de cada 100 requisições. Uma verificação de pagamento pode precisar de 50 ms. Um relatório noturno pode levar horas.
- **Vazão de pico (Peak throughput).** Dimensione o sistema para o minuto mais movimentado, não para a média diária. O QPS de pico costuma ser várias vezes a média.
- **Orçamento de custo.** Expresse-o em dólares por dia ou dólares por 1000 previsões, para que você possa comparar designs.

A lei de Little conecta os dois primeiros. O número de requisições em andamento é igual à vazão vezes a latência. A 400 requisições por segundo e 50 ms cada, 20 requisições estão em andamento a qualquer momento.

### Inferência em lote (Batch) versus inferência online

Existem duas maneiras básicas de servir previsões:

- **Inferência em lote (Batch).** Um job agendado pontua cada entidade e grava as pontuações em uma tabela ou em um armazenamento chave-valor. A aplicação lê a pontuação armazenada no momento da requisição.
- **Inferência online.** A aplicação envia as features para um serviço de modelo no momento da requisição e aguarda a pontuação.

| Propriedade | Batch | Online |
|---|---|---|
| Atualidade (Freshness) | Tão antiga quanto a última execução, mais o tempo de execução | Usa os dados da requisição |
| Latência da requisição | Uma leitura chave-valor, poucos ms | Busca de features mais tempo do modelo |
| Direcionador de custo | Número de entidades vezes execuções por dia | Réplicas dimensionadas para o QPS de pico |
| Novas entidades | Sem pontuação até a próxima execução | Pontuada na primeira requisição |
| Quando quebra | Pontuações antigas continuam legíveis | Requisições falham ou dão timeout |

O kit de ferramentas desta lição precifica ambos. O custo em lote cresce com o número de entidades e com o número de execuções por dia. Um limite de obsolescência mais curto significa mais execuções. O custo online cresce com o tráfego de pico, porque você paga por réplicas ociosas entre os picos. Um job em lote que leva uma hora não pode atender a um limite de obsolescência inferior a uma hora a nenhum preço.

Um design híbrido é comum. Um job em lote noturno pontua usuários conhecidos, e um caminho online pontua novos usuários e requisições que precisam de dados recentes.

### Padrões de implantação (Deployment patterns)

Um novo modelo chega aos usuários em estágios:

1. **Shadow.** O novo modelo recebe uma cópia do tráfego ao vivo. O sistema registra suas previsões e nunca as usa. Você compara latência, taxa de erro e distribuição de previsões com o modelo atual.
2. **Canary.** O novo modelo toma decisões reais para uma pequena parcela do tráfego, geralmente de 1 a 5 por cento. Você amplia a parcela em etapas e faz rollback quando um guardrail quebra.
3. **Teste A/B.** Uma divisão aleatória de usuários vê cada modelo. Você mede a métrica de negócio com um teste estatístico e precisa de tráfego suficiente e tempo suficiente para ver a diferença.

Cada estágio precisa de um rollback que leve minutos. Mantenha a versão antiga do modelo implantada e troque o tráfego via configuração. A fase de serving de LLMs aborda os mesmos três padrões para modelos de linguagem na [lição de shadow e canary](../../../17-infrastructure-and-production/20-shadow-canary-progressive/docs/en.md) e na [lição de testes A/B](../../../17-infrastructure-and-production/21-ab-testing-llm-features/docs/en.md).

### Loops de feedback

Um loop de feedback existe quando as decisões do modelo alteram os dados que treinam sua próxima versão. Sculley et al. listam loops de feedback diretos e ocultos entre as principais fontes de dívida técnica em sistemas de ML. Três casos comuns:

- **Intervenções escondem o rótulo.** Um modelo de churn envia ofertas, e as ofertas mantêm alguns usuários. No mês seguinte, usuários de alto risco parecem fiéis, e o modelo retreinado aprende que suas features não preveem churn.
- **Ações bloqueadas não têm resultado.** Um modelo de fraude bloqueia um pagamento, então esse pagamento nunca recebe um rótulo de estorno. Modelos retreinados veem menos exemplos de fraude da região bloqueada.
- **Exposição limita o feedback.** Um modelo de ranqueamento mostra seus principais itens, então apenas esses itens coletam cliques.

As correções compartilham uma ideia: mantenha alguns dados que o modelo não influenciou. Separe um pequeno grupo aleatório que nunca recebe a intervenção. Dê a uma pequena parcela do tráfego uma decisão aleatória. Registre a pontuação e a decisão com cada exemplo, para que o treinamento posterior possa distinguir dados influenciados de dados limpos.

### Modos de falha e padrões seguros (safe defaults)

Cada parte do sistema falha mais cedo ou mais tarde. Decida a ação padrão para cada falha no design, não durante o incidente:

| Falha | Resultado sem um plano | Padrão seguro |
|---|---|---|
| Serviço do modelo dá timeout | A requisição falha | Usar o baseline heurístico |
| Job em lote noturno falha | Pontuações somem ou ficam velhas | Servir as últimas boas pontuações por um tempo fixo, depois a regra |
| Feature ausente ou fora da faixa | O modelo pontua entrada ruim | Usar o valor padrão documentado e registrar o evento |
| Nova entidade sem histórico | Nenhuma pontuação existe | Usar a regra ou a média da população |
| Distribuição de pontuações muda subitamente | Decisões erradas em escala | Pausar ações automáticas e alertar uma pessoa |

O baseline heurístico da sua seção de métricas também é o padrão para a maioria das falhas, portanto construa-o primeiro.

### O documento de design

O documento de design registra cada decisão acima em um só lugar, antes do início do treinamento. O verificador nesta lição pontua uma versão JSON dele. Seis itens bloqueiam uma revisão, porque cada um torna o sistema inseguro ou inútil:

| Seção | Pergunta que responde | Bloqueante |
|---|---|---|
| Problema | O que é previsto, qual decisão o utiliza e por que regras não são suficientes? | A decisão |
| Métricas | Quais métricas offline, online, de negócio e de guardrail se aplicam? | A métrica de negócio |
| Baselines | Quais baselines triviais, heurísticos e do sistema atual se aplicam? | Um baseline heurístico ou atual |
| Dados | De onde vêm os rótulos, com quanto atraso, e cada feature existe no momento da previsão? | Sem vazamento |
| Orçamentos e serving | Quais limites de latência, QPS de pico, custo e obsolescência se aplicam, e qual modo de serving os atende? | Não |
| Rollout | Quais estágios shadow, canary e A/B se aplicam, e como você faz rollback? | Shadow ou canary, mais rollback |
| Loops de feedback | Como o modelo pode alterar seus próprios dados futuros e o que mantém dados limpos? | Não |
| Modos de falha | Qual é a ação padrão para cada falha? | Um padrão para cada falha |
| Monitoramento | O que você observa após o lançamento? | Não |

```figure
mlprod-serving-cost
```

## Construa na prática

O código em `code/main.py` usa apenas a biblioteca padrão. Ele possui três ferramentas: um modelo de custo de serving, um comparador de baselines e um verificador de documento de design.

### Passo 1: Descrever a carga de trabalho e os preços

Uma carga de trabalho (`Workload`) armazena os números de tráfego e os orçamentos. Um modelo de custo (`CostModel`) armazena os preços. Os preços são números redondos para o exercício, não cotações de fornecedores.

```python
@dataclass(frozen=True)
class Workload:
    name: str
    entities: int
    requests_per_day: int
    peak_qps: float
    max_staleness_hours: float
    latency_budget_ms: float


@dataclass(frozen=True)
class CostModel:
    batch_dollars_per_million: float = 0.40
    batch_job_hours: float = 1.0
    lookup_dollars_per_million: float = 0.25
    lookup_latency_ms: float = 4.0
    replica_dollars_per_hour: float = 0.50
    replica_qps: float = 200.0
    min_replicas: int = 2
    online_latency_ms: float = 35.0
```

### Passo 2: Precificar o serving em lote e online

Um job em lote deve terminar dentro do limite de obsolescência. O tempo entre execuções é o limite menos o tempo do job. Cada execução pontua todas as entidades, quer alguém peça por aquela pontuação ou não.

```python
def batch_plan(workload: Workload, costs: CostModel) -> ServingPlan:
    refresh_hours = workload.max_staleness_hours - costs.batch_job_hours
    if refresh_hours <= 0:
        return ServingPlan(
            "batch", False, math.inf, costs.lookup_latency_ms, math.inf, 0.0,
            "staleness limit is shorter than one batch job",
        )
    runs_per_day = 24.0 / refresh_hours
    predictions = workload.entities * runs_per_day
    dollars = (
        predictions / 1e6 * costs.batch_dollars_per_million
        + workload.requests_per_day / 1e6 * costs.lookup_dollars_per_million
    )
    ...
```

O serving online paga por réplicas suficientes para lidar com o pico, com um mínimo de duas para disponibilidade:

```python
def online_plan(workload: Workload, costs: CostModel) -> ServingPlan:
    replicas = max(costs.min_replicas, math.ceil(workload.peak_qps / costs.replica_qps))
    dollars = replicas * costs.replica_dollars_per_hour * 24.0
    feasible = costs.online_latency_ms <= workload.latency_budget_ms
    ...
```

`choose_serving` mantém os planos que atendem aos limites de latência e obsolescência e retorna o mais barato. Ele retorna `None` quando nenhum plano se encaixa, o que indica que você deve alterar os orçamentos.

### Passo 3: Comparar um modelo com seus baselines

O comparador pontua o modelo e cada baseline com a mesma métrica. Ele mede o ganho contra o baseline mais forte, não o mais fraco.

```python
def compare_to_baselines(
    y_true: list,
    model_pred: list,
    baselines: dict[str, list],
    metric,
    metric_name: str,
    higher_is_better: bool = True,
    min_lift: float = 0.02,
) -> BaselineReport:
    if not baselines:
        raise ValueError("a model needs at least one baseline")
    scores = {name: metric(y_true, pred) for name, pred in baselines.items()}
    pick = max if higher_is_better else min
    best_name = pick(scores, key=scores.get)
    model_score = metric(y_true, model_pred)
    lift = model_score - scores[best_name] if higher_is_better else scores[best_name] - model_score
    return BaselineReport(metric_name, {"model": model_score, **scores}, best_name, lift, min_lift)
```

O baseline heurístico é uma regra de uma única feature. `fit_rule` testa cada valor da feature como um limiar nos dados de treinamento e mantém o limiar com o melhor F1. A demonstração treina uma pequena regressão logística em dados sintéticos de churn e a compara com três baselines.

### Passo 4: Pontuar um documento de design

Cada item do checklist possui uma chave, um peso, uma flag bloqueante, uma mensagem e uma função de verificação. Um item bloqueante tem peso 2.

```python
CheckItem("decision", 2, True, "name the action that uses each prediction", lambda d: _text(d, "problem.decision")),
CheckItem("baselines", 2, True, "add a heuristic or current-system baseline", check_baselines),
CheckItem("no_leakage", 2, True, "confirm every feature exists at prediction time",
          lambda d: get_path(d, "data.features_available_at_prediction_time") is True),
CheckItem("serving_fit", 1, False, "pick a serving mode that meets the staleness, latency, and cost budgets",
          check_serving_fit),
```

`check_serving_fit` reutiliza o modelo de custo. Ele lê os números de carga de trabalho do documento e precifica o modo escolhido. A verificação falha quando esse modo não atende ao limite de obsolescência, ao orçamento de latência ou ao orçamento de custo diário. Um documento que diz "batch" com um limite de obsolescência de três minutos falha nesta verificação. O modelo de custo não tem plano híbrido, então um documento que diz "hybrid" falha nesta verificação até que você adicione esse plano no Exercício 1.

`review_design_doc` soma os pesos dos itens aprovados e divide pelo total. O veredito é "ready for review" apenas quando a pontuação atinge 0.85 e nenhum item bloqueante falha.

### Passo 5: Executar

```bash
python3 code/main.py
npx tsx code/main.ts
```

```console
nightly churn scores
  ok batch        $0.91/day      4 ms  1.0 runs per day over 2,000,000 entities
  ok online      $24.00/day     35 ms  2 replicas sized for 40 peak QPS
  choose: batch

feed ranking, 2-hour freshness
  ok batch       $48.50/day      4 ms  24.0 runs per day over 5,000,000 entities
  ok online      $24.00/day     35 ms  2 replicas sized for 120 peak QPS
  choose: online

=== Model versus baselines (churn, metric F1) ===
  model                    0.564
  days_idle > 12.8688      0.500
  random at base rate      0.232
  majority class           0.000
  model beats the strongest baseline (days_idle > 12.8688) by +0.064
```

O baseline majoritário pontua 0 em F1, porque nunca prevê churn. A regra ajustada é o verdadeiro concorrente. O modelo a vence por 0.064, então o modelo conquista seu lugar. Com features mais fracas a regra pode vencer, e então a regra é o sistema certo para implantar.

A revisão do documento de design imprime o documento fraco com seis itens bloqueantes e o documento completo com pontuação de 1.00. Passe um caminho para revisar seu próprio documento:

```bash
python3 code/main.py my_design_doc.json
npx tsx code/main.ts my_design_doc.json
```

## Use na prática

Cada parte do kit de ferramentas mapeia para ferramentas que equipes usam em produção.

**Baselines.** O scikit-learn fornece os baselines triviais como estimadores, para que se encaixem no mesmo pipeline do modelo:

```python
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.metrics import f1_score

majority = DummyClassifier(strategy="most_frequent").fit(X_train, y_train)
base_rate = DummyClassifier(strategy="stratified", random_state=0).fit(X_train, y_train)
mean_value = DummyRegressor(strategy="mean").fit(X_train, y_reg_train)

print(f1_score(y_test, majority.predict(X_test)))
```

`most_frequent` corresponde a `majority_baseline`, e `stratified` corresponde a `base_rate_baseline`. O scikit-learn não tem baseline heurístico, porque a heurística vem do seu domínio.

**Batch serving.** Um agendador de fluxos de trabalho como Apache Airflow ou Dagster executa o job de pontuação. O job grava pontuações em uma tabela de warehouse ou em um armazenamento chave-valor como Redis ou DynamoDB.

**Online serving.** Servidores de modelos como KServe, BentoML, NVIDIA Triton e TorchServe envolvem um modelo atrás de um endpoint HTTP ou gRPC. Um serviço web simples com um modelo carregado também funciona para modelos pequenos.

**Rollouts.** Ferramentas de Kubernetes como Argo Rollouts dividem o tráfego para lançamentos canary. Plataformas de experimentos como GrowthBook e Statsig atribuem usuários a grupos A/B e calculam as estatísticas.

**Revisão de design.** Breck et al. publicaram o ML Test Score, uma rubrica de 28 testes e necessidades de monitoramento para sistemas de ML em produção. Nosso verificador é menor. Ele faz as perguntas de design que vêm antes desses testes.

## Entregue

Esta lição produz `outputs/skill-ml-design-review.md`. A skill revisa um documento de design de ML seção por seção e nomeia as lacunas bloqueantes primeiro. Ela também verifica a escolha de serving com a aritmética de custo em lote e online desta lição.

## Exercícios

1. Adicione um plano híbrido a `choose_serving`. Pontue usuários conhecidos em lote e novos usuários online. Compare seu custo diário.
2. Altere os dados de churn até que o modelo não vença mais a regra. Relate a menor alteração de coeficiente que remove o ganho.
3. Adicione um item `budgets.max_dollars_per_1k_predictions` ao checklist. Escreva um teste que falhe sem ele.
4. Escreva um documento de design JSON para uma verificação de fraude de pagamento. Execute o verificador e corrija cada item bloqueante.
5. Simule o loop de feedback de churn. Remova os rótulos dos usuários que receberam uma oferta, retreine e meça a mudança no F1.

## Termos-chave

| Termo | O que dizem | O que significa |
|-------|-------------|-----------------|
| Tarefa de ML | "Construir um modelo de churn" | Um alvo de previsão, uma entidade, um horizonte e a decisão que usa a previsão |
| Métrica offline | "A pontuação do modelo" | Uma métrica calculada em dados passados retidos antes do lançamento |
| Métrica online | "Números ao vivo" | Uma métrica medida em tráfego real enquanto o modelo roda |
| Métrica de negócio | "O objetivo" | O resultado da empresa que a decisão deve mudar, medido com um experimento |
| Métrica de proteção (Guardrail) | "Não causar danos" | Uma métrica que não deve piorar quando o novo modelo é lançado |
| Baseline | "O modelo bobo" | Um preditor trivial, heurístico ou do sistema atual que o modelo deve vencer por uma margem definida |
| Inferência em lote (Batch) | "Pontuações pré-calculadas" | Um job agendado pontua cada entidade e armazena os resultados para consulta |
| Inferência online | "Modelo em tempo real" | O modelo pontua cada requisição quando ela chega |
| Implantação Shadow | "Lançamento escuro" | O novo modelo pontua tráfego ao vivo, e ninguém usa sua saída |
| Lançamento Canary | "Lançamento lento" | O novo modelo decide para uma parcela pequena e crescente do tráfego, com rollback pronto |
| Loop de feedback | "O modelo se treina" | As decisões do modelo alteram os dados que treinam sua próxima versão |

## Leitura complementar

- [Sculley et al., Hidden Technical Debt in Machine Learning Systems (NeurIPS 2015)](https://papers.nips.cc/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html): loops de feedback, emaranhamento e os custos de sistema ao redor de um modelo
- [Google, Rules of Machine Learning](https://developers.google.com/machine-learning/guides/rules-of-ml): regras práticas para o primeiro modelo, métricas e consistência treino-serving
- [Breck et al., The ML Test Score (IEEE Big Data 2017)](https://research.google/pubs/the-ml-test-score-a-rubric-for-ml-production-readiness-and-technical-debt-reduction/): 28 testes que medem a prontidão para produção
- [Kohavi, Tang, and Xu, Trustworthy Online Controlled Experiments (Cambridge University Press, 2020)](https://experimentguide.com/): como executar testes A/B que dão respostas corretas
- [Sato, Wider, and Windheuser, Continuous Delivery for Machine Learning (2019)](https://martinfowler.com/articles/cd4ml.html): dados, modelos e pipelines de implantação versionados
- [Google Cloud, MLOps: Continuous delivery and automation pipelines in machine learning](https://cloud.google.com/architecture/mlops-continuous-delivery-and-automation-pipelines-in-machine-learning): três níveis de maturidade para automação de treinamento e serving
