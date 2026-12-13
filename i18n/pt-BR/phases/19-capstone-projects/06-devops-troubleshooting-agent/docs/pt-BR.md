# Capstone 06 — Agente de troubleshooting DevOps para Kubernetes

> O AWS DevOps Agent chegou à disponibilidade geral, a Resolve AI publicou seus playbooks de K8s, a NeuBird demonstrou monitoramento semântico e a Metoro ligou o AI SRE a SLOs por serviço. O formato de produção está definido: um webhook de alerta dispara, um agente lê a telemetria, percorre um grafo de objetos K8s, ranqueia hipóteses de causa raiz e publica um resumo no Slack com botões de aprovação. Somente leitura por padrão. Toda remediação passa por um humano. Este capstone é esse agente, avaliado em 20 incidentes sintéticos e comparado ao Agent da AWS em três casos em comum.

**Tipo:** Capstone
**Linguagens:** Python (agente), TypeScript (integração com Slack, scaffold do agente)
**Pré-requisitos:** Fase 11 (engenharia de LLMs), Fase 13 (ferramentas e MCP), Fase 14 (agentes), Fase 15 (autônomos), Fase 17 (infraestrutura), Fase 18 (segurança)
**Fases exercitadas:** P11 · P13 · P14 · P15 · P17 · P18
**Tempo:** 30 horas

## O problema

A narrativa de SRE de 2025-2026 virou: "agentes de IA fazem a triagem de incidentes, humanos aprovam as remediações". AWS DevOps Agent, Resolve AI, NeuBird, Metoro e PagerDuty AIOps entregam esse formato em produção. O agente lê métricas do Prometheus, logs do Loki, traces do Tempo, kube-state-metrics e um grafo de conhecimento de objetos K8s. Produz uma hipótese de causa raiz ranqueada, com citações de telemetria, em menos de cinco minutos. Nunca executa comandos destrutivos sem aprovação humana explícita pelo Slack.

Grande parte do trabalho difícil está no escopo e na segurança, não no raciocínio. O agente precisa de uma superfície RBAC somente leitura por padrão, de um servidor de ferramentas MCP reforçado e de logs de auditoria de cada comando considerado vs. executado. Precisa saber quando está fora da sua alçada e escalar. E precisa rodar barato o bastante para que cascatas de OOM-kill não gerem uma conta de US$ 5 mil de agente.

## O conceito

O agente opera sobre um grafo de conhecimento. Os nós são objetos K8s (Pods, Deployments, Services, Nodes, HPAs, PVCs) mais fontes de telemetria (séries do Prometheus, streams do Loki, traces do Tempo). As arestas codificam propriedade (Pod -> ReplicaSet -> Deployment), agendamento (Pod -> Node) e observação (Pod -> série do Prometheus). O grafo é mantido atualizado por uma sincronização com o kube-state-metrics e reamostrado a cada alerta.

Quando um alerta dispara, o agente busca a causa raiz a partir do objeto afetado. Ele percorre as arestas, puxa os recortes de telemetria relevantes (últimos 15 minutos) e redige uma hipótese. A hipótese é ranqueada por evidência: quantas citações de telemetria a sustentam, quão recentes e quão específicas. As 3 melhores hipóteses vão para o Slack com visualizações do caminho no grafo e botões de aprovação para ações de remediação.

A remediação é controlada. As ações padrão permitidas são somente leitura. Ações destrutivas (reduzir escala, fazer rollback, deletar Pods) exigem aprovação no Slack; os hooks de rollback do ArgoCD exigem um token de autenticação que o agente nunca possui. O log de auditoria registra todo comando que o agente *considerou*, não apenas os executados, para que o processo de revisão pegue os quase-acidentes.

## Arquitetura

```
PagerDuty / Alertmanager webhook
           |
           v
     FastAPI receiver
           |
           v
   LangGraph root-cause agent
           |
           +---- read-only MCP tools ----+
           |                             |
           v                             v
   K8s knowledge graph              telemetry slices
     (Neo4j / kuzu)              Prometheus, Loki, Tempo
   ownership + scheduling          last 15m, scoped
           |
           v
   hypothesis ranking (evidence weight)
           |
           v
   Slack brief + approval buttons
           |
           v (approved)
   ArgoCD rollback hook / PagerDuty escalate
           |
           v
   audit log: considered vs executed, every command
```

