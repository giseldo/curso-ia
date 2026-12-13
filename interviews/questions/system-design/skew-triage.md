---
id: skew-triage
title: Acurácia offline estava boa e em produção não está
card: system-design
kind: debug
level: 3
roles: [ai-data-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, debugging]
tags: [training-serving-skew, feature-store, defaults, staleness]
minutes: 15
lessons: [phases/02-ml-fundamentals/21-feature-stores-and-training-serving-skew]
manuals: []
practice: []
cheatsheet: [feature-engineering, ml-system-design]
related: [system-design/feature-store-design, system-design/concept-drift-blind-spot]
updated: 2026-11-03
---

Um modelo de churn pontuou bem offline e se sai pior que o modelo antigo e mais simples em tráfego real. As features de serving são calculadas pelo serviço de outro time. Você tem uma amostra de requisições de serving registradas em log. Projete a triagem: quais comparações você roda, em qual ordem, o que cada uma isola e como é a correção para cada causa encontrada.

## Short answer

Compare a mesma entidade e instante entre três pares. A leitura do store online contra o join de treino testa o sistema inteiro e deve mostrar zero skew quando ambos leem uma única definição. Um cálculo fresco contra o join de treino isola defasagem, e o caminho de código do segundo time contra um cálculo fresco isola diferenças de código, como fronteiras de janela e padrões. Cada par gera uma taxa de divergência e uma diferença absoluta média por feature, e a correção para toda causa tem o mesmo formato: uma definição no registro que ambos os caminhos chamam, com features servidas registradas em log verificadas contra ela.

## Full answer

### As quatro causas

| Causa | O que acontece | Exemplo da lição |
|---|---|---|
| Dois caminhos de código | Treino e serving calculam a feature de forma diferente | A janela de serving inclui um dia extra |
| Features defasadas | O valor servido tem idade diferente da vista no treino | Treino leu snapshots semanais, serving calcula na hora |
| Padrões diferentes | Os dois caminhos preenchem valor ausente de modo diferente | Treino usou 365 para nenhuma compra ainda, serving usou -1 |
| Viagem no tempo | Treino leu um valor posterior ao instante do rótulo | Um join ingênuo pegou o snapshot mais novo |

### As três comparações

1. Leitura do store online contra o join de treino. Ambos leem as mesmas linhas materializadas de uma definição, então toda feature deve mostrar divergência zero. Resultado diferente de zero aqui significa que o próprio store ou o join está errado.
2. Cálculo fresco contra o join de treino. Isso isola defasagem. Na demo da lição o valor fresco diverge na maioria das requisições: 83.0% de divergência para dias desde a última compra, 30.5% para contagem de compras, 37.1% para gasto. Mais fresco não é melhor aqui, porque o modelo aprendeu com valores de até seis dias de idade.
3. Segundo caminho de código contra cálculo fresco. Isso isola código. A demo mostra 12.5% de divergência em ambas as contagens de janela, porque a janela do outro time inclui um dia extra, e 5.5% de divergência em dias desde a última compra com diferença média de 20.07, que vem apenas de novos usuários onde os padrões discordam, -1 contra 365.

A verificação precisa das mesmas chaves de requisição nos dois lados, e falha alto quando as chaves diferem ou quando não há requisições, porque uma requisição ausente esconde skew e uma verificação vazia não prova nada.

### As correções

- Dois caminhos de código: apague a cópia privada; ambos os serviços chamam a definição do registro, e uma mudança cria uma nova versão que modelos antigos não pegam.
- Features defasadas: alinhe a idade de serving à idade de treino, ou retreine nos snapshots mais frescos; a atualidade de uma feature faz parte de sua definição.
- Padrões diferentes: um único padrão no registro, aplicado por uma função nos dois caminhos.
- Viagem no tempo: o join point-in-time com o TTL, que na demo move a acurácia offline de um inflado 0.948 para um honesto 0.893 e a acurácia em produção de 0.763 para 0.876.

### Por que o modelo mais simples venceu em produção

O modelo antigo usava features que ambos os caminhos calculavam do mesmo jeito. O modelo novo confiou em uma feature cujos valores em produção vinham de outra janela e outro padrão, então ele viu entradas nas quais nunca treinou.

## Follow-ups

- **Level 3:** Qual comparação você rodaria primeiro tendo uma hora disponível? Expected: a primeira; se a leitura do store bater com o join de treino, o sistema está consistente e o problema está em outro lugar, e se não bater, toda verificação posterior perde sentido.
- **Level 3:** Os padrões diferem apenas para novos usuários. Por que a taxa de divergência subestima o estrago? Expected: a taxa é baixa porque novos usuários são poucos, mas a diferença por divergência é enorme, então a saída do modelo para todo novo usuário está errada.
- **Level 4:** O outro time não consegue mudar o serviço neste trimestre. O que você faz? Expected: registre em log as features servidas por eles, treine o próximo modelo nesses valores registrados para que o treino bata com o serving e mantenha a verificação de skew rodando para que a lacuna fique visível.
- **Level 4:** Como o timestamp de criação entra na triagem? Expected: um backfill gravado hoje pode ler dados que chegaram tarde, então um join rigoroso também descarta linhas criadas após o instante do rótulo; caso contrário, o próprio caminho de treino fica enviesado.

## Wrong answers

- "Features frescas de serving são sempre melhores que snapshots de treino." O modelo aprendeu a atualidade de treino; uma idade diferente é skew em qualquer direção.
- "Uma taxa de divergência abaixo de alguns por cento é aceitável." Uma taxa pequena com diferença média grande, como nos padrões, ainda quebra toda predição afetada.
- "Compare acurácia offline com acurácia em produção e chame de drift." Drift é mudança ao longo do tempo; skew é diferença entre dois leitores da mesma feature no mesmo instante, e as três comparações distinguem os dois.

## Taught in

A [lição de feature store](../../../phases/02-ml-fundamentals/21-feature-stores-and-training-serving-skew/) nomeia as quatro causas de skew e executa as três comparações em requisições registradas em log.
