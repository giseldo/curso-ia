---
id: stale-snapshot-refused
title: profile_mismatch após um upgrade e uma renomeação
card: evidence-reverse-engineering
kind: debug
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [debugging, system-design]
tags: [reverse-engineering, cache, snapshot, analysis-profile, invalidation]
minutes: 8
lessons: [phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns]
manuals: [reverse-engineering-101#s-snapshots-and-the-answer-cache]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/evidence-id-excludes-the-path]
updated: 2026-11-03
---

Após um upgrade de ferramenta, uma chamada a `open_binary` com o snapshot salvo responde `profile_mismatch`, embora o SHA-256 do alvo e o provedor não tenham mudado. Na mesma manhã, um colega renomeou uma função e, mais tarde, `close_binary` com um caminho de snapshot falhou com "Analysis snapshots are unavailable because analysis metadata may have changed". Explique ambas as recusas e diga o que um snapshot é e o que não é.

## Short answer

A chave de cache é a string `query_` mais um SHA-256 sobre a identidade do alvo, o binding, a operação e os parâmetros, e o binding inclui o digest do perfil de análise sobre 25 strings de versão de parâmetro; o upgrade alterou dois desses valores, portanto o digest mudou e nenhuma entrada armazenada pode corresponder, o que a importação relata como `profile_mismatch`. Uma renomeação é uma chamada mutante, e a sessão esvazia o cache e define uma flag antes que a chamada seja despachada, mesmo quando a resposta falha, porque uma resposta com falha não consegue provar que a escrita nunca chegou ao provedor, logo a exportação é recusada e a saída é exportar o pacote de evidências, fechar sem snapshot e reabrir. Um snapshot é um arquivo de respostas passadas exatas mais seu pacote de evidências, não um banco de dados salvo do provedor.

## Full answer

### Três coisas chamadas snapshot

O target snapshot é a cópia privada que o launcher importa apenas para leitura e exclui ao fechar; nada da análise sobrevive a ele, e toda nova sessão importa o alvo novamente. O cache de snapshot de análise em memória guarda até 10,000 entradas para uma identidade de alvo. O arquivo de snapshot é o que `close_binary` escreve e `open_binary` lê: a identidade do alvo, o binding do provedor, as entradas de cache e o pacote de evidências da sessão. Apenas uma consulta exata que se qualifica pode reutilizar um resultado, e uma consulta nova ou ao vivo ainda inicia o provedor.

### O que se qualifica e como é um hit

Uma chamada se qualifica quando sua operação não é stateful, nomeia seu documento ou endereço onde um é implícito, não declara mutação de artefato e carrega uma política de cache `snapshot`. Um hit retorna sem tocar o provedor e adiciona uma limitação: "Loaded from a local REA analysis snapshot; this call did not re-run the provider." O registro reproduzido é revinculado ao caminho do alvo aberto e mantém seu `evidence_id`, porque o caminho está fora do hash. As medições da lição deixam o ponto claro: uma primeira consulta levou 8.6 s com uma importação nova, uma consulta diferente contra o mesmo snapshot levou 8.5 s porque foi um miss, e uma repetição levou 2.1 s e retornou o registro idêntico com o id idêntico.

### O carregamento é uma verificação completa

As entradas devem estar em ordem canônica de id, cada id de consulta é recomputado e deve coincidir, nenhum id aparece duas vezes, e cada entrada deve ter um registro de evidência no pacote com o mesmo perfil e resultado. Um registro de pacote para outro alvo invalida o arquivo inteiro. A escrita é atômica e exclusiva do proprietário.

### Por que a ordem de invalidação importa

A versão atual invalida e depois chama o provedor; uma versão anterior invalidava apenas após uma chamada bem-sucedida. A documentação declara a regra: uma escrita de metadados limpa o cache da sessão ativa mesmo quando sua resposta falha, pois o provedor já pode ter aplicado a escrita.

## Follow-ups

- **Level 2:** Você colocou `analyze_function` em cache para uma função e depois perguntou sobre outra. Por que deu miss? Expected: os parâmetros fazem parte da chave, portanto apenas a exata mesma pergunta é reproduzida.
- **Level 3:** Por que não invalidar depois que a chamada mutante tiver sucesso? Expected: uma resposta com falha não consegue provar rollback, então um cache mantido após uma falha poderia reproduzir uma resposta sobre um banco de dados que mudou.
- **Level 3:** Como um leitor distingue um registro reproduzido de um novo? Expected: a frase de limitação adicionada que diz que o provedor não executou novamente.
- **Level 4:** Qual é a ação correta após a recusa do upgrade? Expected: execute a análise novamente sob o novo perfil e mantenha o pacote antigo como evidência sobre um contrato antigo; nunca edite o digest para forçar uma correspondência.

## Wrong answers

- "Um snapshot é um projeto salvo; reabra-o." Ele guarda respostas para perguntas passadas, e o projeto é excluído ao fechar.
- "Corrija o digest do perfil para que as entradas antigas coincidam." O digest nomeia o contrato sob o qual as respostas foram produzidas; uma correspondência forçada reproduz respostas de um contrato alterado.
- "Uma renomeação é metadado, então respostas em cache permanecem válidas." Uma renomeação é uma chamada mutante; o cache é esvaziado antes do despacho e a exportação é recusada.

## Taught in

A [seção de snapshots](../../../manuals/reverse-engineering-101/sections/5-3-snapshots-and-the-answer-cache.md) traz a chave, as regras de qualificação e a ordem de invalidação, e a [lição de evidência](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/) constrói o mesmo cache e recusa uma versão de perfil incrementada.
