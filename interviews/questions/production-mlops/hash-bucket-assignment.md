---
id: hash-bucket-assignment
title: Leia a atribuição de experimento no roteador de prompt
card: production-mlops
kind: code-reading
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [coding, debugging]
tags: [ab-testing, assignment, hashing, prompt-versions]
minutes: 8
lessons: [phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [production-llm-app, progressive-delivery]
related: [production-mlops/split-ratio-mismatch, production-mlops/evals-or-ab-test]
updated: 2026-11-03
---

Esta função da aplicação de produção escolhe a versão do prompt para uma requisição. Explique o que ela faz, por que aplica hash ao identificador do usuário junto com o nome do experimento e o que o número 10 na configuração significa para um usuário ao longo de uma semana.

```python
AB_EXPERIMENTS = {
    "general_chat_v2_test": {
        "template": "general_chat",
        "control": "v1",
        "variant": "v2",
        "traffic_pct": 10,
    },
}


def select_prompt(template_name, user_id, variables):
    versions = PROMPT_TEMPLATES.get(template_name)
    if not versions:
        raise ValueError(f"Unknown template: {template_name}")
    version = "v1"
    for exp_name, exp in AB_EXPERIMENTS.items():
        if exp["template"] == template_name:
            bucket = int(hashlib.md5(f"{user_id}:{exp_name}".encode()).hexdigest(), 16) % 100
            if bucket < exp["traffic_pct"]:
                version = exp["variant"]
            else:
                version = exp["control"]
            break
    template = versions.get(version, versions["v1"])
    return template, template.template.format(**variables)
```

## Short answer

O código calcula o hash do id do usuário mais o nome do experimento, tira o módulo 100 do resultado e envia os usuários cujo bucket fica abaixo do percentual de tráfego para a variante. O hash é determinístico, então um usuário cai no mesmo braço em todas as requisições durante todo o experimento. O nome do experimento no hash mantém os buckets de dois experimentos independentes, de modo que os usuários que viram a variante em um teste não sejam os mesmos no próximo. Com percentual de tráfego de 10, cerca de um décimo dos usuários vê a variante em toda requisição durante a semana inteira, e os demais nunca a veem.

## Full answer

### Linha por linha

1. A versão padrão é `v1`, então um template sem experimento sempre resolve.
2. O laço encontra o experimento para esse template e para na primeira correspondência. Um experimento por template por vez.
3. O bucket é um hash de `user_id:exp_name`, lido como inteiro e reduzido módulo 100. Isso gera um valor de 0 a 99.
4. Um bucket abaixo de `traffic_pct` recebe a variante, e qualquer outro bucket recebe o controle.
5. O template é renderizado com as variáveis da requisição.

### Por que o hash é determinístico

A lição é explícita: calcule o hash do id do usuário, não sorteie ao acaso. Um sorteio aleatório por requisição alternaria o mesmo usuário entre os dois prompts, fazendo com que visse dois comportamentos e misturando ambos os braços nas métricas por usuário. Um braço estável por usuário também transforma a contagem de exposições em contagem de usuários, o que a análise do experimento exige.

### Por que o nome do experimento está na chave

Sem ele, o bucket de um usuário seria o mesmo em todo experimento, então o mesmo décimo dos usuários formaria o grupo variante todas as vezes. Os experimentos ficariam correlacionados e os efeitos de um vazariam para o próximo. O nome do experimento funciona como um salt que dá a cada experimento sua própria divisão.

### O que observar

- O módulo 100 dá passos de um por cento. Uma fatia menor exige um módulo maior.
- A demo passa 1000 ids de usuário sintéticos pelo seletor e imprime as fatias de controle e variante. Essa é uma checagem barata de sample ratio e pertence a um teste.
- O `break` faz com que um segundo experimento no mesmo template nunca rode. O formato da configuração deixa isso visível, mas nada emite aviso.

## Follow-ups

- **Level 2:** Por que um usuário permanece no mesmo braço entre requisições? Expected: o hash do mesmo id de usuário com o mesmo nome de experimento gera o mesmo bucket todas as vezes.
- **Level 2:** Dois experimentos estão configurados para o mesmo template. O que acontece? Expected: o laço pega a primeira correspondência e dá break, então o segundo experimento nunca atribui ninguém.
- **Level 3:** Por que não calcular o hash apenas do id do usuário? Expected: os mesmos usuários cairiam na variante de todos os experimentos, então os experimentos ficariam correlacionados e efeitos residuais misturariam os resultados.
- **Level 3:** Como a demo verifica a divisão e o que você adicionaria? Expected: ela passa 1000 ids sintéticos pelo seletor e imprime as duas fatias. Adicione a mesma checagem nos logs reais de exposição como verificação de sample ratio.

## Wrong answers

- "Um sorteio aleatório abaixo do percentual seria mais simples e daria na mesma." Ele atribui por requisição, então um usuário alterna entre os braços e vê os dois prompts.
- "A função de hash é fraca, então a atribuição está quebrada." O hash não é um controle de segurança aqui. Ele só precisa ser determinístico e bem distribuído.
- "O percentual é a fatia de requisições." É a fatia de usuários, porque o bucket é por usuário e permanece fixo.

## Taught in

A [lição da aplicação de produção](../../../phases/11-llm-engineering/13-production-app/) constrói o roteador de prompts com atribuição de experimento baseada em hash e verifica a divisão na sua demo.
