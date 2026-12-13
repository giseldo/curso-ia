# Portões de Verificação

> O agente não decide quando o próprio trabalho está concluído. Um portão de verificação lê o contrato de escopo, o log de feedback, o relatório de regras e o diff, e responde a uma única pergunta: esta tarefa está realmente completa? Se o portão disser não, a tarefa não está concluída, não importa o que o chat diga.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 33 (Regras), Fase 14 · 36 (Escopo), Fase 14 · 37 (Feedback)
**Tempo:** ~55 minutos

## Objetivos de aprendizagem

- Definir um portão de verificação como uma função determinística sobre os artefatos do workbench.
- Combinar relatório de regras, relatório de escopo, registros de feedback e diff em um único veredito.
- Emitir um `verification_report.json` que tanto o agente revisor quanto o CI consigam ler.
- Recusar o avanço de uma tarefa diante de qualquer falha de severidade `block`, sem exceção.

## O problema

Agentes declaram sucesso com facilidade demais. Três formatos de falha dominam:

- "Parece bom." O modelo leu o próprio diff e decidiu que estava correto.
- "Testes passaram." Dito com confiança. Nenhum registro de que o teste realmente rodou.
- "Aceitação atendida." Critérios de aceitação interpretados de forma tão frouxa que significam "qualquer coisa parecida com pronto".

A solução no workbench é um único portão de verificação que lê os artefatos que o agente já produziu e toma a decisão. O portão é determinístico. O portão está sob controle de versão. O portão está conectado ao CI. O agente não consegue suborná-lo.

## O conceito

```mermaid
flowchart TD
  Diff[Diff] --> Gate[verify_agent.py]
  Scope[scope_report.json] --> Gate
  Rules[rule_report.json] --> Gate
  Feedback[feedback_record.jsonl] --> Gate
  Gate --> Verdict[verification_report.json]
  Verdict --> Pass{passed?}
  Pass -- sim --> Review[Agente Revisor]
  Pass -- não --> Refuse[recusar conclusão + expor ao humano]
```

### O que o portão verifica

| Verificação | Artefato de origem | Severidade |
|-------------|--------------------|------------|
| Todos os comandos de aceitação rodaram | `feedback_record.jsonl` | block |
| Todos os comandos de aceitação saíram com zero | `feedback_record.jsonl` | block |
| Verificação de escopo sem escritas proibidas | `scope_report.json` | block |
| Verificação de escopo sem escritas fora de escopo | `scope_report.json` | block ou warn |
| Todas as regras de severidade block passam | `rule_report.json` | block |
| Nenhum código de saída `null` no feedback | `feedback_record.jsonl` | block |
| Arquivos tocados correspondem a `scope.allowed_files` | ambos | warn |

Um achado `warn` anota o veredito; um achado `block` impede `passed: true`.

### Determinístico, não probabilístico

O portão deve produzir o mesmo veredito para o mesmo conjunto de artefatos todas as vezes. Sem juízes LLM. Juízes LLM pertencem ao lado do revisor (Fase 14 · 39), onde o objetivo é avaliação qualitativa, não status.

### Um relatório, um caminho

O portão emite um `verification_report.json` por encerramento de tarefa, gravado em `outputs/verification/<task_id>.json`. O CI consome o mesmo caminho. Múltiplos portões com caminhos diferentes bifurcam a fonte de verdade.

### Recusar sem exceção

Achados de severidade `block` não podem ser sobrescritos pelo agente. Eles só podem ser sobrescritos por um humano, com um `override_reason` registrado e um id de usuário `overridden_by`. A sobrescrita é uma alteração assinada, não uma decisão do agente.

```figure
wb-gate-sequence
```

## Construa na prática

`code/main.py` implementa:

- Um carregador para cada artefato de entrada, todos simulados localmente para que a lição seja autocontida.
- Uma função pura `verify(task_id, artifacts) -> VerdictReport`.
- Um impressor que exibe os resultados por verificação e o resultado final de aprovação/reprovação.
- Uma demonstração com três cenários de tarefa: aprovação limpa, desvio de escopo e aceitação ausente.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: três relatórios de veredito, cada um salvo ao lado do script.

## Padrões de produção na prática

Cinco padrões elevam o portão de "mais um job de lint" para "a fronteira decisória".

**Defesa em profundidade, não um único portão.** Hook de pré-commit → verificação de status no CI → hook de autorização pré-ferramenta → portão pré-merge. Cada camada é determinística, de modo que uma falha em uma camada é capturada pela seguinte. O playbook de março de 2026 do microservices.io é explícito: o hook de pré-commit não é contornável porque, ao contrário de uma skill no lado do modelo, ele não depende de o agente seguir instruções. O portão de verificação fica na camada de CI / pré-merge.

**Defesa por verificação determinística, juiz de modelo apenas para nuance.** O pareamento Hybrid Norm de 2026 da Anthropic: recompensas verificáveis (testes unitários, checagens de esquema, códigos de saída) respondem "o código resolveu o problema?" — rubricas de LLM respondem "o código é legível, seguro, segue o estilo?". O portão executa a primeira classe; o revisor (Fase 14 · 39) executa a segunda. Misturá-las colapsa o sinal.

