---
id: state-file-atomic-write
title: Revise escrita de estado que pode corromper a sessão
card: prompting-structured-output
kind: code-reading
level: 4
roles: [agentic-ai-engineer, applied-ai-engineer]
rounds: [coding, design-review]
tags: [repo-memory, atomic-write, schema, idempotency, code-reading]
minutes: 12
lessons: [phases/14-agent-engineering/34-repo-memory-and-state]
manuals: []
practice: []
cheatsheet: [context-engineering]
related: [prompting-structured-output/take-home-two-tier-memory]
updated: 2026-11-03
---

Uma bancada de agente persiste seu estado entre sessões com este código. Revise-o. O que pode dar errado, o que o escritor da lição faz no lugar, e o que mais pertence ao redor da escrita?

```python
def save_state(path, state):
    try:
        path.write_text(json.dumps(state))
    except Exception:
        return
```

## Short answer

Duas falhas. Uma queda no meio da escrita deixa um arquivo truncado que a próxima sessão carrega como estado corrompido, e o except silencioso esconde isso, então o agente retoma contra lixo sem nenhum sinal. O escritor da lição cria um arquivo temporário no mesmo diretório, escreve, sincroniza no disco e renomeia sobre o destino, para que o arquivo no disco seja ou a versão antiga ou a nova. Ao redor dele pertencem uma checagem de schema que recusa um estado ruim antes de ser gravado, um campo de versão com caminho de migração, e chaves de idempotência para execuções de ferramentas que não são seguras para repetir.

## Full answer

### Os dois bugs

A lição aponta para um relato de bug de um projeto open-source em março de 2026 com exatamente esse formato: o arquivo de estado era gravado com uma escrita de texto simples e exceções eram capturadas e silenciadas. Escritas parciais deixavam sessões retomando contra estado corrompido sem sinal. O primeiro bug é a escrita não atômica. O segundo é a cláusula except que transforma uma falha barulhenta em uma silenciosa.

### O escritor atômico

1. Crie um arquivo temporário com `tempfile.mkstemp` ao lado do destino, dentro do diretório dele.
2. Escreva o conteúdo.
3. Faça `fsync` para que os bytes cheguem ao disco.
4. Faça `os.replace` do arquivo temporário sobre o destino, que é uma renomeação atômica em POSIX e no Windows.

Um leitor vê o arquivo antigo ou o arquivo novo, nunca uma mistura.

### Schema primeiro

O arquivo de estado carrega um contrato: chaves obrigatórias, um enum de valores de status permitidos, valores proibidos como null para um array, um padrão para ids de tarefas e um inteiro `schema_version`. O gerenciador valida antes de escrever, então uma escrita ruim é uma escrita recusada, e se recusa a carregar um arquivo em uma versão que não consegue migrar. Um script de migração acompanha toda subida de schema e roda de forma idempotente na inicialização.

### Ao redor da escrita

- **Chaves de idempotência.** Se uma queda acontecer entre uma chamada de ferramenta e seu checkpoint, a recuperação retenta a chamada. Tudo bem para uma leitura; perigoso para um e-mail ou um insert no banco. Registre um registro de iniciado com o id da chamada antes da execução e um registro de concluído com o resultado depois dela. Na retentativa, uma chamada com registro de concluído é pulada e seu resultado armazenado é usado. Uma chamada apenas com registro de iniciado pode ou não ter rodado, então reconcilie primeiro, por exemplo perguntando ao sistema alvo se aquela chave de idempotência foi aplicada, antes de repetir ou pular.
- **Estado pequeno, artefatos separados.** Transcrições, arquivos gerados e conjuntos de dados vivem em arquivos próprios ou em object storage; o estado guarda apenas os caminhos.
- **Log de eventos mais snapshot.** Anexe toda mutação a um log de eventos e tire snapshot do estado em um cronograma; a retomada lê o snapshot e reproduz eventos posteriores, o que também permite reproduzir decisões do agente ao depurar.

### O que pertence ao arquivo

O id da tarefa ativa, os arquivos tocados nesta sessão, as premissas assumidas, bloqueios abertos e a próxima ação. Não transcrições brutas, traces de raciocínio, completions amostradas nem ids de modelos de fornecedores. O teste é se a entrada seria útil daqui a três meses em uma reexecução de CI.

## Follow-ups

- **Level 3:** Por que o arquivo temporário mora no mesmo diretório do destino? Expected: para que o passo final seja uma renomeação no mesmo sistema de arquivos e permaneça atômico; a receita da lição é um arquivo temporário ao lado do destino, escrever, sincronizar, substituir.
- **Level 4:** Um agente cai após acionar uma ferramenta e antes do checkpoint. O que dá errado na recuperação, e o que corrige? Expected: a chamada é retentada, o que é perigoso para um e-mail ou um insert; registre um registro de iniciado com o id da chamada antes da execução e um registro de concluído com o resultado depois dela; reuse o resultado de uma chamada concluída e reconcilie uma chamada que só tem registro de iniciado antes de repeti-la.
- **Level 4:** Dois agentes escrevem no mesmo arquivo de estado dentro de 50 ms. O que a renomeação atômica salva, e o que não salva? Expected: ela evita um arquivo rasgado, então cada leitor vê uma versão completa; ela não impede que a segunda escrita substitua a primeira, o que exige coordenação entre os escritores.
- **Level 4:** O que deve entrar no estado e o que deve ficar de fora? Expected: a tarefa ativa, arquivos tocados, premissas, bloqueios e a próxima ação; não transcrições, traces de raciocínio, completions ou ids de modelos de fornecedores, e artefatos grandes apenas por caminho.

## Wrong answers

- "Capture a exceção e siga em frente, a próxima escrita conserta." O except silencioso é o segundo bug; ele esconde um arquivo truncado que a próxima sessão carrega.
- "Escreva em um arquivo temporário, depois copie sobre o destino." Uma cópia também pode ser interrompida; o passo atômico é a renomeação.
- "Guarde a transcrição completa no estado para nada se perder." Transcrições são telemetria, não estado durável; mantenha o arquivo pequeno e guarde artefatos em arquivos separados com apenas seus caminhos no estado.

## Taught in

A lição [memória de repositório](../../../phases/14-agent-engineering/34-repo-memory-and-state/) traz a receita de escrita atômica, o contrato schema-first, chaves de idempotência e o padrão de log de eventos.
