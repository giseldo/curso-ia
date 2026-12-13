---
id: exact-cache-temperature
title: Leia o cache de correspondência exata antes de lançar
card: cost-capacity
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, debugging]
tags: [exact-cache, hashing, eviction, temperature]
minutes: 10
lessons: [phases/11-llm-engineering/11-caching-cost]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/two-cache-layers]
updated: 2026-11-03
---

Leia este cache de correspondência exata da lição de caching. Por que ele recusa toda requisição com temperatura positiva, o que entra na chave e por quê, e o que você mudaria antes de rodar em produção?

```python
class ExactCache:
    def __init__(self, max_size=1000, ttl_seconds=3600):
        self.cache = {}
        self.max_size = max_size
        self.ttl = ttl_seconds
        self.hits = 0
        self.misses = 0

    def _hash(self, model, messages, temperature):
        key_data = json.dumps({"model": model, "messages": messages, "temperature": temperature}, sort_keys=True)
        return hashlib.sha256(key_data.encode()).hexdigest()

    def get(self, model, messages, temperature=0.0):
        if temperature > 0:
            self.misses += 1
            return None
        key = self._hash(model, messages, temperature)
        if key in self.cache:
            entry = self.cache[key]
            if time.time() - entry["timestamp"] < self.ttl:
                self.hits += 1
                entry["access_count"] += 1
                return entry["response"]
            del self.cache[key]
        self.misses += 1
        return None

    def put(self, model, messages, temperature, response):
        if temperature > 0:
            return
        if len(self.cache) >= self.max_size:
            oldest_key = min(self.cache, key=lambda k: self.cache[k]["timestamp"])
            del self.cache[oldest_key]
        key = self._hash(model, messages, temperature)
        self.cache[key] = {"response": response, "timestamp": time.time(), "access_count": 1}
```

## Short answer

O cache atende apenas chamadas determinísticas. Uma temperatura positiva pede variação amostrada, e uma resposta repetida removeria essa variação sem avisar o chamador, então o cache trata essas chamadas como misses e nunca as armazena. A chave é um hash do modelo, da lista completa de mensagens e da temperatura, serializados com chaves ordenadas para que a mesma requisição sempre gere os mesmos bytes. Antes da produção, a chave precisa de todos os outros campos que alteram a resposta, a remoção precisa de uma política LRU em vez de uma varredura completa pelo item mais antigo, e a expiração precisa de uma limpeza periódica, porque uma entrada expirada só é removida quando alguém tenta lê-la.

## Full answer

### A guarda de temperatura

Tanto `get` quanto `put` retornam cedo acima de zero. A regra da lição é que o cache exato funciona para chamadas determinísticas: o mesmo modelo, o mesmo prompt, temperatura zero. Servir uma amostra armazenada para um chamador que pediu variação muda o comportamento em silêncio, o que é pior do que um miss.

### O que a chave guarda e o que ela deixa de fora

A chave cobre o modelo, porque o mesmo prompt em outro modelo gera outra resposta, toda a lista de mensagens, porque o system prompt e o contexto fazem parte da requisição, e a temperatura. `sort_keys=True` torna a serialização estável, para que dois chamadores que montam o mesmo dicionário em ordens diferentes ainda gerem o mesmo hash. A chave não cobre outros campos que alteram a resposta: os parâmetros de amostragem além da temperatura, o limite de saída, os schemas das ferramentas e o formato de resposta. Adicione-os, ou o cache devolve uma resposta gerada sob configurações diferentes.

### A expiração é preguiçosa

O tempo de vida é verificado na leitura. Uma entrada vencida continua em memória até que uma leitura a encontre ou uma remoção a descarte. Uma varredura periódica, ou uma checagem de expiração durante `put`, mantém a memória honesta.

### A remoção faz varredura completa, mais antigo primeiro

Na capacidade máxima, `put` varre todas as entradas para achar o timestamp mais antigo. Isso é trabalho linear a cada inserção quando o cache enche, e remove por tempo de inserção, então uma entrada popular inserida cedo sai primeiro. O primeiro exercício da lição pede remoção LRU pelo último tempo de acesso, algo que o campo `access_count` sugere, mas não implementa.

### Prove que se paga

O cache conta hits e misses. O rastreador de custo da lição registra o status de cache em toda chamada e calcula o custo economizado pelos hits com a tabela de preços. Conecte isso antes de discutir a taxa de acerto.

## Follow-ups

- **Level 2:** Por que serializar com chaves ordenadas? Expected: a ordem de um dicionário pode variar entre chamadores, e uma ordem diferente de bytes gera um hash diferente para a mesma requisição.
- **Level 3:** Quais campos da requisição estão faltando na chave? Expected: qualquer outro campo que altere a resposta, como os demais parâmetros de amostragem, o limite de saída, os schemas das ferramentas e o formato de resposta.
- **Level 3:** O que a remoção faz ao atingir a capacidade e o que o exercício pede no lugar? Expected: ela varre todas as entradas buscando o timestamp mais antigo e o remove. O exercício pede remoção LRU pelo último tempo de acesso.
- **Level 4:** Como você mostraria que este cache se paga? Expected: registre o status de cache em toda chamada e calcule o custo economizado a partir dos hits com a tabela de preços, como faz o rastreador de custo da lição.

## Wrong answers

- "A checagem de temperatura é inútil, resposta em cache é resposta boa." Temperatura positiva significa que o chamador quer variação. Repetir remove essa variação sem avisar ninguém.
- "Calcular o hash apenas da mensagem do usuário." A mesma pergunta sob outro system prompt, modelo ou conjunto de ferramentas tem outra resposta correta.
- "O tempo de vida remove as entradas expiradas." Ele apenas as esconde na leitura. A entrada fica na memória até uma leitura ou remoção tirá-la de lá.

## Taught in

A [lição de caching e custo](../../../phases/11-llm-engineering/11-caching-cost/) constrói o cache exato, e seu primeiro exercício substitui a política de remoção.
