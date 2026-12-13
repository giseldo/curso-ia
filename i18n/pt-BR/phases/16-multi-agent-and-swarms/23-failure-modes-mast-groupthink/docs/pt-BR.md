# Modos de falha — MAST, Groupthink, Monocultura, Erros em cascata

> A taxonomia de referência para 2026 é o **MAST** (Cemri et al., NeurIPS 2025, arXiv:2503.13657), derivado de 1.642 traces de execução em 7 sistemas multiagente (MAS) open-source estado da arte, mostrando uma **taxa de falha de 41–86,7%**. Três categorias raiz: **Problemas de especificação** (41,77%) — ambiguidade de papéis, definições de tarefa pouco claras; **Falhas de coordenação** (36,94%) — quebras de comunicação, dessincronização de estado; **Lacunas de verificação** (21,30%) — validação ausente, falta de checagens de qualidade. A família **Groupthink** (arXiv:2508.05687) acrescenta: colapso de monocultura (mesmo modelo base → falhas correlacionadas), viés de conformidade (agentes reforçam os erros uns dos outros), teoria da mente deficiente, dinâmicas de motivos mistos e falhas de confiabilidade em cascata. Exemplo em cascata: tempestades de retry (*retry storms*), em que uma falha de pagamento dispara retentativas de pedido, que disparam retentativas de estoque, que sobrecarregam o serviço de estoque (10x de carga em segundos — exige *circuit breakers*). Envenenamento de memória (*memory poisoning*): a alucinação de um agente entra na memória compartilhada, agentes downstream a tratam como fato; a acurácia decai gradualmente, tornando o diagnóstico da causa raiz doloroso. O **STRATUS** (NeurIPS 2025) reporta melhoria de 1,5x no sucesso de mitigação via agentes especializados em detecção / diagnóstico / validação. Esta lição trata os modos de falha como alvos de engenharia de primeira classe.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 13 (Memória compartilhada), Fase 16 · 14 (Consenso e BFT), Fase 16 · 15 (Topologia de votação e debate)
**Tempo:** ~75 minutos

## O problema

Sistemas multiagente falham de 41% a 86,7% das vezes em tarefas reais (Cemri et al. 2025 mediram isso em 7 MAS open-source). Isso não se depura "apenas adicionando mais agentes". As falhas têm causas estruturais. A taxonomia MAST fornece as categorias. Esta lição mapeia cada categoria para um padrão concreto de detecção, diagnóstico e mitigação para que os números deixem de parecer arbitrários.

A prática de produção de 2026 é tratar modos de falha como entradas de design. Sua arquitetura não está "boa o suficiente" até que você consiga apontar para cada categoria MAST e nomear a mitigação que implantou.

## O conceito

### Categorias MAST

**Problemas de especificação (41,77% das falhas).** A tarefa do agente não foi definida com precisão suficiente. Exemplos:

- Ambiguidade de papéis: dois agentes acham que ambos são o revisor.
- Tarefa subespecificada: "resuma isto" quando o usuário queria um ângulo específico.
- Critérios de sucesso implícitos: o agente não consegue saber se teve sucesso.

Mitigações:
- Escreva contratos de papel explícitos. O prompt de cada agente declara o que ele faz *e o que ele não faz*.
- Testes de aceitação por tarefa. Antes de o agente começar, defina "concluído se parece com X".
- Checagem de especificação pré-voo (*pre-flight*): um agente separado revisa a definição da tarefa antes do despacho.

**Falhas de coordenação (36,94%).** Quebras de comunicação ou de estado.

Exemplos:
- Dois agentes atualizam o estado compartilhado sem sincronização.
- Mensagem perdida entre agentes (falha de fila, timeout).
- Deriva de estado (*state drift*): agente A acha que a tarefa terminou; agente B ainda está executando.

Mitigações:
- Estado compartilhado versionado com concorrência otimista.
- Confirmação explícita (*acknowledgment*) para mensagens críticas (retentar até receber *ack*).
- Checkpoints periódicos de sincronização de estado; detectar deriva cedo.

**Lacunas de verificação (21,30%).** Nenhuma checagem independente sobre as saídas.

Exemplos:
- Um agente declara sucesso; ninguém verifica.
- Cadeia de agentes em que cada um confia na saída do anterior.
- Cobertura de testes ausente no comportamento composto emergente.

Mitigações:
- Agente verificador independente (Lição 13). Somente leitura, acesso independente à fonte.
- Contrato explícito de repasse (*handoff*): "a saída de A precisa passar pelo verificador C antes de B começar".
- Registro de resultados (*outcome logging*) para análise pós-hoc.

### Família Groupthink (arXiv:2508.05687)

Cinco falhas relacionadas quando agentes se homogeneízam ou imitam uns aos outros:

