# Feature Stores e Distorção Treino-Inferência (Training-Serving Skew)

> Uma feature tem uma definição e dois leitores. O treinamento lê seu histórico na data de cada rótulo, e o serving lê seu valor mais recente. Quando os dois leitores discordam, o modelo vê entradas com as quais nunca treinou.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 2, Lições 08 (Engenharia de Features), 13 (Pipelines de ML), 15 (Séries Temporais) e 19 (Design de Sistemas de ML)
**Tempo:** ~100 minutos

## Objetivos de aprendizagem

- Descrever a offline store, a online store, entidades, timestamps de evento e TTLs, e o papel de cada um
- Implementar um join point-in-time correto e mostrar como um join ingênuo copia valores futuros para os dados de treinamento
- Nomear quatro causas de distorção treino-inferência (training-serving skew): dois caminhos de código, features obsoletas, valores padrão diferentes e viagem no tempo
- Construir um registro de features (feature registry) no qual uma única definição alimenta tanto o caminho de treinamento quanto o caminho de serving
- Preencher retroativamente (backfill) uma nova feature em datas passadas sem ler dados posteriores a cada data
- Detectar distorção comparando features de serving registradas com o caminho de treinamento para a mesma entidade e tempo

## O problema

Uma equipe constrói um modelo de churn. Cada rótulo diz se um usuário não fez nenhuma compra nos 30 dias após um dia de rótulo. A equipe junta os rótulos à tabela de features do usuário por `user_id` e treina uma regra em `days_since_last_purchase`. A acurácia offline é 0.948.

No tráfego ao vivo, o modelo se sai pior do que uma versão mais antiga e mais simples. A tabela de features continha o valor mais recente para cada usuário, de semanas após os dias de rótulo. Um usuário cuja última compra foi no dia 115 mostrou 60 dias inativos no snapshot do dia 175, então a feature continha a resposta. Enquanto isso, outra equipe reescreveu as features de serving em um serviço diferente. A janela de 30 dias deles incluía um dia extra, e o padrão para um novo usuário era -1 em vez de 365.

Ambos os defeitos têm a mesma causa. Treinamento e serving calcularam "a mesma feature" de duas maneiras diferentes. Esta lição constrói as peças de uma feature store do zero. Você escreve um registro, um backfill, um join point-in-time, uma online store com TTL e uma verificação de skew. A demonstração reproduz ambos os defeitos com números.

## O conceito

### Dois leitores da mesma feature

Treinamento e serving pedem features em formatos diferentes:

| Propriedade | Treinamento (offline) | Serving (online) |
|---|---|---|
| Pergunta | "Qual era o valor para cada um de 10 milhões de pares (entidade, tempo)?" | "Qual é o valor para esta única entidade agora?" |
| Tempo | Muitos pontos no passado | O presente |
| Volume | Milhões de linhas por job | Uma linha por requisição |
| Latência | Minutos são aceitáveis | Poucos milissegundos |
| Armazenamento | Offline store: histórico completo com timestamps, em arquivos colunares ou um warehouse | Online store: o valor mais recente por entidade, em um banco chave-valor |

Uma feature store mantém ambos os armazenamentos preenchidos a partir de um único conjunto de definições de features. A materialização é o job que copia os valores mais recentes da offline store para a online store.

```mermaid
flowchart LR
    R[Eventos brutos] --> D[Definições de features<br/>no registro]
    D --> O[Offline store<br/>histórico com timestamps]
    O --> J[Join point-in-time<br/>com rótulos]
    J --> T[Conjunto de treino]
    O --> M[Materializar]
    M --> N[Online store<br/>valor mais recente por entidade]
    N --> S[Requisição de serving]
    S --> L[Features registradas]
    L --> K[Verificação de skew]
    J --> K
```

### Entidades, timestamps e TTL

Quatro termos descrevem cada linha de feature:

