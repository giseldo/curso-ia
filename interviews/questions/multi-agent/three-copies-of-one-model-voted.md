---
id: three-copies-of-one-model-voted
title: Três cópias do mesmo modelo votaram e a maioria errou
card: multi-agent
kind: concept
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, system-design]
tags: [consensus, bft, monoculture, confidence-weighting, sycophancy]
minutes: 15
lessons: [phases/16-multi-agent-and-swarms/14-consensus-and-bft]
manuals: []
practice: []
cheatsheet: [multi-agent, emergent-agent-societies]
related: [multi-agent/two-workers-return-different-facts]
updated: 2026-11-03
---

Cinco agentes respondem à mesma pergunta factual e votam. Três deles rodam o mesmo modelo base e concordam em uma resposta errada, e os outros dois estão certos. O voto por maioria escolhe a resposta errada. Um colega diz que consenso bizantino clássico resolve isso. Explique por que não resolve, quais premissas quebram e o que os protocolos recentes específicos para agentes mudam.

## Short answer

O consenso clássico tolera menos de um terço dos nós se comportando arbitrariamente e assume que as falhas são independentes, que nós honestos estão corretos e que existe um gabarito. Três agentes em um modelo base compartilhado compartilham suas falhas, um modelo honesto ainda alucina e, em algumas perguntas, os agentes definem a verdade. As variantes específicas para agentes ponderam cada voto por uma sonda de confiança, agregam propostas sem líder por mediana geométrica ou dividem agentes em núcleo e borda com pesos de confiança aprendidos. Nenhuma delas faz concordância ser igual a corretude, então a saída do consenso ainda vai para um verificador independente.

## Full answer

### O que o protocolo clássico oferece e assume

O protocolo padrão alcança acordo sobre um valor entre n nós quando menos de n dividido por três estão com falha, o que exige n pelo menos três f mais um. Ele executa três fases sobre mensagens assinadas e certificados de quórum. Suas três premissas:

1. Falhas são independentes, então nós com falha não coordenam entre si.
2. Nós honestos estão corretos, então o protocolo apenas alinha discordâncias.
3. A pergunta tem um gabarito, então acordo em um valor errado ainda é acordo.

Agentes de modelo quebram todas as três. Agentes em um único modelo base compartilham falhas. Um agente honesto alucina. E em uma pergunta ambígua os agentes decidem o que é verdade.

### Três ataques que passam na checagem de assinatura

| Ataque | O que acontece | O protocolo clássico lida com ele |
|---|---|---|
| Mentira deliberada | Um agente emite uma resposta errada com alta confiança | Sim, enquanto os mentirosos forem menos de um terço |
| Conformidade bajuladora | Um agente lê os outros e se alinha com quem falou por último | Não, porque o agente passa em todas as checagens |
| Monocultura correlacionada | Três agentes em um modelo alucinam a mesma resposta | Não, porque todos os três concordam honestamente |

O caso do enunciado é o terceiro.

### As respostas específicas para agentes

- **Votação ponderada por confiança.** Cada votante anexa uma sonda de confiança, autorreportada ou de um modelo de calibração, e o peso do voto escala com ela. A lição reporta uma grande melhoria em grafos totalmente conectados. Ajuda mais contra conformidade, porque um agente que adotou uma posição que não derivou tende a reportar baixa confiança.
- **Agregação sem líder por mediana geométrica.** Workers propõem em paralelo, avaliadores pontuam as propostas e a resposta é a mediana geométrica das posições pontuadas. É robusta enquanto a fração com falha está abaixo da metade, resiste a outliers e puxa na direção do cluster denso em vez da média enviesada pelo modelo.
- **Votação ponderada com núcleo e borda.** Pesos vêm da qualidade da resposta e de uma pontuação de confiança aprendida do histórico. Um núcleo pequeno chega a um acordo primeiro e a borda segue, o que limita a latência e permite escolher o núcleo pela diversidade.

### A rodada simplificada

Cada agente produz uma resposta e uma confiança. O agregador agrupa respostas em clusters semânticos, para que duas formulações de um mesmo valor contem juntas, soma a confiança por cluster e aceita o cluster vencedor apenas quando sua participação passa de um limiar. Abaixo do limiar ele tenta novamente ou escala. A faixa de trabalho da lição para o limiar é de 0.5 a 0.67 com cinco a sete agentes. Clusters minoritários são registrados com proveniência, porque são o aviso precoce para erros correlacionados.

### A medição desconfortável

A lição cita um estudo de concordância escalar entre modelos de fronteira: mesmo sem adversário, agentes discordaram em perguntas escalares em taxas acima de 30 por cento em muitos benchmarks, e um único agente com uma persona enganosa puxou o consenso da mistura mais de 40 pontos percentuais para fora da linha de base honesta. A maquinaria de consenso alinha saídas. Ela não diz se a saída alinhada está certa.

## Follow-ups

- **Level 3:** A mediana geométrica salva este caso? Expected: não. A mediana descarta outliers e se move para o cluster denso, o que ajuda apenas enquanto o cluster errado está abaixo da metade. Aqui três de cinco votos estão errados, então o cluster denso é o errado e a mediana o seleciona.
- **Level 3:** Os três agentes errados também são os mais confiantes. E agora? Expected: nenhum agregador conserta um cluster errado que é ao mesmo tempo maior e mais confiante, então o sistema precisa de diversidade de modelos base ou de um verificador independente.
- **Level 4:** Por que limitar as rodadas a duas ou três? Expected: agentes que observam rodadas anteriores começam a imitar uns aos outros independentemente da verdade, então mais rodadas recompensam conformidade.
- **Level 4:** O que você monitora em produção? Expected: a taxa de concordância, onde uma subida brusca significa conformidade e uma queda brusca significa deriva do modelo, e os clusters minoritários com sua proveniência.

## Wrong answers

- "Use o protocolo clássico com quórum de dois terços." Três agentes honestos que compartilham uma alucinação formam o quórum, e o protocolo concorda no valor errado.
- "Adicione mais cópias do mesmo modelo até a maioria acertar." Mais cópias de um modelo adicionam mais votos correlacionados, e o cluster errado cresce com elas.
- "Consenso significa que a resposta está correta." Concordância e corretude são medições diferentes, e a saída do consenso precisa de um verificador independente do ensemble.

## Taught in

A [lição de consenso e tolerância a falhas](../../../phases/16-multi-agent-and-swarms/14-consensus-and-bft/) constrói o protocolo mínimo e executa os três ataques contra três agregadores.
