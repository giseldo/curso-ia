# Plataformas LLM Gerenciadas — Bedrock, Vertex AI, Azure OpenAI

> Três hiperescaladores, três estratégias distintas. O AWS Bedrock é um marketplace de modelos — Claude, Llama, Titan, Stability, Cohere por trás de uma única API. O Azure OpenAI é uma parceria exclusiva com a OpenAI mais Provisioned Throughput Units (PTUs) para capacidade dedicada. O Vertex AI é focado em Gemini, com a melhor história de contexto longo e multimodalidade. Em 2026, a Artificial Analysis mede o Azure OpenAI em ~50 ms de mediana e o Bedrock em ~75 ms em equivalentes do Llama 3.1 405B — as PTUs explicam a diferença porque capacidade dedicada vence capacidade compartilhada sob demanda. A regra de decisão não é "qual é o mais rápido", mas "qual catálogo de modelos e superfície de FinOps combinam com o meu produto". Esta lição ensina você a escolher com os tradeoffs anotados, não no achismo.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, comparador ilustrativo de custo e latência)
**Pré-requisitos:** Fase 11 (Engenharia de LLM), Fase 13 (Ferramentas e Protocolos)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear as três estratégias de plataforma (marketplace vs exclusiva vs Gemini-first) e associar cada uma a um caso de uso de produto.
- Explicar o que as Provisioned Throughput Units (PTUs) oferecem no Azure OpenAI e por que o Bedrock sob demanda costuma registrar ~25 ms a mais na escala de 405B.
- Diagramar a superfície de atribuição de FinOps para cada plataforma (Bedrock Application Inference Profiles vs projeto por equipe no Vertex vs escopos do Azure + reservas de PTU).
- Redigir uma política de "mínimo de dois provedores" e explicar por que o lock-in em um único fornecedor é o erro caro de 2026.

## O problema

Você escolheu o Claude 3.7 Sonnet para o seu produto. Agora precisa servi-lo. Você pode chamar a API da Anthropic diretamente, pode chamá-lo via AWS Bedrock ou pode passar por um gateway. A API direta é a mais simples; o Bedrock adiciona BAAs, endpoints VPC, IAM e atribuição no CloudWatch. O gateway adiciona failover, faturamento unificado e rate limits entre provedores.

A questão mais profunda é o catálogo. Se você precisa de Claude, Llama e Gemini no mesmo produto, não consegue comprar todos de um único lugar, a menos que esse lugar seja Bedrock mais Vertex mais Azure OpenAI simultaneamente. Os hiperescaladores não são intercambiáveis — cada um fez uma aposta diferente sobre quem controla a camada de modelos.

Esta lição mapeia as três apostas, a diferença de latência, a diferença de FinOps e o risco de lock-in.

## O conceito

### Três estratégias

**AWS Bedrock** — o marketplace. Claude (Anthropic), Llama (Meta), Titan (first-party da AWS), Stability (imagem), Cohere (embeddings), Mistral, além de subcatálogos de imagem e embedding. Uma API, uma superfície de IAM, uma exportação para o CloudWatch. A aposta do Bedrock é que os clientes querem opcionalidade mais do que querem um único modelo.

**Azure OpenAI** — a parceria exclusiva. Você obtém GPT-4 / 4o / 5 / série o, DALL·E, Whisper e fine-tuning de modelos da OpenAI em datacenters do Azure. Não há modelos que não sejam da OpenAI no catálogo do "Azure OpenAI Service" — esses vão para o Azure AI Foundry (produto separado). A aposta do Azure é que a OpenAI continua na fronteira e os clientes querem controles corporativos sobre esse relacionamento específico.

**Vertex AI** — Gemini em primeiro lugar, todo o resto em segundo. Gemini 1.5 / 2.0 / 2.5 Flash e Pro, além do Model Garden (terceiros). A aposta do Vertex é contexto longo multimodal — o contexto de 1M de tokens do Gemini é o diferencial.

### Diferença de latência em escala

