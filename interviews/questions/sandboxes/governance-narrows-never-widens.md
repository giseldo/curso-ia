---
id: governance-narrows-never-widens
title: Uma allowlist para cada notebook e quem a amplia
card: sandboxes
kind: tradeoff
level: 3
roles: [forward-deployed-ai-engineer, agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [sandbox, governance, audit-log, network-policy, compliance]
minutes: 10
lessons: []
manuals: [docker-sandboxes-101#s-org-policies-profiles-and-the-audit-log, docker-sandboxes-101#s-sbx-policy-init-allow-deny-and-check-network]
practice: []
cheatsheet: [sandbox-policy, ai-governance]
related: [sandboxes/deny-wins-and-the-two-scopes]
updated: 2026-11-03
---

Segurança quer uma única allowlist em todo notebook de desenvolvedor, um registro de cada host alcançado por um agente e prova de que nenhum desenvolvedor pode ampliar a lista. Compare política local em cada notebook com uma política centralizada do produto de governança. O que muda em um notebook no momento em que uma política fica ativa, e o que cada entrada de auditoria contém?

## Short answer

A política local dá a cada notebook seu próprio preset e regras, um `policy log` por host e um desenvolvedor que pode adicionar um allow global à vontade, então falha no terceiro requisito. Uma política organizacional é escrita centralmente, chega ao daemon em até 5 minutos e, a partir daí, apenas regras allow da organização concedem acesso: regras allow locais e de kit ficam inativas, regras deny locais e de kit continuam valendo, e um deny local vence até mesmo um requisito de aprovação da organização. O daemon então grava um registro de auditoria JSONL por decisão, contendo metadados como decisão, recurso, motivo da negação, tipo de ação e agente, e nunca conteúdo de prompt, saída do agente ou valores de parâmetros; o custo é uma assinatura paga, e a cobertura é apenas para sandboxes locais.

## Full answer

### O que a organização pode escrever

Existem três tipos de política: acesso de rede, acesso ao sistema de arquivos e acesso MCP. Uma regra de rede é HTTP, um destino com métodos e padrões de caminho, ou todo tráfego sobre TCP, UDP ou ambos, com allow ou deny, e pode exigir aprovação para que cada destino permitido aguarde uma vez a confirmação do desenvolvedor. Uma política MCP é Cedar no namespace `MCP`, negação por padrão, onde um `forbid` vence todo `permit`. Uma organização mantém no máximo 100 políticas de 250 regras e 400 KB cada. Regras de rede valem para a próxima requisição, regras de sistema de arquivos apenas quando um sandbox é criado e regras de registro MCP no próximo `sbx mcp add`.

### O que o notebook perde e mantém

| Regra | Avaliada sob governança |
|---|---|
| organization allow | sim |
| organization deny | sim |
| local allow | não |
| local deny | sim |
| kit allow | não |
| kit deny | sim |

`sbx policy reset` força a atualização ao preço de perder toda regra local e aprovação gravada. O teste para política ativa é a linha `Governance: Managed by <org>` em `sbx policy ls`, e `check network` reporta `"governance": {"active": false}` em uma máquina não gerenciada, que foi o que a captura gravada mostrou. A imposição de login lista `allowedOrgs` em um perfil gerenciado, e `sbx login` então revoga uma credencial de qualquer outra conta.

### O registro de auditoria

O daemon grava registros apenas para um usuário autenticado com licença de governança sob política aplicada; a CLI nunca grava nenhum. Os arquivos são nomeados `audit-<utc-timestamp>-<process-uuid>-<seq>.jsonl`, finalizados a partir de `.tmp` a cada 5 minutos, 1000 eventos ou 50 MiB, e nunca excluídos. `category` é management, evaluation ou execution; `decision` tem cinco valores de allow até approval-deny; `action_type` nomeia o payload, como `network_egress`, `http_request` com método, host, porta e caminho, ou `tool_invocation`. O `deny_reason` do registro de exemplo traz a mesma string que um `policy log` local imprime: `no applicable policies for op(action=net:connect:tcp, resource=net:domain:example.com:443)`. A entrega na nuvem mantém eventos pesquisáveis por 90 dias e encaminha para SIEMs.

### Onde a governança para

Ela cobre apenas sandboxes locais; um sandbox na nuvem usa sua própria conta e armazenamento de políticas. Um servidor registrado no host com `--command` roda como o usuário do host fora do proxy. E uma regra que permite um host ainda permite qualquer requisição para ele a menos que uma regra HTTP a estreite.

## Follow-ups

- **Level 3:** Um desenvolvedor adiciona um allow global para um novo host sob governança. O agente o alcança? Expected: não; regras allow locais ficam inativas enquanto uma política está ativa, e apenas os allows da organização concedem acesso.
- **Level 3:** A organização aperta uma regra de sistema de arquivos. Quais sandboxes a veem? Expected: novos sandboxes; regras de sistema de arquivos valem na criação, então remova e recrie os que estão rodando.
- **Level 4:** O que um pipeline SIEM não deve esperar desses registros? Expected: texto de prompt, saída ou valores de parâmetros; mapeie campos por `schema_version` e colete apenas arquivos `.jsonl` finalizados.
- **Level 4:** Onde um atacante que controla um notebook ainda ampliaria a saída? Expected: em lugar nenhum via política; um servidor MCP `--command` no lado do host ou um sandbox na nuvem sob outra conta fica fora do proxy governado.

## Wrong answers

- "Uma política organizacional se soma à allowlist local." Ela a substitui; allows locais e de kit param de conceder acesso enquanto ela está ativa.
- "Todo notebook tem o log de auditoria." Apenas um usuário licenciado e autenticado sob política aplicada produz registros; a captura gravada não produziu nenhum.
- "Um deny local sob governança pede aprovação." Ele bloqueia sem prompt; um deny vence o requisito de aprovação.

## Taught in

A [seção de governança](../../../manuals/docker-sandboxes-101/sections/7-2-org-policies-profiles-and-the-audit-log.md) imprime a tabela de precedência e o registro de exemplo, e a [seção de política](../../../manuals/docker-sandboxes-101/sections/3-3-sbx-policy-init-allow-deny-and-check-network.md) mostra a flag de governança em `check network`.