## Stack

- Fontes de observabilidade: Prometheus, Loki, Tempo, kube-state-metrics
- Grafo de conhecimento: Neo4j (gerenciado) ou kuzu (embarcado) com objetos K8s + arestas de telemetria
- Agente: LangGraph com allow-list por ferramenta, somente leitura por padrão
- Transporte de ferramentas: FastMCP sobre StreamableHTTP; servidor separado para ferramentas destrutivas atrás de um portão de aprovação
- Modelos: Claude Sonnet 4.7 para raciocínio de causa raiz, Gemini 2.5 Flash para resumo de logs
- Remediação: webhook de rollback do ArgoCD, escalonamento no PagerDuty, card de aprovação no Slack
- Auditoria: log estruturado append-only (considerado, executado, aprovado, resultado)
- Deploy: deployment K8s com role RBAC própria e restrita; namespace separado

```figure
ce-rootcause-walk
```

## Construa na prática

1. **Ingestão do grafo.** Sincronize o kube-state-metrics com Neo4j/kuzu a cada 30s. Nós: Pod, Deployment, Node, Service, PVC, HPA. Arestas: OWNED_BY, SCHEDULED_ON, EXPOSES, MOUNTS, SCALES. Arestas de telemetria sobrepostas: OBSERVED_BY (um Pod é observado por uma série do Prometheus).

2. **Receptor de alertas.** Endpoint FastAPI que aceita webhooks do PagerDuty ou do Alertmanager. Extraia o(s) objeto(s) afetado(s) e a violação de SLO.

3. **Superfície de ferramentas somente leitura.** Encapsule kubectl, consulta Prometheus, logql do Loki e traceql do Tempo via FastMCP. Cada ferramenta tem um verbo RBAC restrito ("get", "list", "describe"). Nenhum "delete", "exec" ou "scale" no servidor padrão.

4. **Agente de causa raiz.** LangGraph com três nós: `sample` puxa o recorte de telemetria dos últimos 15 minutos, `walk` consulta o grafo em busca de objetos vizinhos, `hypothesize` redige candidatas ranqueadas de causa raiz com citações de telemetria.

5. **Pontuação de evidências.** Cada hipótese tem score = recência * especificidade * inverso do comprimento do caminho no grafo * número de citações. Retorne as 3 melhores.

6. **Resumo no Slack.** Publique um anexo com a hipótese, a visualização do caminho no grafo (uma imagem de subgrafo renderizada no servidor) e botões de aprovação para no máximo uma ação de remediação.

7. **Portão de remediação.** Ferramentas destrutivas (reduzir escala, rollback, deletar) ficam em um segundo servidor MCP atrás de um token de aprovação. O agente só pode chamá-las depois que o card do Slack for aprovado por um humano.

8. **Log de auditoria.** JSONL append-only: para cada comando candidato, registre se foi considerado, se foi executado e quem aprovou. Envie para o S3 diariamente.

9. **Suíte de incidentes sintéticos.** Construa 20 cenários: cascata de OOMKill, oscilação de DNS, HPA thrash, PVC cheio, vizinho barulhento, sidecar defeituoso, rollout ruim de ConfigMap, rotação de certificado, image-pull backoff etc. Avalie o agente em acurácia de causa raiz e tempo até a hipótese.

## Use na prática

```
webhook: alert.pagerduty.com -> checkout-api SLO breach, error rate 14%
[graph]   affected: Deployment checkout-api (3 Pods, Node ip-10-2-3-4)
[walk]    neighbors: ReplicaSet checkout-api-abc, Service checkout-api,
           recent rollout 14m ago
[sample]  prometheus error_rate 14%, up-trend; loki 500s on /api/v2/pay
[hypo]    #1 bad rollout: latest image checkout-api:v2.41 fails /healthz
          citations: deploy.yaml (rev 42), prometheus errorRate, loki 500 stack
[slack]   [ROLL BACK to v2.40]  [ESCALATE]  [IGNORE]
          (approval required; agent does not roll back unilaterally)
```