A Artificial Analysis executa benchmarks contínuos. Em implantações equivalentes do Llama 3.1 405B, a latência mediana do primeiro token no Azure gira em torno de 50 ms com PTUs; no Bedrock em modo compartilhado sob demanda fica em torno de 75 ms. A diferença não é uma falha da AWS — é uma diferença de modelo de capacidade. O Azure vende PTUs (Provisioned Throughput Units), que reservam capacidade de GPU para o seu tenant. O equivalente do Bedrock (Provisioned Throughput) existe, mas começa por volta de US$ 21/hora por unidade, e a maioria dos clientes permanece no modo compartilhado sob demanda.

A capacidade compartilhada sob demanda compete com o tráfego de todos os outros clientes. A capacidade dedicada não. Se o SLA do seu produto é TTFT < 100 ms no P99, você compra PTUs no Azure, compra Provisioned Throughput no Bedrock ou aceita a variância padrão.

### Economia do Provisioned Throughput

PTUs do Azure: um bloco reservado de computação para inferência. Até ~70% de economia em relação ao sob demanda para cargas de trabalho previsíveis. Custa um valor fixo por hora independentemente do tráfego — você paga pela reserva mesmo quando ociosa. O ponto de equilíbrio geralmente fica em torno de 40-60% de utilização sustentada.

Bedrock Provisioned Throughput: US$ 21–US$ 50 por hora dependendo do modelo e da região. Matemática semelhante — o ponto de equilíbrio fica em torno da metade da utilização de pico. Exige compromisso mensal.

A capacidade provisionada do Vertex é vendida por SKU do Gemini; o preço varia por modelo e região e é menos divulgado publicamente.

### Superfície de FinOps — o verdadeiro diferencial

**Bedrock Application Inference Profiles** são a atribuição mais limpa do mercado. Marque um perfil com `team`, `product`, `feature`; roteie todas as invocações de modelo por ele; o CloudWatch separa o custo por perfil sem pós-processamento. Adicionado em 2025, continua sendo o recurso nativo mais granular entre hiperescaladores.

A atribuição no **Vertex** é projeto por equipe mais rótulos em toda parte. Você modela cada equipe como um projeto GCP, coloca labels em todos os recursos e usa o BigQuery Billing Export + DataStudio para consolidações. Dá mais trabalho, mas o BigQuery oferece SQL arbitrário sobre os dados de custo.

O **Azure** depende de escopos de assinatura/grupo de recursos mais tags, com reservas de PTU como objeto de custo de primeira classe. As tags são herdadas de grupos de recursos, não das requisições, então a atribuição por requisição exige métricas personalizadas do Application Insights ou um gateway que insira cabeçalhos.

O padrão: o Bedrock é o mais limpo nativamente, o Vertex é o mais flexível via BigQuery e o Azure é o mais opaco a menos que você instrumente.

### Lock-in é o risco de 2026

Comprometer-se com um único hiperescalador funcionava bem quando um modelo dominava. Em 2026, a fronteira muda todo mês — Claude 3.7 em um trimestre, Gemini 2.5 no próximo, GPT-5 no seguinte. Prender-se a uma plataforma fecha você para dois terços da fronteira.

O padrão que as equipes produtivas adotam: mínimo de dois provedores para qualquer chamada LLM crítica para o produto. Bedrock mais Azure OpenAI é o par comum — Claude de um, GPT do outro, failover entre eles, mesmo gateway. O acréscimo de custo é desprezível porque o gateway roteia de forma ótima; o ganho de disponibilidade durante interrupções (como o incidente do Azure OpenAI em janeiro de 2025, a queda da AWS us-east-1) é decisivo.

### Residência de dados, BAAs e indústrias reguladas

Bedrock: BAAs na maioria das regiões; endpoints VPC; guardrails. Padrão comum em fintechs.
Azure OpenAI: HIPAA, SOC 2, ISO 27001; residência de dados na UE; o padrão para empresas reguladas.
Vertex: HIPAA, GDPR, residência de dados por região; pilha de conformidade do Google Cloud.

Todos os três cumprem os requisitos básicos. As diferenças estão nas políticas de retenção de dados, em como os logs são tratados e se o monitoramento de abuso lê o seu tráfego (opt-in por padrão na maioria; opt-out disponível para clientes corporativos).

### Números que você deve lembrar

