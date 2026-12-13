---
id: exit-zero-was-not-a-pass
title: Um código de saída zero que não era aprovação
card: scenarios
kind: incident
level: 4
roles: [ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [debugging, design-review, system-design]
tags: [evidence, bundles, ci, reverse-engineering, unknowns]
minutes: 30
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: []
related: [scenarios/an-empty-list-is-not-none, scenarios/plausible-is-not-equal]
updated: 2026-11-03
system:
  version: rea 6.7.0 em 27dc42d com o provedor Ghidra
  model: nenhum modelo; as fixtures são os binários ledger compilados com -O1 e -O2
  hardware: um Mac aarch64
source:
  - manuals/reverse-engineering-101/capture/out/00-commands.txt
  - manuals/reverse-engineering-101/capture/out/14-compare-bundles.json
  - manuals/reverse-engineering-101/capture/out/12-evidence-export.txt
  - manuals/reverse-engineering-101/capture/out/13-evidence-import.json
  - manuals/reverse-engineering-101/capture/out/13-evidence-import-rea-6.5.0.json
  - manuals/reverse-engineering-101/capture/out/11-bundles.txt
  - manuals/reverse-engineering-101/sections/5-5-compare-and-compare-functions.md
  - manuals/reverse-engineering-101/sections/5-4-evidence-bundles-export-and-import.md
  - manuals/reverse-engineering-101/sections/r-3-errors.md
---

## Situation

Uma equipe mantém bundles de evidência de um binário entregue sob controle de versão. Um job noturno analisa a build atual com o rea, exporta um bundle, executa `rea compare` contra o bundle da noite anterior e publica "sem alterações" no canal da equipe quando o comando sai com 0. Ele publicou "sem alterações" todas as noites por três semanas. Então saiu um release com um nível de otimização diferente, e o job continuou publicando "sem alterações". Um revisor abriu os dois bundles manualmente e descobriu que nenhum registro era compartilhado entre eles.

Mais duas coisas deram errado na mesma semana. O job também guarda um digest de cada arquivo de bundle para detectar edições, e a exportação dos mesmos registros feita por um colega produziu um digest diferente. E após a atualização da versão 6.5.0, um bundle arquivado em que ninguém havia mexido foi recusado na importação. Pedem que você diga o que o job mediu durante três semanas e que o reprojete.

## Evidence

- [os comandos de importação e comparação com seus códigos de saída](evidence/the-three-commands.txt)
- [o cabeçalho do resultado de comparação](evidence/compare-status-and-summary.txt)
- [a primeira das dez alterações](evidence/one-unresolved-record.txt)
- [a limitação ao final do resultado](evidence/the-closing-limitation.txt)
- [a exportação via MCP e via CLI dos mesmos registros](evidence/two-exports-one-content.txt)
- [as contagens de importação do bundle que esta versão gravou](evidence/import-of-the-current-bundle.txt)
- [a importação do bundle que a versão antiga gravou](evidence/old-bundle-refused.txt)

## Questions

1. O comando de comparação saiu com 0 em dois bundles sem nenhum registro em comum. O que o job leu, e o que ele deveria ter lido?
2. Toda alteração é classificada como `unknown` com o tipo `unresolved_branch`, e `records_removed` é 0. Por que o rea não chama um registro que está apenas de um lado de remoção?
3. Duas exportações dos mesmos oito registros têm digests e contagens de bytes diferentes. Qual digest pertence ao arquivo morto, e como verificar se dois arquivos contêm a mesma evidência?
4. O bundle antigo foi recusado com `retryable: false`. Qual registro falhou, por que aquele em particular e o que a equipe faz com a evidência salva na versão antiga?
5. Escreva a regra de agregação para o job noturno e diga qual ferramenta responde à pergunta que ele tentava fazer.

## Walkthrough

1. **Leia os códigos de saída contra os resultados.** O registro de comandos mostra `rea compare` com saída 0. A importação do bundle atual também sai com 0. Apenas a importação do bundle antigo sai com 1. Uma saída zero de `rea compare` significa que a comparação rodou, não que encontrou dois conjuntos iguais. O job tratou o status do processo como veredito e nunca analisou a saída.
2. **Leia o status e o resumo.** O resultado diz `status: "unknown"`. Todo contador `records_` é 0, e `unresolved` é 10. Logo os dois bundles não compartilham nenhum registro, nada foi classificado como inalterado e nada foi classificado como alterado tampouco. A mensagem de "sem alterações" do job descrevia uma comparação que não comparou nada.
3. **Leia uma alteração.** A primeira alteração tem um id do lado direito e um lado esquerdo vazio. Sua classificação é `unknown` e seu tipo de conclusão é `unresolved_branch`. A limitação na alteração diz que um bundle não tem marcador de completude de inventário, então a pertinência a um único lado pode refletir captura incompleta. O rea não consegue distinguir um registro que foi removido de um registro que nunca foi capturado daquele lado, porque o formato de bundle não diz se uma captura foi completa.
4. **Leia a limitação de encerramento.** A mesma frase encerra o resultado inteiro: a pertinência unilateral permanece desconhecida. Os dois bundles foram feitos a partir de duas builds. Nenhum `evidence_id` pode bater entre eles, porque o id é um hash do conteúdo semântico do registro e o conteúdo descreve um arquivo diferente. `rea compare` responde "o que mudou neste conjunto de evidências" para dois bundles de uma única build. Para duas builds, a pergunta vai para `compare_functions`, uma função por vez.
5. **Leia as duas exportações.** A exportação via MCP e a exportação via CLI contêm o mesmo conteúdo JSON e bytes diferentes: 178398 contra 178397 bytes. O único byte é a quebra de linha que o kit de captura adicionou à sua cópia. O digest canônico é o de `rea evidence-export`, e o resultado da comparação nomeia esse digest como seu digest de bundle esquerdo. Um job que compara digests de arquivo precisa canonicalizar ambos os arquivos primeiro ou comparar o conteúdo JSON.
6. **Leia as duas importações.** A importação do bundle atual reporta 8 importados de 8. A importação do bundle antigo para com `evidence_integrity_mismatch` em `records.3.evidence_id` e `retryable: false`. Os bytes são os bytes que a versão antiga gravou. A regra de hash mudou: a versão atual inclui um `relationship_coverage` `null` na identidade de um registro, e a versão antiga o deixava de fora. Os registros 0 a 2 são dossiês com um objeto coverage, então seus ids ainda validam. O registro 3 é o primeiro registro sem coverage, portanto é o primeiro id que falha.

## Resolution

Por três semanas o job mediu se `rea compare` conseguia iniciar. Ele nunca leu o status. O novo design lê o JSON e aplica uma regra: um resultado com status `unknown`, ou com `unresolved` acima de 0, não é aprovação, e a mensagem informa a contagem. Uma aprovação exige status `unchanged` com todos os registros classificados. O job compara bundles de uma única build. Quando a build muda, ele abre ambas as builds e chama `compare_functions` para cada função de interesse, lendo as oito dimensões de cada registro, como o manual mostra para `_percent_change` e `_total`.

O arquivo histórico armazena o digest canônico de `rea evidence-export` ao lado de cada bundle e a versão do rea que o gravou. A equipe não migra evidências salvas. Para os bundles antigos, mantém a versão antiga disponível para lê-los e regenera a evidência de que ainda precisa com a versão atual. A primeira execução noturna após a mudança publicou um resultado com `unresolved: 10` e marca vermelha, que era o que as duas builds mereciam.

## Wrong turns

- "Saída 0 significa que a comparação passou." O código de saída diz que o comando concluiu. O veredito está em `status`, e aqui era `unknown`.
- "Dez registros não resolvidos à direita e nenhum à esquerda significa que dez registros foram adicionados." Um bundle não carrega marcador de completude, então o rea não pode dizer se o lado esquerdo foi capturado por completo. Ele diz desconhecido, e você também deve dizer.
- "Conserte o bundle antigo recalculando os ids e importando-o." A recusa não é passível de retry, e o rea não migra evidências. Um id que você mesmo calcula não é mais evidência gravada pela ferramenta.
- "Compare os digests dos arquivos para detectar uma mudança." Duas exportações válidas dos mesmos registros diferiram por uma quebra de linha final. Compare digests canônicos ou conteúdo JSON.

## Generalize

Uma ferramenta que sabe dizer "eu não sei" precisa de um leitor que saiba ouvir. Qualquer pipeline que transforme um resultado em aprovado ou reprovado deve ler o campo que carrega o veredito e tratar todo valor diferente de aprovado como não aprovado, incluindo unknown, unresolved e skipped. Registre a versão da ferramenta ao lado de cada artefato que ela gravou, porque as regras de identidade de um formato podem mudar entre versões, e compare formas canônicas, nunca arquivos brutos.

## Taught in

A [página de comparação de Reverse Engineering 101](../../../manuals/reverse-engineering-101/sections/5-5-compare-and-compare-functions.md#rea-compare-on-two-bundles) lê esse resultado, a [página de bundles](../../../manuals/reverse-engineering-101/sections/5-4-evidence-bundles-export-and-import.md#a-bundle-from-an-earlier-release) explica as duas exportações e a importação recusada, a [referência de erros](../../../manuals/reverse-engineering-101/sections/r-3-errors.md#codes-that-are-not-errors) lista os resultados que recusam conclusão e saem com 0, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) mostra por que um pipeline que só detecta crashes perde a maioria das falhas.