**Colapso de monocultura.** Mesmo modelo base ou dados de treinamento → erros correlacionados. Quando três agentes compartilham um LLM, compartilham suas alucinações.

**Viés de conformidade.** Agentes se ajustam em direção ao par mais barulhento ou mais confiante, mesmo quando errado.

**ToM deficiente.** Agentes falham em modelar as crenças uns dos outros; a coordenação desmorona (Lição 18).

**Dinâmicas de motivos mistos.** Agentes com incentivos parcialmente alinhados derivam para um meio-termo de compromisso que não satisfaz ninguém.

**Falhas de confiabilidade em cascata.** O padrão de erro de um componente dispara padrões de erro em componentes dependentes.

### Exemplo em cascata — a tempestade de retry

Um padrão clássico de incidente em 2026:

```text
serviço de pagamento falha em 10% das requisições
   ↓
agente de pedidos retenta o pagamento (backoff exponencial, mas ingênuo)
   ↓
cada retentativa é uma nova checagem de estoque do pedido
   ↓
serviço de estoque vê 2x a carga normal
   ↓
serviço de estoque começa a dar timeout
   ↓
todo pedido retenta a checagem de estoque
   ↓
serviço de estoque vê 10x a carga normal
   ↓
cluster cai
```

A correção é clássica: **circuit breakers**. Quando a taxa de erro downstream excede o limiar, faça curto-circuito com resultados em cache ou padrão. Além disso, limite o orçamento de retentativas por requisição.

Circuit breakers são uma das poucas mitigações de falhas multiagente que você toma emprestada diretamente de sistemas distribuídos sem modificação.

### Envenenamento de memória (revisitado)

Da Lição 13: a alucinação de um agente se torna fato na memória compartilhada; agentes downstream raciocinam sobre o fato envenenado. Em termos MAST, isso é uma lacuna de verificação na camada de memória compartilhada.

O decaimento gradual da acurácia é o sintoma. Você não tem um crash; você tem uma deriva lenta cuja causa raiz é difícil de diagnosticar.

Mitigação: log append-only, proveniência, verificador não gravável. Já coberto na Lição 13.

### STRATUS — agentes especializados para detecção de falhas

O STRATUS (NeurIPS 2025) reporta melhoria de 1,5x no sucesso de mitigação quando você implanta:

- **Agente de detecção.** Observa padrões de sintomas (alta discordância, picos de retry, deriva de acurácia).
- **Agente de diagnóstico.** Dados os sintomas, infere a causa raiz provável a partir da taxonomia MAST.
- **Agente de validação.** Após a aplicação de uma mitigação, verifica se os sintomas desapareceram.

Isso é resposta a incidentes no estilo SRE, aplicada a sistemas de agentes. Todos os três papéis podem ser agentes LLM com prompts especializados.

### A auditoria de modos de falha

Uma melhor prática de 2026 é uma auditoria trimestral (e por release principal) de modos de falha:

1. **Amostra de traces.** Colete ~1.000 traces reais de execução.
2. **Categorize.** Para as falhas de cada trace, mapeie para as categorias MAST + Groupthink.
3. **Calcule a taxa de falha por categoria.** Quais categorias dominam seu sistema?
4. **Ranqueie mitigações.** Qual correção eliminaria mais falhas?
5. **Escolha 2–3 mitigações.** Implemente; reaudite no próximo trimestre.

A disciplina é mais importante do que as escolhas específicas. Sem auditorias, as falhas se misturam ao ruído e nunca são endereçadas sistematicamente.

### Quando sistemas falham silenciosamente

A categoria de falha mais perigosa é a falha silenciosa de corretude. Um sistema que falha ruidosamente (crash, exceção, alerta) pode ser monitorado. Um sistema que produz saídas plausíveis, porém erradas, não pode ser detectado por logs de exceção. É por isso que lacunas de verificação são a categoria mais cara por falha, mesmo representando apenas 21,30% em contagem.

Invista em:
- Revisão humana baseada em amostragem.
- Testes de regressão em golden datasets.
- Checagem cruzada entre agentes em saídas importantes.

### Falha vs falha lenta

Algumas falhas são imediatas; outras são lentas. Falhas imediatas (timeout, incompatibilidade de schema, erro de autenticação) são baratas de detectar. Falhas lentas (envenenamento de memória, deriva de monocultura, ambiguidade de papéis) são caras de detectar e prevenir.

A jogada de engenharia de 2026: instrumente proxies de falha lenta para capturar a deriva antes que ela se torne um erro visível. Taxa de concordância, taxa de retry, distribuição de tamanho de saída e distância de edição entre versões consecutivas de agentes são todos proxies úteis.

```figure
a5-retry-cascade
```

## Construa na prática

`code/main.py` implementa:

