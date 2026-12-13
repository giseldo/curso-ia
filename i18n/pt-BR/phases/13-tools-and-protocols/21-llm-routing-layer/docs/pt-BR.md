# Camada de Roteamento de LLM — LiteLLM, OpenRouter, Portkey

> O aprisionamento a um provedor (lock-in) é caro. Diferentes cargas de trabalho de chamada de ferramentas se adequam a diferentes modelos. Gateways de roteamento fornecem uma única superfície de API, retentativas, failover, rastreamento de custos e guardrails. Três arquétipos dominam em 2026: LiteLLM (código aberto auto-hospedado), OpenRouter (SaaS gerenciado), Portkey (nível de produção, código aberto desde março de 2026). Esta lição nomeia os critérios de decisão e percorre um gateway de roteamento em stdlib.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, roteamento + failover + rastreador de custos), TypeScript
**Pré-requisitos:** Fase 13 · 02 (function calling), Fase 13 · 17 (gateways)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Distinguir opções de roteamento auto-hospedadas, gerenciadas e de nível de produção.
- Implementar uma cadeia de fallback que tenta novamente em falhas de provedor em uma ordem de prioridade definida.
- Rastrear o custo por requisição e o uso de tokens entre provedores.
- Decidir entre LiteLLM, OpenRouter e Portkey para uma determinada restrição de produção.

## O problema

Cenários em que o roteamento de provedores importa:

1. **Custo.** Claude Sonnet custa 3x o que custa o Haiku. Para uma tarefa de triagem, Haiku é suficiente; para uma tarefa de síntese, Sonnet vale a pena. Roteie por requisição.

2. **Failover.** A OpenAI tem uma hora ruim. Toda requisição falha. Você quer fallback automático para a Anthropic sem fazer redeploy.

3. **Latência.** Uma interface de chat ao vivo precisa de time-to-first-token rápido. Um sumarizador em lote não precisa. Roteie por SLA de latência.

4. **Conformidade.** Usuários da UE devem permanecer em regiões da UE. Roteie por região.

5. **Experimentação.** Teste A/B de dois modelos na mesma carga de trabalho. Roteie por bucket de teste.

Codificar tudo isso manualmente por integração é repetitivo. Um gateway de roteamento oferece uma API compatível com OpenAI e cuida do resto.

## O conceito

### Formato de proxy compatível com OpenAI

Todo mundo fala o formato OpenAI. O gateway de roteamento expõe `/v1/chat/completions`, aceita o esquema da OpenAI e internamente faz proxy para Anthropic / Gemini / Cohere / Ollama / qualquer outro. O cliente não se importa.

### Aliases de modelo

Em vez de um id de snapshot fixado, seu código diz `our_smart_model`. O gateway mapeia aliases para modelos reais. Quando um provedor lança uma nova geração, você altera o alias no servidor; seu código não toca em nada.

### Cadeias de fallback

```
primary: openai/gpt-4o
on 5xx: anthropic/claude-3-5-sonnet
on 5xx: google/gemini-1.5-pro
on 5xx: refuse
```

Os gateways definem isso em uma configuração. Retentativas contam contra um orçamento para que cascatas de fallback não explodam o custo.

### Cache semântico

Prompts idênticos ou quase idênticos atingem um cache em vez do provedor. A economia em loops repetidos de agentes pode ser de 30 a 60 por cento. As chaves são baseadas em embeddings; prompts quase idênticos compartilham um slot de cache.

### Guardrails

Em nível de gateway:

- **Ocultação de PII.** Passagem baseada em regex ou ML antes de enviar prompts.
- **Violações de política.** Rejeitar prompts com conteúdo proibido.
- **Filtros de saída.** Limpar completions em busca de vazamentos.

Portkey e Kong entregam guardrails opinativos. LiteLLM os deixa opcionais.

### Limites de taxa por chave

Uma chave de API = uma equipe. Orçamentos por chave impedem que uma equipe consuma a cota compartilhada. A maioria dos gateways suporta isso.

### Trade-offs entre auto-hospedado e gerenciado

| Fator | LiteLLM (auto-hospedado) | OpenRouter (gerenciado) | Portkey (produção) |
|-------|--------------------------|-------------------------|--------------------|
| Código | Código aberto, Python | SaaS gerenciado | Código aberto (mar 2026) + gerenciado |
| Configuração | Implantar um proxy | Criar conta | Qualquer um dos dois |
| Provedores | 100+ | 300+ | 100+ |
| Faturamento | Suas próprias chaves | Créditos OpenRouter | Suas próprias chaves |
| Observabilidade | OpenTelemetry | Painel | OTel completo + ocultação de PII |
| Melhor para | Equipes que querem controle total | Prototipagem rápida | Produção com conformidade |

LiteLLM vence quando você tem uma equipe de SRE e quer soberania de dados. OpenRouter vence quando você quer uma única assinatura e nenhuma infraestrutura. Portkey vence quando você precisa de guardrails e conformidade prontos para uso.

