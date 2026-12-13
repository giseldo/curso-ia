---
id: ship-a-workbench-pack
title: Empacote o workbench para instalar com um comando
card: agents
kind: take-home
level: 3
roles: [agentic-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [take-home, design-review]
tags: [workbench-pack, installer, versioning, schemas, idempotent]
minutes: 45
lessons: [phases/14-agent-engineering/42-agent-workbench-capstone]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, agent-harness]
related: [agents/seven-surfaces-one-symptom-each, agents/rules-the-workbench-can-check]
updated: 2026-11-03
---

Take-home. Seu time tem as superfícies do workbench como scripts soltos, um documento compartilhado e alguma memória. Empacote tudo em um único diretório que um repositório novo consiga instalar com um comando e defenda o que você deixou de fora. Traga o layout, o instalador, a regra de versionamento e a regra de desinstalação. Avaliamos a segunda instalação tanto quanto a primeira.

## Short answer

Entregue um diretório versionado com quatro partes: os documentos que carregam as regras e a rubrica, os schemas que são o contrato, os scripts que são o runtime e um instalador curto. O instalador recusa instalar sobre um pacote existente sem uma flag force, copia o pacote, conecta o CI se existir um diretório de workflows e imprime os próximos passos. Rodar duas vezes dá o mesmo resultado. Tarefas de projeto, chamadas a SDK de fornecedor e texto de onboarding ficam de fora, porque o pacote é a receita e cada instalação é uma porção servida.

## Full answer

### Layout

```text
agent-workbench-pack/
  AGENTS.md
  docs/        agent-rules.md  reliability-policy.md  handoff-protocol.md  reviewer-rubric.md
  schemas/     agent_state.schema.json  task_board.schema.json  scope_contract.schema.json
  scripts/     init_agent.py  run_with_feedback.py  verify_agent.py  generate_handoff.py
  bin/         install.sh
  README.md
  VERSION
```

### Dentro e fora

Dentro: os schemas, porque são o contrato; os quatro scripts, porque são o runtime; os quatro documentos, porque são as regras e a rubrica.

Fora: tarefas específicas de projeto, que pertencem ao quadro do repositório alvo; chamadas a SDK de fornecedor, porque o pacote é agnóstico a framework; texto de onboarding, porque o pacote mora ao lado do onboarding do time e não dentro dele.

### O instalador

1. Recusar instalar sobre um pacote existente a menos que `--force` seja passado.
2. Copiar o pacote para o repositório alvo.
3. Conectar o CI se `.github/workflows/` existir.
4. Imprimir os próximos passos: preencher o quadro, definir os comandos de aceitação, rodar o script de inicialização.

O instalador também grava a versão do pacote no repositório alvo e cria symlinks para que todo produto de agente de código leia o mesmo arquivo raiz. Fazer fork do pacote para um único produto é um modo de falha.

### Versionamento

`VERSION` é o contrato. Uma mudança de schema ou de script que exija migração sobe a versão major. Uma mudança apenas de documentação sobe o patch. O arquivo de estado do alvo registra contra qual versão do pacote foi inicializado, e um lint recusa enviar quando a versão registrada no alvo diverge da versão do pacote. É assim que gerenciadores de pacotes sobrevivem a uma década de mudanças, e nada sobre agentes muda essa regra.

### Desinstalação

O desinstalador remove os schemas, os scripts, os documentos e o arquivo raiz, e recusa rodar quando os arquivos de estado têm mudanças não commitadas. Ele nunca apaga o arquivo de estado, o quadro ou o diretório de saídas. O estado pertence ao usuário. O pacote não é dono dele.

### O que avaliamos

- A segunda execução do instalador não muda nada.
- O lint falha quando o pacote diverge de `VERSION`.
- O desinstalador recusa em estado não trivial e deixa os arquivos do usuário intactos.
- A defesa escrita de cada corte, um parágrafo cada.

## Follow-ups

- **Level 3:** Qual quinto documento opcional você promoveria para dentro do pacote, e por quê? Expected: uma escolha bem fundamentada com o corte defendido, por exemplo um runbook de migração, com o argumento de que ele é necessário em toda mudança major e não em um único projeto.
- **Level 3:** O que conta como estado não trivial para o desinstalador? Expected: qualquer mudança não commitada no arquivo de estado, no quadro ou nas saídas, porque isso é trabalho do usuário e não do pacote.
- **Level 4:** Como migrar um workbench artesanal para o pacote com o menor tempo parado? Expected: instale ao lado, mapeie cada arquivo existente para um schema, rode o gate em ambos por uma tarefa, depois troque o ponteiro do roteador e arquive os arquivos antigos.
- **Level 4:** O que quebra se dois repositórios fixarem versões major diferentes do pacote? Expected: nada, desde que cada um registre sua versão e o lint cheque cada um contra o seu próprio pacote, enquanto um job de CI compartilhado precisa rodar a versão correspondente por repositório.

## Wrong answers

- "Coloque o backlog atual do time no pacote para que novos repositórios comecem com tarefas reais." Tarefas pertencem ao repositório alvo, e um pacote que as carrega está errado para todo repositório exceto um.
- "Chame o SDK do fornecedor a partir dos scripts para ganhar tempo." O pacote precisa sobreviver a uma troca de framework, e uma chamada de SDK amarra toda instalação a um único runtime.
- "Faça o instalador sobrescrever por padrão para facilitar atualizações." Uma sobrescrita sem flag destrói mudanças locais, e a flag force é o que torna uma atualização uma decisão.

## Taught in

O [projeto final do workbench de agente](../../../phases/14-agent-engineering/42-agent-workbench-capstone/) monta o pacote, o instalador e a regra de versão.
