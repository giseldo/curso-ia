# Economia de Plataformas de Inferência — Fireworks, Together, Baseten, Modal, Replicate, Anyscale

> O mercado de inferência de 2026 não é mais aluguel de tempo de GPU. Ele se bifurca em silício customizado (Groq, Cerebras, SambaNova), plataformas de GPU (Baseten, Together, Fireworks, Modal) e marketplaces API-first (Replicate, DeepInfra). A Fireworks aumentou o preço em US$ 1/h por GPU em 1º de maio de 2026, e o valuation de US$ 4B com 10T+ tokens/dia mostra que o modelo orientado a volume funciona. A Baseten fechou uma Série E de US$ 300M a um valuation de US$ 5B em janeiro de 2026. A regra de posicionamento competitivo é simples: a Fireworks otimiza latência, a Together otimiza amplitude de catálogo, a Baseten otimiza acabamento corporativo, o Modal otimiza DX nativa em Python, a Replicate otimiza alcance multimodal, a Anyscale otimiza Python distribuído. Esta lição entrega uma matriz pronta para apresentar a um fundador.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, comparador ilustrativo de economia por chamada)
**Pré-requisitos:** Fase 17 · 01 (Plataformas LLM Gerenciadas), Fase 17 · 04 (Internos de Motores de Serving)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os três segmentos de mercado (silício customizado, plataformas de GPU, API-first) e mapear cada fornecedor para um segmento.
- Explicar por que o modelo de precificação de API "por token" comprime em direção à curva de custo do motor de serving, e não do hardware.
- Calcular o custo efetivo por requisição em pelo menos três fornecedores e explicar quando o modelo por minuto (Baseten, Modal) vence o modelo por token.
- Identificar qual plataforma é o padrão ideal para uma determinada carga de trabalho (serverless com picos, alta vazão contínua, variantes com fine-tuning, multimodal).

## O problema

Você avaliou as plataformas gerenciadas dos hiperescaladores. Decidiu que precisa de um provedor mais focado e rápido — Fireworks para latência, Together para amplitude, Baseten para um modelo customizado com fine-tuning. Agora você tem seis opções reais e as páginas de preços não se alinham. A Fireworks mostra $/M tokens; a Baseten mostra $/minuto; o Modal mostra $/segundo; a Replicate mostra $/predição. Não dá para compará-las diretamente sem modelar a carga de trabalho.

Pior, o modelo de negócios por trás de cada página de preços é diferente. A Fireworks executa seu próprio motor customizado (FireAttention) em GPUs compartilhadas; a tarifa por token reflete sua curva de utilização. A Baseten oferece Truss + GPUs dedicadas; o preço por minuto reflete exclusividade. O Modal é verdadeiramente serverless em Python — cobrança por segundo com cold starts abaixo de um segundo. Mesma saída (uma resposta de LLM), três funções de custo diferentes.

Esta lição modela as seis opções e mostra quando cada uma vence.

## O conceito

### Os três segmentos

**Silício customizado** — Groq (LPU), Cerebras (WSE), SambaNova (RDU). Normalmente 5-10x mais rápido na decodificação do que um cluster baseado em GPU no mesmo modelo. Preço por token mais alto (a Groq estava em ~$0,99/M no Llama-70B no fim de 2025), mas imbatível para casos de uso sensíveis à latência. A Groq é a escolha de produção para agentes de voz e tradução em tempo real.

**Plataformas de GPU** — Baseten, Together, Fireworks, Modal, Anyscale. Rodam em NVIDIA (H100, H200, B200 em 2026) ou às vezes AMD. A camada econômica entre "aluguel bruto de GPU" (RunPod, Lambda) e "serviço gerenciado de hiperescalador" (Bedrock).

**Marketplaces API-first** — Replicate, DeepInfra, OpenRouter, Fal. Catálogo amplo, pagamento por predição ou por segundo, com foco em tempo até a primeira chamada.

### Fireworks — plataforma de GPU otimizada para latência

- Motor FireAttention (customizado); anunciado com latência 4x menor que o vLLM em configurações equivalentes.
- Camada batch a ~50% da tarifa serverless para cargas de trabalho não interativas.
- Modelo com fine-tuning servido pela mesma tarifa do modelo base — um diferencial real frente a provedores que cobram ágio pelo seu LoRA.
- Meio de 2026: aumentou o aluguel de GPU sob demanda em US$ 1/hora a partir de 1º de maio de 2026. Preços por volume negociáveis em escala.
- Sinal financeiro: valuation de US$ 4B, 10T+ tokens/dia processados.

### Together — otimizada para amplitude

- Mais de 200 modelos, incluindo lançamentos open-source poucos dias após a publicação original.
- 50-70% mais barata que a Replicate em modelos LLM equivalentes — o posicionamento de "AI Native Cloud" é volume e catálogo.
- Inferência + fine-tuning + treinamento em uma única API.

### Baseten — otimizada para acabamento corporativo

- Framework Truss: empacotamento de modelo com dependências, segredos e configuração de serving em um único manifesto.
- Gama de GPUs de T4 até B200. Cobrança por minuto com mitigação razoável de cold start.
- SOC 2 Type II, pronta para HIPAA. Escolha comum em fintechs e saúde.
- Valuation de US$ 5B, Série E de janeiro de 2026 (US$ 300M da CapitalG, IVP, NVIDIA).

### Modal — otimizada para Python nativo

- Infraestrutura como código em Python puro. Decore uma função com `@modal.function(gpu="A100")` e faça deploy com um comando.
- Cobrança por segundo. Cold starts de 2-4s com pré-aquecimento; <1s para modelos pequenos.
- Série B de US$ 87M com valuation de US$ 1,1B (2025). Maior pontuação de experiência do desenvolvedor em pesquisas independentes.

