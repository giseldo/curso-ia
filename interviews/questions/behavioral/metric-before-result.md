---
id: metric-before-result
title: Defina a métrica de sucesso antes do resultado
card: behavioral
kind: design
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer]
rounds: [behavioral]
tags: [metrics, guardrails, thresholds, gqm]
minutes: 10
lessons: [phases/14-agent-engineering/52-design-success-metrics]
manuals: []
practice: []
cheatsheet: [product-discovery, eval-driven-agents]
related: [behavioral/smallest-slice-that-decides, behavioral/feedback-ratchet-owner]
updated: 2026-11-03
---

Conte sobre uma vez em que você definiu como um projeto seria julgado antes de ter qualquer resultado. O que você registrou por escrito, e o que se recusou a deixar em aberto para depois?

## Short answer

Eu parto do objetivo, derivo as perguntas que ele levanta e só então escolho as menores métricas que as respondem. Cada métrica ganha direção, limiar, janela, fonte e população antes de qualquer valor ser observado, e cada métrica de resultado é pareada com um guardrail e uma contramétrica. Também escrevo de antemão as decisões de aprovação, reprovação e caso ambíguo, porque um time que vê o resultado primeiro move o limiar para proteger o que construiu.

## Full answer

### Objetivo, pergunta, métrica

Para uma ferramenta de incidentes o objetivo era reduzir o tempo para identificar o serviço afetado sem aumentar ações inseguras. As perguntas vieram em seguida: quão rápido o serviço correto é encontrado, com que frequência está correto, o diagnóstico permanece somente leitura e o fluxo aumenta o descarte de alertas ou a carga do operador. As métricas tornaram cada pergunta operacional.

### Uma métrica precisa de contrato

| Campo | Exemplo |
|---|---|
| Nome | segundos medianos de identificação |
| Direção | no máximo |
| Limiar | 120 |
| Janela | dez replays de incidentes |
| Fonte | o log de eventos de replay |
| População | os engenheiros de plantão no piloto |
| Tipo | resultado ou guardrail |

Sem fonte e janela um número não pode ser reproduzido. Sem limiar não pode guiar uma decisão.

### Três tipos de métrica

- Resultado: o estado desejado melhorou?
- Guardrail: uma restrição fixa continuou verdadeira?
- Contramétrica: o ganho local transferiu custo ou dano para outro lugar?

Velocidade sozinha não basta. Corretude, escritas em produção, carga de trabalho do operador e alertas perdidos protegem contra um resultado rápido, porém inseguro. Um plano sem guardrail é inválido mesmo quando as métricas de resultado parecem completas.

### Decida antes de medir

O exemplo da lição: aprova quando a taxa de serviço correto for pelo menos 0.9 e o tempo mediano for no máximo 120 segundos; reprova em qualquer escrita em produção ou taxa de acerto abaixo de 0.75; ambíguo quando o ganho é pequeno com variância ampla, o que pede um conjunto maior de replay. Uma taxa de acerto estável entre 0.75 e 0.9 não cai em nenhuma das três regras, então também escrevo uma regra para ela antes do replay: não aprova, e nomeia o próximo teste. Replay offline dá repetibilidade e cobertura de borda. Um piloto delimitado dá comportamento real e confiança. Uso a evidência mais barata que responde à decisão atual e não exponho usuários reais só porque o código ficou pronto.

## Follow-ups

- **Level 2:** Uma métrica é fácil de coletar, mas não muda a decisão. O que você faz com ela? Expected: remova-a; medição responde a uma decisão, não enfeita dashboard.
- **Level 2:** Dê uma contramétrica para essa ferramenta de triagem. Expected: tempo de revisão adicionado para o comandante do incidente, ou escalonamentos transferidos para outro time.
- **Level 3:** A métrica de resultado passa e o guardrail falha. Qual é o veredito? Expected: reprovado; uma restrição fixa que quebrou significa que o resultado não foi atingido.
- **Level 3:** Os resultados voltam ambíguos. O que já estava escrito para esse caso? Expected: o próximo passo, como um conjunto maior de replay, decidido antes do resultado para que ninguém discuta o limiar depois.

## Wrong answers

- "Escolha a métrica depois de ver o que o sistema consegue fazer." O limiar então se move para proteger o que foi construído e a medição não decide nada.
- "Uma boa métrica de resultado já basta." Sem um guardrail, um resultado rápido porém inseguro passa.
- "Rode um piloto em produção já que a implementação está pronta." Estar pronto não é motivo para expor usuários; a evidência mais barata que responde à decisão vem primeiro.

## Taught in

A [lição de métricas de sucesso](../../../phases/14-agent-engineering/52-design-success-metrics/) traz o contrato de métrica, os três tipos de métrica e a regra de decidir antes de medir.
