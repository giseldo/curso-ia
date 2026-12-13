# SRE para IA — Resposta a Incidentes Multi-Agente, Runbooks e Detecção Preditiva

> AI SRE usa LLMs fundamentados em dados de infraestrutura (logs, runbooks, topologia de serviço) via RAG para automatizar as fases de investigação, documentação e coordenação. O padrão de arquitetura em 2026 é a orquestração multi-agente — agentes especializados (logs, métricas, runbooks) coordenados por um supervisor; a IA propõe hipóteses e consultas, humanos aprovam decisões de julgamento. Datadog Bits AI e Azure SRE Agent entregam isso como produtos gerenciados. Runbooks estão evoluindo: NeuBird Hawkeye usa avaliação adversarial (dois modelos analisam o mesmo incidente; concordância = confiança, discordância = incerteza); a memória operacional persiste através de mudanças na equipe. A autorremediação permanece cautelosa: a IA sugere, humanos aprovam. A ação totalmente autônoma é restrita (reiniciar pod, reverter deploy específico) com guardrails rígidos — quem vende "configure e esqueça" está exagerando. Fronteira emergente: predição pré-incidente. Pesquisa do MIT relata que um LLM treinado em logs históricos + temperaturas de GPU + padrões de erro de API previu 89% das interrupções com 10-15 min de antecedência. Projeção: 95% dos LLMs corporativos terão failover automatizado até o fim de 2026.

**Tipo:** Learn
**Linguagens:** Python, TypeScript (stdlib, simulador didático de triagem de incidente multi-agente)
**Pré-requisitos:** Phase 17 · 13 (Observability), Phase 17 · 24 (Chaos Engineering)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Diagramar a arquitetura AI SRE multi-agente: supervisor + agentes especializados (logs, métricas, runbooks) + portão de aprovação humana.
- Explicar por que a autorremediação é restrita (reiniciar pod, reverter deploy) em vez de ampla (rearquitetar serviço).
- Nomear o padrão de avaliação adversarial (NeuBird Hawkeye): dois modelos concordam = confiança; discordam = escalar.
- Citar o resultado de detecção precoce de 89% do MIT e a restrição operacional: predições sem atuação são apenas dashboards.

## O problema

Um engenheiro de plantão é acionado às 3h da manhã. "Alta taxa de erro no checkout." Ele verifica Datadog, Loki, três runbooks, o log de deploys. 30 minutos depois percebe que a causa raiz é um OOM no vLLM por um pico de KV cache. Ele reinicia o pod; o erro desaparece.

Em 2026, os primeiros 20 minutos dessa investigação são automatizáveis. Agrupar logs por serviço, correlacionar com deploys recentes, cruzar com runbooks — tudo isso é RAG + uso de ferramentas. Um agente supervisionado pode fazer a triagem de primeira passagem e apresentar uma hipótese antes mesmo de o humano abrir o Datadog.

Remediação totalmente autônoma é um problema diferente. Reiniciar pod: seguro. Escalar pool de GPU: seguro se a política permitir. Rearquitetar o serviço: absolutamente não. A disciplina está em traçar essa linha estreita.

## O conceito

### Arquitetura multi-agente

```
          Incident
             │
             ▼
        Supervisor
        /    |    \
       ▼     ▼     ▼
  Log agent  Metric agent  Runbook agent
       │     │     │
       └─────┴─────┘
             │
             ▼
        Hypothesis + evidence
             │
             ▼
        Human approval
             │
             ▼
        Action (narrow set)
```

O supervisor divide o incidente em subconsultas. Agentes especializados têm acesso a ferramentas (busca de logs, PromQL, recuperação de documentos). O supervisor sintetiza, apresenta hipótese + evidências ao humano. O humano aprova ou redireciona.

### Escopo de autorremediação

**Seguro (restrito)**: reiniciar pod, reverter deploy específico, escalar pool dentro de limites pré-aprovados, ativar feature flag pré-aprovada.

**Não seguro (amplo)**: mudar topologia de serviço, modificar limites de recursos, implantar código novo, mudar IAM, alterar bancos de dados.

Quem vende "configure e esqueça" está exagerando. O conjunto seguro cresce conforme o AI SRE amadurece, mas a fronteira é real.

### Avaliação adversarial (NeuBird Hawkeye)

Dois modelos analisam independentemente o mesmo incidente. Se concordarem na causa raiz, a confiança é alta. Se discordarem, escalam para o humano com ambas as hipóteses visíveis. Padrão simples, filtro eficaz contra causas raiz alucinadas.

