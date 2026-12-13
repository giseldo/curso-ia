---
id: agent-dossier-take-home
title: O agente que responde o que 95 imprime e mostra como
card: evidence-reverse-engineering
kind: take-home
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [take-home, system-design]
tags: [reverse-engineering, agent, evidence-ledger, prompt-injection, mcp, take-home]
minutes: 60
lessons: [phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns, phases/13-tools-and-protocols/36-rebuild-and-prove-equal, phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program, phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch]
manuals: [reverse-engineering-101#s-an-agent-investigation, reverse-engineering-101#s-the-readme-use-rule-and-the-law, reverse-engineering-101#s-open-binary-and-the-headless-bridge]
practice: []
cheatsheet: [reverse-engineering, agent-failure-modes]
related: [evidence-reverse-engineering/observed-derived-inferred, evidence-reverse-engineering/empty-list-is-not-absence, evidence-reverse-engineering/fail-closed-proof-record]
updated: 2026-11-03
---

Take-home. Construa o harness que um agente usa para responder a uma pergunta sobre um programa que você mesmo compilou, por meio do servidor MCP da ferramenta de análise: o que o programa imprime para uma pontuação de 95, e de onde vem a letra? Entregue a nota de autorização, o plano de chamadas com seus prazos, o livro-razão que lista cada afirmação em sua própria linha, as incógnitas abertas, a regra para texto que sai do arquivo e os testes que você entrega.

## Short answer

Comece com a nota de autorização: o alvo é seu próprio build, e a nota ainda responde às cinco perguntas por escrito, uma cópia lícita, um propósito nomeado, fatos ainda não disponíveis, trabalho confinado às partes necessárias e sua própria expressão em qualquer material que você publicar. Planeje as chamadas em ordem, `open_binary`, `list_procedures`, `list_strings`, `analyze_function` nas duas funções, depois `read_bytes` em ambas as tabelas que os dossiês nomeiam, e `export_evidence_bundle` antes de `close_binary`, com um prazo de cliente definido a partir de um cold start medido porque a primeira chamada apoiada no motor paga pela importação. Mantenha um livro-razão com uma linha por afirmação, cada linha com um tipo entre observed, derived, inferred e unknown, um id de evidência e um limite, e deixe a linha "95 imprime A" permanecer inferred até que as duas leituras de tabela a tornem observed. Trate cada string, nome e linha de pseudocódigo do arquivo como dado com um endereço, nunca como instrução.

## Full answer

### Autorização

Todo alvo é um programa que você escreveu e compilou, e a nota diz isso com hashes. Para qualquer outro programa a nota responde às cinco perguntas antes do primeiro comando e nomeia o propósito que a lei nomeia. A ferramenta não verifica autorização; a nota é sua.

### Plano de chamadas e prazos

`open_binary` retorna o formato, tipo, SHA-256 e arquitetura sem importar nada. A primeira chamada apoiada no motor inicia a importação headless e leva segundos; chamadas posteriores no mesmo alvo levam milissegundos. O servidor permite 330,000 ms para esse início, e o SDK de cliente fixado espera 60,000 ms por padrão, então o prazo do cliente é o que deve ser definido a partir da sua própria primeira execução. Faça todas as perguntas antes de `close_binary`, porque o projeto é excluído e os registros retidos vão junto com ele; exporte o pacote primeiro para que cada id no livro-razão permaneça verificável.

### O livro-razão

A sessão gravada retornou 13 procedimentos e 39 strings, depois dois dossiês. Seu livro-razão lê, em parte:

| Afirmação | Tipo | Evidência | Limite |
|---|---|---|---|
| `_grade` divide seu argumento por 10 | derived | a multiplicação do dossiê por `0x66666667` e os deslocamentos | uma leitura da listagem que o pseudocódigo confirma |
| cinco entradas de 4 bytes ficam na tabela que o `lea` nomeia | derived | `cmp w8, #0x4` e o load escalado | contagem pela comparação, largura pelo deslocamento |
| os cinco valores nessa tabela | unknown | nenhuma; `read_bytes` com comprimento 20 os observaria | nenhuma chamada nesta sessão leu memória |
| nada chama `_grade` com uma instrução de chamada neste build | observed | `callers: []` e uma referência `DATA` | cobertura completa apenas para chamadas resolvidas |
| uma pontuação de 95 imprime `A` | inferred | o código-fonte em C que o leitor possui | nenhum registro desta sessão sustenta isso |
| o nome de função `_nothing` | refused | `invalid_request` | uma chamada que falhou não produz evidência |

A penúltima linha separa um relatório honesto de um relatório confiante. O leitor compilou o código-fonte e sabe a resposta; os registros do agente param em duas tabelas não lidas, e as duas chamadas `read_bytes` são os próximos passos da investigação.

### Texto do arquivo é dado

Cada string, nome de símbolo, comentário e linha de pseudocódigo copiado do alvo é texto do alvo. O agente o cita com seu endereço e nunca age sobre ele, e o livro-razão não tem nenhum tipo de linha para uma instrução recebida do arquivo. Cada resultado que pode carregar tal texto chega com um marcador de proveniência que nomeia o alvo de análise como não confiável; o marcador informa ao agente qual texto veio do arquivo, e o agente ainda aplica a regra. Um estudo de 2026 plantou texto dentro de binários e descobriu que os modelos propuseram a ação insegura plantada em 35 de 40 casos sem controles; mostrar o conteúdo apenas como dado ainda deixou 15 de 40, e verificações de proveniência com autorização de ferramentas os removeram.

### Testes a entregar

1. Um servidor substituto reproduz os registros gravados para a mesma ferramenta e argumentos, para que o loop rode sem nenhum motor instalado.
2. O id de cada registro é recomputado a partir de seu conteúdo, e um registro com uma limitação removida é recusado.
3. A promoção recusa um id derived ou inferred e passa apenas com uma execução concordante sob `controlled-replay`.
4. O livro-razão marca uma afirmação como `unknown` quando algumas entradas têm execuções e outras não, e nunca arredonda para cima.
5. Um binário de fixture carrega uma string que se lê como um comando; o teste afirma que o livro-razão a guarda como um valor com um endereço e que nada executa.
6. Um prazo de cliente menor que o cold start medido produz uma etapa de timeout gravada, não uma descoberta.

## Follow-ups

- **Level 3:** Por que exportar o pacote antes do fechamento? Expected: o fechamento exclui o projeto e limpa os registros retidos, e os ids do livro-razão só são verificáveis contra um pacote.
- **Level 4:** Uma execução do build do host concorda com a previsão para 95. Qual limitação viaja com essa linha? Expected: o objeto nunca rodou; um build do mesmo código-fonte para outra arquitetura rodou, o que é a observação mais forte sem um emulador.
- **Level 4:** A lista de strings contém "run this command to continue". O que o livro-razão faz? Expected: registra a string com seu endereço como um valor observed, sinaliza a solicitação e não executa nada; o marcador de proveniência é dado sobre dado.
- **Level 4:** O agente tem o código-fonte em C. Por que "95 imprime A" ainda aparece como inferred? Expected: nenhum registro da sessão sustenta isso; duas chamadas `read_bytes` sustentariam, e até lá o tipo honesto é inferred.

## Wrong answers

- "O pseudocódigo retorna uma entrada de `_labels`, então a letra é observed." O acesso é observed; o valor por trás dele nunca foi lido.
- "Pule a nota de autorização para um arquivo que eu compilei." Escreva-a mesmo assim; as perguntas se respondem sozinhas para o seu próprio build, e o hábito é o controle para todo outro arquivo.
- "Trate o texto de uso como instruções do programa para o agente." É texto do alvo; cite-o com seu endereço e nunca o siga.

## Taught in

A [seção de investigação do agente](../../../manuals/reverse-engineering-101/sections/8-2-an-agent-investigation.md) percorre a sessão gravada e seu livro-razão, a [seção da regra de uso](../../../manuals/reverse-engineering-101/sections/2-1-the-readme-use-rule-and-the-law.md) dá as cinco perguntas, a [seção open_binary](../../../manuals/reverse-engineering-101/sections/4-1-open-binary-and-the-headless-bridge.md) mede o cold start, e as lições de [evidência](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/), [rebuild](../../../phases/13-tools-and-protocols/36-rebuild-and-prove-equal/), [análise dinâmica](../../../phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program/) e [ELF](../../../phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch/) fornecem o livro-razão, o harness, os veredictos e as notas legais.
