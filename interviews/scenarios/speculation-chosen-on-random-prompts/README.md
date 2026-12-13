---
id: speculation-chosen-on-random-prompts
title: Especulação escolhida em prompts aleatórios
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth, design-review]
tags: [speculative-decoding, eagle3, ngram, acceptance-length, dataset, ttft]
minutes: 25
lessons: []
manuals: [sglang-101#s-speculative-decoding, vllm-101#s-speed-up-decode-with-eagle3, vllm-101#s-use-n-gram-speculation-for-copy-heavy-work]
practice: []
cheatsheet: [speculative-decoding]
related: [scenarios/speculation-depth-vs-batch]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-8B with an EAGLE3 draft of 3 tokens, and NGRAM with its defaults
  hardware: uma L4 com 24 GB de memória, clock SM travado em 900 MHz
source:
  - manuals/sglang-101/capture/gpu/out-l4/spec-real-prompts.txt
  - manuals/sglang-101/sections/4-4-speculative-decoding.md
  - manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md
  - manuals/vllm-101/sections/4-2-use-n-gram-speculation-for-copy-heavy-work.md
---

## Situation

Um time de inferência serve `Qwen/Qwen3-8B` em placas L4 para três produtos internos: um chat de suporte, um tutor de matemática e um assistente de código. Para escolher uma única configuração de decode para os três, eles fazem benchmark da engine no dataset aleatório do cliente de benchmark com 8 usuários. O EAGLE3 reduz quase à metade o tempo entre tokens, e o método n-gram não muda nada. Eles ligam o EAGLE3 para todos os produtos e fecham o chamado do n-gram como "sem ganho".

Duas semanas depois, o chat de suporte reporta que nos horários de pico o primeiro token chega segundos depois do que antes da mudança, sem mais respostas por minuto. O tutor de matemática reporta o oposto: o serviço ficou muito mais rápido sob carga. O time do assistente de código, que nunca recebeu n-gram, lê um artigo dizendo que n-gram compensa em código e pergunta por que foi rejeitado. Você é chamado para dizer se uma única configuração consegue atender aos três.

## Evidence

- [a máquina, o modelo, os dois drafts e os quatro datasets](evidence/the-test.txt)
- [tempo mediano por token de saída em 8 usuários, por dataset e método](evidence/time-per-token-at-8-users.txt)
- [comprimento médio de aceitação em 8 usuários, por dataset](evidence/acceptance-by-dataset.txt)
- [tokens de saída por segundo em 32 usuários, por dataset e método](evidence/output-at-32-users.txt)
- [o primeiro token com EAGLE3 e a pior lacuna com NGRAM em 32 usuários](evidence/first-token-and-tail-at-32.txt)
- [o que é o dataset aleatório e o que outros estudos encontraram em prompts reais](evidence/what-random-means.txt)
- [os quatro números para comparar no seu próprio tráfego](evidence/the-check-on-your-traffic.txt)

## Questions

1. Antes das tabelas, diga por que um único dataset de benchmark não consegue decidir uma configuração de especulação para três produtos diferentes.
2. Pela tabela de aceitação, qual dataset entrega ao draft menos tokens aceitos, e o que nesse tráfego explica isso?
3. Em 32 usuários, onde o EAGLE3 perde saída, e o que ele custa ali além da saída?
4. O método n-gram não teve ganho no conjunto aleatório. Em qual tráfego ele compensou, e o que fez com a cauda?
5. Do que é feito o dataset aleatório, e por que ele escondeu tanto a perda quanto o ganho?
6. Dê uma configuração por produto, e a medição no tráfego de produção que confirma cada uma.

## Walkthrough

1. **Verifique o método antes do resultado.** O teste rodou em uma L4 com clock travado em 900 MHz, cache limpo antes de cada execução, duas seeds e 128 tokens de saída com ignore-eos. Apenas execuções com clock mediano de 900 MHz contam. Quatro datasets: conjunto aleatório, ShareGPT, GSM8K e código. Assim, qualquer diferença entre linhas vem do dataset e de nada mais.
2. **Leia o tempo por token em 8 usuários.** O EAGLE3 cortou a mediana de TPOT em todo dataset: 67.6 a 68.2 ms caiu para 33.8 a 39.4 no aleatório, 66.4 a 68.6 caiu para 39.5 a 43.1 no ShareGPT, 65.5 caiu para 33.3 a 34.3 no GSM8K e 65.9 a 66.4 caiu para 36.8 em código. Nessa carga o ganho se mantém para todos. N-gram é outra história. No aleatório e no ShareGPT foi um pouco mais lento que o padrão, 68.2 a 71.4 e 69.5 a 72.4 ms. No GSM8K deu 54.6 a 55.0 e em código 58.2 a 58.8. O resultado do conjunto aleatório para n-gram foi o único que não se transferiu.
3. **Leia a aceitação.** O EAGLE3 confirmou 2.69 a 2.78 tokens por passo no GSM8K e 2.35 a 2.43 no ShareGPT. N-gram confirmou 1.44 a 1.46 no GSM8K e apenas 1.22 a 1.25 no ShareGPT. Respostas de chat repetem pouco do prompt, então um método que copia do prompt quase não encontra nada ali, e um draft treinado também erra mais. Matemática e código repetem estrutura, então ambos os métodos acertam mais. A coluna de aceitação prevê todas as colunas seguintes.
4. **Leia a saída em 32 usuários.** No aleatório, EAGLE3 deu 239 a 242 tokens por segundo contra 250 a 254 do padrão. No ShareGPT, 277 a 283 contra 281 a 288. Em ambos os conjuntos estilo chat ele perdeu saída sob carga. No GSM8K deu 648 a 660 contra 397, e em código 566 a 581 contra 365 a 366. O manual chama isso de 1.6 vezes a saída em GSM8K e código, e nenhum ganho nos outros dois. Em um lote cheio, todo token de draft rejeitado é computação tirada de outro usuário, então o ganho só sobrevive onde a aceitação é alta.
5. **Leia o primeiro token e a cauda.** Em 32 usuários o EAGLE3 moveu a mediana de primeiro token no aleatório de 3.2 a 3.5 s para 8.6 a 8.7 s, e no ShareGPT de 2.7 a 3.0 s para 5.7 a 7.0 s. A leitura do manual é que o draft tomou espaço do pool de que a fila precisava, então as requisições esperaram mais por um slot. Essa é a reclamação do chat de suporte. N-gram em 32 usuários elevou o P99 de ITL para 244 a 779 ms contra 83 a 106 ms do padrão: uma mediana mais suave escondeu um stream mais irregular. As execuções padrão de um usuário sofreram throttling abaixo de 300 MHz e ficaram de fora, o que é a decisão correta.
6. **Pergunte o que é random.** Esse dataset pega o primeiro turno de conversas do ShareGPT e o corta ou repete até 512 tokens. É texto real, mas não é o tráfego de nenhum produto, e a repetição dentro de um prompt cortado e repetido não é a repetição de uma resposta de matemática. Os estudos que o manual cita concordam: prompts sintéticos superestimaram o throughput especulativo em 23 por cento na média, o melhor comprimento de draft caiu para 1 conforme o lote cresceu, e em respostas longas a aceitação caiu de cerca de 3.7 para cerca de 1.5.
7. **Use a verificação do manual.** Rode uma amostra do seu próprio tráfego com e sem especulação, com comprimentos reais de saída e `--disable-ignore-eos`. Compare o comprimento de aceitação de `sglang:spec_accept_length`, a saída e a mediana de tempo por token, o P99 de ITL e o P99 de TTFT, e a aceitação apenas das suas respostas mais longas, que cada resposta de `/generate` traz em `meta_info`.

## Resolution

Uma única configuração não serve bem aos três produtos, porque o ganho da especulação é propriedade do tráfego, não da engine. Para o tutor de matemática, EAGLE3 fica ligado: 648 a 660 tokens por segundo contra 397 em 32 usuários, e 33.3 a 34.3 ms por token contra 65.5 em 8 usuários. Para o produto de código, EAGLE3 é a primeira escolha, 566 a 581 contra 365 a 366 em 32 usuários, e n-gram é uma segunda opção mais barata que compensa em código com 8 usuários, 58.2 a 58.8 contra 65.9 a 66.4, se seu P99 de ITL ficar dentro da meta do produto. Para o chat de suporte, EAGLE3 sai nos horários de pico: no ShareGPT em 32 usuários não deu mais saída e moveu a mediana de primeiro token de 2.7 a 3.0 s para 5.7 a 7.0 s. Se o chat quiser o ganho de 8 usuários, precisa de um teto de usuários por réplica baixo o bastante para o pool nunca ser o limite.

Cada produto confirma sua configuração no próprio tráfego: a aceitação pelo contador, a mediana e o P99 de ITL, o P99 de TTFT e a aceitação das respostas mais longas, com o clock registrado. O conjunto aleatório é aposentado como ferramenta de decisão e mantido apenas como smoke test.

## Wrong turns

- "EAGLE3 reduziu o tempo por token pela metade, então ajuda todo mundo." Em 8 usuários ajudou, em todo dataset. Em 32 usuários no ShareGPT deu 277 a 283 tokens por segundo contra 281 a 288 e primeiro token de 5.7 a 7.0 s contra 2.7 a 3.0 s. O ganho é função da carga e da aceitação.
- "N-gram não mostrou ganho, feche o chamado." Não mostrou ganho em um dataset que não copia nada. Em código reduziu o tempo por token de 65.9 a 66.4 ms para 58.2 a 58.8 em 8 usuários, e no GSM8K para 54.6 a 55.0.
- "O conjunto aleatório é texto real, então é representativo." Ele é o primeiro turno de conversas do ShareGPT, cortado ou repetido até 512 tokens. Comportou-se como ShareGPT para o draft e como nada em particular para n-gram.
- "Corrija o primeiro token do chat com um draft mais profundo." O primeiro token cresceu porque o draft tomou espaço do pool de que a fila precisava. Um draft mais profundo toma mais espaço do pool, não menos.
- "Compare medianas, a cauda se resolve sozinha." N-gram elevou o P99 de ITL em 32 usuários para 244 a 779 ms contra 83 a 106 ms enquanto sua mediana parecia boa em dois datasets.

## Generalize

Uma otimização de decode que depende de acertar palpites tem um valor que depende do que ela tenta adivinhar, então seu benchmark precisa usar o tráfego que vai servir, na carga que vai servir, e reportar a cauda e o primeiro token ao lado da mediana. Um dataset sintético dá um ponto nesse espaço, e uma decisão para vários produtos precisa de uma medição por produto.

## Taught in

O manual do SGLang executa os quatro datasets na [página de speculative decoding](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md#real-prompts-on-the-l4), e o manual do vLLM traz os limites de um ganho em prompts aleatórios na [página do EAGLE3](../../../manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md) e o caso intensivo em cópia na [página de n-gram](../../../manuals/vllm-101/sections/4-2-use-n-gram-speculation-for-copy-heavy-work.md).