- `FailureTaxonomy` — categoriza incidentes simulados nas categorias MAST + Groupthink.
- `CircuitBreaker` — padrão clássico; abre quando a taxa de erro excede o limiar.
- `RetryStormSimulator` — mostra a falha em cascata; alterna o circuit breaker entre ligado / desligado.
- `DetectionAgent` — detector de sintomas no estilo STRATUS com regras predefinidas.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada:
- tempestade de retry sem circuit breaker: erros de estoque explodem (simulado).
- com circuit breaker: limite no limiar; respostas em modo degradado servidas.
- agente de detecção sinaliza o padrão e nomeia a categoria MAST.

## Use na prática

`outputs/skill-mast-auditor.md` executa uma auditoria de modos de falha no estilo MAST em um sistema multiagente. Traces → categorização → ranqueamento de mitigações.

## Entregue

Disciplina de modos de falha em produção:

- **Auditoria MAST por trimestre.** Não anual. As categorias mudam conforme seu sistema cresce.
- **Circuit breakers em todo lugar.** Em cada chamada de saída para qualquer serviço dependente. Limiar padrão de abertura em 5–10% de taxa de erro.
- **Golden datasets.** Pequenos, de alta qualidade, auditados manualmente. Teste de regressão semanal contra eles.
- **Trio STRATUS.** Agentes de Detecção + Diagnóstico + Validação monitorando a produção. Comece apenas com o agente de detecção; adicione diagnóstico quando os sintomas forem ruidosos.
- **Orçamento de falhas (*failure budget*).** SLO explícito para taxa de falha por categoria. Exceder o orçamento dispara uma conversa de interrupção de deploy (*stop-shipping*).

## Exercícios

1. Execute `code/main.py`. Confirme que o circuit breaker limita a tempestade de retry. Varie o limiar de falha e observe o tradeoff.
2. Implemente um **proxy de falha lenta**: taxa de concordância entre 3 agentes paralelos. Quando cair abruptamente, dispare um alerta. Simule uma deriva de monocultura correlacionando gradualmente as saídas dos agentes.
3. Leia Cemri et al. (arXiv:2503.13657). Escolha um dos 7 sistemas MAS deles e mapeie suas 3 principais categorias de falha. Como elas se comparam ao que o MAST prevê?
4. Leia o artigo sobre Groupthink (arXiv:2508.05687). Identifique qual dos cinco padrões é o mais difícil de detectar em produção. Proponha uma métrica proxy.
5. Projete um trio detecção-diagnóstico-validação no estilo STRATUS para um sistema multiagente específico que você conhece. Quais sintomas a detecção observa? Quais mitigações o diagnóstico recomenda? Como a validação confirma que funcionam?

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| MAST | "A taxonomia de 2026" | Cemri 2025; 3 categorias raiz + 14 subtipos de falhas. |
| Problema de especificação | "Ambiguidade de papéis" | Tarefa ou papel subdefinido; agentes não sabem o que fazer. |
| Falha de coordenação | "Deriva de estado" | Quebra de comunicação ou sincronização entre agentes. |
| Lacuna de verificação | "Ninguém checou" | Saídas aceitas sem validação independente. |
| Família Groupthink | "Falhas de homogeneidade" | Monocultura, conformidade, ToM deficiente, motivos mistos, cascata. |
| Colapso de monocultura | "Mesmo modelo, mesmas alucinações" | Erros correlacionados por modelo base ou dados de treino compartilhados. |
| Tempestade de retry | "Amplificação de erro em cascata" | Uma falha dispara retentativas que amplificam a carga downstream. |
| Circuit breaker | "Falhar rápido na taxa de erro" | Abre quando a taxa de erro excede o limiar; curto-circuito com padrão. |
| STRATUS | "Trio de resposta a incidentes" | Agentes de detecção + diagnóstico + validação. 1,5x de sucesso em mitigação. |
| Envenenamento de memória | "Alucinações se propagam" | Fato na memória compartilhada contaminado; agentes downstream raciocinam sobre veneno. |

## Leitura complementar

- [Cemri et al. — Why Do Multi-Agent LLM Systems Fail?](https://arxiv.org/abs/2503.13657) — taxonomia MAST, NeurIPS 2025
- [Groupthink failures in multi-agent LLMs](https://arxiv.org/abs/2508.05687) — monocultura, conformidade e a taxonomia das cinco famílias
- [STRATUS — specialized agents for MAS incident response](https://neurips.cc/) — entrada nos anais do NeurIPS 2025 (detecção + diagnóstico + validação)
- [Release It! — stability patterns (Nygard)](https://pragprog.com/titles/mnee2/release-it-second-edition/) — a referência canônica de circuit-breaker
- [Anthropic — Multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) — notas de modos de falha em produção
