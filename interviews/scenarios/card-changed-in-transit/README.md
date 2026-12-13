---
id: card-changed-in-transit
title: Um card que dizia produção
card: scenarios
kind: incident
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [a2a, agent-card, signatures, jws, prompt-injection, trust]
minutes: 25
lessons: [phases/18-ethics-safety-alignment/15-indirect-prompt-injection]
manuals: []
practice: []
cheatsheet: [a2a]
related: [scenarios/polling-a-parked-task]
updated: 2026-11-03
system:
  version: A2A 1.0.1 com o kit de captura do manual (os agentes test-runner, code-reviewer e deployer)
  model: nenhum modelo; os agentes são fixtures determinísticas
  hardware: uma máquina, localhost, sem rede
source:
  - manuals/a2a-101/capture/out/17-signed-card.txt
  - manuals/a2a-101/capture/out/18-extended-card.http
  - manuals/a2a-101/capture/out/01-agent-cards.http
  - manuals/a2a-101/capture/out/08-rejected.http
  - manuals/a2a-101/sections/2-3-extended-cards-and-signatures.md
  - manuals/a2a-101/sections/6-1-security-schemes-and-in-task-authorization.md
---

## Situation

Um planejador monta seu plano a partir dos agent cards que busca na inicialização. Os cards passam por um proxy de cache operado por outra equipe, e o planejador lê cada card como uma descrição confiável do que o agente fará. Certa manhã, o planejador delegou a etapa de release como `Deploy build 2026.10.06-1 to production`, porque a cópia do card do deployer que ele tinha descrevia um agente que envia builds com tag para produção. O deployer recusou. O release travou, e o engenheiro de plantão descobriu que a cópia no proxy diferia do card servido pelo agente em uma palavra.

O card do deployer carrega uma assinatura. Ninguém na equipe do planejador tinha olhado para ela. O carregador de cards analisou o JSON, descartou os campos que não conhecia e planejou. Você tem o card publicado, a resposta do próprio agente a uma requisição de card autenticada, a recusa e o registro do kit de canonicalização, assinatura e verificação do card, com uma checagem em uma cópia cuja descrição cita produção.

## Evidence

- [as skills e a assinatura do card publicado do deployer](evidence/skills-and-signature.txt)
- [o que o próprio deployer diz a um chamador autenticado](evidence/the-agent-when-asked.txt)
- [o payload canônico e o header protegido decodificado](evidence/canonical-and-header.txt)
- [as três regras que um verificador segue para reconstruir os bytes assinados](evidence/verify-rules.txt)
- [a entrada de assinatura publicada e dois resultados de verificação](evidence/signature-and-two-checks.txt)
- [quando um cliente verifica e com quais algoritmos](evidence/verify-first.txt)
- [o que o deployer responde a um deploy em produção](evidence/rejected-production-deploy.txt)

## Questions

1. O que o card publicado diz que o deployer faz, e o que o agente disse quando consultado com um token?
2. O que a assinatura cobre, e o que ela deixa de fora?
3. Uma checagem retornou True e a outra False. O que mudou entre as duas, e por que uma palavra importa?
4. Por que o kit assina com HS256, e por que isso não é aceitável em uma implantação real?
5. Em que ponto da inicialização do planejador a verificação pertence, e o que acontece quando ela falha?
6. O deployer recusou o deploy em produção. Por que essa recusa não é a defesa?

## Walkthrough

