---
id: what-a-feedback-record-carries
title: O que um registro de feedback carrega
card: agents
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [feedback-record, exit-code, truncation, redaction, telemetry]
minutes: 5
lessons: [phases/14-agent-engineering/37-runtime-feedback-loops]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops]
related: [agents/tests-passed-but-nothing-ran]
updated: 2026-11-03
---

Você envolve todo comando de shell que um agente executa para que o próximo turno consiga ler o que aconteceu. O que entra no registro, qual campo diz se o comando funcionou e o que você faz quando esse campo está vazio?

## Short answer

O registro carrega o comando exato como argv, o final de stdout e o final de stderr em campos separados, o código de saída, a duração, o horário de início e uma nota de uma linha do que o agente esperava. O código de saída é o sinal de sucesso, porque texto pode dizer qualquer coisa e o código não. Se o executor falhar antes de capturar uma saída, o registro carrega um código de saída nulo e um motivo de erro, e o loop não pode avançar sobre ele.

## Full answer

### Os campos

| Campo | Por que está lá |
|---|---|
| `command` | Argv exato, sem surpresas de expansão de shell |
| `stdout_tail` | As últimas linhas de saída, truncadas do mesmo jeito toda vez |
| `stderr_tail` | As últimas linhas de erro, mantidas separadas de stdout |
| `exit_code` | O único sinal inequívoco de sucesso |
| `duration_ms` | Mostra sondas lentas e processos fora de controle |
| `started_at` | Um timestamp para replay |
| `agent_note` | O que o agente esperava antes de ler o resultado |

### Truncamento que não perde o erro

Um log grande destrói o loop. O executor mantém um número fixo de linhas do início e do final e insere um marcador que diz quantas linhas removeu. A mesma saída sempre gera o mesmo registro. Nada é amostrado, porque o erro final e o resumo final moram no final.

### Redação na escrita

Um registro de stdout pode carregar um segredo. O executor remove tokens bearer, atribuições de senha, chaves de API e formatos de chave conhecidos antes de anexar a linha. Redigir na hora da leitura é um erro, porque o arquivo em disco já é o que um atacante alcança.

### Feedback não é telemetria

Telemetria é para operadores revisarem execuções ao longo do tempo. Feedback é para o próximo turno desta execução. Eles compartilham campos e moram em arquivos diferentes com retenção diferente.

## Follow-ups

- **Level 1:** Por que manter stderr separado de stdout? Expected: o resumo de falhas costuma cair em um stream e o progresso no outro, e um final mesclado pode enterrar o resumo.
- **Level 2:** Um comando dá timeout. O que o registro diz? Expected: um código de saída nulo, um campo de erro com o timeout e qualquer saída parcial capturada, e o loop recusa avançar.
- **Level 2:** Para que serve a nota do agente? Expected: ela registra a previsão antes do resultado, para que um revisor enxergue quando o agente esperava sucesso e obteve uma falha.
- **Level 3:** Uma nova tentativa tem sucesso. Como a auditoria enxerga a primeira falha? Expected: cada registro tem um id de comando, e a nova tentativa carrega o id do comando pai, então a cadeia fica visível e a nova tentativa não parece um sucesso independente.

## Wrong answers

- "Faça parse da saída procurando a palavra erro para detectar falha." O texto de saída varia por ferramenta e linguagem, e o código de saída é o sinal que todo comando entrega.
- "Guarde a saída inteira, porque truncar pode esconder algo." Um registro enorme empurra o loop para fora do orçamento de tokens, e o final determinístico preserva as linhas que importam.
- "Redija quando um humano abrir o log." O arquivo em disco já é o vazamento, então a redação precisa acontecer antes do append.

## Taught in

A [lição de loops de feedback em runtime](../../../phases/14-agent-engineering/37-runtime-feedback-loops/) constrói o executor que grava esse registro.
