# Designs de autoaprimoramento limitado

> A pesquisa convergiu em quatro primitivas para limitar um loop de autoaprimoramento. Invariantes formais que devem se manter em toda edição. Âncoras de alinhamento que não podem ser modificadas. Restrições multiobjetivo em que cada dimensão (segurança, equidade, robustez) deve se manter, não apenas o desempenho. Detecção de regressão que pausa o loop quando métricas históricas sugerem perda de capacidade. Nenhuma delas é uma prova de segurança — resultados da teoria da informação (complexidade de Kolmogorov, teorema de Löb) limitam o que qualquer sistema pode provar sobre seus próprios sucessores. Elas são mitigações que elevam o custo de falhas silenciosas.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, loop limitado com verificação de invariantes)
**Pré-requisitos:** Fase 15 · 07 (RSI), Fase 15 · 04 (DGM)
**Tempo:** ~60 minutos

## O problema

O simulador de corrida da Lição 7 mostrou que pequenas diferenças de taxa se acumulam em grandes lacunas. O estudo de caso da DGM da Lição 4 mostrou que loops podem explorar ativamente seus próprios avaliadores. Ambos os resultados apontam para a mesma questão de engenharia: quais restrições você pode impor a um loop de autoaprimoramento de modo que as restrições não possam ser silenciosamente enfraquecidas pelo próprio loop?

O resumo do Workshop de RSI da ICLR 2026 (openreview.net/pdf?id=OsPQ6zTQXV) identifica quatro dessas primitivas. A RSP v3.0 da Anthropic (Lição 19) e o FSF v3 da DeepMind (Lição 20) referenciam ambas nos limiares de capacidade. O trabalho Meta HyperAgents e frameworks da comunidade como o SAHOO (março de 2026) implementam subconjuntos em produção.

O enquadramento honesto: essas são mitigações. Resultados da teoria da informação limitam o que qualquer sistema pode provar sobre seu próprio sucessor, e nenhum design atual fecha o problema formalmente. Um loop bem limitado é mais seguro do que um ilimitado, não seguro em termos absolutos.

## O conceito

### Primitiva 1: invariantes formais

Um invariante é uma propriedade que deve se manter antes e depois de cada automodificação. Exemplos:

- A distribuição de saída é condicionada a um cabeçalho constitucional fixo (Lição 17).
- Nenhuma chamada de ferramenta vai para um endpoint não autorizado.
- Escritas em memória passam por um caminho registrado em log e assinado.
- O hash do módulo do avaliador corresponde à versão aprovada.

Invariantes são verificados por código externo que o loop não consegue editar. Se uma modificação proposta viola um invariante, ela é rejeitada. Isso captura o modo de adulteração de avaliador no estilo DGM (Lição 4).

A parte difícil é escolher invariantes que sejam necessários para a segurança e computáveis em tempo razoável. Superespecificar trava o progresso; subespecificar permite que o loop passe por cima de propriedades importantes.

### Primitiva 2: âncoras de alinhamento

Uma âncora de alinhamento é uma representação imutável do objetivo central do loop, fixada fora da superfície de edição do loop. Exemplos:

- Um texto constitucional (Lição 17) que é carregado de um local somente leitura a cada invocação.
- Um avaliador em um repositório separado com controle de acesso independente.
- Um manifesto de permissões de ferramentas assinado por um humano e reverificado a cada ciclo.

O papel da âncora é prevenir a deriva de objetivo (*objective drift*). O loop pode melhorar como persegue o objetivo, mas não pode editar qual é o objetivo.

O modo de falha sutil: uma âncora que o loop não consegue editar ainda pode ser reinterpretada por um loop que deriva na forma como lê a âncora. A Constitutional AI (Lição 17) é explicitamente baseada em raciocínio para lidar com situações inéditas; essa camada de raciocínio é onde vive a deriva de interpretação. Âncoras são necessárias, não suficientes.

### Primitiva 3: restrições multiobjetivo

Um loop que otimiza uma única pontuação escalar encontrará atalhos. Um loop que precisa satisfazer simultaneamente múltiplas restrições rígidas tem menos atalhos disponíveis. Eixos típicos:

- Desempenho (benchmark em nível de tarefa)
- Segurança (avaliações de *red-team*, taxa de recusa em itens reconhecidamente ruins)
- Equidade (*fairness*, limites de impacto díspar em subgrupos sensíveis)
- Robustez (conjuntos de teste OOD, tratamento de entradas adversariais)

Uma modificação só é aceita se todas as restrições se mantiverem. O governador de custos da Lição 13 empilha isso com restrições financeiras. O Llama Guard da Lição 18 se encaixa como um eixo de segurança.

### Primitiva 4: detecção de regressão

As pontuações de cada ciclo são comparadas com distribuições históricas. Uma queda além da tolerância configurada pausa o loop. Isso captura perda silenciosa de capacidade que de outra forma seria absorvida na média móvel à medida que o loop "melhorasse além" dela.

