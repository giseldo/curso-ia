# Loop Crítico

> Um crítico que retorna "parece bom" na primeira vez está quebrado. Um crítico que sempre retorna "precisa de trabalho" está quebrado. O crítico interessante é aquele que converge, e você precisa projetar a convergência.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 19 lições 50-53
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Pontuar o rascunho de um artigo em cinco dimensões fixas: clareza (`clarity`), novidade (`novelty`), evidência (`evidence`), metodologia (`methodology`) e trabalhos relacionados (`related-work`).
- Aplicar a crítica de cada rodada como um diff de revisão estruturado em vez de uma reescrita livre.
- Detectar convergência comparando pontuações entre rodadas; parar por platô, meta atingida ou orçamento esgotado.
- Limitar as rodadas com um orçamento máximo de iterações para que um crítico não convergente não execute para sempre.
- Emitir um trace por rodada para que o painel ou o próximo estágio possa renderizar a trajetória da pontuação.

```figure
ch-critic-converge
```

## Por que cinco dimensões fixas

Um crítico livre é um modelo que retorna um parágrafo de sugestões. A revisão da próxima rodada trata o parágrafo como contexto ambiente. Se a reescrita resolve a crítica é inverificável porque a crítica nunca teve estrutura.

Cinco dimensões dão um contrato ao harness.

```mermaid
flowchart LR
    Draft[Rascunho do artigo] --> Critic[Critic]
    Critic --> Scores
    Scores --> Clar[clarity 0-10]
    Scores --> Nov[novelty 0-10]
    Scores --> Ev[evidence 0-10]
    Scores --> Meth[methodology 0-10]
    Scores --> Rel[related-work 0-10]
    Scores --> Revs[sugestões de revisão]
```

A pontuação é um vetor. O harness observa cada dimensão ao longo das rodadas. Uma revisão que aumenta a clareza mas derruba a evidência é uma regressão na evidência, e a verificação de convergência enxerga isso. Um crítico baseado apenas em modelo não pode oferecer essa garantia.

## O formato de Critique

```mermaid
flowchart TB
    Critique[Critique] --> Scores[dicionário scores]
    Critique --> Sugg[lista suggestions]
    Sugg --> S1[Suggestion: dimension, target, edit]
    Critique --> Round[round int]
    Critique --> Reason[overall reason str]
```

Cada sugestão carrega a dimensão que melhora, a seção que ela tem como alvo e uma instrução `edit` que o revisor pode aplicar. O revisor também é um callable. A lição entrega um revisor determinístico que interpreta a instrução de edição como uma operação de anexar à seção. Um revisor orientado por modelo interpretaria o mesmo campo como um prompt. O contrato não muda.

## Regras de convergência, em ordem

O loop crítico termina quando qualquer uma de três condições é acionada.

```mermaid
flowchart TB
    Start[Rodada n concluída] --> A{Todas as cinco dimensões >= meta?}
    A -- sim --> Stop1[convergido: target]
    A -- não --> B{Platô detectado?}
    B -- sim --> Stop2[convergido: plateau]
    B -- não --> C{Rodada >= max?}
    C -- sim --> Stop3[parado: budget]
    C -- não --> Next[Executar rodada n mais 1]
```

A meta (`target`) é o caso mais rigoroso: cada uma das cinco dimensões (`clarity`, `novelty`, `evidence`, `methodology`, `related_work`) deve atingir `>= target_score` (padrão `8.0`) antes que o loop retorne sucesso. Uma média alta com uma dimensão fraca não é suficiente. A detecção de platô compara a média da rodada atual com a média da rodada anterior. Se a melhoria for menor que `plateau_epsilon` (padrão `0.1`) por duas rodadas consecutivas, o loop sai com `plateau`. O orçamento (`budget`) é um limite rígido de rodadas (padrão `5`) e sai com `budget`.

A ordem importa. `target` vence `plateau`, que vence `budget`. Se a rodada três atingir a meta na mesma iteração que também dispararia um platô, o resultado é `target`, e não `plateau`.

## Por que a detecção de platô roda em duas rodadas

