---
id: eval-at-step-zero-503
title: Uma eval que parou a execução antes do passo 0
card: scenarios
kind: incident
level: 4
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review, system-design]
tags: [rl, evaluation, http-503, router, eval-fleet, miles]
minutes: 30
lessons: []
manuals: [miles-101#s-run-a-separate-eval-fleet, miles-101#s-add-a-watchdog, miles-101#s-survive-failures]
practice: []
cheatsheet: []
related: [scenarios/dead-engine-and-watchdog]
updated: 2026-11-03
system:
  version: Miles main 08752a12 com sua própria build do SGLang 0.5.22
  model: Qwen/Qwen3-0.6B
  hardware: um GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/tracker-eval-checks.txt
  - manuals/miles-101/sections/6-2-run-a-separate-eval-fleet.md
  - manuals/miles-101/sections/1-2-add-a-watchdog.md
---

## Situation

Uma equipe de RL quer uma pontuação de acurácia em um conjunto de matemática reservado durante suas execuções longas de GRPO. Antes de mexer na execução longa, eles fazem o certo e adicionam as flags de eval a um smoke test de 2 passos, com intervalo configurado para todo passo. O job para antes de concluir o passo 0, com um erro de tarefa do Ray vindo da tarefa de eval após milhares de linhas HTTP 503. Eles rodam de novo. Ele para da mesma forma.

Na revisão, um engenheiro diz que o motor de rollout morreu, como no incidente do motor morto, e quer ajustar o watchdog. Outro diz que o conjunto de testes é grande demais para uma GPU. O líder pede um design que coloque uma pontuação de eval ao lado de cada passo da execução longa sem esse risco, e pergunta o que as duas tentativas com falha provam e o que não provam.

## Evidence

- [duas tentativas de eval nos motores de treino, ambas antes do passo 0](evidence/two-eval-tries.txt)
- [duas execuções de 2 passos no mesmo dia sem eval, que chegaram ao passo 0 e ao passo 1](evidence/same-day-runs-without-eval.txt)
- [as flags que rodam eval nos motores de treino](evidence/eval-command.txt)
- [como o eval nos motores de treino funciona e o que aconteceu no GB10](evidence/what-the-manual-saw.txt)
- [os três lugares onde o eval pode rodar e os limites da frota](evidence/three-places.txt)
- [o que é o roteador e o que um 503 vindo dele significa](evidence/router-and-503.txt)

## Questions

1. Compare essa falha com uma execução em que o motor morreu. Qual componente levantou exceção, qual componente tentou de novo e por que este job parou enquanto aquele ficou travado por uma hora?
2. A mesma receita rodou duas vezes naquele dia sem as flags de eval. O que essas duas execuções descartam?
3. Nomeie o que as duas tentativas com falha provam sobre o roteador e o cliente de eval, e nomeie a única coisa que elas não provam.
4. Qual componente nesse layout respondeu 503, e por que a contagem dessas linhas não revela a causa?
5. Apresente os três lugares onde o eval pode rodar, com o custo e o limite de cada um, e escolha um para uma execução longa nessa máquina.
6. Escreva o gate pelo qual toda configuração de eval passa antes de entrar em um treino longo, e qual sinal prova que passou.

## Walkthrough

1. **Leia as duas tentativas.** Ambas rodaram a receita de 2 passos com `--eval-interval 1` e o arquivo de teste GSM8K. Ambas concluíram zero passos. A primeira gravou 5311 linhas de `503 Service Unavailable`, a segunda 4339, e cada uma terminou com `ray.exceptions.RayTaskError` levantado dentro de `RolloutExecutor.eval()`, a partir de um `HTTPStatusError`. O cliente de eval levantou exceção no código de status. Esse job não travou, ele falhou e parou. Na execução cujo motor morreu, o caminho de rollout de treino tentou novamente o mesmo status por 63 minutos e nunca levantou exceção. Dois caminhos, dois comportamentos para o mesmo código de status.
2. **Leia as execuções sem eval.** As checagens do tracker do mesmo dia rodaram a mesma receita de 2 passos, na mesma imagem e máquina, e registraram `step 0` e `step 1`. Elas diferem das execuções abortadas apenas nas flags de eval. Logo a receita, a inicialização do motor e o trainer estavam saudáveis naquele dia. As flags de eval são a mudança que quebrou o job.
3. **Leia o que o eval envia.** O comando documentado define o intervalo em passos e nomeia o split de teste que o launcher baixa. Com o intervalo em 1, o primeiro eval rodou imediatamente, e o registro do manual diz que ele enviou as 1,319 questões de teste e que o roteador respondeu 503 para elas. Essa é a rajada inteira: um eval de 1,319 prompts, muitos deles recusados, contados como 5311 e 4339 linhas de erro.
4. **Separe o que está provado do que não está.** O roteador é o pequeno serviço que encaminha cada requisição de rollout para um motor, e 503 é o que ele retorna quando nenhum motor pode aceitar a requisição. Portanto, a evidência prova que, no momento do eval, o roteador não tinha nenhum motor que aceitasse essas requisições, e que o cliente de eval trata esse status como fatal. Ela não prova por que o motor não estava disponível naquele momento. O manual rodou isso duas vezes e não encontrou a causa. Um design que dependa de a causa ser conhecida não está disponível.
5. **Leia os três lugares.** Nos motores de treino, o padrão, a produção de rollout para enquanto o eval roda, os motores já mantêm os pesos atuais, e nessa máquina o caminho falhou duas vezes. Em uma frota dedicada, `--eval-num-gpus N` toma N GPUs do job para eval e o treino nunca para por causa dele, com `eval/lag_steps` indicando o quão atrasada cada pontuação chega, mas a frota não pode ser combinada com uma função de eval de checkpoint e a tolerância a falhas de rollout não funciona com ela. Pelo seu próprio serviço, `--eval-function-path` executa uma função de eval de checkpoint, e o custo é apenas a exportação do checkpoint.
6. **Posicione as duas propostas.** O watchdog vigia uma execução que nunca para. Este job parou sozinho, então um watchdog não encontra contêiner e sai. O tamanho do conjunto de testes é um palpite sem medição por trás, porque o manual não isolou a causa, e o único jeito de testar o palpite é o mesmo smoke test de 2 passos com um conjunto menor.

## Resolution

As duas tentativas provam que eval nos motores de treino falha nessa máquina no primeiro eval, de forma ruidosa e antes do passo 0, e que a causa está em aberto. A equipe não deve adicionar esse modo a uma execução longa, e o smoke test cumpriu seu papel ao falhar primeiro. Para a execução longa em um GB10, execute eval por meio de uma função de eval de checkpoint com `--eval-function-path`, que custa apenas a exportação do checkpoint e mantém os motores de treino fora do eval. Quando houver uma segunda GPU disponível, use uma frota dedicada com `--eval-num-gpus 1`, dê aos motores dela sua própria fatia de memória com `--eval-sglang-mem-fraction-static 0.9`, leia `eval/lag_steps` e aceite que a tolerância a falhas de rollout fica desligada nesse layout.

O gate permanece: cada nova configuração de eval roda primeiro na receita de 2 passos, com o intervalo em 1, e só passa quando o log mostra `step 0`, `step 1` e uma pontuação de eval, sem `RayTaskError`. Mantenha o watchdog para o caso de morte do motor, que é uma falha diferente com assinatura diferente.

## Wrong turns

- "O motor morreu, ajuste o watchdog." O job levantou exceção e parou ainda no primeiro passo. O watchdog existe para o caso oposto, um job que continua enviando requisições para um motor morto e nunca falha.
- "Corte o conjunto de testes para algumas centenas de questões e inicie a execução longa." A causa não é conhecida, então um conjunto menor é um palpite. Teste na receita de 2 passos, e apenas uma aprovação ganha lugar na execução longa.
- "Defina o intervalo como 10 para o eval rodar menos vezes." A falha aconteceu no primeiro eval. Um intervalo maior apenas move o primeiro eval para mais tarde na execução longa, onde a mesma parada custa o trabalho de todos os passos anteriores.
- "Use a frota junto com tolerância a falhas de rollout." A tolerância a falhas de rollout não funciona com uma frota dedicada nessa versão. Escolha um dos dois.
- "Eval nos motores de treino é de graça, porque eles já mantêm os pesos." Ele para a produção de rollout durante todo o eval, e nessa máquina parou o job.

## Generalize

Um smoke test que falha é um resultado, não um atraso. Registre o que a falha prova e o que ela deixa em aberto, e projete em torno da parte aberta em vez de chutar sobre ela. Quando uma dependência responde o mesmo erro para dois clientes, saiba como cada cliente o trata, porque uma nova tentativa transforma uma indisponibilidade em travamento e uma exceção a transforma em parada rápida. Mantenha o trabalho que não pode parar, aqui o treino, em motores diferentes do trabalho que pode falhar, aqui o eval, e faça cada nova configuração conquistar seu lugar pelo mesmo teste curto.

## Taught in

O manual do Miles apresenta os três lugares para eval e registra as duas tentativas que falharam na [página da frota de eval](../../../manuals/miles-101/sections/6-2-run-a-separate-eval-fleet.md), define o roteador e o 503 na [página do watchdog](../../../manuals/miles-101/sections/1-2-add-a-watchdog.md), e traz os limites da tolerância a falhas na [página de falhas](../../../manuals/miles-101/sections/6-3-survive-failures.md).