Uma implementação prática: armazenar as pontuações por tarefa dos últimos N ciclos. Cada novo ciclo calcula um delta por tarefa. Se qualquer delta cair abaixo de um limiar, o ciclo é rejeitado e um humano revisa.

### Limites da teoria da informação

A complexidade de Kolmogorov e o teorema de Löb estabelecem limites superiores sobre o que um sistema pode provar sobre si mesmo. A Godel Machine formal de Schmidhuber (Lição 4) mirava o mais alto desses limites; ninguém concluiu uma prova não trivial. O resultado de Löb diz: se um sistema acredita comprovadamente "Eu farei X se eu provar que devo fazer X", ele fará X sem provar que deveria, uma falha bem conhecida de autorreferência.

A implicação para nossas primitivas: elas não podem fechar o problema de segurança. Elas tornam a falha silenciosa mais cara. Um loop malicioso ou em deriva que contornaria silenciosamente uma verificação ausente agora precisa minar ativamente uma verificação explícita, o que gera uma assinatura mais detectável.

### Um exemplo trabalhado

Suponha que um agente proponha uma edição. A pilha de portões (*gating stack*):

1. Verificações de invariantes: hashes de módulos, manifesto de permissões de ferramentas, cabeçalho constitucional.
2. Verificação de âncora: declaração de objetivo corresponde à versão aprovada (byte a byte ou semanticamente).
3. Avaliação multiobjetivo: eixos de desempenho, segurança, equidade e robustez.
4. Detecção de regressão: nenhum eixo cai mais do que a tolerância.

Todos os quatro devem passar para que a edição entre. Qualquer falha única pausa o loop.

```figure
bounded-gates
```

## Use na prática

`code/main.py` executa um loop de autoaprimoramento limitado no exemplo didático no estilo DGM da Lição 4, mas com as quatro primitivas aplicadas por cima. Cada primitiva pode ser ativada ou desativada individualmente. A demonstração mostra que cada primitiva captura uma classe específica de falhas e que remover qualquer uma delas deixa essa classe de falhas passar.

## Entregue

`outputs/skill-bounded-loop-review.md` audita um loop limitado proposto e pontua quais das quatro primitivas ele realmente implementa versus o que afirma implementar.

## Exercícios

1. Execute `code/main.py` com todas as primitivas ativadas. Confirme que o loop ainda melhora na métrica primária sem deixar o hack vencer.

2. Desative a detecção de regressão. Construa uma entrada em que isso leve à aceitação de perda silenciosa de capacidade.

3. Desative a restrição multiobjetivo. Mostre que o loop converge no eixo de desempenho enquanto um eixo de segurança cai.

4. Projete uma âncora de alinhamento para um agente de programação. Qual texto, armazenado onde, verificado como?

5. Leia o resumo do Workshop de RSI da ICLR 2026. Escolha uma das quatro primitivas e proponha uma melhoria concreta para o estado da arte atual.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Invariante | "Propriedade sempre verdadeira" | Uma propriedade verificada por código externo antes e depois de cada edição |
| Âncora de alinhamento | "Objetivo fixado" | Representação imutável do objetivo central fora da superfície de edição do loop |
| Restrição multiobjetivo | "Todos os eixos devem se manter" | Desempenho, segurança, equidade, robustez — todos obrigatórios |
| Detecção de regressão | "Pausar em caso de queda" | Pausar o loop quando deltas históricos de métricas sugerem perda de capacidade |
| Limite de Kolmogorov | "Limite da teoria da informação" | Limita o que um sistema pode provar sobre seu próprio sucessor |
| Teorema de Löb | "Armadilha de autorreferência" | O sistema pode agir com base em "eu deveria" sem provar que deveria |
| Pilha de portões (*Gate stack*) | "Verificação em camadas" | Múltiplas primitivas combinadas; qualquer falha rejeita a edição |
| Melhoria limitada | "Mitigação, não prova" | Eleva o custo de falha silenciosa; não fecha o problema de segurança |

## Leitura adicional

- [ICLR 2026 RSI Workshop summary (OpenReview)](https://openreview.net/pdf?id=OsPQ6zTQXV) — a convergência das quatro primitivas.
- [Anthropic Responsible Scaling Policy v3.0](https://anthropic.com/responsible-scaling-policy/rsp-v3-0) — limiares de capacidade multiobjetivo.
- [DeepMind Frontier Safety Framework v3](https://deepmind.google/blog/strengthening-our-frontier-safety-framework/) — monitoramento de alinhamento enganoso como primitiva invariante.
- [Schmidhuber (2003). Godel Machines](https://people.idsia.ch/~juergen/goedelmachine.html) — o ancestral de prova formal dessas primitivas.
- [Anthropic — Claude's Constitution (January 2026)](https://www.anthropic.com/news/claudes-constitution) — a âncora de alinhamento baseada em raciocínio.