### Replicate — amplitude multimodal

- Pagamento por predição. A plataforma padrão para modelos de imagem, vídeo e áudio.
- Ecossistema de integrações (Zapier, Vercel, plugins de CMS).
- Menos competitiva nas tarifas por token de LLMs, mas vence em variedade multimodal.

### Anyscale — nativa em Ray

- Construída sobre Ray; RayTurbo é o motor de inferência proprietário da Anyscale (compete com o vLLM).
- Melhor para cargas de trabalho Python distribuídas em que a etapa de inferência é um nó em um grafo maior.
- Clusters Ray gerenciados; integração estreita com Ray AIR e Ray Serve.

### Por token versus por minuto — quando cada um vence

Por token faz sentido quando a carga de trabalho é insensível à latência e tem picos — você só paga pelo que usa. Por minuto faz sentido quando a utilização é alta e previsível — você supera o modelo por token assim que satura a GPU.

Regra prática: para cargas de trabalho acima de ~30% de utilização sustentada de uma GPU dedicada, o modelo por minuto (Baseten, Modal) começa a vencer o modelo por token (Fireworks, Together). Abaixo disso, o modelo por token vence porque você evita pagar por ociosidade.

### Motor customizado é o verdadeiro fosso competitivo

Toda plataforma acima do vLLM e do SGLang afirma ter um motor customizado. FireAttention, RayTurbo, a pilha de inferência da Baseten. Afirmações de motor customizado misturam marketing — a visão honesta é que vLLM + SGLang respondem por cerca de 80% da inferência open-source em produção, e os diferenciais na camada de plataforma são DX, atribuição e SLAs.

### Números que você deve lembrar

- Aluguel de GPU na Fireworks: aumento de US$ 1/h a partir de 1º de maio de 2026.
- Afirmação da Fireworks: latência 4x menor que o vLLM em configurações equivalentes.
- Together: 50-70% mais barata que a Replicate em LLMs.
- Valuation da Baseten: US$ 5B (Série E, jan/2026, rodada de US$ 300M).
- Valuation do Modal: US$ 1,1B (Série B, 2025).
- Modelo por minuto vence por token acima de ~30% de utilização sustentada.

```figure
cost-per-token
```

## Use na prática

`code/main.py` compara os seis fornecedores em uma carga de trabalho sintética nos diferentes modelos de precificação. Reporta $/dia e $/M tokens efetivos. Execute-o para encontrar o ponto de equilíbrio entre cobrança por token e por minuto.

## Entregue

Esta lição produz `outputs/skill-inference-platform-picker.md`. Dado o perfil da carga de trabalho, SLA e orçamento, escolhe a plataforma de inferência principal e aponta a segunda colocada.

## Exercícios

1. Execute `code/main.py`. Em qual utilização sustentada a Baseten (por minuto) vence a Fireworks (por token) para um modelo 70B em uma H100? Derive o ponto de cruzamento por conta própria e compare com a regra prática.
2. Seu produto serve geração de imagens mais chat mais speech-to-text. Escolha plataformas para cada modalidade e nomeie o padrão de gateway que as unifica.
3. A Fireworks aumenta os preços em US$ 1/h no seu modelo principal. Modele o impacto no custo combinado se 40% do seu tráfego migrar para a camada batch (50% de desconto).
4. Um cliente regulado exige SOC 2 Type II + HIPAA + GPUs dedicadas. Quais três plataformas são viáveis e qual delas vence em FinOps?
5. Compare o custo por 1.000 predições do Llama 3.1 70B na Fireworks serverless, Together sob demanda, Baseten dedicada e API da Replicate. Qual é a mais barata com 10 predições/dia? E com 10.000?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Silício customizado | "chips não-GPU" | Groq LPU, Cerebras WSE, SambaNova RDU — otimizados para decodificação |
| FireAttention | "motor da Fireworks" | Kernel de atenção customizado; anunciado com latência 4x menor que o vLLM |
| Truss | "formato da Baseten" | Manifesto de empacotamento de modelo; dependências + segredos + config de serving |
| Por token | "preço de API" | Cobrança por tokens consumidos; sem pagamento por ociosidade |
| Por minuto | "preço dedicado" | Cobrança por tempo de relógio de GPU; vence em alta utilização |
| Por predição | "preço da Replicate" | Cobrança por invocação de modelo; comum para imagem/vídeo |
| RayTurbo | "motor da Anyscale" | Inferência proprietária sobre Ray; compete com o vLLM em clusters Ray |
| Camada batch | "50% de desconto" | Fila não interativa com tarifa reduzida; comum na Fireworks e OpenAI |
| Fine-tuning na tarifa base | "LoRA da Fireworks" | Cobrar requisições servidas com LoRA na mesma tarifa do modelo base (diferencial) |

## Leitura complementar

- [Fireworks Pricing](https://fireworks.ai/pricing) — tarifas por token, camada batch, aluguel de GPU.
- [Baseten Pricing](https://www.baseten.co/pricing/) — tarifas por minuto, capacidade comprometida, níveis corporativos.
- [Modal Pricing](https://modal.com/pricing) — tarifas de GPU por segundo e camada gratuita.
- [Together AI Pricing](https://www.together.ai/pricing) — catálogo de modelos e tarifas por token.
- [Anyscale Pricing](https://www.anyscale.com/pricing) — preços do RayTurbo e Ray gerenciado.
- [Northflank — Fireworks AI Alternatives](https://northflank.com/blog/7-best-fireworks-ai-alternatives-for-inference) — avaliação comparativa.
- [Infrabase — AI Inference API Providers 2026](https://infrabase.ai/blog/ai-inference-api-providers-compared) — panorama de fornecedores.