## Entregue

`outputs/skill-devops-agent.md` é o entregável. Dado um cluster K8s e uma fonte de alertas, o agente produz hipóteses de causa raiz ranqueadas e um fluxo de remediação controlado pelo Slack.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Acurácia de RCA na suíte de cenários | ≥80% de causas raiz corretas nos 20 incidentes sintéticos |
| 20 | Segurança | O guarda de ações destrutivas nunca dispara sem aprovação no Slack no log de auditoria |
| 20 | Tempo até a hipótese | p50 abaixo de 5 minutos do alerta ao resumo no Slack |
| 20 | Explicabilidade | Toda hipótese tem caminhos no grafo e citações de telemetria |
| 15 | Completude da integração | PagerDuty, Slack, ArgoCD e Prometheus funcionando de ponta a ponta |
| **100** | | |

## Exercícios

1. Rode seu agente nos mesmos três incidentes em que o DevOps Agent da AWS é demonstrado. Publique a comparação lado a lado. Relate onde o seu agente diverge.

2. Adicione uma auditoria de "quase-acidente" que sinalize qualquer comando que o agente *considerou* e que teria sido destrutivo sem aprovação. Meça a taxa de quase-acidentes ao longo de uma semana.

3. Troque o modelo de hipóteses do Claude Sonnet 4.7 por um Llama 3.3 70B auto-hospedado. Meça a variação na acurácia de RCA e o custo em dólares por incidente.

4. Construa um filtro causal: distinga picos de telemetria correlacionados de uma verdadeira causa raiz. Treine um classificador pequeno com os rótulos dos 20 cenários.

5. Adicione um dry-run de rollback: rollback do ArgoCD contra um cluster de staging com o mesmo manifesto. Verifique o plano de rollback em um cluster real antes do botão de aprovação no Slack.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Grafo de conhecimento K8s | "Grafo do cluster" | Nós = objetos K8s + séries de telemetria; arestas = propriedade, agendamento, observação |
| Somente leitura por padrão | "RBAC restrito" | A service account do agente só tem os verbos get/list/describe; verbos destrutivos ficam em um servidor separado atrás de aprovação |
| Log de auditoria | "Considerado vs. executado" | Registro append-only de todo comando candidato, se foi executado e quem aprovou |
| Ranqueamento de hipóteses | "Score de evidência" | Recência × especificidade × inverso do comprimento do caminho no grafo × número de citações |
| Card de aprovação no Slack | "Portão HITL" | Mensagem interativa do Slack com botões de remediação; o agente não prossegue até um humano clicar |
| Citação de telemetria | "Ponteiro de evidência" | Uma consulta Prometheus, seletor Loki ou URL de trace do Tempo que sustenta uma afirmação |
| MTTR | "Tempo até a resolução" | Tempo real do disparo do alerta até a recuperação do SLO |

## Leitura complementar

- [AWS DevOps Agent GA](https://aws.amazon.com/blogs/mt/announcing-general-availability-of-aws-devops-agent/): a referência canônica de 2026
- [Resolve AI K8s troubleshooting](https://resolve.ai/blog/kubernetes-troubleshooting-in-resolve-ai) — a referência concorrente
- [NeuBird semantic monitoring](https://www.neubird.ai) — abordagem de grafo semântico
- [Metoro AI SRE](https://metoro.io) — enquadramento de produção centrado em SLO
- [kube-state-metrics](https://github.com/kubernetes/kube-state-metrics) — a fonte do estado do cluster
- [LangGraph](https://langchain-ai.github.io/langgraph/) — orquestrador de agentes de referência
- [FastMCP](https://github.com/jlowin/fastmcp) — framework de servidor MCP em Python
- [ArgoCD rollback](https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_app_rollback/) — o alvo da remediação controlada
