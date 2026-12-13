---
id: semantic-threshold
title: Um limiar de cache menor acerta mais e erra mais
card: cost-capacity
kind: tradeoff
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer]
rounds: [system-design, ml-breadth]
tags: [semantic-cache, similarity-threshold, hit-rate, correctness]
minutes: 8
lessons: [phases/17-infrastructure-and-production/14-prompt-semantic-caching, phases/11-llm-engineering/11-caching-cost]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/two-cache-layers, cost-capacity/cache-break-even]
updated: 2026-11-03
---

Seu cache semântico atende 20 por cento das requisições com um limiar de similaridade de 0.95. Um colega baixou para 0.85 em staging. A taxa de acerto subiu para 50 por cento, e algumas respostas em cache não serviam para a pergunta feita. Qual limiar você envia para produção e como decide?

## Short answer

Envie o limiar cujos acertos errados você consegue bancar, e meça isso em vez de chutar. Uma resposta errada do cache é uma falha de corretude que o usuário vê, enquanto um miss custa uma chamada ao modelo. Mantenha o limiar rigoroso no caminho geral e baixe apenas onde as respostas forem intercambiáveis ou onde um aviso for aceitável. O número de acurácia de um fornecedor descreve com que frequência um hit foi apropriado, não com que frequência o seu tráfego acerta o cache, então rotule pares do seu próprio tráfego nos dois limiares.

## Full answer

### Dois números que se confundem

A taxa de acerto é a fatia de requisições atendidas pelo cache. A acurácia de um hit é se a resposta armazenada serve para a pergunta nova. A lição alerta que a alegação de acurácia de um fornecedor descreve corretude da correspondência, e que taxas de acerto em produção são telemetria da comunidade que vai de cerca de 10 por cento em chat aberto até cerca de 70 por cento em suporte estruturado.

### O custo de cada erro

Um miss custa uma chamada ao modelo, que você conhece até o centavo. Um hit errado custa uma resposta errada na frente de um usuário, um ticket de suporte e alguma confiança, e só o produto consegue precificar isso. Os dois limiares trocam um pelo outro.

### Decida com pares rotulados

Amostre pares de uma pergunta nova e da resposta em cache que ela receberia em cada limiar. Rotule cada par como adequado ou não. Em 0.85 e em 0.95 você passa a ter uma taxa de acerto e uma precisão dos acertos. A economia esperada é a taxa de acerto vezes o custo de uma chamada. O dano esperado é a taxa de hits errados vezes o custo de uma resposta errada. Envie o limiar em que o segundo número for aceitável para o product owner.

### Um esquema em duas camadas

O exercício da lição anterior de caching usa dois limiares: acertos em 0.98 retornam na hora, e acertos em 0.90 retornam com um aviso de que a resposta vem de uma pergunta anterior parecida. Registre a camada que atendeu cada acerto e compare a satisfação por camada. Isso mantém o caminho rigoroso rigoroso e ainda aproveita os ganhos baratos.

### Por que algumas cargas não podem baixar muito

Perguntas de código acertam cerca de 20 a 30 por cento no máximo, porque uma pequena mudança em uma pergunta de código muda a resposta correta. Texto quase duplicado não é intenção quase duplicada ali. Agentes de voz em um conjunto fixo de prompts chegam a 50 a 80 por cento, porque as perguntas realmente se repetem.

### As checagens em volta do limiar

Rode primeiro a camada de cache exato, porque uma repetição idêntica byte a byte não precisa de embedding. Defina um tempo de vida para que respostas antigas expirem. O custo do embedding é pequeno, a lição cita um preço por milhão de tokens de 0.02 dólares para um modelo pequeno de embedding, então o limiar é a alavanca, não a fatura de embeddings.

## Follow-ups

- **Level 2:** Por que o número de acurácia no folheto de um fornecedor não é a sua taxa de acerto? Expected: acurácia diz com que frequência um hit devolvido foi apropriado. A taxa de acerto diz com que frequência houve hit, e depende do seu tráfego.
- **Level 2:** Quanto custa um miss e quanto custa um hit errado? Expected: um miss custa uma chamada ao modelo. Um hit errado custa uma resposta errada diante de um usuário, o que o produto precisa precificar.
- **Level 3:** Como baixar o limiar sem reduzir a corretude do caminho rigoroso? Expected: um esquema de duas camadas, com correspondências rigorosas servidas como estão e correspondências médias servidas com um aviso, e a camada registrada para comparar satisfação.
- **Level 3:** Por que consultas de programação têm acerto tão baixo? Expected: uma pequena variação em uma pergunta de código muda a resposta correta, então texto parecido não significa intenção parecida.

## Wrong answers

- "Baixe o limiar, a economia é maior." Um hit errado é uma falha de corretude que o usuário vê. O custo dele não é o de uma chamada ao modelo.
- "Suba o limiar até nenhum hit errar nunca." A taxa de acerto então se aproxima da taxa exata, e o cache para de se pagar.
- "Use o número de acurácia do fornecedor como taxa de acerto." O número descreve corretude da correspondência, não com que frequência o seu tráfego acerta.

## Taught in

A [lição de economia de caching](../../../phases/17-infrastructure-and-production/14-prompt-semantic-caching/) separa acurácia de correspondência de taxa de acerto e propõe a decisão do limiar, e a [lição de caching e custo](../../../phases/11-llm-engineering/11-caching-cost/) constrói os limiares em duas camadas.
