---
id: read-the-three-aggregators
title: Leia os agregadores de voto e ache o ponto cego
card: multi-agent
kind: code-reading
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, debugging]
tags: [consensus, plurality, semantic-clustering, code-reading, monoculture]
minutes: 12
lessons: [phases/16-multi-agent-and-swarms/14-consensus-and-bft, phases/16-multi-agent-and-swarms/13-shared-memory-blackboard]
manuals: []
practice: []
cheatsheet: [multi-agent]
related: [multi-agent/three-copies-of-one-model-voted]
updated: 2026-11-03
---

Leia o agrupamento e o agregador por pluralidade da lição de consenso. Cinco agentes votam em uma porcentagem de um estudo. Três agentes que usam o mesmo modelo base respondem `42%` e dois agentes respondem `4.2%`. Cada um dos dois está mais confiante do que qualquer um dos três, mas os três ainda têm maior confiança somada. Diga o que a pluralidade retorna, o que o agregador que pondera cada voto pela confiança retorna e o que a canonização faz com a resposta `4.2 percent`.

```python
@dataclass
class Vote:
    agent: str
    answer: str
    confidence: float

    def canonical(self) -> str:
        return "".join(c for c in self.answer.lower().strip() if c.isalnum() or c == "." or c == "%")


def plurality(votes: list[Vote]) -> tuple[str, dict[str, int]]:
    counts: dict[str, int] = {}
    rep: dict[str, str] = {}
    for v in votes:
        key = v.canonical()
        counts[key] = counts.get(key, 0) + 1
        rep.setdefault(key, v.answer)
    winner_key = max(counts, key=counts.get)
    return rep[winner_key], counts
```

## Short answer

A pluralidade conta três votos para `42%` e dois para `4.2%` e retorna a resposta errada, porque conta cabeças e o cluster errado tem mais cabeças. O agregador ponderado por confiança soma a confiança por cluster e compara a fatia do maior cluster com um limiar. O cluster errado tem a maior soma, então com um limiar de 0.5 ele também retorna `42%`, e com um limiar mais alto pode não retornar vencedor. A canonização mantém letras, dígitos, pontos e sinais de porcentagem, então `4.2 percent` vira `4.2percent` e cai em um cluster diferente de `4.2%`, o que divide os votos da resposta certa.

## Full answer

### O que o código faz

`canonical` coloca a resposta em minúsculas, remove espaços nas extremidades e mantém alfanuméricos, o ponto e o sinal de porcentagem. É o agrupamento semântico aproximado da lição. `plurality` constrói uma contagem por chave canônica, guarda a primeira resposta original por chave como representante e retorna a chave com mais votos.

### O caso de monocultura

| Agregador | Regra | Resultado aqui |
|---|---|---|
| Pluralidade | Mais votos | Errado, porque três votos correlacionados vencem dois |
| Ponderado por confiança | Soma de confiança por cluster, maior cluster precisa passar um limiar de participação | Errado, porque os três votos carregam mais confiança total, ou nenhum vencedor quando a participação fica abaixo do limiar |
| Estilo mediana geométrica | Pontua cada cluster pelo tamanho e pelo quão próximas são suas confianças | Errado, porque o cluster de três é maior e suas confianças também são próximas |

A conclusão da própria lição é o limite: nenhum agregador resolve um cluster errado que é ao mesmo tempo maior e mais confiante que o certo. Esse caso precisa de diversidade de modelos ou verificação, não de uma votação melhor.

### O ponto cego da canonização

Dois agentes que querem dizer o mesmo valor podem cair em dois clusters. `4.2%` e `4.2 percent` diferem após a canonização, e o mesmo aconteceria com `four point two percent`. Toda divisão no cluster certo ajuda o errado. Em produção, canonize números com suas unidades para uma única forma, ou agrupe por similaridade de embeddings, e mantenha a chave canônica ao lado da resposta original no log para que um revisor veja quando ocorreu uma divisão.

### De onde vêm as duas porcentagens

Os valores do cenário são os números de envenenamento de memória do material sobre estado compartilhado: uma página diz 4.2 por cento e um agente de recuperação escreve 42 por cento. A lição de consenso os reutiliza para que a votação seja sobre uma afirmação com fonte conhecida, o que também torna possível um verificador após a votação.

### O que o código de pluralidade não consegue ver

Ele não tem ideia de quais agentes compartilham um modelo base, não vê confiança nem fonte. Ele retorna a resposta com mais votos e não verifica se os votantes são independentes ou acurados. Independência torna uma maioria correta mais provável, mas não a garante, e os três agentes do enunciado compartilham um modelo base, então seus erros são correlacionados.

## Follow-ups

- **Level 3:** Por que `plurality` guarda `rep`? Expected: para poder retornar o texto original da resposta da chave vencedora, já que a chave canônica é uma forma de comparação e não uma resposta para exibir.
- **Level 3:** Nenhum cluster atinge o limiar de participação na votação ponderada. Qual é o resultado? Expected: nenhum vencedor, junto com os pesos, para que o chamador tente novamente ou escale em vez de aceitar uma maioria fraca.
- **Level 4:** O caso de bajulação (sycophancy): dois agentes copiam a primeira resposta que viram com baixa confiança. Qual agregador pega isso e por quê? Expected: o ponderado por confiança, porque os copiadores carregam pouco peso, enquanto a pluralidade os conta como votos cheios.
- **Level 4:** Como você testaria uma substituição para `canonical`? Expected: uma tabela de pares de respostas que precisam cair no mesmo cluster e pares que não podem, incluindo variantes de unidade e números por extenso, executada como teste unitário.

## Wrong answers

- "Pluralidade funciona desde que haja pelo menos cinco agentes." Três agentes em um modelo são maioria em qualquer tamanho enquanto passarem da metade, e a contagem nunca vê a correlação.
- "A canonização é boa o bastante porque trata maiúsculas e espaços." Ela separa `4.2%` de `4.2 percent`, e toda divisão no cluster certo é um voto para o errado.
- "Confiança maior significa resposta mais correta, então pondere por ela e pronto." Ponderar ajuda contra conformidade de baixa confiança e não faz nada quando o cluster errado também é o confiante.

## Taught in

A [lição de consenso e tolerância a falhas](../../../phases/16-multi-agent-and-swarms/14-consensus-and-bft/) traz esses agregadores, e a [lição de memória compartilhada](../../../phases/16-multi-agent-and-swarms/13-shared-memory-blackboard/) é a fonte de ambas as porcentagens.
