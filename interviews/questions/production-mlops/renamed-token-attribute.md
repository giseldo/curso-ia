---
id: renamed-token-attribute
title: Painel de tokens zera após atualização do SDK
card: production-mlops
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [debugging, screen]
tags: [opentelemetry, genai-conventions, dashboards, upgrades]
minutes: 8
lessons: [phases/19-capstone-projects/28-observability-otel-traces, phases/14-agent-engineering/23-otel-genai-conventions]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/read-this-span, production-mlops/prompts-in-span-attributes]
updated: 2026-11-03
---

Após uma atualização rotineira do SDK de tracing, os painéis de uso de tokens mostram zero para todos os modelos, enquanto contagem de requisições e painéis de latência parecem normais. Nada mais foi implantado. Onde você olha primeiro?

## Short answer

Olhe os nomes dos atributos nos spans que o serviço emite agora. As convenções GenAI ainda estão marcadas como em desenvolvimento e já renomearam atributos antes: a contagem de tokens de entrada mudou de `gen_ai.usage.prompt_tokens` para `gen_ai.usage.input_tokens`. Se o SDK emite o nome novo e o painel consulta o antigo, todo painel de tokens marca zero enquanto contagens e latência continuam funcionando. Fixe a versão das convenções emitida e ative a opção de estabilidade para que os nomes não mudem sem aviso.

## Full answer

### Por que só os painéis de tokens quebraram

Contagens de requisições vêm do número de spans, e latência vem dos horários de início e fim do span. Nenhuma das duas depende de nome de atributo. Um painel de tokens soma um atributo pela chave. Uma chave renomeada zera a soma, e nada gera erro.

### Confirme em um minuto

Puxe um span bruto de depois da atualização e um de antes. Compare as chaves de atributos. A chave antiga sumiu, e a nova carrega os números.

### Duas correções, em ordem

1. Altere as consultas do painel para a chave nova. Durante a transição, some as duas chaves para que spans antigos e novos apareçam.
2. Impeça que os nomes mudem: fixe a versão das convenções no emissor, defina `OTEL_SEMCONV_STABILITY_OPT_IN` e verifique os nomes em toda atualização do SDK.

### Evite a repetição

Os testes do capstone verificam se os atributos canônicos estão presentes nos spans emitidos. Rode-os em toda atualização de dependência. Adicione um alerta para o formato deste incidente: soma de tokens em zero enquanto o volume de chamadas está acima de zero.

## Follow-ups

- **Level 2:** Por que os painéis de contagem e latência continuaram funcionando? Expected: eles usam contagem de spans e tempos do span, que não dependem de nome de atributo.
- **Level 3:** Como pegar a próxima renomeação antes da produção? Expected: um teste nos spans emitidos que valide os nomes canônicos dos atributos, rodado em toda atualização de dependência.
- **Level 3:** O painel deve ler tanto o nome antigo quanto o novo? Expected: sim durante uma janela de transição, como soma dos dois. Depois remova o antigo, para que uma regressão futura continue visível.
- **Level 4:** O backend mapeia os atributos para o próprio schema dele. Isso protege você? Expected: apenas quando o mapeamento segue a mesma versão das convenções. Um mapeamento feito para o nome antigo mostra o mesmo zero, então teste o caminho ponta a ponta.

## Wrong answers

- "Os modelos pararam de reportar uso." As respostas do provedor não mudaram. O emissor de spans é que mudou.
- "O backend perdeu dados durante a atualização." Os painéis de latência provam que os spans chegam. Apenas um atributo está ausente do ponto de vista da consulta.
- "Faça rollback do SDK e fique nele." Uma versão fixada das convenções e um teste permitem atualizar de propósito em vez de nunca atualizar.

## Taught in

A [lição de traces do capstone](../../../phases/19-capstone-projects/28-observability-otel-traces/) alerta que as convenções renomearam atributos e orienta a fixar a versão, e a [lição de convenções](../../../phases/14-agent-engineering/23-otel-genai-conventions/) traz o opt-in de estabilidade.
