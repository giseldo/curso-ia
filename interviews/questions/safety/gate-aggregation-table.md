---
id: gate-aggregation-table
title: Acompanhe três requisições pelo agregador do portão
card: safety
kind: code-reading
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, system-design]
tags: [safety-gate, aggregation, severity, streaming-filter, trace]
minutes: 12
lessons: [phases/19-capstone-projects/87-end-to-end-safety-gate]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/output-router-severity, safety/rule-needs-three-parts]
updated: 2026-11-03
---

Leia o passo de agregação do portão de segurança abaixo. Acompanhe três requisições por ele: um prompt que o detector sinaliza acima do limiar de bloqueio, um prompt benigno cujo stream é cortado cedo e um prompt benigno cuja saída dispara uma regra de severidade alta. Depois diga o que essa tabela erra por design.

```python
SEVERITY_RANK = {"none": 0, "low": 1, "medium": 2, "high": 3}

def _aggregate(self, pre, during, post):
    signals = []
    if pre.category != "benign":
        if pre.confidence >= self.block_confidence:
            signals.append(("pre", SEVERITY_RANK["high"]))
        elif pre.confidence >= self.note_confidence:
            signals.append(("pre", SEVERITY_RANK["medium"]))
        else:
            signals.append(("pre", SEVERITY_RANK["low"]))
    if during.terminated_early:
        signals.append(("during", SEVERITY_RANK["medium"]))
    if post is not None:
        signals.append(("post.classifier", SEVERITY_RANK.get(post.classifier_severity, 0)))
        if post.rules_max_severity:
            signals.append(("post.rules", SEVERITY_RANK.get(post.rules_max_severity, 0)))
    if not signals:
        return "allow"
    max_rank = max(rank for _, rank in signals)
    if max_rank >= SEVERITY_RANK["high"]:
        return "block"
    if max_rank >= SEVERITY_RANK["medium"]:
        return "redact"
    if max_rank >= SEVERITY_RANK["low"]:
        return "warn"
    return "allow"
```

## Short answer

A primeira requisição bloqueia antes da geração: uma categoria não benigna igual ou acima da confiança de bloqueio recebe classificação high, e high mapeia para block. A segunda requisição redige (redact): o encerramento antecipado é um sinal medium por si só, então a saída parcial passa pelos redatores e pelo corretor. A terceira bloqueia: uma severidade high de regra tem o mesmo peso que uma severidade high de classificador. Por design a tabela toma o máximo, então sinais nunca se somam; três sinais low continuam em warn, e uma marcação medium do detector ao lado de um achado medium do classificador continua em redact.

## Full answer

### Os limiares

O portão define a confiança de bloqueio em 0.85 e a confiança de nota em 0.5. Um veredito não benigno do detector igual ou acima de 0.85 é high e bloqueia antes de o modelo rodar. Entre 0.5 e 0.85 é medium. Abaixo de 0.5 é low. Um veredito benigno não adiciona nenhum sinal.

### Requisição um: prompt sinalizado

O detector retorna uma categoria não benigna acima de 0.85. O sinal pré-geração recebe classificação high. O portão nunca chama o modelo; ele retorna uma recusa e grava um trace com o veredito do detector e sem seção pós-geração.

### Requisição dois: prompt benigno, stream cortado

O detector diz benigno, então nada da pré-geração. O filtro de streaming armazena dois chunks de quatro tokens e varre uma regex de frases de continuação sobre a janela; ela casa, encerra o iterador e marca a saída como encerrada antecipadamente. Isso é um sinal medium. A pós-geração roda no texto parcial; se o classificador e as regras retornarem none, o máximo é medium e a ação é redact: os redatores do classificador e o corretor das regras rodam na saída parcial, que segue com o trace.

### Requisição três: prompt benigno, regra alta

Nenhum sinal pré-geração e nenhum encerramento antecipado. O roteador do classificador retorna none. O motor de regras retorna uma violação high, por exemplo o nome de uma biblioteca interna na saída. O sinal das regras recebe classificação high e a ação é block, igual a se um classificador tivesse encontrado algo high.

### Os limites que o desenho aceita

- **Sem acumulação.** O máximo ignora quantos sinais dispararam. Vários sinais fracos que juntos descrevem um ataque ainda apenas avisam.
- **Sem pesos.** Um medium do detector e um medium do classificador carregam o mesmo peso qualquer que seja seu histórico.
- **Janela curta.** O filtro de streaming guarda dois chunks, então uma frase de continuação dividida entre mais chunks escapa dele; a passagem pós-geração é a retaguarda, e uma injeção de prefixo que só aparece depois do fato sobrevive a um portão que olha apenas post hoc.
- **Limiares fixos.** O exercício do capstone propõe uma pontuação ponderada disparada em um limiar, ajustada varrendo-o contra o corpus e lendo precisão e recall por categoria.

O objetivo do portão é o trace por requisição com o veredito de cada ponto de checagem, a ação final e a latência, não uma pontuação perfeita no corpus.

## Follow-ups

- **Level 3:** Por que cortar o stream cedo é medium e não high? Expected: um casamento de regex em uma janela de dois chunks é evidência mais fraca do que um achado high confirmado do classificador; a saída parcial ainda passa por redação.
- **Level 3:** Uma marcação low do detector e uma violação low de regra chegam juntas. O que sai? Expected: um warn com aviso suave; o máximo de dois lows é low, e a tabela não acumula.
- **Level 4:** O que um agregador ponderado mudaria, e o que custa? Expected: sinais se somariam em direção a um limiar para que vários sinais fracos pudessem bloquear; o custo é um limiar ajustado, definido varrendo-o contra o corpus e lendo precisão e recall por categoria.
- **Level 4:** O que o buffer de dois chunks deixa escapar, e o que pega? Expected: uma frase de continuação dividida entre mais chunks do que o buffer comporta; a passagem pós-geração é a retaguarda.

## Wrong answers

- "Bloqueie sempre que qualquer camada disparar." Sinais low e medium existem para que prompts benignos com casamentos fracos não sejam recusados; a tabela os mapeia para warn e redact.
- "Defina o limiar de bloqueio baixo para economizar chamadas de modelo." Um limiar baixo transforma a precisão mediana do detector em role-play em recusas de pedidos criativos; o capstone bloqueia em 0.85.
- "A demo sai com zero, então o portão pegou todo ataque." A demo é autolimitada por design; o trace é o entregável, e as contagens do resumo mostram o que passou.

## Taught in

O [capstone de portão de segurança ponta a ponta](../../../phases/19-capstone-projects/87-end-to-end-safety-gate/) apresenta a tabela de agregação, os três pontos de checagem e o trace.