### Memória operacional

A rotatividade da equipe é o assassino silencioso do SRE tradicional — conhecimento tribal vai embora. O AI SRE armazena runbooks + post-mortems em um banco vetorial; agentes recuperam a cada novo incidente. Quando novos engenheiros entram, a IA tem o histórico completo.

### Predição pré-incidente

Pesquisa do MIT de 2025: LLM treinado em logs históricos, temperaturas de GPU e padrões de erro de API previu 89% das interrupções 10-15 minutos antes de acontecerem no conjunto de teste.

Choque de realidade: predições sem atuação são dashboards. A questão operacional é "quando prevemos, o que fazemos?". Drenagem preventiva? Acionamento de plantão? Autoescalonamento? A resposta é específica da política.

### Produtos em 2026

- **Datadog Bits AI** — copiloto de SRE gerenciado dentro do Datadog.
- **Azure SRE Agent** — nativo da Azure.
- **NeuBird Hawkeye** — avaliação adversarial + memória operacional.
- **PagerDuty AIOps** — triagem + deduplicação.
- **Incident.io Autopilot** — comandante de incidente + coordenação.

### Runbooks como código

Runbooks evoluem de páginas do Confluence para markdown versionado com seções estruturadas (sintoma, hipótese, verificar, agir). Runbooks estruturados alimentam uma melhor recuperação RAG. Comece qualquer rollout de AI-SRE transformando runbooks não estruturados em estruturados.

### Números que você deve lembrar

- Detecção precoce do MIT: 89% das interrupções, 10-15 min de antecedência.
- Triagem multi-agente: supervisor + (logs, métricas, runbooks) + humano.
- Conjunto seguro de autorremediação: reiniciar pod, reverter deploy, escalar dentro dos limites.
- Avaliação adversarial: dois modelos independentes; concordância = confiança.

```figure
i4-incident-agents
```

## Use na prática

`code/main.py` simula uma triagem multi-agente: agente de log encontra erro, agente de métrica encontra pico de CPU, agente de runbook associa a problema conhecido. O supervisor ranqueia hipóteses.

## Entregue

Esta lição produz `outputs/skill-ai-sre-plan.md`. Dados plantão atual, volume de incidentes e maturidade da equipe, projeta um rollout de AI SRE.

## Exercícios

1. Execute `code/main.py`. E se os agentes de log e métrica discordarem? Como o supervisor resolve?
2. Defina três ações de autorremediação "seguras" para o seu serviço. Justifique cada uma.
3. Escreva um template de runbook estruturado: seções, campos obrigatórios, comandos de verificação.
4. A detecção preditiva dispara com 12 min de antecedência. Qual é sua política — pager, pré-drenagem ou ambos?
5. Argumente se uma equipe de 3 pessoas deve adotar AI SRE em 2026 ou esperar. Considere maturidade, volume e risco.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| AI SRE | "agente para plantão" | Investigação + coordenação de incidentes apoiada por LLM |
| Supervisor agent | "o orquestrador" | Agente de nível superior dividindo incidentes em subconsultas |
| Specialized agent | "agente de domínio" | Subagente com acesso a ferramentas (logs, métricas, runbooks) |
| Auto-remediation | "a IA conserta" | Ação restrita pré-aprovada; NÃO rearquitetura ampla |
| Operational memory | "runbooks vetoriais" | Post-mortems + runbooks em banco vetorial para RAG |
| Adversarial eval | "checagem de dois modelos" | Análises independentes; concordância = confiança |
| NeuBird Hawkeye | "o adversarial" | Produto com padrão de avaliação adversarial + memória |
| Bits AI | "agente SRE do Datadog" | AI SRE gerenciado pelo Datadog |
| Pre-incident prediction | "detecção precoce" | 10-15 min de antecedência na predição de interrupção |

## Leitura complementar

- [incident.io — AI SRE Complete Guide 2026](https://incident.io/blog/what-is-ai-sre-complete-guide-2026)
- [InfoQ — Human-Centred AI for SRE](https://www.infoq.com/news/2026/01/opsworker-ai-sre/)
- [DZone — AI in SRE 2026](https://dzone.com/articles/ai-in-sre-whats-actually-coming-in-2026)
- [Datadog Bits AI](https://www.datadoghq.com/product/bits-ai/)
- [NeuBird Hawkeye](https://www.neubird.ai/)
- [awesome-ai-sre](https://github.com/agamm/awesome-ai-sre)
