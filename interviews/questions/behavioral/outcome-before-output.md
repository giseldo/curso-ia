---
id: outcome-before-output
title: Reenquadre um pedido que já traz sua própria solução
card: behavioral
kind: concept
level: 1
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer, agentic-ai-engineer]
rounds: [behavioral, screen]
tags: [outcome-frame, requirements, solution-leakage]
minutes: 8
lessons: [phases/14-agent-engineering/47-outcomes-before-output]
manuals: []
practice: []
cheatsheet: [product-discovery]
related: [behavioral/riskiest-assumption-first]
updated: 2026-11-03
---

Um product manager pede para você construir um assistente de incidentes para o time de plantão. Você tem uma semana. Antes de planejar qualquer trabalho, o que você pergunta, e o que você registra por escrito primeiro?

## Short answer

O pedido nomeia um artefato, não um resultado. Eu escrevo primeiro um enquadramento de resultado: quem tem o problema, quando ele acontece, o que fazem hoje, qual estado observável precisa melhorar, quais limites são fixos e qual trabalho próximo fica fora de escopo. Depois verifico se o enquadramento vazou alguma forma de produto, modelo ou arquitetura que nenhuma evidência sustenta ainda.

## Full answer

### As seis partes do enquadramento

| Parte | Pergunta que eu respondo |
|---|---|
| Usuário | Quem sente o problema diretamente? |
| Situação | Quando e onde ele acontece? |
| Comportamento atual | O que acontece hoje, incluindo os contornos improvisados? |
| Resultado desejado | Qual estado observável precisa melhorar? |
| Restrições | Quais limites de segurança, política, custo ou compatibilidade são fixos? |
| Não objetivos | Qual trabalho adjacente tentador fica excluído? |

Para o time de plantão, o resultado desejado poderia dizer: quando um alerta chega, o engenheiro encontra o serviço com falha e um próximo passo seguro dentro do orçamento de tempo do incidente, e o diagnóstico permanece somente leitura e auditável. Um runbook, um reparo de dados ou uma mudança menor de interface podem todos satisfazer essa frase. O time fica preso ao resultado, não à primeira ferramenta que alguém imaginou.

### Vazamento de solução

Um enquadramento vaza uma solução quando contém uma interface, escolha de modelo, framework ou sistema de armazenamento que a evidência ainda não conquistou. "Usuários recebem um resumo semanal de um modelo" vaza o resumo e a cadência. "Usuários entendem alterações na conta antes de aprovar" declara o resultado. Uma restrição pode nomear uma tecnologia quando a compatibilidade realmente a fixa. Eu registro por que ela é fixa.

### Restrições e não objetivos fazem trabalho real

Restrições fazem parte do objetivo. Nenhuma escrita em produção durante o diagnóstico, resposta dentro do orçamento de tempo do incidente e nenhuma nova dependência de runtime eliminam classes inteiras de soluções. Não objetivos impedem a primeira fatia de virar uma plataforma: sem remediação automática, sem novo roteamento de alertas, sem substituição do comandante do incidente.

## Follow-ups

- **Level 1:** Como você diferencia um resultado de uma entrega? Expected: um resultado nomeia uma mudança observável para um usuário; uma entrega nomeia um artefato como uma página, uma ferramenta ou um modelo.
- **Level 2:** O gerente insiste em uma interface de chat. Onde isso entra no enquadramento? Expected: nas restrições apenas quando política ou compatibilidade a fixam, com o motivo escrito; caso contrário, espera por evidência.
- **Level 2:** Cite dois não objetivos que mantêm a primeira fatia pequena. Expected: sem correção automática do incidente e sem novo roteamento de alertas, por exemplo; cada um precisa ser concreto o bastante para rejeitar trabalho.
- **Level 3:** Qual é a primeira observação que mostraria que o resultado desejado está errado? Expected: um tempo medido para encontrar o serviço com falha que já é curto, o que significa que o enquadramento mira um problema que não existe.

## Wrong answers

- "Comece pela interface e refine o objetivo depois." A interface é uma entrega. Ela prende o time ao primeiro artefato antes que alguém saiba o que precisa melhorar.
- "Restrições são detalhes de implementação para depois." Uma construção que atinge o resultado e quebra uma restrição não atingiu o resultado.
- "Não objetivos são opcionais." Sem eles, uma fatia útil cresce até virar uma plataforma antes que o primeiro resultado seja medido.

## Taught in

A [lição de resultados antes da entrega](../../../phases/14-agent-engineering/47-outcomes-before-output/) traz o enquadramento em seis partes e a verificação de vazamento.