- **Entidade (Entity).** A chave que uma feature descreve, como `user_id` ou `card_id`.
- **Timestamp do evento (Event timestamp).** O momento em que o valor se tornou verdadeiro. Uma contagem de compras "até o dia 14" tem o timestamp de evento dia 14.
- **Timestamp de criação (Created timestamp).** O momento em que o sistema gravou a linha. Um backfill que roda hoje grava linhas com timestamps de evento antigos e um novo timestamp de criação.
- **TTL (Time to live).** A idade máxima de um valor. Um valor mais antigo que o TTL conta como ausente, então o leitor usa o valor padrão.

Um grupo de features com a mesma entidade, fonte e TTL costuma ser chamado de feature view.

### Joins corretos no ponto no tempo (Point-in-time)

Uma linha de treinamento emparelha um rótulo com os valores de feature que existiam no momento do rótulo. O join point-in-time faz isso para cada rótulo:

1. Encontra as linhas de feature da mesma entidade.
2. Mantém as linhas cujo timestamp de evento é igual ou anterior ao timestamp do rótulo.
3. Pega a mais recente dessas linhas.
4. Descarta-a se o timestamp do rótulo menos seu timestamp de evento for maior que o TTL.

Aqui está um usuário, um rótulo no dia 16 e linhas de features semanais:

| Dia da linha de feature | `purchases_30d` | Join point-in-time | Join ingênuo por `user_id` |
|---|---|---|---|
| 7 | 4 | | |
| 14 | 3 | Selecionada | |
| 21 | 1 | Futuro | |
| 28 | 0 | Futuro | Selecionada |

O rótulo pergunta se o usuário compra alguma coisa nos dias 17 a 46. A linha do dia 28 já conta os dias inativos após o dia do rótulo. Ela mostra 0 compras porque o usuário parou de comprar, que é o evento que o rótulo mede. O join ingênuo copia a resposta para a entrada.

Dividimos os dados por tempo na lição de séries temporais pelo mesmo motivo. Um join point-in-time aplica essa regra a cada linha em vez de a um único ponto de divisão.

### Causas de distorção treino-inferência (training-serving skew)

As Regras de Machine Learning do Google definem distorção treino-inferência como uma diferença entre o desempenho durante o treinamento e o desempenho durante o serving. Elas nomeiam três causas: tratamento diferente de dados nos dois pipelines, uma mudança nos dados entre treinamento e serving, e um loop de feedback. Em pipelines de features, quatro causas concretas aparecem repetidamente:

| Causa | O que acontece | Exemplo da demonstração |
|---|---|---|
| Dois caminhos de código | Treinamento e serving calculam a feature com códigos diferentes | A janela de serving inclui o dia `now - 30`, e a janela de treinamento não |
| Features obsoletas | O valor que o serving lê tem uma idade diferente do valor que o treinamento usou | Treinamento lê snapshots semanais, e um novo serviço calcula valores recentes |
| Padrões diferentes | Os dois caminhos preenchem um valor ausente de forma diferente | Treinamento usa 365 para "nenhuma compra ainda", e serving usa -1 |
| Viagem no tempo | O treinamento lê um valor posterior ao tempo do rótulo | O join ingênuo lê o snapshot mais recente para cada rótulo |

A Regra #32 do mesmo guia diz para reutilizar código entre o pipeline de treinamento e o pipeline de serving sempre que possível. Uma feature store segue essa regra com uma definição que ambos os caminhos chamam.

### Um registro de features (feature registry)

O registro é o catálogo de definições de features. Cada entrada armazena um nome, uma entidade, uma fonte, uma transformação, uma janela, um valor padrão, um TTL, um responsável (owner), uma versão e uma descrição.

Duas regras o mantêm seguro:

- Ambos os caminhos leem a definição do registro. Nenhum serviço mantém uma cópia privada da transformação.
- Uma mudança em uma definição cria uma nova versão. A versão antiga permanece, para que modelos antigos mantenham a feature com a qual foram treinados.

### Backfills

Uma nova feature não tem histórico, mas o treinamento precisa do seu valor em cada data de rótulo antiga. Um backfill executa a definição em cada data passada e grava uma linha por entidade e data. Cada execução lê apenas os eventos com timestamps iguais ou anteriores à sua data.

