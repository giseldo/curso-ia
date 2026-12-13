---
id: two-provider-minimum
title: Sobreviva à queda de um provedor sem redeploy
card: cost-capacity
kind: design
level: 4
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [failover, gateway, model-alias, lock-in]
minutes: 18
lessons: [phases/17-infrastructure-and-production/01-managed-llm-platforms, phases/13-tools-and-protocols/21-llm-routing-layer, phases/17-infrastructure-and-production/19-ai-gateways, phases/11-llm-engineering/15-prompt-caching]
manuals: []
practice: []
cheatsheet: [llm-routing-gateways, managed-llm-platforms]
related: [cost-capacity/gateway-latency-budget, cost-capacity/cache-break-even]
updated: 2026-11-03
---

O CTO quer que toda chamada de modelo crítica para o produto sobreviva a uma queda total de um provedor, sem redeploy e sem dobrar a fatura. Projete a arquitetura: onde fica o segundo provedor, como uma requisição se move entre os dois, o que precisa ser idêntico nos dois lados e quanto o projeto custa.

## Short answer

Coloque um gateway na frente da aplicação com um alias de modelo por caso de uso, uma lista de prioridade de dois provedores atrás de cada alias e uma regra de fallback em erros de servidor e rate limits com orçamento limitado de retries. Mantenha o layout do prefixo cacheável, a ordem das ferramentas e o schema de saída idênticos nos dois provedores, para que uma requisição em failover possa acertar o cache do segundo provedor assim que esse prefixo estiver em cache lá, e ainda passe no parser. O acréscimo em regime permanente é pequeno, porque o gateway envia tráfego para o provedor preferido na maior parte do tempo, e o preço real é pago em evals e testes de prompt que rodam duas vezes.

## Full answer

### Por que dois

A lição sobre provedores com gerenciamento completo argumenta que ficar preso a uma plataforma deixa você fora da maior parte da fronteira, porque o modelo mais forte muda de fornecedor a cada poucos meses, e que a queda regional de uma única plataforma é queda do produto. Sua política é o mínimo de dois provedores para qualquer chamada crítica ao produto. O acréscimo de custo é desprezível porque o gateway roteia para a melhor opção em operação normal, e o ganho de disponibilidade durante uma queda é decisivo.

### O gateway na frente

A lição sobre a camada de roteamento dá o formato. Todo mundo fala um único schema de API, então o gateway expõe um endpoint e traduz por trás dele. Seu código nomeia um alias como `our_smart_model`, e o gateway mapeia o alias para um modelo concreto em um provedor concreto. Atrás de cada alias fica uma lista de prioridade: o primário, depois o segundo provedor em caso de erro de servidor ou rate limit, e então recusa. Retries contam contra um orçamento, para que um primário com falha não multiplique o custo. A lição de gateways acrescenta o restante do que a camada controla: rate limits por tenant, credenciais buscadas de um cofre em tempo de execução, observabilidade e guardrails.

### O que os dois lados compartilham

1. **O layout do prefixo cacheável.** A regra para fallback entre provedores no material de prompt caching é manter o layout idêntico, para que qualquer acerto funcione nos dois lados. Partes estáveis primeiro, mensagem do usuário por último.
2. **A ordem de serialização das ferramentas.** Uma lista de ferramentas reordenada quebra o cache em toda requisição.
3. **O schema de saída e o parser.** Um failover que retorna um formato que a aplicação não consegue fazer parse continua sendo queda.
4. **O conjunto de eval.** Os dois provedores rodam a mesma suíte de regressão a cada mudança de prompt, senão o caminho de fallback sofre drift sem ninguém perceber.

### Quanto custa

- Dois conjuntos de evals e regressões de prompt por release.
- Caches frios no segundo provedor quando a queda começa. As primeiras requisições pagam o adicional de gravação, e o bloco mínimo cacheável precisa ser atendido nos dois lados.
- A própria latência do gateway, de poucos milissegundos a dezenas, conforme a classe.
- Uma linha de log por chamada que nomeia o provedor que a atendeu, para que a fatura se separe e a taxa de failover fique visível.

### Comprove antes da queda

Injete erros de rate limit do primário em staging e observe o tráfego migrar. Meça o tempo até a primeira resposta bem-sucedida no segundo provedor e compare o tempo de primeiro token e as leituras de cache durante o failover com o regime permanente.

## Follow-ups

- **Level 3:** Por que o segundo provedor custa pouco em regime permanente? Expected: o gateway envia a maior parte do tráfego para o provedor preferido. O segundo só carrega tráfego durante falhas e simulados.
- **Level 4:** O que quebra primeiro em um failover sem o layout de prefixo idêntico? Expected: o cache no segundo provedor dá miss em toda requisição, então a hora de queda custa preço cheio e o tempo até o primeiro token dispara.
- **Level 4:** Quais falhas disparam o failover e quais não disparam? Expected: erros de servidor, rate limits e timeouts no primário. Não um bloqueio de guardrail ou uma resposta malformada, que falhariam do mesmo jeito no segundo provedor.

## Wrong answers

- "Dois provedores dobram a fatura." O segundo provedor carrega tráfego apenas durante falhas. O gateway roteia para o preferido no restante do tempo.
- "Ajuste um prompt separado por provedor." Então toda mudança vai duas vezes e o caminho de fallback sofre drift. Mantenha um layout e um conjunto de eval para os dois.
- "Faça failover em qualquer erro." Um bloqueio de guardrail ou erro de schema se repete no segundo provedor e dobra o custo de uma requisição que deveria falhar rápido.

## Taught in

A [lição de plataformas gerenciadas](../../../phases/17-infrastructure-and-production/01-managed-llm-platforms/) define a política de dois provedores, a [lição da camada de roteamento](../../../phases/13-tools-and-protocols/21-llm-routing-layer/) traz aliases e cadeias de fallback, a [lição de AI gateways](../../../phases/17-infrastructure-and-production/19-ai-gateways/) lista os recursos do gateway e a [lição de prompt caching](../../../phases/11-llm-engineering/15-prompt-caching/) mantém o layout cacheável idêntico entre provedores.
