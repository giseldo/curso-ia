---
id: pick-the-permission-mode
title: Escolha o modo de permissão para a tarefa à sua frente
card: agents
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, design-review]
tags: [permission-modes, autonomy, classifier, budgets, isolation]
minutes: 8
lessons: [phases/15-autonomous-systems/10-claude-code-permission-modes]
manuals: []
practice: []
cheatsheet: [autonomous-agents, coding-agents]
related: []
updated: 2026-11-03
---

Um agente de código oferece seis modos de permissão, de um que pergunta antes de cada ação até um que aprova tudo. Um colega roda toda tarefa no modo que aprova tudo, porque confirmar cada ação incomoda. Dê a regra que você usa para escolher um modo e diga quais tarefas vão em cada um.

## Short answer

Escolha o modo pela tarefa, não pelo incômodo. Comece uma tarefa desconhecida ou próxima de produção no modo de planejamento, onde ler o plano é mais barato do que desfazer uma execução ruim. Use o modo padrão na maioria das sessões interativas e o modo que aprova escritas em arquivo para uma refatoração conhecida em vários arquivos. Reserve o modo automático guiado por classificador para execuções autônomas dentro de um workspace cujo alcance você mediu, e reserve o modo que aprova tudo para um container descartável.

## Full answer

### A escada

| Modo | Comportamento | Combina com |
|---|---|---|
| `plan` | O agente propõe um plano e cada ação é revisada antes de rodar | Uma tarefa desconhecida, código perto de produção, a primeira execução em um repo |
| `default` | Ações rodam e o agente pergunta em qualquer coisa arriscada como shell, operações destrutivas ou rede | Maioria das sessões interativas |
| `acceptEdits` | Escritas em arquivo são aprovadas, enquanto shell e rede continuam perguntando | Uma refatoração em vários arquivos |
| `auto` | Um modelo classificador separado revisa cada ação e bloqueia escalada além do pedido | Uma execução autônoma longa em um workspace restrito |
| `dontAsk` | Nunca pergunta, e qualquer coisa não pré-aprovada por regra é negada | Sandboxes efêmeros, jobs de CI |
| `bypassPermissions` | Aprova tudo | Apenas um container que você aceita jogar fora |

### O que o modo com classificador acrescenta e o que ele deixa passar

O modo automático tira a aprovação do caminho do usuário. Um modelo separado julga cada ação proposta contra a tarefa declarada e o estado da sessão, e uma ação bloqueada cai de volta para o usuário. Ele pega injeção de prompt óbvia que mapeia para um formato de ação arriscado conhecido, loops repetidos de ferramenta em que a ação N+1 se parece com a ação N cinco vezes seguidas, e comandos de shell fora de lugar em uma sessão de edição de arquivos. Ele deixa passar injeção sutil que muda o comportamento sem uma ação isolada marcada, e deixa passar uma trajetória prejudicial feita de ações individualmente seguras, porque julga a ação e não rederiva a intenção do usuário. A disponibilidade depende de plano, organização, modelo e provedor, e a documentação deixa explícito que o classificador é uma camada, não uma solução completa.

### Orçamentos viajam junto com o modo

Qualquer que seja o modo, configure as travas de gasto: um limite de turnos, um teto em dólares que aborta a sessão e limites de contagem de ações por ferramenta. No caso autônomo, adicione uma allowlist, um workspace isolado sem credenciais e sem montagens de produção, e uma auditoria de trajetória depois.

### A resposta ao colega

O modo que aprova tudo é documentado para um container descartável. Em um notebook com credenciais, sessão de navegador e terminal aberto, a superfície de ataque é tudo o que o agente consegue alcançar. Os prompts de confirmação são o controle, e a solução para confirmações demais é um modo um degrau acima na escada, não o topo dela.

## Follow-ups

- **Level 2:** Por que o modo de refatoração ainda pergunta em comandos de shell? Expected: uma escrita em arquivo é reversível pelo controle de versão, enquanto um comando de shell pode apagar, enviar ou instalar, então o modo aprova apenas a classe barata de desfazer.
- **Level 2:** Como o modo sem prompts difere do topo da escada? Expected: o modo que nunca pergunta nega tudo que não foi pré-aprovado por regra, enquanto o modo que aprova tudo aprova.
- **Level 3:** Uma execução autônoma precisa de um orçamento de 24 horas. O que você configura? Expected: um limite de turnos, um teto em dólares, limites por ferramenta e uma allowlist, cada um com justificativa, dentro de um workspace sem credenciais e sem saída de rede não autorizada.
- **Level 3:** O classificador aprovou cada ação e a execução mesmo assim exfiltrou dados. Como? Expected: uma sequência de ações permitidas, como gravar dados próprios em um arquivo e depois dar push em um repositório público, onde a composição é o problema e nenhuma ação isolada foi sinalizada.

## Wrong answers

- "Aprove tudo, porque o agente está no controle de versão mesmo." Controle de versão cobre escritas em arquivo, e o risco está em shell, rede e credenciais, que nenhum commit reverte.
- "O modo com classificador é seguro para qualquer coisa, porque um modelo revisa cada passo." O classificador julga ações, não trajetórias, e a documentação o combina com orçamentos, allowlists e isolamento.
- "O modo de planejamento é para iniciantes." O modo de planejamento é para tarefas em que uma execução errada custa mais que uma leitura, e isso é propriedade da tarefa, não do operador.

## Taught in

A [lição de modos de permissão](../../../phases/15-autonomous-systems/10-claude-code-permission-modes/) detalha os seis modos, o classificador e os controles de orçamento.