Backfills custam computação que cresce com o número de entidades vezes o número de datas. Eles também trazem um vazamento sutil. Um backfill que roda hoje grava linhas com timestamps de evento antigos, mas pode ler dados que chegaram atrasados ou foram corrigidos depois. Um join point-in-time estrito também verifica se o timestamp de criação é igual ou anterior ao tempo do rótulo.

### Detectando skew

A Regra #29 do mesmo guia diz para registrar as features no momento do serving e usá-las no treinamento. Mesmo uma pequena amostra registrada permite verificar a consistência. Compare cada valor registrado com o valor que o caminho de treinamento produz para a mesma entidade e tempo. Para cada feature, relate a parcela de divergências e a diferença absoluta média.

Para encontrar a causa, compare três pares:

1. Leitura da online store versus join de treinamento. Isso testa todo o sistema e deve mostrar zero skew.
2. Cálculo recente versus join de treinamento. Isso isola a obsolescência (staleness).
3. Segundo caminho de código versus cálculo recente. Isso isola diferenças de código, como janelas e padrões.

```figure
mlprod-pit-join
```

## Construa na prática

O código em `code/main.py` usa apenas a biblioteca padrão. O tempo é um número inteiro de dias. Um job em lote semanal grava snapshots de features nos dias 7, 14 e assim por diante até 175.

### Passo 1: Definições de features e o registro

Uma `FeatureDefinition` armazena a transformação como dados: uma agregação, uma janela e um padrão. Seu método `compute` nunca lê eventos após `as_of`.

```python
@dataclass(frozen=True)
class FeatureDefinition:
    name: str
    entity: str
    aggregate: str
    window_days: int | None
    default: float
    version: int = 1
    owner: str = "growth-team"
    description: str = ""

    def compute(self, events: list[Event], as_of: int) -> float:
        visible = [e for e in events if e.day <= as_of]
        if self.window_days is not None:
            visible = [e for e in visible if e.day > as_of - self.window_days]
        if self.aggregate == "count":
            return float(len(visible))
        if self.aggregate == "sum":
            return round(sum(e.amount for e in visible), 2)
        if self.aggregate == "days_since_last":
            return float(as_of - max(e.day for e in visible)) if visible else self.default
        raise ValueError(f"unknown aggregate {self.aggregate!r}")
```

`FeatureRegistry.register` aceita a mesma definição duas vezes, mas rejeita uma definição diferente com o mesmo nome e versão. `fill_defaults` dá a ambos os caminhos o mesmo padrão para um valor ausente.

Um modelo fixa uma definição com uma referência como `spend_30d@1`. `compute` e `fill_defaults` resolvem a referência, e um nome sem `@` lê a versão mais recente. Uma referência com `@` e sem número de versão gera `ValueError`, de modo que um erro de digitação não possa ler a versão mais recente sem aviso. A referência também é a chave em cada linha armazenada, portanto o backfill, a online store e a leitura de serving usam todos a definição fixada.

### Passo 2: Preencher retroativamente a offline store

```python
def backfill(registry: FeatureRegistry, names: list[str], events: list[Event], days: list[int]) -> list[FeatureRow]:
    rows = []
    for entity, entity_events in sorted(group_events(events).items()):
        for day in days:
            rows.append(FeatureRow(entity, day, registry.compute(names, entity_events, day)))
    return rows
```

A demonstração preenche retroativamente três features para 299 usuários em 25 dias de snapshot, o que gera 7475 linhas.

### Passo 3: O join point-in-time

Ordene as linhas de cada entidade por dia uma única vez. Para cada rótulo, `bisect_right` encontra a última linha no dia do rótulo ou antes dele. A verificação de TTL descarta uma linha que seja antiga demais.