**Log de sobrescritas assinado, não threads no Slack.** Toda sobrescrita emite uma linha em `outputs/verification/overrides.jsonl` com: timestamp, código do achado, motivo, usuário assinante e commit HEAD atual. O runtime recusa qualquer sobrescrita sem assinatura; a trilha de auditoria é rastreada no git. Essa é a linha entre uma política de sobrescrita e teatro de sobrescrita.

**Piso de cobertura como verificação de primeira classe.** Um `coverage_report.json` alimenta uma verificação `coverage_floor` (padrão de 80%). O portão falha se a cobertura medida cair abaixo do piso ou abaixo do piso do merge anterior por mais de 1 ponto percentual. Sem essa verificação, agentes apagam silenciosamente testes que falham e os relatórios de verificação continuam verdes.

**Modo `--strict` promove `warn` a `block`.** Para branches de release, PRs que bloqueiam entrega ou triagem pós-incidente, `--strict` transforma cada aviso em falha bloqueante. A flag é opt-in por branch; não é o padrão global, porque modo estrito em tudo corrói o fluxo do dia a dia.

## Use na prática

Padrões de produção:

- **Etapa de CI.** Um job `verify_agent` executa o portão contra os artefatos finais do agente. A proteção de merge recusa sem `passed: true`.
- **Hook pré-handoff.** O runtime do agente chama o portão antes de gerar o documento de handoff. Sem veredito verde, sem handoff.
- **Triagem manual.** Operadores leem o relatório quando um agente declara sucesso e um humano desconfia.

O portão é a fronteira decisória no fluxo do workbench. Toda outra superfície está a montante dele.

## Entregue

`outputs/skill-verification-gate.md` conecta o portão a um projeto específico: quais comandos de aceitação o alimentam, quais regras têm severidade `block`, quais escritas fora de escopo são toleradas e como o log de auditoria de sobrescritas é armazenado.

## Exercícios

1. Adicione uma verificação `coverage_floor`: o comando de teste deve produzir um relatório de cobertura com pelo menos 80%. Decida qual artefato carrega o piso.
2. Dê suporte ao modo `--strict`, que promove todo `warn` a `block`. Documente os casos em que o modo estrito é o padrão correto.
3. Faça o portão produzir um resumo em Markdown além do JSON. Defenda quais campos pertencem ao resumo.
4. Adicione uma verificação `time_since_last_human_touch`: qualquer arquivo editado em até 60 segundos após uma digitação humana fica isento de sinalizações de fora de escopo.
5. Execute o portão em um diff real de agente do seu produto. Quantos achados são reais e quantos são ruído? Onde o portão precisa evoluir?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Portão de verificação | "A checagem que barra tudo" | Função determinística sobre artefatos do workbench que produz um veredito de aprovação/reprovação |
| Severidade block | "Falha dura" | Um achado que impede `passed: true` e exige uma sobrescrita assinada |
| Log de sobrescritas | "Por que deixamos passar" | Entradas assinadas com motivo e id de usuário, auditadas por revisão |
| Comando de aceitação | "A prova" | Um comando de shell cujo código de saída zero define o que `done` significa |
| Caminho único de relatório | "Fonte de verdade" | `outputs/verification/<task_id>.json`, consumido tanto pelo CI quanto por humanos |

## Leitura complementar

- [Anthropic, Harness design for long-running application development](https://www.anthropic.com/engineering/harness-design-long-running-apps)
- [OpenAI Agents SDK guardrails](https://openai.github.io/openai-agents-python/guardrails/)
- [microservices.io, GenAI dev platform: guardrails](https://microservices.io/post/architecture/2026/03/09/genai-development-platform-part-1-development-guardrails.html) — defesa em profundidade entre pré-commit e CI
- [ICMD, The 2026 Playbook for Agentic AI Ops](https://icmd.app/article/the-2026-playbook-for-agentic-ai-ops-guardrails-costs-and-reliability-at-scale-1776661990431) — escada de portões de aprovação (rascunho → aprovação → automático sob limiares)
- [Type-Checked Compliance: Deterministic Guardrails (arXiv 2604.01483)](https://arxiv.org/pdf/2604.01483) — Lean 4 como limite superior de portões determinísticos
- [logi-cmd/agent-guardrails — merge gate spec](https://github.com/logi-cmd/agent-guardrails) — portões de escopo + testes de mutação
- [Guardrails AI x MLflow](https://guardrailsai.com/blog/guardrails-mlflow) — validadores determinísticos como pontuadores de CI
- Fase 14 · 27 — defesas contra prompt injection (o par adversarial do portão)
- Fase 14 · 36 — o contrato de escopo que este portão impõe
- Fase 14 · 37 — o log de feedback que este portão avalia
- Fase 14 · 39 — o agente revisor para o qual o portão entrega o trabalho