### Rastreamento de custos

Toda requisição carrega `provider`, `model`, `input_tokens`, `output_tokens`. Multiplique pelos preços por token de cada modelo (obtidos de uma tabela de preços que o gateway mantém). Agregação por usuário / por equipe / por projeto.

### MCP mais roteamento

Um gateway pode rotear tanto chamadas de LLM QUANTO requisições de amostragem (sampling) MCP. Quando `modelPreferences` de uma requisição de sampling prefere um modelo específico, o gateway traduz para o backend certo. É aqui que a Fase 13 · 17 (gateway MCP) e o gateway de roteamento desta lição às vezes se fundem em um único serviço.

### Estratégias de roteamento

- **Prioridade estática.** Primeiro da lista; fallback em caso de erro.
- **Balanceamento de carga.** Round-robin ou ponderado.
- **Consciente de custo.** Escolha o modelo mais barato que atenda à latência / qualidade.
- **Consciente de latência.** Escolha o modelo mais rápido nos últimos N minutos.
- **Consciente de tarefa.** Classificador de prompt roteia codificação para um modelo, sumarização para outro.

```figure
tp-router-failover
```

## Use na prática

`code/main.py` implementa um gateway de roteamento em ~150 linhas: aceita requisições no formato OpenAI, traduz para stubs por provedor, executa uma cadeia de fallback por prioridade, rastreia o custo por requisição e aplica uma passagem de ocultação de PII nas entradas. Execute-o com três cenários: requisição normal, indisponibilidade do provedor primário acionando fallback e vazamento de PII capturado pela ocultação.

O que observar:

- Dicionário `ROUTES`: alias -> lista ordenada por prioridade de provedores concretos.
- Loop de fallback tenta novamente em 5xx.
- Rastreador de custos multiplica o uso de tokens pelas taxas por modelo.
- Ocultador de PII limpa padrões no formato de SSN antes de encaminhar.

## Entregue

Esta lição produz `outputs/skill-routing-config-designer.md`. Dado um perfil de carga de trabalho (latência, custo, conformidade), a skill escolhe LiteLLM / OpenRouter / Portkey e produz uma configuração de roteamento.

## Exercícios

1. Execute `code/main.py`. Acione o cenário de indisponibilidade; confirme que o fallback cai no segundo provedor e o custo é atribuído corretamente.

2. Adicione cache semântico: o SHA256 do prompt é uma chave de busca; acertos no cache retornam instantaneamente. Meça a economia de custo em uma chamada repetida.

3. Adicione um classificador de prompt que roteia prompts "code ..." para um alias que favorece inteligência e prompts "summarize ..." para um alias que favorece velocidade.

4. Projete orçamentos por equipe: cada equipe tem um teto de gasto mensal; o gateway recusa requisições quando o teto é atingido. Escolha uma granularidade de aplicação (por requisição ou por janela).

5. Leia as documentações de LiteLLM, OpenRouter e Portkey lado a lado. Nomeie um recurso que cada um entrega que os outros dois não entregam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Gateway de roteamento | "Proxy de LLM" | Camada de superfície de API única na frente de muitos provedores |
| Compatível com OpenAI | "Fala o esquema da OpenAI" | Aceita o formato `/v1/chat/completions`, traduz para qualquer backend |
| Alias de modelo | "our_smart_model" | Nome no seu código que o gateway mapeia para um modelo concreto |
| Cadeia de fallback | "Lista de retentativas" | Lista ordenada de provedores tentados em caso de falha |
| Cache semântico | "Cache por embedding de prompt" | A chave é o embedding do prompt; quase-duplicatas compartilham um acerto no cache |
| Guardrails | "Filtros de entrada/saída" | Ocultar PII, rejeitar violações de política |
| Limite de taxa por chave | "Orçamento de equipe" | Cota com escopo em uma chave de API |
| Rastreamento de custos | "Gasto por requisição" | Agregar uso de tokens x preço por modelo |
| LiteLLM | "O proxy aberto" | Gateway de roteamento OSS auto-hospedável |
| OpenRouter | "O SaaS gerenciado" | Gateway hospedado com faturamento baseado em créditos |
| Portkey | "A opção de produção" | Código aberto + gerenciado com guardrails integrados |

## Leitura complementar

- [LiteLLM — docs](https://docs.litellm.ai/) — gateway de roteamento auto-hospedado
- [OpenRouter — quickstart](https://openrouter.ai/docs/quickstart) — SaaS de roteamento gerenciado
- [Portkey — docs](https://portkey.ai/docs) — roteamento em produção com guardrails
- [TrueFoundry — LiteLLM vs OpenRouter](https://www.truefoundry.com/blog/litellm-vs-openrouter) — guia de decisão
- [Relayplane — comparação de gateways de LLM 2026](https://relayplane.com/blog/llm-gateway-comparison-2026) — levantamento de fornecedores