```python
def point_in_time_join(labels: list[LabelRow], rows: list[FeatureRow], ttl_days: int | None = None) -> list[JoinedRow]:
    by_entity: dict[str, list[FeatureRow]] = defaultdict(list)
    for row in rows:
        by_entity[row.entity].append(row)
    days_index = {}
    for entity, entity_rows in by_entity.items():
        entity_rows.sort(key=lambda r: r.day)
        days_index[entity] = [r.day for r in entity_rows]
    joined = []
    for label in labels:
        days = days_index.get(label.entity, [])
        pos = bisect.bisect_right(days, label.day) - 1
        match = by_entity[label.entity][pos] if pos >= 0 else None
        if match is not None and ttl_days is not None and label.day - match.day > ttl_days:
            match = None
        joined.append(JoinedRow(
            label.entity, label.day, label.label,
            match.day if match else None, match.values if match else None,
        ))
    return joined
```

### Passo 4: Medir o vazamento de um join ingênuo

`naive_latest_join` faz o join apenas na entidade, então ele retorna a linha mais recente para cada rótulo. A demonstração constrói rótulos nos dias 100, 120 e 140 e ajusta uma regra de uma única feature em cada conjunto de treinamento. Em seguida, testa ambas as regras em rótulos do dia 145, com features point-in-time:

```console
  naive join used a snapshot from after the label day for 100% of rows
  offline accuracy, naive join: 0.948 (rule: idle > 53 days)
  offline accuracy, PIT join:   0.893 (rule: idle > 19 days)
  accuracy on day 145, trained with naive join: 0.763
  accuracy on day 145, trained with PIT join:   0.876
```

O join ingênuo parece melhor offline, 0.948 contra 0.893. Em dados novos ele é pior, 0.763 contra 0.876. A feature vazada moveu o limiar ajustado de 19 para 53 dias inativos.

### Passo 5: A online store e a materialização

A online store mantém uma linha por entidade e recusa linhas mais antigas que o TTL. `materialize` grava apenas linhas cujo dia é igual ou anterior ao tempo do job.

```python
class OnlineStore:
    def __init__(self, ttl_days: int):
        self.ttl_days = ttl_days
        self._latest: dict[str, FeatureRow] = {}

    def write(self, row: FeatureRow) -> None:
        current = self._latest.get(row.entity)
        if current is None or row.day >= current.day:
            self._latest[row.entity] = row

    def read(self, entity: str, now: int) -> dict[str, float] | None:
        row = self._latest.get(entity)
        if row is None or row.day > now or now - row.day > self.ttl_days:
            return None
        return dict(row.values)
```

Com um TTL de 10 dias, uma leitura no dia 145 retorna a linha do dia 140. Uma leitura no dia 160, sem nova materialização, retorna os padrões, porque a linha tem 20 dias de idade.

### Passo 6: A verificação de skew

`detect_skew` compara duas visões indexadas por `(entity, day)`. Ela relata a taxa de divergência e a diferença absoluta média por feature e sinaliza uma feature quando mais de 1% dos valores diferem. Ela lança `ValueError` quando as duas visões têm chaves diferentes ou nenhuma chave. Uma requisição ausente pode esconder skew, e uma verificação sem requisições não mostra nada.

```python
def detect_skew(
    training: dict[tuple[str, int], dict[str, float]],
    serving: dict[tuple[str, int], dict[str, float]],
    features: list[str],
    tolerance: float = 1e-6,
    max_mismatch_rate: float = 0.01,
) -> list[SkewReport]:
    if set(training) != set(serving):
        raise ValueError(f"{len(set(training) ^ set(serving))} keys are in only one view: log and compare the same requests")
    if not training:
        raise ValueError("no requests to compare")
    keys = sorted(training)
    reports = []
    for feature in features:
        diffs = [abs(training[k][feature] - serving[k][feature]) for k in keys]
        mismatches = sum(1 for d in diffs if d > tolerance)
        rate = mismatches / len(keys)
        mean_diff = sum(diffs) / len(keys)
        reports.append(SkewReport(feature, len(keys), rate, mean_diff, rate > max_mismatch_rate))
    return reports
```

A demonstração registra requisições nos dias 141 a 150 e executa as três comparações da seção de conceito. O conjunto de requisições inclui 20 novos usuários sem histórico.

