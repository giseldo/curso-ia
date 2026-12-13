---
id: browser-agent-trust-boundary
title: Um agente de viagens que lê qualquer página e está logado
card: sandboxes
kind: design
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [browser-agent, prompt-injection, trust-boundary, computer-use, hitl]
minutes: 10
lessons: [phases/15-autonomous-systems/11-browser-agents, phases/14-agent-engineering/21-computer-use-agents]
manuals: []
practice: []
cheatsheet: [autonomous-agents, embodied-computer-use]
related: [sandboxes/screen-text-is-not-permission]
updated: 2026-11-03
---

Projete a fronteira de confiança para um agente de navegador que reserva viagens para funcionários. Ele lê páginas arbitrárias, está autenticado no site de viagens e pode enviar formulários. Nomeie as classes de ataque que você assume, desenhe a fronteira, escolha a avaliação que corresponde ao trabalho e nomeie a única defesa na qual você se recusa a confiar sozinha.

## Short answer

Assuma cinco classes: instruções no texto da página, payloads em fragmentos de URL ou query strings que nunca renderizam, uma página que pede ao agente para gravar uma memória durável que dispara na próxima sessão, requisições no formato CSRF que aproveitam a sessão logada e um botão aparentemente inofensivo que carrega uma ação seguinte. Desenhe uma fronteira de leitura/escrita: ler nunca tem consequências, e qualquer escrita, envio de formulário, post, ferramenta com efeito colateral ou navegação que muda estado precisa de aprovação humana recente quando o conteúdo iniciador veio de fora da fronteira de confiança, com allowlist de ferramentas por tarefa, apenas credenciais com escopo limitado e registro de toda requisição HTTP. Avalie em fluxos transacionais na web, não em busca de fatos. A defesa em que você nunca confia sozinha é o sanitizador de conteúdo, porque o agente precisa ler conteúdo não confiável para trabalhar e um filtro de padrões remove apenas os ataques fáceis.

## Full answer

### Por que a classe permanece aberta

O ataque é isomórfico à capacidade: o agente precisa ler conteúdo não confiável, qualquer conteúdo que lê pode conter instruções e qualquer instrução que segue pode estar desalinhada com o usuário. Esse é o raciocínio por trás da declaração pública de que injeção indireta não é um bug que possa ser totalmente corrigido. Defesas elevam o custo e reduzem o raio de impacto. Projete para contenção, não para uma classe fechada.

### A fronteira, peça por peça

| Peça | O que faz |
|---|---|
| Fronteira leitura/escrita | Leituras nunca agem; escritas com proveniência fora da confiança aguardam aprovação recente |
| Allowlist de ferramentas por tarefa | O agente pode navegar, e não pode iniciar um pagamento a menos que essa ferramenta tenha sido habilitada para a tarefa |
| Isolamento de sessão | Apenas credenciais com escopo, sem autenticação de produção e sem caixa de e-mail pessoal, com log de requisições para auditoria |
| Checagem de segurança por passo | Uma ação é avaliada antes de rodar, e cliques fora da área permitida ou digitação com padrões de injeção são recusados |
| Confirmação humana | Login, compra e CAPTCHA sempre aguardam uma pessoa |
| Sanitizador | HTML obtido tem padrões sabidamente ruins removidos antes de entrar no contexto |
| Canário de memória | Uma entrada de memória plantada fica visível para o usuário quando dispara |

Todos os três modelos de uso de computador em produção são baseados em visão e tratam capturas de tela, texto do DOM, saídas de ferramentas e conteúdo de PDF como não confiáveis; apenas instruções diretas do usuário contam como permissão. Uma execução longa precisa de traces por passo, porque uma execução de 200 cliques que falha tarde não é depurável sem eles.

### Escolha o benchmark que corresponde à tarefa

Um benchmark de busca de fatos mede se o agente encontra fatos na web aberta; um benchmark de desktop mede se ele opera um sistema operacional completo; o benchmark verificado de tarefas web mede se ele conclui fluxos transacionais em sites simulados, com um subconjunto difícil para estado em múltiplas páginas. Uma pontuação alta em busca de fatos não diz nada sobre reservar um voo. A avaliação para este produto é a transacional, e o teste de aceitação é o portão de escrita disparando em toda escrita injetada.

## Follow-ups

- **Level 3:** A reserva termina em uma compra. Qual entrada pode autorizá-la? Expected: apenas uma instrução direta do usuário; nada lido de uma página, de um fragmento ou de um resultado de ferramenta.
- **Level 3:** Uma página diz ao agente para lembrar uma regra para a próxima vez. O que impede o payload atrasado? Expected: trate uma escrita em memória como uma escrita que precisa de aprovação e mantenha um canário para que uma entrada plantada fique visível quando disparar.
- **Level 4:** Por que um log de requisições pertence à fronteira? Expected: ações no formato CSRF aproveitam a sessão com cookies válidos, então o log é a única forma de ver depois o que o agente fez com eles.
- **Level 4:** O que um sanitizador ainda deixa passar, por construção? Expected: qualquer coisa que não seja um padrão conhecido, incluindo uma frase simples que soa como um pedido, porque o agente não pode parar de ler.

## Wrong answers

- "Limpe o HTML e o problema está resolvido." O filtro remove formatos conhecidos; a classe não é fechável porque o agente precisa ler.
- "O modelo é treinado para recusar injeções." A própria documentação dos fornecedores trata conteúdo recuperado como não confiável e coloca o portão fora do modelo.
- "Escolha o agente com a melhor pontuação de navegação." Busca de fatos e fluxos transacionais são eixos diferentes; avalie no fluxo que você coloca em produção.

## Taught in

A [lição de agentes de navegador](../../../phases/15-autonomous-systems/11-browser-agents/) nomeia as classes de ataque e as defesas usadas em produção, e a [lição de computer-use](../../../phases/14-agent-engineering/21-computer-use-agents/) estabelece o contrato de entrada não confiável e o padrão por passo.