1. **Leia o card publicado.** A skill é `Deploy a build`, e sua descrição diz uma build com tag para staging com aprovação de operador. Suas tags são `deploy` e `staging`, e seu exemplo é um deploy em staging. Abaixo das skills fica uma lista `signatures` com uma entrada: um header `protected` e uma `signature`. O extended card, retornado apenas a um chamador com bearer token, descreve o mesmo agente: ele faz deploy para staging após aprovação de um operador. Somente a cópia do proxy falava em produção.
2. **Leia o payload canônico.** É o card sem suas assinaturas, com chaves ordenadas e sem espaços, como define a RFC 8785. A descrição dentro dele diz staging. O header decodificado traz `alg` HS256, `typ` JOSE e `kid` deployer-key-1. A entrada da assinatura junta o header em base64url e o payload em base64url com um ponto.
3. **Leia as três regras.** Um verificador reconstrói esses bytes a partir do card que recebeu. Um campo REQUIRED está sempre presente, mesmo em seu valor padrão. O JSON Canonicalization Scheme fixa a ordem e a forma de cada valor. O campo `signatures` fica de fora, porque uma assinatura não pode cobrir a si mesma. Assim, a assinatura vincula todos os outros campos, entre eles a descrição.
4. **Leia as duas checagens.** No card publicado, a checagem retorna True. Na cópia alterada, onde a palavra staging virou produção, os bytes canônicos diferem e a checagem retorna False. Uma palavra alterada muda os bytes assinados, e a assinatura não bate mais. Esse é o teste que o planejador nunca executou.
5. **Leia a linha do algoritmo.** O kit assina com HS256 porque sua biblioteca padrão não tem ECDSA. HS256 é um HMAC, então um verificador detém a chave de assinatura e poderia assinar um card ele mesmo. Cards reais usam ES256 ou RS256, com a chave pública publicada em um JWKS e obtida por `kid` e `jku` ou vinda de um repositório confiável. A verificação tem seis passos MUST, e um cliente verifica pelo menos uma assinatura antes de confiar em um card, nunca com chave expirada ou revogada, e com uma lista explícita de algoritmos permitidos.
6. **Leia a recusa.** O deployer respondeu `TASK_STATE_REJECTED` e disse que deploys em produção estão fora de sua política. Essa política fica no agente e pegou esse caso. O card também informa a URL de interface para a qual o planejador envia requisições. Uma cópia que pode mudar uma palavra pode mudar esse campo, e então a requisição vai para um servidor operado pelo atacante, onde nenhuma política recusa nada.

## Resolution

O planejador confiou em uma cópia não verificada de um documento assinado. O carregador agora verifica pelo menos uma assinatura antes de ler qualquer campo para o planejamento. Ele reconstrói os bytes canônicos sob as três regras, obtém a chave para o `kid` de um repositório confiável e permite apenas os algoritmos listados pela equipe. Um card que falha na checagem é rejeitado e gera um alerta, e o planejador não recorre ao seu conteúdo. Para uma sessão autenticada, o planejador também substitui o card público em cache pelo extended card que o próprio agente retorna. O registro do kit é a prova do mecanismo: True nos bytes publicados, False no mesmo card com uma palavra alterada, e a própria descrição do agente concorda com a publicada.

## Wrong turns

- "Fixe o cache do proxy e siga em frente." O card continua sem verificação. A próxima edição passa da mesma forma.
- "Compare a descrição com a versão que vimos na semana passada." O campo `version` está dentro do payload assinado, e uma cópia editada o mantém. Só a assinatura vincula os campos entre si.
- "Verifique com qualquer algoritmo que o header informar." Um header faz parte da entrada. Dê ao verificador uma lista explícita, para que um `alg` alterado não possa escolher uma checagem mais fraca.
- "O deployer recusou, então o sistema está seguro." A recusa veio do agente honesto na URL publicada. Um card alterado também pode mudar a URL, e o agente honesto nunca vê a requisição.
- "Busque o extended card em vez disso, ele exige token." O extended card é um card mais completo para um chamador autenticado, e volta sem assinaturas. Ele ajuda depois que o planejador confia no agente com quem fala, e a assinatura do card público é o que conquista essa confiança.

## Generalize

Tudo o que um agente lê da rede é entrada, não verdade, e os metadados que descrevem outros agentes são a entrada com maior alavancagem. Verifique a integridade desse documento antes de planejar sobre ele, com uma chave que não viajou junto com o documento, e trate uma verificação de política na ponta distante como segunda camada, nunca como a primeira.

## Taught in

A [página de extended cards e assinaturas de A2A 101](../../../manuals/a2a-101/sections/2-3-extended-cards-and-signatures.md) percorre essa assinatura e ambas as checagens, a [página de esquemas de segurança](../../../manuals/a2a-101/sections/6-1-security-schemes-and-in-task-authorization.md) cobre a credencial e o escopo de autorização, e a [lição de injeção indireta de prompt](../../../phases/18-ethics-safety-alignment/15-indirect-prompt-injection/) explica por que conteúdo lido por um agente sem usuário no loop é a superfície de ataque que filtros na entrada do usuário nunca enxergam.
