---
id: rate-sweep-never-reached-steady-state
title: Uma varredura de taxa que nunca atingiu estado estacionário
card: scenarios
kind: incident
level: 4
roles: [inference-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [system-design, debugging, ml-depth]
tags: [capacity, request-rate, open-loop, queue, goodput, ttft]
minutes: 30
lessons: [phases/17-infrastructure-and-production/08-inference-metrics-goodput, phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [vllm-101#s-ref-lab-notes, vllm-101#s-benchmark-your-server-in-15-minutes, sglang-101#s-reading-other-peoples-benchmarks, sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: [inference-load-testing]
related: [scenarios/load-knee-and-admission-cap, inference-serving/goodput-sets-the-cap]
updated: 2026-11-03
system:
  version: vLLM 0.31.0 and SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória
source:
  - manuals/vllm-101/sections/r-7-lab-notes.md
  - manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md
  - manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md
  - manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md
  - manuals/sglang-101/capture/gpu/out-l4/server-h2h-rate-sglang.log
  - manuals/sglang-101/capture/gpu/out-l4/server-h2h-rate-vllm.log
---

## Situation

Um time de plataforma precisa dimensionar uma frota de placas L4 para uma nova API de chat. Eles executam uma varredura de taxa contra uma placa com `Qwen/Qwen3-8B`: requisições chegam a uma taxa fixa de 0.5 a 16 por segundo, cada uma com um prompt de 512 tokens e uma resposta de 128 tokens. Todas as execuções terminam e nenhuma requisição falha. A saída sobe para 286.6 tokens por segundo em 4 por segundo e ainda é 205.8 em 16. O relatório de capacidade conclui que uma placa suporta 16 requisições por segundo, então o plano de frota divide o pico esperado por 16.

Você recebe o relatório na véspera do pedido de compra. Ele mostra throughput por taxa e a espera mediana pelo primeiro token em cada taxa, rotulando essa coluna como "latência sob carga, esperada". Nada no relatório diz quanto tempo cada execução durou ou o que o clock da GPU fez.

## Evidence

- [a varredura de taxa na L4 de 0.5 a 16 requisições por segundo](evidence/rate-sweep-table.txt)
- [o que uma taxa fixa de requisições faz que um loop fechado não consegue](evidence/closed-loop-against-fixed-rate.txt)
- [a duração das execuções da varredura de taxa](evidence/how-long-each-run-lasted.txt)
- [o pool do SGLang e uma linha de decode com requisições aguardando](evidence/sglang-under-the-rate.txt)
- [o pool do vLLM e uma linha de estatísticas com requisições aguardando](evidence/vllm-under-the-rate.txt)
- [quais taxas acompanharam o ritmo, quais atingiram a meta e qual linha o manual se recusa a comparar](evidence/goodput-by-rate.txt)
- [requisições concluídas por segundo conforme a taxa oferecida passou do pico](evidence/overload-cost-throughput.txt)

## Questions

1. Qual coluna do relatório prova que a placa acompanhou as chegadas, e em qual taxa essa prova termina?
2. Um loop fechado com 64 usuários e um loop aberto a 16 por segundo ambos terminam. O que é diferente na fila nos dois casos?
3. O primeiro token mediano em 16 por segundo foi 94,322 ms. Qual seria esse número se a execução tivesse durado o dobro, e por quê?
4. Leia as duas linhas de log. Quantas requisições rodaram e quantas esperaram em cada engine, e o que definiu esse limite?
5. Defina a capacidade desta placa para uma meta de um segundo e 100 ms, a partir da evidência.
6. Escreva o teste de taxa que você rodaria no lugar, e a regra de parada que indica que um ponto está acima da capacidade.

## Walkthrough

1. **Leia a tabela como uma série temporal, não como uma lista de pontos.** Até 2 por segundo a saída cresce com a taxa: 70.6 em 0.5, 123.6 em 1 e 227.8 em 2 para o vLLM, e a mediana de TTFT fica entre 180 e 317 ms. O servidor termina o trabalho tão rápido quanto ele chega. Em 4 por segundo a saída é 286.6 e a mediana de TTFT é 8,304 ms. Em 8 o par é 261.8 e 27,510 ms, e em 16 é 205.8 e 94,322 ms. A saída atingiu o pico em 4 e depois caiu, enquanto cada duplicação da taxa multiplicou o primeiro token por mais de três. A coluna de clock cai de 1,245 MHz em 4 para 450 MHz em 16.
2. **Nomeie o loop.** A segunda listagem separa os dois tipos de teste de carga. Um loop fechado com número fixo de usuários nunca fica para trás, porque um usuário só envia a próxima requisição após a resposta. Uma taxa fixa continua enviando quer o servidor acompanhe ou não. Passada a taxa que o servidor consegue atender, a fila cresce, e o primeiro token demora mais a cada requisição. A partir de 4 por segundo, a coluna de primeiro token do relatório mede tempo de fila.
3. **Pergunte quanto tempo durou a execução.** A terceira listagem dá a duração: pelo menos 32 prompts, ou 30 segundos de chegadas. Uma mediana de TTFT de 94,322 ms em uma execução com 30 segundos de chegadas significa que a requisição típica esperou mais que toda a janela de chegada. A fila ainda crescia quando a última requisição chegou. Rode a mesma taxa pelo dobro do tempo e a mediana cresce, porque cada segundo extra de chegadas adiciona trabalho que o servidor não consegue drenar. O número é propriedade da duração do teste, não da placa. É assim que um ponto acima da capacidade se parece: a latência nunca estabiliza.
4. **Conte quem rodou e quem esperou.** O SGLang rodou 37 requisições com 71 na fila e o pool 93 por cento cheio. O vLLM rodou 43 requisições com 30 aguardando e 99.7 por cento do pool em uso. Os pools comportam 24,094 e 24,096 tokens, então cerca de quarenta requisições de 512 mais 128 tokens cabem de uma vez. Tudo o que chega mais rápido do que esses slots liberam espera. As engines diferem apenas em quantas admitem antes de enfileirar.
5. **Defina a capacidade pelo goodput.** O manual definiu dois limites, 1 s para o primeiro token e 100 ms por token. Em 2 por segundo, o vLLM atendeu mediana de 1.36 requisições por segundo dentro desses limites e o SGLang 0.88, com faixas de seed sobrepostas. A partir de 4 por segundo, nenhuma requisição os atingiu em nenhuma engine. Portanto, a placa sustenta essa meta em algum ponto entre 2 e 4 por segundo, e o número para planejar é 2. A linha em 16 nem é comparável: todas as execuções de ambas as engines ficaram abaixo de 1,000 MHz após três tentativas, então o manual não a compara.
6. **Conte o custo da sobrecarga.** A última listagem é a mesma placa no loop aberto do manual do SGLang. Passado o pico, o servidor BF16 concluiu menos requisições conforme mais eram oferecidas: 2.02 por segundo com 4 oferecidas, 1.94 com 8 e 1.68 com 16. O clock SM mediano caiu de 1,320 MHz em 4 oferecidas para 465 MHz em 16, e 70 por cento das amostras mostraram desaceleração térmica. Nessa placa com resfriamento passivo, sobrecarga não sai de graça. Ela aquece a GPU, o clock cai e o servidor conclui menos do que em uma taxa menor.

## Resolution

O relatório confundiu conclusão com capacidade. Uma execução de taxa fixa sempre termina, porque o cliente para de enviar ao fim da janela de chegada e o servidor drena a fila depois. A coluna de primeiro token a partir de 4 por segundo é o tamanho dessa fila, e em 16 por segundo atingiu 94,322 ms após 30 segundos de chegadas. A placa nunca sustentou essa taxa de 16 por segundo dentro de nenhuma meta de latência. Ela atendeu cerca de 2 por segundo dentro da meta de 1 s e 100 ms, com o vLLM em 1.36 e o SGLang em 0.88 requisições por segundo de goodput com 2 oferecidas.

O pico é dividido por 2, não por 16, antes de qualquer margem de segurança. O teste muda de quatro formas. Execute cada taxa por tempo suficiente para ver se o primeiro token estabiliza; se a mediana de TTFT subir quando você estender a execução, essa taxa ultrapassou o limite sustentável e o número não tem significado. Reporte goodput por taxa oferecida contra sua própria meta, ao lado do throughput. Registre o clock SM e a temperatura, e repita ou descarte qualquer ponto que caia abaixo do piso de clock, como o manual fez para a linha em 16. Execute o loop fechado também, porque o loop fechado encontra o joelho por contagem de usuários e o loop aberto encontra a taxa que a placa sustenta, e um plano precisa dos dois.

## Wrong turns

- "Todas as execuções terminaram, então a placa aguenta 16 por segundo." Um cliente de taxa fixa para de enviar ao fim da janela e o servidor drena a fila depois. A conclusão é garantida. A mediana de 94,322 ms no primeiro token é a fila, não o serviço.
- "A saída ainda era 205.8 tokens por segundo em 16, então o throughput se manteve." A saída caiu de 286.6 em 4 por segundo para 205.8 em 16 enquanto o clock caiu de 1,245 para 450 MHz. O servidor fez menos trabalho na taxa maior, e o loop aberto do manual do SGLang mostra a mesma queda em requisições concluídas por segundo.
- "Pegue o TTFT em 16 como o pior caso que os usuários verão." Esse valor depende de quanto tempo o teste rodou. Estenda a execução e ele cresce. Um número que cresce com a duração do teste descreve o teste, não o servidor.
- "Troque para a engine com menor TTFT em 8 por segundo." Em 8 por segundo ambas as engines estavam muito além da capacidade, 27,510 contra 37,211 ms. Escolher entre dois servidores sobrecarregados pelo tamanho da fila não é decisão de capacidade.

## Generalize

Um sistema acima da sua taxa de serviço não tem estado estacionário, então toda latência medida ali é função de por quanto tempo você mediu. Capacidade é a maior taxa oferecida na qual a latência estabiliza e o goodput se mantém, encontrada com um loop aberto longo o suficiente para provar a estabilização, e confirmada com um loop fechado para a contagem de usuários. Conclusão, throughput e uma mediana tirada de uma fila crescente não são capacidade.

## Taught in

O manual do vLLM traz a varredura nas [notas de laboratório](../../../manuals/vllm-101/sections/r-7-lab-notes.md) e os dois loops na [página de benchmark](../../../manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md#choose-a-closed-loop-or-a-fixed-rate), o manual do SGLang lê o mesmo par em [uma taxa de chegada fixa](../../../manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md#the-same-pair-at-a-fixed-arrival-rate) e executa seu próprio loop aberto na [página de benchmark serving](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md), e a [lição de métricas de inferência](../../../phases/17-infrastructure-and-production/08-inference-metrics-goodput/docs/en.md) define goodput enquanto a [lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/docs/en.md) nomeia os quatro padrões de carga.
