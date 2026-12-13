---
id: pick-a-unified-model
title: Um modelo aberto para responder, editar e gerar
card: multimodal
kind: design
level: 4
roles: [applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [unified-models, image-editing, latency, open-weights]
minutes: 15
lessons: [phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified, phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion, phases/12-multimodal-ai/12-emu3-next-token-for-generation, phases/12-multimodal-ai/11-chameleon-early-fusion-tokens]
manuals: []
practice: []
cheatsheet: [unified-multimodal]
related: [multimodal/show-o-parallel-decoding, multimodal/vq-tokenizer-ceiling]
updated: 2026-11-03
---

Uma ferramenta de design quer lançar, com pesos abertos que ela possa hospedar, um único modelo que responda perguntas sobre a imagem do usuário, edite uma região dela sob demanda e gere uma nova imagem a partir de texto. A latência por imagem precisa ficar em segundos, não minutos. Apresente as famílias que você consideraria, escolha uma e diga o teste que faria você mudar de escolha.

## Short answer

Três famílias abertas cobrem compreensão e geração em um único modelo: predição de próximo token sobre códigos discretos, que faz tudo com uma loss mas gasta uma passada por código e minutos por imagem; patches contínuos com uma loss de difusão ao lado da loss de texto, que entrega a melhor fidelidade em cerca de 20 passadas mas treina duas losses; e decodificação discreta mascarada, que mantém uma loss, preenche uma imagem em cerca de 16 passadas e ganha edição de região de graça com seu objetivo de mascaramento. Para uma ferramenta que precisa de edição e latência na casa de segundos com pesos abertos, comece com a família discreta mascarada. Mude a escolha se uma eval de fidelidade nos seus próprios prompts mostrar o teto do quantizador prejudicando, ou se o orçamento de latência não comportar dezesseis passadas completas; a família contínua de duas losses assume então, com edição feita por remoção de ruído condicionada na região.

## Full answer

### Os requisitos mapeados

| Requisito | Próximo token sobre códigos | Contínuo de duas losses | Discreto mascarado |
|---|---|---|---|
| Perguntas e respostas visuais | sim | sim | sim |
| Edição de região | possível, lento: regerar códigos | possível via denoising condicionado | nativo: mascarar os códigos da região |
| Texto para imagem | sim, minutos por imagem | sim, cerca de 20 passadas | sim, cerca de 16 passadas |
| Treino | uma loss | duas losses para equilibrar | uma entropia cruzada em posições mascaradas |
| Teto de fidelidade | o quantizador, em 30.5 dB na melhor referência | sem quantizador, cerca de 32 dB e acima | o quantizador |
| Pesos abertos para hospedar | sim | sim | sim |

### Por que discreto mascarado primeiro

Edição é o recurso que diferencia o produto, e o objetivo mascarado já é edição: mascare uma região, mantenha o resto, adicione o prompt, preveja. Uma latência na faixa de poucas dezenas de passadas cabe em um orçamento de segundos. Uma loss significa uma receita de treino para operar. O modelo aberto de referência entrega geração de texto, perguntas e respostas, texto para imagem e inpainting a partir de um único checkpoint.

### Por que não os outros dois primeiro

Próximo token sobre códigos gasta milhares de passadas por imagem; a referência coloca uma imagem 512 por 512 em cerca de 2 minutos em uma taxa típica de decodificação, e uma edição de região significa regerar códigos em sequência. O design contínuo tem a melhor fidelidade e nenhum teto de quantizador, mas duas losses em escalas diferentes exigem busca de pesos, e edição exige um amostrador de denoising condicionado que você mesmo escreve.

### A eval que decide

1. Fidelidade: seu próprio conjunto de prompts, avaliado contra a referência contínua em passadas equivalentes; se o teto do quantizador aparecer, como textura fina perdida ou texto ilegível em imagens, a escolha muda.
2. Qualidade de edição: edições de região mascaradas avaliadas por qualidade de emenda e aderência ao prompt.
3. Latência na sua resolução e contagem de passadas no seu hardware; dezesseis passadas completas de um transformer grande ainda podem exceder o orçamento.
4. Compreensão: a eval de perguntas e respostas que você já roda, porque o modelo unificado não pode ficar atrás do modelo com adaptador que ele substitui.

### Notas operacionais

Mantenha o tokenizador fixo e versione-o junto com o modelo; uma troca de tokenizador invalida todo código armazenado. Registre o agendamento de máscara e o número de passadas como parâmetros de deploy, porque eles trocam latência por qualidade na hora de servir sem retreinar.

## Follow-ups

- **Level 3:** Qual das três tarefas o objetivo mascarado entrega de graça, e por quê? Expected: edição de região; o treino prevê códigos mascarados a partir do restante, que é exatamente o que uma edição pede.
- **Level 4:** Como fazer uma edição de região no design contínuo? Expected: mantenha os patches fora da região fixos ao longo dos passos de denoising e remova ruído apenas da região, condicionada ao texto e ao contexto; funciona, mas é um amostrador que você escreve, não um objetivo de treino.
- **Level 4:** Por que a contagem de passadas vira parâmetro de serviço no design mascarado? Expected: mais passadas confirmam menos códigos por vez e aumentam a qualidade, menos passadas reduzem a latência; o agendamento é definido na inferência, então o produto pode trocar um pelo outro por requisição.
- **Level 4:** Qual medição única diz que o quantizador é o gargalo? Expected: a reconstrução do tokenizador nas suas imagens reais; se a reconstrução já perde o detalhe que seus usuários valorizam, nenhum gerador sobre esses códigos consegue recuperá-lo.

## Wrong answers

- "Lance o modelo de próximo token; uma loss, uma pilha, sem concessões." Minutos por imagem na taxa de decodificação de referência quebram o requisito de latência, e uma edição de região regera códigos em sequência.
- "Fidelidade decide, então escolha o design contínuo." Fidelidade é um requisito; edição e simplicidade operacional favorecem o design mascarado até que uma eval mostre o teto prejudicando.
- "Escolha o modelo com a melhor nota em benchmark." O produto precisa de três tarefas, um caminho de edição e um orçamento de latência; um benchmark cobre no máximo um desses pontos.

## Taught in

A [lição de Show-o](../../../phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified/) posiciona as três famílias e lista as tarefas que um único checkpoint cobre, a [lição de Transfusion](../../../phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion/) apresenta o design contínuo, e a [lição de Emu3](../../../phases/12-multimodal-ai/12-emu3-next-token-for-generation/) dá o custo por código da geração de próximo token.
