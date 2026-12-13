---
id: evidence-id-excludes-the-path
title: Mesmo id em duas máquinas, recusado após uma linha apagada
card: evidence-reverse-engineering
kind: concept
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [screen, debugging]
tags: [reverse-engineering, evidence, content-hash, canonical-json, integrity]
minutes: 8
lessons: [phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns]
manuals: [reverse-engineering-101#s-the-evidence-record, reverse-engineering-101#s-ref-errors]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/observed-derived-inferred]
updated: 2026-11-03
---

Duas máquinas analisam o mesmo objeto em pastas diferentes e obtêm o mesmo id `ev_`. Um colega copia um registro, apaga uma frase de limitação para encurtá-lo e o arquivo não importa mais. Depois, um pacote intacto gerado por uma versão anterior falha da mesma forma. Explique os três resultados a partir da regra de id.

## Short answer

O id é um hash de conteúdo: `ev_` mais um SHA-256 sobre o JSON canônico RFC 8785 de uma projeção do registro, onde a projeção mantém `digest`, `format` e `architecture` do sujeito, descarta `name` e `local_path` e aplica o hash em todo o resto, incluindo `raw_result` e cada limitação. Assim, um arquivo movido mantém seu id, uma limitação removida altera o conteúdo e o validador o recusa com "Evidence semantic identifier does not match its record", e o pacote antigo falha porque a própria regra de id mudou: a versão anterior deixava um `relationship_coverage` `null` fora do hash e a atual inclui no hash, logo o primeiro registro com cobertura `null` falha com `evidence_integrity_mismatch`. Evidência salva não é migrada; gere-a novamente com a versão que você executa.

## Full answer

### A receita

O JSON canônico ordena as chaves de objeto, remove espaços em branco e fixa as formas de números e strings. Para registros cujos números são inteiros, um `json.dumps` da biblioteca padrão com chaves ordenadas e separadores compactos produz os mesmos bytes, razão pela qual poucas linhas de Python ou Node recomputam todo id capturado. Floats são recusados antes do hash, porque a forma canônica e o runtime da linguagem podem imprimi-los de modo diferente. O digest do perfil de análise é um SHA-256 separado sobre `{provider, parameters}`, e um perfil cujo provedor difere do provedor do registro é rejeitado.

### O que fica dentro e o que fica fora

Um caminho em `subject` fica fora do hash. Um caminho em qualquer outro lugar fica dentro dele: dois arquivos capturados falharam ao corresponder porque o kit de captura mascarou um diretório dentro de `normalized_result` e `locations`, portanto um registro que carrega um caminho ali recebe um id diferente em cada máquina. Mantenha caminhos fora de resultados e localizações nos seus próprios registros. Uma limitação é conteúdo de propósito: remover uma faz o registro parecer mais forte do que os fatos permitem, e um leitor posterior não consegue reparar isso, logo o id quebra.

### Revinculação sem refazer o hash

Um registro pode ser exibido sob um novo caminho com um rebind que recusa quando o digest, o formato ou a arquitetura diferem. O replay de snapshot faz o mesmo quando escreve o caminho do alvo aberto em um registro armazenado: o `evidence_id` não muda, porque o caminho nunca esteve nele.

### O envelope de erro

Todo erro tem os mesmos cinco campos: `code`, `category`, `message`, `retryable`, `remediation.action` e o opcional `details`. O pacote recusado nomeia o registro que falhou pelo índice e diz qual campo falhou. `invalid_request` pode ser tentado novamente com argumentos corrigidos; `evidence_integrity_mismatch` não.

## Follow-ups

- **Level 2:** Por que deixar o caminho fora do hash? Expected: a mesma observação dos mesmos bytes deve carregar um único id em qualquer máquina e em qualquer pasta; a identidade pertence ao conteúdo, não a onde o arquivo está.
- **Level 3:** Um produtor escreve um caminho absoluto em `locations`. O que acontece quando um colega importa o pacote? Expected: o pacote inalterado ainda importa, porque o caminho armazenado gera o hash do id armazenado; mas a mesma observação feita na máquina do colega carrega o caminho dela e recebe um id diferente, e qualquer edição que mascare o caminho quebra o id. Localizações guardam endereços e caminhos relativos de artefatos, não caminhos de host.
- **Level 3:** Por que uma limitação conta como conteúdo e não como comentário? Expected: sem ela o registro afirma mais do que o provedor entregou, e ninguém a jusante consegue perceber.
- **Level 4:** Como lidar com o pacote mais antigo? Expected: gere-o novamente com a versão atual, pois a regra mudou e os ids não são migrados; nunca corrija um id manualmente.

## Wrong answers

- "Ids são identificadores aleatórios atribuídos no momento da escrita." Eles são hashes de conteúdo, razão pela qual duas máquinas concordam.
- "Corte limitações para economizar tokens de contexto." Cada uma entra no hash. Um registro cortado com o `evidence_id` antigo é recusado, e o leitor perde o que o fato não cobre.
- "Corrija o campo id para que o pacote importe." O validador recomputa o hash a partir do conteúdo, e um id corrigido manualmente continua incompatível.

## Taught in

A [seção do registro de evidência](../../../manuals/reverse-engineering-101/sections/5-1-the-evidence-record.md) traz a projeção e um script que recomputa ids, a [referência de erros](../../../manuals/reverse-engineering-101/sections/r-3-errors.md) mostra o pacote recusado, e a [lição de evidência](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/) recomputa todo hash gravado em Python.