```bash
python3 code/main.py
npx tsx code/main.ts
```

```console
=== Skew checks on 383 logged requests, days 141 to 150 ===
  online store read  vs  training join (one definition, same snapshots)
    ok   days_since_last_purchase   mismatch   0.0%  mean |diff|    0.00
    ok   purchases_30d              mismatch   0.0%  mean |diff|    0.00
    ok   spend_30d                  mismatch   0.0%  mean |diff|    0.00
  fresh compute      vs  training join (staleness only)
    SKEW days_since_last_purchase   mismatch  83.0%  mean |diff|    2.77
    SKEW purchases_30d              mismatch  30.5%  mean |diff|    0.38
    SKEW spend_30d                  mismatch  37.1%  mean |diff|   16.77
  second code path   vs  fresh compute (code differences only)
    SKEW days_since_last_purchase   mismatch   5.5%  mean |diff|   20.07
    SKEW purchases_30d              mismatch  12.5%  mean |diff|    0.13
    SKEW spend_30d                  mismatch  12.5%  mean |diff|    5.09
```

Leia os três blocos em ordem:

- **Uma definição, mesmos snapshots.** A online store e o join de treinamento leem as mesmas linhas materializadas, então o skew é zero.
- **Obsolescência (Staleness).** Um valor recente difere do snapshot semanal na maioria das requisições. Dados mais recentes não são automaticamente melhores aqui, porque o modelo aprendeu com valores de até seis dias atrás.
- **Diferenças de código.** O segundo caminho de código difere em 12.5% das contagens de janela, porque sua janela inclui um dia extra. Ele difere em `days_since_last_purchase` apenas para novos usuários, mas por uma grande quantidade: -1 contra 365.

## Use na prática

Feast é uma feature store open-source. Cada peça do código do zero tem uma contraparte no Feast:

| Do zero | Feast |
|---|---|
| `FeatureDefinition`, `FeatureRegistry` | `Entity`, `FeatureView` e `Field` em um repositório de features, registrados com `feast apply` |
| Histórico de `FeatureRow` | Uma offline store, por exemplo um `FileSource` sobre arquivos Parquet ou uma tabela de warehouse |
| `point_in_time_join` com TTL | `store.get_historical_features(entity_df=..., features=[...])` |
| `materialize` | `feast materialize-incremental <end time>` |
| `OnlineStore.read` | `store.get_online_features(features=[...], entity_rows=[...])` |
| Verificação de timestamp de criação | `created_timestamp_column` na fonte e `filter_by_created_timestamp=True` |

As definições ficam assim. O código segue o guia rápido do Feast e não é necessário para executar esta lição.

```python
from datetime import timedelta

from feast import Entity, FeatureView, Field, FileSource
from feast.types import Float32, Int64

user = Entity(name="user", join_keys=["user_id"])

user_activity_source = FileSource(
    name="user_activity_source",
    path="data/user_activity.parquet",
    timestamp_field="event_timestamp",
    created_timestamp_column="created",
)

user_activity = FeatureView(
    name="user_activity",
    entities=[user],
    ttl=timedelta(days=10),
    schema=[
        Field(name="purchases_30d", dtype=Int64),
        Field(name="spend_30d", dtype=Float32),
        Field(name="days_since_last_purchase", dtype=Int64),
    ],
    source=user_activity_source,
)
```

Treinamento e serving então leem a mesma feature view:

```python
from feast import FeatureStore

store = FeatureStore(repo_path=".")

training_df = store.get_historical_features(
    entity_df=labels_df,
    features=["user_activity:purchases_30d", "user_activity:days_since_last_purchase"],
    filter_by_created_timestamp=True,
).to_df()

online = store.get_online_features(
    features=["user_activity:purchases_30d", "user_activity:days_since_last_purchase"],
    entity_rows=[{"user_id": 42}],
).to_dict()
```

