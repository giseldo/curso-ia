---
id: two-clients-two-numbers
title: Dois clientes, dois números, um servidor
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [benchmark, client, temperature, methodology, ttft, throughput]
minutes: 25
lessons: [phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [vllm-101#s-benchmark-your-server-in-15-minutes, sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: [inference-load-testing]
related: [scenarios/prefix-cache-inflated-benchmark, scenarios/thermal-throttle-voided-ab-test]
updated: 2026-11-03
system:
  version: vLLM 0.31.0, measured by the SGLang 0.5.22 client and by vllm bench serve
  model: Qwen/Qwen3-0.6B
  hardware: a segunda L4 compartilhada de um nó com duas GPUs, com throttling mas estável em 420 a 495 MHz
source:
  - manuals/vllm-101/capture/gpu/out-l4/bench-client-bias.txt
  - manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md
  - manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md
---

## Situation

Dois engenheiros avaliam um servidor vLLM que serve `Qwen/Qwen3-0.6B` em uma L4 compartilhada, para um relatório que decide se o time mantém a engine. O primeiro usa o cliente de benchmark do SGLang na temperatura 0.7, a temperatura do produto, e registra uma espera mediana de 1,212 ms para o primeiro token em 16 usuários e 331 tokens de saída por segundo em 64 usuários. O segundo usa `vllm bench serve` na temperatura 0 e registra 1,027 ms e 379 tokens de saída por segundo nesse servidor.

O primeiro engenheiro conclui que o servidor regrediu entre as duas sessões e pede rollback da última imagem. O segundo diz que o primeiro cliente está quebrado. Um terceiro colega executou todos os três clientes, o cliente SGLang e as duas versões do cliente vLLM, contra um servidor em rodadas intercaladas, e entrega a saída para você.

## Evidence

- [um servidor, três clientes e as regras da execução](evidence/one-server-three-clients.txt)
- [mediana de TTFT em ms de três clientes em duas temperaturas](evidence/first-token-by-client.txt)
- [tokens de saída por segundo de três clientes](evidence/throughput-by-client.txt)
- [os quatro achados escritos abaixo das tabelas](evidence/what-the-run-showed.txt)
- [como o manual do SGLang lê a mesma tabela](evidence/report-the-client.txt)
- [os quatro erros que fazem duas execuções discordarem](evidence/the-four-mistakes.txt)

## Questions

1. Antes de ler qualquer tabela, liste o que diferiu entre os dois registros além do servidor.
2. Quais células da tabela de TTFT isolam o cliente, e qual é o tamanho do efeito do cliente?
3. Quais células isolam a temperatura, e qual métrica a temperatura move mais?
4. Por que uma rodada em um usuário não conta contra o achado de throughput?
5. Os dois clientes enviam prompts diferentes. Por que isso é um fator de confusão aqui e não uma causa?
6. Escreva a regra de benchmark que teria evitado essa disputa, em quatro linhas.

## Walkthrough

1. **Liste as variáveis primeiro.** Os dois registros diferem no cliente, no dataset de onde o cliente extrai, na temperatura e na sessão, e portanto no clock e no estado do cache. O servidor é a única coisa que eles compartilham. Uma discordância desse tamanho tem quatro causas candidatas antes de o servidor ser uma delas.
2. **Leia a configuração.** A execução do terceiro colega mantém quatro dessas variáveis fixas. Um servidor. O clock ficou entre 420 e 495 MHz em toda execução, sob throttling constante, então o clock não consegue separar os clientes. O prefix cache recebeu flush antes de cada execução. Duas rodadas, intercaladas por cliente, para que qualquer deriva ao longo da sessão atinja todo cliente igualmente. Toda execução enviou 512 tokens de entrada e 128 de saída com seed 1 e ignorou o token de fim.
3. **Isole o cliente na tabela de TTFT.** Compare células na mesma temperatura entre as colunas. Em um usuário e temperatura 0, o cliente SGLang leu 154 e 164 ms, `vllm bench` 149 e 150, e sua versão Rust 144 e 144. Em 16 usuários: 1,077 e 1,045 contra 1,033 e 1,027. Em 64 usuários: 1,688 e 1,838 contra 1,624 e 1,667. O cliente SGLang lê um primeiro token maior em toda célula. Os dois clientes vLLM concordam entre si dentro do ruído, o que coloca o piso de ruído em poucos milissegundos em um usuário e dezenas em 64.
4. **Isole a temperatura.** Compare linhas no mesmo cliente. Para o cliente SGLang em 16 usuários, temperatura 0.7 leu 1,212 e 1,089 ms contra 1,077 e 1,045 em 0. As notas abaixo das tabelas dão a métrica que a temperatura move mais: a mediana de TPOT foi cerca de 10 a 13 por cento maior em um usuário, 34 ms contra 30, e 3 a 6 por cento maior em 16 e 64 usuários. O throughput foi de 3 a 10 por cento menor. Amostragem custa ao servidor um kernel por token, e o cliente não paga nada por ela, então o servidor é mais lento em 0.7 nessa proporção nesta placa.
5. **Leia a tabela de throughput com seu outlier.** Em 16 usuários o cliente SGLang leu 218 e 216 tokens por segundo contra 222 e 222. Em 64 usuários, 359 e 348 contra 379 e 377. Em um usuário, uma rodada SGLang leu 39.9 contra cerca de 32 em todas as outras rodadas. Uma rodada em duas não se sustenta como achado, então as notas não dão diferença de throughput em um usuário. A diferença em 16 e 64 usuários é de 2 a 8 por cento, e a diferença de TTFT é de 3 a 10 por cento.
6. **Nomeie o fator de confusão.** O cliente SGLang extraiu seus prompts de `random-ids`, e `vllm bench` de `random`. Os dois clientes portanto enviaram conjuntos de tokens diferentes, e parte de uma diferença de poucos por cento podem ser os prompts, não o código do cliente. A execução não consegue separar esses dois, então reporta o efeito combinado de cliente e nomeia a confusão. Uma causa exigiria os mesmos prompts pelos dois clientes.
7. **Junte os dois registros.** O primeiro registro é o cliente SGLang em 0.7. O segundo é `vllm bench` em 0. A diferença entre eles é o efeito do cliente mais o efeito da temperatura, medidos em dias diferentes sem registro compartilhado de clock. Nada nisso aponta para a imagem.

## Resolution

Nenhuma regressão e nenhum cliente quebrado. Os dois relatórios mediram dois métodos. Nesse servidor, o cliente SGLang lê uma mediana de TTFT de 3 a 10 por cento maior e uma saída de 2 a 8 por cento menor que `vllm bench serve` em 16 e 64 usuários, com uma confusão de prompt dentro dessa diferença, e temperatura 0.7 adiciona de 10 a 13 por cento ao tempo por token em um usuário contra temperatura 0. Os dois clientes vLLM concordaram dentro do ruído, que é o tamanho de uma diferença real nessa placa.

O rollback é cancelado. A regra do time tem quatro linhas: um cliente, um dataset e uma temperatura, escritos ao lado de cada número; rodadas intercaladas, pelo menos duas; um flush de cache antes de cada execução; e o clock SM registrado, porque o único motivo pelo qual essa comparação se manteve é que o clock ficou em 420 a 495 MHz o tempo todo. Um relatório futuro que use um cliente ou temperatura diferente é uma nova linha de base, não uma comparação.

## Wrong turns

- "O servidor regrediu, faça rollback da imagem." Os dois registros mudaram o cliente e a temperatura ao mesmo tempo, em sessões diferentes. A execução controlada mostra que apenas esses dois explicam uma diferença desse tamanho.
- "O cliente SGLang está quebrado, porque lê um servidor mais lento." Ambos os clientes vLLM também leram um servidor mais lento em 0.7 do que em 0, e o deslocamento do cliente SGLang é de 3 a 10 por cento com uma confusão de prompt dentro. Um cliente que lê alguns por cento acima é uma régua diferente, não uma errada.
- "Faça a média dos dois registros." Eles medem coisas diferentes. Uma média de uma execução em 0.7 e uma em 0 é um número para uma temperatura que ninguém serve.
- "Rode em um usuário, onde os números são mais próximos." Em um usuário uma rodada SGLang leu 39.9 tokens por segundo contra cerca de 32 em todas as outras rodadas. Cargas pequenas não são imunes a outliers, e um único outlier vira uma célula de duas rodadas.

## Generalize

Um número de benchmark é propriedade de todo o método, não do servidor. Dois números são comparáveis apenas quando toda parte do método que não é o objeto sob teste permanece fixa: o cliente, o dataset, as configurações de amostragem, o estado do cache, o clock e a ordem das execuções. Quando dois relatórios discordam, liste o que diferiu antes de culpar o sistema, e meça o tamanho de cada diferença com uma execução que muda uma coisa por vez.

## Taught in

O manual do vLLM compara os três clientes na [página de benchmark](../../../manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md#use-the-vllm-client), o manual do SGLang lê a mesma tabela na [sua página de benchmark](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md#compare-two-clients-on-one-server), e a [lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/docs/en.md) explica por que o harness muda o número.
