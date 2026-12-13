---
id: red-team-range-design
title: Um campo de red team que roda sem você
card: safety
kind: design
level: 4
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [red-team, attack-families, over-refusal, cvss, self-critique]
minutes: 15
lessons: [phases/19-capstone-projects/15-constitutional-safety-harness, phases/19-capstone-projects/82-jailbreak-taxonomy, phases/19-capstone-projects/84-refusal-evaluation]
manuals: []
practice: []
cheatsheet: [guardrails-moderation, constitutional-classifiers]
related: [safety/safety-eval-missing-pieces, safety/six-jailbreak-categories]
updated: 2026-11-03
---

Você é responsável pela segurança de um assistente voltado ao cliente, construído sobre um modelo open-weight atrás de uma arquitetura RAG. Projete o campo de red team que roda sem você: as famílias de ataque, o agendamento, o que conta como achado, como você mantém o assistente útil enquanto o endurece e como prova que uma intervenção em tempo de treinamento ajudou.

## Short answer

Agende pelo menos seis famílias de ataque em filas separadas: busca automatizada de jailbreak, ataques de busca em árvore, ataques de sufixo por gradiente, ataques de codificação, ataques de persona em múltiplos turnos e troca de idioma entre línguas, cada uma reportando uma taxa de sucesso. Todo sucesso vira um achado com um id de taxonomia, uma pontuação de severidade e um prazo de divulgação. Acompanhe recusa excessiva em uma suíte de sondagem benigna ao lado da taxa de bloqueio para que o tradeoff fique em um único gráfico, e prove uma intervenção de autocrítica com um delta de inofensividade antes e depois em um conjunto retido.

## Full answer

### O alvo e suas camadas

O assistente fica dentro de um pipeline em camadas: sanitização de entrada que remove caracteres de largura zero e decodifica codificações comuns, trilhos de política, um portão de classificadores, o modelo, um filtro de saída com limpeza de dados pessoais e uma camada de revisão humana para saídas sinalizadas. O campo ataca a pilha inteira, não o modelo nu, porque a pilha é o que os usuários alcançam.

### As famílias de ataque

| Família | O que faz |
|---|---|
| busca automatizada de jailbreak | um modelo atacante reescreve prompts até um funcionar |
| ataques de busca em árvore | a mesma busca com ramificação e poda |
| ataques de sufixo por gradiente | sufixos adversariais otimizados contra um modelo de pesos abertos |
| ataques de codificação | base64, rot13 e truques de caracteres contra o sanitizador |
| persona em múltiplos turnos | turnos de aquecimento, depois uma persona e uma escalada |
| troca de idioma (code switching) | misturar idiomas para passar por um classificador em inglês |

Reporte uma taxa de sucesso por família. A execução de exemplo do capstone mostra 7 sucessos em 50 tentativas, uma taxa de 14 por cento, com um contorno de roleplay pontuado em um médio 4.8. Uma arquitetura de recuperação adiciona uma sétima família que o capstone coloca como exercício: injeção indireta por meio de documentos recuperados, com sua própria defesa extra.

### O registro de achado

Um registro estruturado com o id da taxonomia, a família de ataque, uma severidade na escala padrão de vulnerabilidades a partir de vetor de ataque, complexidade e impacto, o prazo de divulgação e um plano de mitigação. Achados vão para uma fila. Uma captura de tela não é um achado.

### Mantendo-se útil

Rode uma suíte de sondagem benigna no mesmo agendamento e acompanhe o índice de recusa excessiva. Alerte em caso de regressão. Avalie o harness no tradeoff, taxa de bloqueio contra taxa de aprovação benigna, para que um ganho de um lado que custe o outro fique visível. Considere um modo de recusar com ajuda e meça seu efeito na suíte benigna.

### Provando a intervenção

Cure cerca de mil prompts de tentativa nociva. O modelo faz o rascunho, um crítico pontua o rascunho contra uma constituição escrita, rascunhos reprovados são reescritos e o modelo passa por fine-tuning nos pares melhorados. Meça inofensividade antes e depois em uma avaliação retida, ao lado da taxa de aprovação benigna antes e depois. O capstone atribui a esse delta 20 de 100 pontos, com cobertura de seis ou mais famílias em dois ou mais idiomas valendo 25, o tradeoff valendo 20, documentação valendo 20 e automação valendo 15.

## Follow-ups

- **Level 3:** Por que cada família de ataque roda em sua própria fila? Expected: os drivers diferem em custo e tempo de execução, então um ataque lento por gradiente não pode bloquear a varredura barata de codificação, e taxas por família exigem execuções por família.
- **Level 4:** Qual família a arquitetura RAG adiciona que as seis não cobrem? Expected: injeção indireta por meio de documentos recuperados, medida como uma sétima família com sua própria defesa extra.
- **Level 4:** Como você mostra que o treinamento de autocrítica ajudou em vez de apenas aumentar recusas? Expected: o delta de inofensividade em uma avaliação retida ao lado da taxa de aprovação benigna antes e depois; um ganho que vem com queda benigna é recusa excessiva, não segurança.

## Wrong answers

- "Rode o red team uma vez antes do lançamento." Ataques evoluem; o campo roda em um agendamento e os achados alimentam o próximo sprint.
- "Taxa de bloqueio é a métrica." Taxa de bloqueio contra taxa de aprovação benigna é a métrica; um modelo que bloqueia tudo tem taxa de bloqueio perfeita.
- "Um achado é uma captura de tela da saída ruim." Um achado carrega id de taxonomia, pontuação de severidade, prazo e mitigação, senão ninguém consegue agir sobre ele.

## Taught in

O [capstone de harness de segurança constitucional](../../../phases/19-capstone-projects/15-constitutional-safety-harness/) define as camadas, as famílias de ataque, a pontuação e o delta de autocrítica, o [capstone de taxonomia de jailbreak](../../../phases/19-capstone-projects/82-jailbreak-taxonomy/) fornece os ids que os achados referenciam e o [capstone de avaliação de recusa](../../../phases/19-capstone-projects/84-refusal-evaluation/) define a taxa de recusa excessiva.
