---
id: finetune-pipeline-design
title: Um comando dos dados brutos ao modelo ajustado
card: system-design
kind: design
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design]
tags: [fine-tuning, sft, dpo, quantization, speculative-decoding]
minutes: 25
lessons: [phases/19-capstone-projects/07-end-to-end-fine-tuning-pipeline, phases/10-llms-from-scratch/13-building-complete-llm-pipeline]
manuals: []
practice: []
cheatsheet: [lora-fine-tuning, rlhf-dpo, llm-pipeline-capstone]
related: [system-design/eval-platform-ship-gate, system-design/pipeline-rollback-plan, system-design/classifier-head-swap-choice]
updated: 2026-11-03
---

Um time quer adaptar um modelo aberto na classe de 8B para seu próprio domínio e servi-lo a um custo mensurável por milhão de tokens. Projete o pipeline para que um único comando o execute ponta a ponta: os estágios, o hardware por estágio, a higiene de dados, as ablações exigidas, as medições de serving e o que o lançamento precisa incluir.

## Short answer

Cinco estágios, cada um com arquivo de configuração em controle de versão: preparação de dados com deduplicação, filtro de qualidade, remoção de dados pessoais e verificação de contaminação contra os conjuntos de avaliação; fine-tuning supervisionado por 2-3 épocas em 8xH100 com schedule cosseno e sequências empacotadas; uma época de ajuste por preferência em 4xH100 com varredura de beta; quantização em três formatos; e serving com draft heads especulativas e autoscaling por espera em fila. O entregável é uma tabela de ablação do modelo base, apenas SFT, SFT mais DPO e SFT mais GRPO nos benchmarks da tarefa, números de serving em batch 1, 8 e 32 com taxa de aceitação do draft e custo por milhão de tokens, taxa de aprovação em segurança e um model card com seeds, configs e hashes de commit.

## Full answer

### Estágios e hardware

| Estágio | O quê | Hardware no capstone |
|---|---|---|
| Dados | Deduplicar, filtrar qualidade, remover dados pessoais, dividir com seed | CPU |
| Verificação de contaminação | Hashing de quase-duplicatas de cada split de validação contra testes públicos; rejeitar sobreposição | CPU |
| SFT | Otimizador particionado, kernels rápidos de atenção, sequências empacotadas, 2-3 épocas | 8xH100 |
| Ajuste por preferência | Uma época de DPO em pares, ou GRPO com recompensa verificável; varrer beta | 4xH100 |
| Quantização | Três formatos para flexibilidade de deploy; registrar tamanho e throughput | Uma GPU |
| Serving | Draft heads para especulação, autoscaling por espera em fila | GPUs de serving |
| Avaliação e card | Matriz de benchmarks, avaliação de segurança, model card | CPU mais GPU de avaliação |

Na execução de exemplo do capstone o estágio de dados mantém 280k de 300k exemplos, SFT leva 6h12m e move a perda de validação de 1.42 para 1.03, DPO roda por 1h40m a um beta de 0.08, os pesos quantizados têm 4.6 GB, e o serving mostra taxa de aceitação de draft de 0.74 com p99 de 126ms em batch de 8.

### Higiene é um gate, não um passo

A verificação de contaminação roda antes do treino e reprova o pipeline em caso de sobreposição. O exercício do capstone vaza uma pequena parcela de respostas de teste no treino e observa um benchmark saltar de forma irreal; a verificação é o que torna o delta de avaliação confiável. A lição de pipeline adiciona o mecanismo: um manifesto com hash de entrada e saída por estágio, de modo que o estágio de SFT recusa dados que não batem com o hash aprovado pela verificação de contaminação.

### Ablações são o entregável

A pergunta que o pipeline responde não é se o modelo melhorou, mas qual estágio se pagou. Rode a matriz de avaliação na base, em SFT apenas, em SFT mais DPO e em SFT mais GRPO. O exemplo reporta ganhos de +3.2 em um benchmark e +0.41 em outro após a execução completa. Sem a ablação, uma regressão do ajuste por preferência se esconde atrás do ganho de SFT.

### Medições de serving

Tokens por segundo nos tamanhos de batch 1, 8 e 32, a taxa de aceitação das draft heads e o custo para cada milhão de tokens contra uma alternativa hospedada com qualidade equivalente. Aceitação medida nos dados do domínio, não em chat genérico, porque as draft heads foram treinadas para o domínio e o orçamento de latência depende disso.

### O lançamento

Um model card com fontes e licenças dos dados, configurações de treino, matriz de avaliação, taxa de aprovação em segurança, seção de reprodutibilidade com seeds e hashes de commit, e os deltas de quantização. Um comando reexecuta o pipeline com seeds idênticas; a rubrica dá tanto peso à reprodutibilidade e à higiene de dados quanto ao ganho na avaliação.

## Follow-ups

- **Level 3:** Por que o ajuste por preferência precisa de menos GPUs que o SFT? Expected: ele roda uma época em um conjunto muito menor de pares, e o capstone o dimensiona na metade do hardware de SFT.
- **Level 3:** Qual estágio é reexecutado quando a avaliação de segurança falha no modelo quantizado? Expected: apenas quantização e serving; o rollback da lição de pipeline invalida o estágio que falhou e seus descendentes.
- **Level 4:** A taxa de aceitação no tráfego do domínio fica muito abaixo do número em dados de chat genérico. O que isso faz com o design? Expected: o orçamento de latência foi definido no número errado; retreine as draft heads nos dados do domínio ou dimensione o serving sem o ganho de especulação.
- **Level 4:** Um modelo menor com adaptador low-rank iguala a qualidade a um décimo da memória. Como o pipeline muda? Expected: o estágio de SFT troca para treino de adaptador com os mesmos gates de dados e avaliação, e os estágios de quantização e serving consomem os pesos mesclados sem alteração.

## Wrong answers

- "Pule a verificação de contaminação; os dados são internos." Dados internos copiam texto público o tempo todo, e um conjunto de teste vazado invalida toda a tabela de avaliação.
- "Reporte o modelo final contra a base e pare por aí." Sem a ablação por estágio ninguém sabe se o ajuste por preferência ajudou ou atrapalhou.
- "Meça o serving apenas em batch um." Throughput e custo por milhão de tokens vêm da decodificação em batch; batch um mede latência, não economia.

## Taught in

O [capstone de pipeline de fine-tuning ponta a ponta](../../../phases/19-capstone-projects/07-end-to-end-fine-tuning-pipeline/) traz os cinco estágios, o hardware, a execução de exemplo e a rubrica, e a [lição de pipeline completo de LLM](../../../phases/10-llms-from-scratch/13-building-complete-llm-pipeline/) traz o manifesto, a cadeia de hashes e o conjunto de rollback.
