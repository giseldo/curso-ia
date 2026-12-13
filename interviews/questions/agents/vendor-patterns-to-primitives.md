---
id: vendor-patterns-to-primitives
title: Traduza oito padrões de harness em primitivas
card: agents
kind: concept
level: 4
roles: [agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [ml-depth, system-design]
tags: [primitives, harness, queues, authorization, session-persistence]
minutes: 15
lessons: [phases/14-agent-engineering/31-agent-workbench-why-models-fail]
manuals: []
practice: []
cheatsheet: [agent-harness, production-agent-runtimes]
related: [agents/harness-or-a-smarter-model]
updated: 2026-11-03
---

Uma apresentação de fornecedor lista seus recursos de harness: um loop que reinjeta a intenção original quando o agente tenta parar cedo, a separação em planejar, executar e verificar, separação de plano de controle, passaportes assinados para tool calls, compactação progressiva, hooks, skills com divulgação progressiva e agentes em sandbox. Traduza cada um na primitiva que ele é e diga o que a apresentação deixa de fora.

## Short answer

Cada item é uma primitiva de sistemas distribuídos com um nome novo. O loop de reinjeção é um trigger que reenfileira a tarefa com contexto limpo, planejar-executar-verificar são três workers com uma fila entre eles, o passaporte é uma política de autorização aplicada por um worker pré-ação e a compactação é um worker de gestão de estado sobre persistência de sessão. Hooks são triggers em torno do caminho de invocação, skills são um registro de funções cujos metadados carregam sob demanda, sandboxes são o plano de computação e o item de plano de controle é a separação entre plano de controle e plano de dados que antecede os agentes. As apresentações costumam deixar de fora filas, workers como unidade de deploy, semântica de triggers, persistência como preocupação própria e autorização como um plano separado.

## Full answer

### As oito primitivas

| Primitiva | O que ela carrega para um agente |
|---|---|
| Função | Uma chamada de ferramenta, uma checagem de regra, um passo de verificação, uma invocação de modelo |
| Worker | O construtor, o revisor, o verificador, um servidor de protocolo |
| Trigger | Um tick de loop, uma requisição HTTP, uma mensagem de fila, um cron, uma mudança de arquivo, um hook |
| Runtime | A fronteira que decide o que roda onde, com quais timeouts e recursos |
| HTTP ou RPC | O barramento entre chamador e worker, incluindo o protocolo de chamada de ferramenta e a API do modelo |
| Fila | O buffer durável com contrapressão, retry e idempotência: o quadro de tarefas, o log de feedback, a caixa de revisão |
| Persistência de sessão | O arquivo de estado, checkpoints, stores chave-valor, o próprio repositório |
| Política de autorização | Arquivos permitidos e proibidos, fronteiras de aprovação, listas de capacidades |

### A tradução

| Item da apresentação | O que ele é |
|---|---|
| Reinjetar intenção quando o agente para cedo | Um trigger que reenfileira a tarefa com contexto limpo; persistência carrega o objetivo adiante |
| Planejar, executar, verificar | Três workers, um por papel, comunicando-se via estado e uma fila entre fases |
| Um plano de controle separado do plano de execução | A separação plano de controle e plano de dados, antiga de décadas |
| Um passaporte que assina cada chamada de ferramenta | Uma política de autorização aplicada por um worker pré-ação, com fila de auditoria assinada |
| Compactação progressiva | Um worker de gestão de estado que roda agendado sobre persistência de sessão para mantê-la no orçamento |
| Hooks e middleware | Triggers mais funções envolvendo o caminho de invocação do runtime |
| Skills que se revelam passo a passo | Um registro de funções cujos metadados são carregados no contexto apenas quando necessário |
| Agentes em sandbox | O plano de computação: um runtime com sistema de arquivos, rede e ciclo de vida isolados |

### Como as superfícies se mapeiam

Instruções são política mais metadados de função. Estado é persistência de sessão. Escopo é uma política de autorização por tarefa. Feedback é um log de invocação gravado em uma fila. Verificação é uma função determinística disparada no fechamento da tarefa que falha fechada. Revisão é um worker separado com acesso somente leitura aos artefatos do construtor e acesso somente escrita a relatórios de revisão. Handoff é um registro durável emitido por um trigger de fim de sessão e lido pelo trigger de inicialização da sessão seguinte.

### O que as apresentações deixam de fora

A lição lê os textos que circulam e encontra a mesma lacuna: eles descrevem o harness como um objeto que você configura, não como um sistema que você implanta. Raramente citam filas, workers como unidade de deploy, semântica de triggers, persistência de sessão como preocupação separada ou política de autorização como plano próprio. A frase mais forte dessa literatura, de que o harness é a fronteira primária de segurança, é política de autorização dita com outras palavras. Quando o sistema é construído a partir das primitivas, as superfícies emergem dele. Quando é construído sem elas, nenhum polimento em arquivo de instruções substitui a fila que falta.

### Por que a tradução importa

O vocabulário muda a cada ciclo de lançamento. As primitivas não. Um time que traduz cada padrão novo antes de adotá-lo consegue comparar fornecedores em uma única tabela, identificar um padrão que são duas primitivas vestindo um nome só e perceber quando uma apresentação não tem resposta para persistência ou autorização.

## Follow-ups

- **Level 3:** Qual primitiva costuma faltar com mais frequência em um produto de agente que parece completo? Expected: a fila, porque sem um buffer durável o quadro, o log de feedback e a caixa de revisão são mensagens de chat que somem na rolagem.
- **Level 3:** O material afirma que hooks garantem isolamento de segurança. Teste a afirmação. Expected: um hook é um trigger mais uma função dentro do runtime, e uma fronteira de segurança é uma política de autorização aplicada fora do alcance do agente, então pergunte onde a política mora e quem pode alterá-la.
- **Level 4:** Dois fornecedores descrevem a mesma coisa como handoff e como checkpoint. Como você distingue? Expected: mapeie ambos para persistência e triggers, e veja se o registro é lido pelo trigger de início da próxima sessão, o que o torna um handoff, ou pela mesma sessão ao retomar, o que o torna um checkpoint.
- **Level 4:** O que tornaria legítima uma nona primitiva? Expected: uma capacidade que não possa ser construída a partir das oito, o que é raro, então a primeira checagem é se ela é um sabor de estado compartilhado ou de política que você ainda não tinha visto.

## Wrong answers

- "Esses padrões são novos porque agentes são novos." Cada um tem nome em sistemas distribuídos, e o rótulo de agente muda o vocabulário e não a engenharia.
- "Escolha o fornecedor com mais padrões." Mais nomes em uma apresentação não é mais primitivas cobertas, e a pergunta é quais das oito estão faltando.
- "Um bom arquivo de instruções é o harness." Instruções são política e metadados de função, uma das oito, e um arquivo não substitui uma fila ou uma camada de persistência.

## Taught in

A [lição por que modelos capazes ainda falham](../../../phases/14-agent-engineering/31-agent-workbench-why-models-fail/) traz a tabela de primitivas, a tradução dos padrões que circulam e as lacunas nas apresentações de fornecedores.
