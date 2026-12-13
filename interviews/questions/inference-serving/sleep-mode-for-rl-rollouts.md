---
id: sleep-mode-for-rl-rollouts
title: Sleep, wake e troca de pesos para um loop de RL
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer]
rounds: [ml-depth, system-design]
tags: [sleep-mode, rl-rollout, weight-update, logprobs, dev-mode]
minutes: 8
lessons: []
manuals: [vllm-101#s-use-vllm-as-an-rl-rollout-engine]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Seu treinador de RL compartilha suas GPUs com o servidor vLLM que gera os rollouts. Entre passos de rollout o treinador precisa da memória da GPU de volta, e após cada passo o servidor precisa dos novos pesos. O que o vLLM oferece para esse ciclo e quais falhas ocorrem na versão fixada?

## Short answer

O vLLM tem rotas de modo de desenvolvimento para o loop: o modo sleep libera memória da GPU em `/sleep` e a retoma em `/wake_up`, `/pause` e `/resume` param e reiniciam a geração, e uma transferência de pesos roda por `/init_weight_transfer_engine`, `/start_weight_update` e `/finish_weight_update`, sobre NCCL entre GPUs ou por handles de memória CUDA em uma máquina. No nível 1 o sleep mantém os pesos, e no nível 2 ele os descarta também, o que combina com um passo em que o treinador envia novos pesos de qualquer jeito. Três problemas são conhecidos na 0.31.0: um wake nível 2 não recarrega um rascunho especulativo, um sleep nível 2 limpa escalas de KV calibradas e uma atualização de pesos durante o sleep para o motor, então acorde primeiro, recarregue, zere o prefix cache e leia os contadores de aceitação.

## Full answer

### O loop

Um passo de RL tem duas metades. A metade de rollout gera respostas com os pesos atuais. A metade de treinamento calcula uma loss e atualiza os pesos, e o gerador precisa dos novos pesos antes do próximo rollout. Em um mesmo conjunto de GPUs as duas metades se revezam na mesma memória, então o gerador precisa devolver sua memória durante o treinamento e retomá-la depois.

### As peças

Todas essas rotas existem apenas quando o servidor inicia com `VLLM_SERVER_DEV_MODE=1`. Elas liberam memória, substituem pesos e executam métodos em cada worker, então nunca exponha um servidor nesse modo fora da rede do treinador; vincule-o ao localhost quando testar manualmente.

- **Modo sleep.** Inicie com `--enable-sleep-mode`. `/sleep?level=1` libera o KV cache e outra memória e mantém os pesos; o nível 2 descarta os pesos também. `--sleep-preserve-parameter-names` mantém pesos congelados na GPU para que não se movam a cada passo. `/is_sleeping` informa o estado.
- **Pause e resume.** `/pause` para nova geração e pode abortar as requisições em execução, esperar por elas ou mantê-las; `/resume` recomeça.
- **Atualizações de pesos.** O treinador inicia uma transferência, chama start, envia os pesos, chama finish e registra a versão com `/update_weight_version` para que os próximos rollouts sejam rotulados.
- **Chamadas coletivas.** `/collective_rpc` executa um método em cada worker, para configurações que o vLLM não cobre.
- **Inicialização externa.** Com o backend de external launcher, um lançador como `torchrun` inicia os workers do vLLM dentro dos processos do treinador.

### O que o manual observou

Um sleep nível 1 com Qwen3-0.6B em uma L4: cada POST retornou 200 com corpo vazio, o sleep levou 1.9 s, a memória da GPU caiu de 14,861 para 4,245 MiB e voltou após o wake, e a linha de log dizia `Sleep mode freed 10.37 GiB memory`. Essa é a única medição de tempo que o manual tem; um sleep nível 2 e uma atualização de pesos não foram cronometrados.

### O que pode dar errado na 0.31.0

- Um wake nível 2 não recarrega um rascunho especulativo. O recarregamento cobre apenas o modelo alvo, então o alvo rejeita todo token de rascunho e o decode cai para cerca da velocidade sem especulação. A saída continua correta e nenhum erro aparece. A issue está aberta.
- Um sleep nível 2 limpa escalas de KV calibradas em alguns checkpoints com cache FP8. A primeira requisição após um recarregamento retornou logprobs NaN e um primeiro token errado. A próxima versão corrige isso.
- Uma atualização de pesos durante o sleep dá segfault no motor. O servidor de API continua de pé e toda requisição posterior falha. A issue está aberta.

Portanto após cada wake nível 2, recarregue os pesos, zere o prefix cache e leia os contadores de aceitação especulativa. Um recarregamento não traz de volta escalas de KV limpas na 0.31.0; a versão 0.32.0 corrige esse caso. Sempre acorde o servidor antes de o treinador enviar pesos.

### A diferença de logprob

O treinador compara os logprobs que o servidor retornou com os que ele próprio calcula. Eles nunca batem exatamente, porque os kernels diferem; uma pequena diferença constante é normal, e uma diferença crescente significa que os pesos não chegaram ao gerador. Verifique qual valor o servidor retorna primeiro. `--logprobs-mode raw_logprobs`, o padrão, dá o logprob sobre o vocabulário completo; `processed_logprobs` dá após as configurações de amostragem alterarem a distribuição. Com top-p 0.9 o modo raw bateu com uma referência de vocabulário completo com diferença absoluta mediana de 0.005, e o modo processed ficou maior por menos o log da massa mantida, um deslocamento mediano de cerca de 0.053. Combine o modo com a forma como o treinador pontua tokens.

## Follow-ups

- **Level 2:** Qual é a diferença entre os dois níveis de sleep? Expected: o nível 1 libera o KV cache e outra memória e mantém os pesos; o nível 2 descarta os pesos também, o que combina com um passo onde novos pesos chegam de qualquer forma e custa um recarregamento.
- **Level 3:** Após um wake nível 2 a saída está correta mas o decode roda tão devagar quanto sem especulação. Por quê? Expected: o recarregamento de pesos cobre apenas o modelo alvo, então o rascunho não é recarregado e o alvo rejeita todo token de rascunho; nenhum erro aparece, e os contadores de aceitação mostram isso.
- **Level 3:** Os logprobs do treinador diferem dos do servidor em cada token. Bug ou não? Expected: uma pequena diferença constante é normal porque os kernels diferem, 0.005 absoluta mediana com raw logprobs; uma diferença crescente significa que os pesos não chegaram, e um deslocamento constante perto do log da massa mantida significa que o servidor retornou processed logprobs sob top-p enquanto o treinador pontuou o vocabulário completo.
- **Level 4:** Ordene os passos de uma iteração de RL em torno dessas rotas. Expected: pause ou drene a geração, sleep, treine, wake, depois start e finish da atualização de pesos e registre a versão, zere o prefix cache, recarregue o rascunho se especulação estiver ligada, leia os contadores de aceitação, resume; nunca envie pesos enquanto o servidor dorme, porque isso para o motor.

## Wrong answers

- "Exponha as rotas de sleep e pesos na porta pública." Elas existem apenas em modo de desenvolvimento, e liberam memória, substituem pesos e executam métodos em cada worker; mantenha-as na rede do treinador, vinculadas ao localhost quando testar manualmente.
- "Envie os novos pesos enquanto o servidor dorme para ganhar tempo." Na 0.31.0 isso dá segfault no motor; o servidor de API continua de pé e toda requisição posterior falha, então sempre acorde antes de o treinador enviar pesos.
- "Logprobs do servidor e do treinador devem bater exatamente." Os kernels diferem, então uma pequena diferença constante é normal; acompanhe a cada passo e trate uma diferença crescente como sinal de que os pesos não chegaram ao gerador.
- "Um wake nível 2 restaura o servidor ao estado anterior ao sleep." Ele recarrega apenas os pesos do alvo; o rascunho especulativo não é recarregado e escalas de KV calibradas foram limpas em alguns checkpoints, então recarregue, zere o cache e leia a aceitação após cada wake nível 2, e na 0.31.0 um recarregamento não traz as escalas de volta.

## Taught in

[Use o vLLM como motor de rollout de RL](../../../manuals/vllm-101/sections/3-9-use-vllm-as-an-rl-rollout-engine.md) lista as rotas, a checagem de sleep e os problemas conhecidos.