`labels_df` armazena uma linha por rótulo com `user_id`, `event_timestamp` e o rótulo. A documentação do Feast afirma que o TTL é relativo a cada timestamp no dataframe de entidades, não ao momento da consulta. Isso corresponde à verificação de TTL em `point_in_time_join`. A mesma página descreve `filter_by_created_timestamp=True`, que impede que valores preenchidos retroativamente vazem para os dados de treinamento. Nem toda offline store suporta essa opção. Um armazenamento sem suporte lança um erro em vez de ignorar a opção.

Tecton, Hopsworks e as feature stores nas grandes plataformas de ML em nuvem usam a mesma divisão entre offline e online stores. Para a verificação de skew, o TensorFlow Data Validation pode comparar dados de treinamento com dados de serving para detectar skew. Breck et al. descrevem o sistema de validação de dados no TFX, a plataforma de ML ponta a ponta do Google, incluindo training-serving skew.

## Entregue

Esta lição produz `outputs/skill-feature-skew-audit.md`. A skill audita um pipeline de features quanto a viagem no tempo e distorção treino-inferência. Ela percorre o join, as definições, os padrões, a atualidade de cada caminho e o registro de logs de que uma verificação de skew precisa.

## Exercícios

1. Altere o intervalo de snapshot de 7 dias para 1 dia. Execute novamente a comparação de obsolescência e explique o resultado.
2. Defina o TTL como 3 dias. Conte as linhas de treinamento que perdem suas features e recebem padrões.
3. Adicione um dia de criação a `FeatureRow`. Faça o join ignorar linhas gravadas após o dia do rótulo.
4. Registre `spend_7d` como versão 2 de `spend_30d`. Faça o backfill dela e imprima ambas as versões do registro.
5. Corrija `legacy_serving_features` até que a terceira verificação de skew passe. Liste cada alteração.

## Termos-chave

| Termo | O que dizem | O que significa |
|-------|-------------|-----------------|
| Feature store | "Um banco de dados para features" | Um sistema que calcula features a partir de um conjunto de definições e as serve para treinamento e serving |
| Offline store | "Os dados de treino" | Histórico completo de features com timestamps de evento, lido por jobs de treinamento e backfills |
| Online store | "O cache de features" | O valor mais recente por entidade, lido pelo caminho de serving em milissegundos |
| Entidade | "O ID" | A chave que uma feature descreve, como um usuário ou um cartão |
| Timestamp do evento | "Quando aconteceu" | O momento em que um valor de feature se tornou verdadeiro |
| Join point-in-time | "Um join as-of" | Um join que emparelha cada rótulo com a linha de feature mais recente no momento do rótulo ou antes dele |
| TTL | "Expiração" | A idade máxima de um valor de feature antes que um leitor o trate como ausente |
| Materialização | "Sincronizar para o online" | O job que copia os valores de feature mais recentes da offline store para a online store |
| Backfill | "Calcular histórico" | Executar uma definição de feature em datas passadas para criar seu histórico |
| Distorção treino-inferência | "Funcionava offline" | Uma diferença entre as features ou o comportamento no treinamento e no serving |

## Leitura complementar

- [Feast, Point-in-time joins](https://docs.feast.dev/getting-started/concepts/point-in-time-joins): semântica de TTL e o filtro de timestamp de criação
- [Documentação do Feast](https://docs.feast.dev/): feature views, offline stores, online stores e materialização
- [Google, Rules of Machine Learning](https://developers.google.com/machine-learning/guides/rules-of-ml): as regras de distorção treino-inferência, da Regra #29 à Regra #37
- [Breck et al., Data Validation for Machine Learning (SysML 2019)](https://research.google/pubs/data-validation-for-machine-learning/): validação de dados no Google, incluindo distorção treino-inferência
- [Guia do TensorFlow Data Validation](https://www.tensorflow.org/tfx/guide/tfdv): verificações de esquema, detecção de skew e detecção de drift
- [Sculley et al., Hidden Technical Debt in Machine Learning Systems (NeurIPS 2015)](https://papers.nips.cc/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html): dependências de dados e dívida de pipeline ao redor de um modelo