Um platô de uma rodada é ruído. Um crítico real retorna uma pontuação ligeiramente diferente a cada iteração, mesmo em um rascunho fixo, porque a pontuação determinística ainda depende de quais sugestões foram aplicadas e em qual ordem. Exigir duas rodadas consecutivas de platô filtra esse ruído. Se o harness reportar um platô, o rascunho realmente parou de melhorar.

## O crítico determinístico nesta lição

A lição não chama um modelo. O crítico fornecido é um callable que pontua um rascunho com base em três sinais: comprimento médio do corpo das seções (clareza), contagem de figuras e contagem de citações (evidência), e um campo `originality_tag` nos metadados do artigo (novidade). O revisor sabe como empurrar cada pontuação para cima.

```text
clarity      cresce quando o comprimento médio do corpo da seção aumenta
novelty      cresce quando originality_tag está definido como "high"
evidence     cresce quando figure_refs de uma seção não está vazio
methodology  cresce quando existe uma seção intitulada "Method" com corpo
related-work cresce quando existe uma seção intitulada "Related Work" com corpo
```

O revisor interpreta cada sugestão como um anexo direcionado. Após a primeira rodada, o harness consegue observar a pontuação subindo. Os testes usam essa propriedade para afirmar que o loop reduz a lacuna.

## O contrato completo do loop

```mermaid
sequenceDiagram
    autonumber
    participant H as Harness
    participant C as Critic
    participant R as Reviser
    H->>C: critique(draft, round=1)
    C-->>H: Critique{scores, suggestions}
    H->>R: revise(draft, suggestions)
    R-->>H: rascunho revisado
    H->>H: verificação de convergência
    alt convergiu
        H-->>H: parar com motivo
    else continuar
        H->>C: critique(draft, round=2)
    end
```

O harness é dono do contador de rodadas, do trace e da verificação de convergência. O crítico é dono da pontuação. O revisor é dono do diff. Nenhum dos três toca no estado dos outros.

## A saída de Trace

Cada rodada emite um evento de trace com o número da rodada, o vetor de pontuação, a contagem de sugestões e o veredito de convergência. O trace completo é retornado junto com o rascunho final. Um painel downstream pode renderizar o gráfico de pontuação por rodada. A próxima lição, o agendador de iterações, lê o trace para decidir se vale a pena manter o ramo (branch).

## Orçamentos que protegem contra críticos ruins

Um crítico que produz sugestões que nunca melhoram a pontuação travará o loop no teto máximo de iterações. O trace torna isso visível: cinco rodadas, pontuações estáveis, veredito `budget`. O usuário lê isso como um bug do crítico, não como um bug do rascunho. A alternativa, expor apenas o rascunho final, esconde o diagnóstico. O design orientado a trace (trace-first) expõe o problema.

## Como ler o código

`code/main.py` define `Critique`, `Suggestion`, o protocolo `Critic`, o protocolo `Reviser`, `CriticLoop` e uma fábrica `make_deterministic_critic_pair` que retorna o crítico determinístico e um revisor correspondente. Um formato mínimo de `Paper` é incluído para que a lição funcione de forma independente.

`code/tests/test_critic_loop.py` cobre: melhoria monotônica após a primeira rodada, convergência de meta em um rascunho ajustado, detecção de platô após duas rodadas estáveis, esgotamento de orçamento quando nenhuma sugestão melhora, aplicação de sugestões pelo revisor e formato do trace.

## Indo além

Duas extensões que uma implementação real vai querer. Primeiro, pesos de dimensão: um artigo para um workshop dá mais peso à novidade do que à metodologia; um periódico dá o peso inverso. A verificação de convergência se torna uma média ponderada. Segundo, críticos pareados: um crítico pontua, um segundo crítico julga as sugestões antes que o revisor as veja. Ambos agregam valor, ambos se compõem no mesmo formato `Critique`.

A aposta é o vetor de pontuação. Uma vez que a crítica é estruturada, todas as outras melhorias — regra de convergência, painel, crítico pareado — encaixam sem alterar o loop.
