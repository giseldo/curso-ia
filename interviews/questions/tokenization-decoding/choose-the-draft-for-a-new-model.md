---
id: choose-the-draft-for-a-new-model
title: Embutir o draft, treinar depois ou usar um modelo menor
card: tokenization-decoding
kind: design
level: 4
roles: [inference-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [speculative-decoding, multi-token-prediction, eagle, draft-model, acceptance-rate]
minutes: 15
lessons: [phases/10-llms-from-scratch/18-multi-token-prediction, phases/10-llms-from-scratch/15-speculative-decoding-eagle3, phases/17-infrastructure-and-production/05-eagle3-speculative-decoding, phases/19-capstone-projects/14-speculative-decoding-server]
manuals: []
practice: []
cheatsheet: [speculative-decoding]
related: [tokenization-decoding/mtp-sequential-vs-parallel, tokenization-decoding/hidden-state-drafts]
updated: 2026-11-03
---

Você está prestes a pré-treinar um modelo que depois atenderá um grande volume usando decodificação especulativa. Três formas de obter um draft estão na mesa: embutir módulos sequenciais de múltiplos tokens no pré-treino, treinar uma cabeça de draft sobre estado oculto após o pré-treino ou reaproveitar um modelo menor da mesma família. Dê a decisão com seus custos e nomeie o critério que você mede antes de ativar a flag.

## Short answer

Se eu controlo o pré-treino e o tamanho oculto for pelo menos 4096, eu embuto os módulos sequenciais: um treino cerca de 10 por cento mais lento compra um sinal de supervisão mais denso e um draft que aceita 80 por cento ou mais na profundidade um. Se os pesos já existem, eu treino uma cabeça pós-treino sobre as features do verificador com cerca de 60 a 200B tokens; ela é retrocompatível e atinge de 0.88 a 0.92 de aceitação em chat geral. Um modelo pequeno da mesma família não exige treino e fica em torno de 0.55 a 0.70. Qualquer que seja a escolha, o critério de aprovação é a aceitação medida no meu próprio mix de tráfego na concorrência de produção, mantendo a flag desligada abaixo de cerca de 0.55 e observando a latência de cauda, não a média.

## Full answer

### As três opções

| Option | When trained | Works with existing weights | Draft parameters | Acceptance | Extra benefit |
|---|---|---|---|---|---|
| Sequential modules in pretraining | during pretraining | no | one block plus a projection per depth | 0.80 and above at depth one | denser training signal |
| Post-hoc head on verifier features | after pretraining | yes | one or two layers, trained on about 60 to 200B tokens | 0.88 to 0.92 on chat | none beyond speed |
| Same-family small model | none | yes | a whole small model | 0.55 to 0.70 | none, and it costs memory |

### A árvore de decisão

1. **Você controla o pré-treino?** Se sim e o modelo for grande o bastante, os módulos são a única opção que melhora o modelo e o serving ao mesmo tempo; o relato que os introduziu mediu cerca de 1.8 vezes o throughput de geração apenas com o draft. Na escala de 1B o overhead prejudica mais do que ajuda.
2. **Os pesos já existem?** Então a cabeça pós-treino. É um job de treino leve comparado ao verificador, e não toca nas saídas do verificador.
3. **Sem orçamento de treino algum?** O modelo pequeno, como protótipo, sabendo que o teto de aceitação é baixo e o segundo modelo consome memória.

### O critério de aprovação

A especulação é opt-in no motor de produção, e a regra da lição de produção é que ligar a flag sem medir a aceitação em tráfego real é um antipadrão. O plano:

1. Sirva o alvo puro e registre tempo até o primeiro token, latência entre tokens e throughput na concorrência alvo.
2. Ative o draft e execute novamente o mesmo benchmark.
3. Leia os tokens de draft aceitos e propostos por requisição no motor e divida o primeiro pelo segundo para obter a aceitação.
4. Abaixo de cerca de 0.55 na concorrência de produção, desative a flag ou treine uma cabeça específica de domínio.
5. Confirme que a latência de cauda entre tokens não piorou, porque um draft rejeitado custa uma verificação e uma nova geração.

### Mix de tráfego

Uma cabeça treinada em chat geral fica em 0.6 a 0.8 lá e cai para 0.4 a 0.6 em tráfego de código, médico ou jurídico. Pondere a aceitação pela parcela de tráfego antes de decidir e meça cada fatia isoladamente; um número agregado pode esconder uma fatia onde a especulação é negativa no saldo. O exercício do capstone pede exatamente isso para um mix de 70 por cento chat e 30 por cento código com aceitações de 0.7 e 0.4.

### Operação

A aceitação sofre drift quando o alvo muda de versão e o draft não, então alerte sobre ela por fatia e mantenha um fallback sem draft ou n-gram para as fatias onde a cabeça deixa de compensar.

## Follow-ups

- **Level 3:** O tráfego é 70 por cento chat a 0.7 de aceitação e 30 por cento código a 0.4. Como você decide? Expected: pondere pela parcela de tráfego, depois verifique cada fatia contra o piso; código sozinho está abaixo dele, então roteie código para decodificação simples ou treine uma cabeça para código.
- **Level 4:** O alvo ganha uma nova versão no próximo trimestre. O que acontece com cada opção? Expected: os módulos embutidos se movem com o modelo; a cabeça pós-treino precisa ser retreinada contra o novo alvo; o modelo pequeno sofre ainda mais drift; alerte sobre a aceitação por versão.
- **Level 4:** O que uma cabeça de estado oculto lê na geração atual? Expected: features de várias camadas do alvo, não apenas da última, o que é parte do motivo pelo qual a aceitação subiu.
- **Level 4:** Onde a opção de modelo pequeno ainda vence? Expected: um protótipo sem orçamento de treino, ou uma implantação em CPU onde o motor só oferece o caminho simples de draft.

## Wrong answers

- "Use sempre o draft de estado oculto mais recente; ele é estritamente melhor." Ele precisa de treino contra o seu alvo e sua aceitação em tráfego de domínio pode cair para 0.4; os módulos embutidos entregam um draft e um modelo melhor se você controla o pré-treino.
- "Embuta os módulos depois com um fine-tuning." Eles são uma escolha de pré-treino; um modelo denso existente recebe uma cabeça pós-treino em vez disso.
- "Escolha pelo speedup em um benchmark público." A aceitação depende do seu tráfego; o critério é medido no seu próprio mix na sua concorrência.

## Taught in

A [lição de predição multi-token](../../../phases/10-llms-from-scratch/18-multi-token-prediction/) e a [lição de EAGLE-3](../../../phases/10-llms-from-scratch/15-speculative-decoding-eagle3/) apresentam as duas opções treinadas e seus custos, a [lição de EAGLE-3 em produção](../../../phases/17-infrastructure-and-production/05-eagle3-speculative-decoding/) define o critério de medição, e o [capstone de servidor de decodificação especulativa](../../../phases/19-capstone-projects/14-speculative-decoding-server/) cobre drift e fallback.