- TTFT mediano do Azure OpenAI em equivalentes do Llama 3.1 405B: ~50 ms (com PTUs).
- TTFT mediano do Bedrock sob demanda: ~75 ms.
- Bedrock Provisioned Throughput: US$ 21–US$ 50/h por unidade.
- Ponto de equilíbrio das PTUs do Azure: ~40-60% de utilização sustentada.
- Economia das PTUs vs sob demanda em alta utilização: até 70%.

```figure
i4-platform-lanes
```

## Use na prática

`code/main.py` compara as três plataformas em uma carga de trabalho sintética — modela a economia sob demanda vs PTU, a variância de TTFT e a fidelidade da atribuição de custos. Execute-o para ver onde as PTUs compensam e onde a amplitude de modelos do marketplace supera uma diferença de TTFT.

## Entregue

Esta lição produz `outputs/skill-managed-platform-picker.md`. Dado um perfil de carga de trabalho (modelos necessários, SLA de TTFT, volume diário, requisitos de conformidade), ele recomenda uma plataforma principal, uma alternativa de fallback e um plano de instrumentação de FinOps.

## Exercícios

1. Execute `code/main.py`. Em qual utilização sustentada a PTU do Azure supera o modelo sob demanda para um modelo da classe 70B? Calcule o ponto de equilíbrio e compare com a faixa anunciada de 40-60%.
2. Seu produto precisa do Claude 3.7 Sonnet e do GPT-4o. Projete uma implantação com dois provedores — qual vai para qual hiperescalador, qual gateway fica na frente e qual é a política de failover?
3. Um cliente regulado da área de saúde exige BAAs, residência de dados em US-East e TTFT P99 abaixo de 100 ms. Escolha uma plataforma e justifique com três recursos específicos.
4. Você descobre que sua fatura do Bedrock subiu 4x este mês sem mudança no tráfego. Sem Application Inference Profiles, como você encontraria o culpado? Com perfis, quanto tempo leva?
5. Leia as páginas de preços da API da Anthropic e do Bedrock. Para uma carga de trabalho de 100M de tokens/mês no Claude, o que é mais barato — API direta da Anthropic, Bedrock sob demanda ou Bedrock Provisioned Throughput?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Bedrock | "serviço de LLM da AWS" | Marketplace de modelos abrangendo Claude, Llama, Titan, Mistral, Cohere |
| Azure OpenAI | "ChatGPT do Azure" | Modelos exclusivos da OpenAI em datacenters do Azure com controles corporativos |
| Vertex AI | "LLM do Google" | Plataforma Gemini-first com Model Garden para modelos de terceiros |
| PTU | "capacidade dedicada" | Provisioned Throughput Unit — GPUs de inferência reservadas, cobradas por hora |
| Application Inference Profile | "tagging do Bedrock" | Perfil de custo/uso por produto com tags, nativo do CloudWatch |
| Model Garden | "catálogo do Vertex" | Seção de modelos de terceiros do Vertex AI, separada do Gemini |
| Mínimo de dois provedores | "redundância de LLM" | Política de executar todo caminho crítico de LLM em ≥2 hiperescaladores |
| BAA | "papelada de HIPAA" | Business Associate Agreement; obrigatório para PHI; fornecido pelos três |
| Monitoramento de abuso | "o vigia de logs" | Varredura de segurança do provedor em prompts/saídas; opt-out no plano corporativo |

## Leitura complementar

- [AWS Bedrock Pricing](https://aws.amazon.com/bedrock/pricing/) — tabela oficial de preços e preços de Provisioned Throughput.
- [Azure OpenAI Service Pricing](https://azure.microsoft.com/en-us/pricing/details/azure-openai/) — economia e tabelas de preços de PTU.
- [Vertex AI Generative AI Pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing) — níveis do Gemini e sobretaxas do Model Garden.
- [Artificial Analysis LLM Leaderboard](https://artificialanalysis.ai/) — benchmarks contínuos de latência e vazão entre provedores.
- [The AI Journal — AWS Bedrock vs Azure OpenAI CTO Guide 2026](https://theaijournal.co/2026/03/aws-bedrock-vs-azure-openai/) — framework de decisão corporativa.
- [Finout — Bedrock vs Vertex vs Azure FinOps](https://www.finout.io/blog/bedrock-vs.-vertex-vs.-azure-cognitive-a-finops-comparison-for-ai-spend) — mecânicas de atribuição lado a lado.
