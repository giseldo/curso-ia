---
id: router-or-manual
title: Um roteador curto ou um manual longo para o agente
card: agents
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [design-review, ml-breadth]
tags: [agents-md, router, progressive-disclosure, instructions, context-budget]
minutes: 10
lessons: [phases/14-agent-engineering/32-minimal-agent-workbench, phases/14-agent-engineering/33-instructions-as-executable-constraints]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, coding-agents]
related: [agents/seven-surfaces-one-symptom-each]
updated: 2026-11-03
---

Um repositório tem um arquivo de instruções de 3000 linhas para o agente de código. O agente segue cerca de metade dele. Um engenheiro quer cortar para uma página. Outro diz que cada linha veio de um incidente e nada pode sair. Como você resolve isso?

## Short answer

Ambos têm razão em algo, e a resposta é um conjunto de arquivos em camadas, não um arquivo menor. Mantenha um roteador na raiz abaixo de cerca de 50 linhas que guarde apenas ponteiros e as poucas regras rígidas. Mova as regras para um arquivo de regras com uma tela por categoria, e mova a profundidade para documentos de tópico que o agente carrega apenas quando uma tarefa toca neles. Toda regra permanece, e o agente alcança qualquer regra em no máximo dois saltos.

## Full answer

### Por que o arquivo longo falha

O modelo carrega o arquivo, lê a primeira tela, fica sem orçamento de atenção e age sobre uma fração do que lhe foi dito. Um manual longo falha pelo mesmo motivo que um documento de onboarding de quarenta páginas falha. O leitor passa os olhos uma vez e nunca volta à parte que importava. Manuais longos são ignorados. Roteadores curtos são seguidos.

### As três camadas

| Camada | Onde mora | Lido quando | Tamanho |
|---|---|---|---|
| Roteador | o arquivo de instruções na raiz | Toda sessão | Abaixo de cerca de 50 linhas |
| Regras | `docs/agent-rules.md` | Toda sessão, na inicialização | Uma tela por categoria |
| Docs de tópico | `docs/<topic>.md` | Apenas quando a tarefa toca aquele tópico | Tão profundo quanto necessário |

O roteador aponta para o arquivo de estado, o quadro de tarefas, as regras e o comando de verificação. Ele referencia cada documento de tópico pelo caminho, não por descrição.

### Dois testes que o mantêm honesto

- **Alcançabilidade.** O agente alcança qualquer regra em no máximo dois saltos a partir do roteador. Um ponteiro que não resolve mais é pior do que uma regra ausente, então um link quebrado no roteador é por si só uma violação de inicialização.
- **Atualidade.** O roteador é curto o suficiente para que um revisor o releia em todo pull request. Essa é a única coisa que impede que ele cresça de volta até virar o manual.

### O que recusar enquanto você enxuga

A lição lista antipadrões que parecem cobertura. Instruções conflitantes derrubam silenciosamente o agente de perguntar para chutar; uma medição colocou a taxa de resolução em 48.8 por cento com instruções claras e 28 por cento com conflitantes. Uma regra de estilo sem comando de lint deixa o agente inventar conformidade, então pareie toda regra de estilo com seu comando. Comece pelos comandos e termine com estilo. Escreva para o agente, não para um leitor humano, porque concisão economiza contexto.

### Arquivos aninhados

Repositórios grandes mantêm um roteador por subcomponente. Ferramentas caminham do arquivo de trabalho até a raiz e concatenam todo roteador que encontram, então um arquivo de subdiretório estende o arquivo raiz. Um repositório grande na lição carrega 88 deles. Medições na lição colocam os melhores arquivos em um salto de qualidade equivalente a uma troca de modelo para cima, e os piores arquivos abaixo de não ter arquivo nenhum.

## Follow-ups

- **Level 2:** O time mantém uma regra no roteador porque ela é importante. Qual é o teste para saber se ela pertence lá? Expected: o roteador guarda ponteiros e as poucas regras rígidas que se aplicam a toda sessão, e qualquer coisa que se aplica a um tipo de tarefa vai para um documento de tópico.
- **Level 2:** Como manter uma única fonte da verdade quando o time usa vários agentes de código? Expected: um arquivo raiz e symlinks com os nomes que cada ferramenta espera, para que toda ferramenta leia o mesmo texto.
- **Level 3:** O que um lint para o workbench verifica? Expected: que o roteador está abaixo do orçamento de linhas, que todo caminho referenciado existe e que nenhuma regra conflita com outra.
- **Level 3:** Por que a lição classifica um link morto abaixo de uma regra que nunca foi escrita? Expected: o agente confia no roteador, segue o ponteiro, não encontra nada e prossegue como se a regra não existisse, enquanto uma regra ausente ao menos não deixa falsa promessa.

## Wrong answers

- "Corte o arquivo para uma página e apague o resto." As regras vieram de incidentes, e apagá-las repete os incidentes, então mova-as para camadas.
- "Mantenha o arquivo longo e diga ao agente para ler tudo." O modelo tem um orçamento de atenção, e uma instrução para ler tudo não muda o quanto ele de fato segue.
- "Coloque o arquivo no system prompt para que esteja sempre no contexto." Estar no contexto não é o problema; agir sobre ele é, e um roteador curto com ponteiros é seguido onde um bloco longo não é.

## Taught in

A [lição de workbench mínimo de agente](../../../phases/14-agent-engineering/32-minimal-agent-workbench/) faz do roteador um dos três arquivos, e a [lição de restrições executáveis](../../../phases/14-agent-engineering/33-instructions-as-executable-constraints/) traz as camadas e os dois testes.
