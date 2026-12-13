---
id: chameleon-diverged
title: Treino early-fusion que diverge em escala
card: multimodal
kind: debug
level: 3
roles: [applied-ai-engineer, inference-engineer]
rounds: [debugging, ml-depth]
tags: [early-fusion, training-stability, qk-norm, divergence]
minutes: 12
lessons: [phases/12-multimodal-ai/11-chameleon-early-fusion-tokens, phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion]
manuals: []
practice: []
cheatsheet: [unified-multimodal]
related: [multimodal/vq-tokenizer-ceiling]
updated: 2026-11-03
---

Você pré-treina um modelo early-fusion em sequências intercaladas de texto e códigos de imagem. As execuções pequenas vão bem, mas a loss da execução grande dispara e diverge depois de um tempo, e as pontuações de atenção sobem de camada em camada. O que está acontecendo e o que a receita publicada mudou para fazer essa execução convergir?

## Short answer

O treino early-fusion em escala é instável porque códigos de imagem e tokens de texto compartilham um único softmax e um único fluxo residual, e seus gradientes e normas diferem; os logits de atenção crescem com a profundidade até o softmax saturar e a loss explodir. A receita publicada com 34B de parâmetros divergiu em vários checkpoints sem três mudanças: normalização das projeções de query e key antes do produto escalar, dropout após cada soma residual em vez de apenas após a atenção e o MLP, e pré-normalização no ramo residual mais uma normalização extra na skip connection do último bloco. A receita de treino é uma parte tão importante da contribuição quanto a arquitetura.

## Full answer

### A assinatura

Crescimento de norma. Os vetores de query e key crescem em magnitude ao longo das camadas, os logits de atenção crescem junto, o softmax vira quase um one-hot e os gradientes ficam cheios de picos. Execuções pequenas não atingem a profundidade ou o número de passos em que isso se acumula; a execução grande atinge.

### Por que o early fusion piora o quadro

Um vocabulário compartilhado de 65,536 entradas guarda os tokens de texto e 8192 códigos de imagem, e uma imagem equivale a 1024 códigos seguidos. Sequências longas de códigos de imagem carregam gradientes em uma escala diferente da do texto, e podem dominar uma atualização. As duas modalidades também ocupam regiões diferentes do espaço oculto, o que afasta ainda mais as normas.

### As três mudanças

1. QK-Norm. Aplique layer normalization às projeções de query e key dentro da atenção, antes do produto escalar. Isso limita a magnitude dos logits em toda profundidade, e vários modelos grandes depois desse adotaram a técnica.
2. Posicionamento do dropout. Dropout após cada soma residual, não apenas após a atenção e após o MLP. Mais regularização onde gradientes de códigos de imagem podem dominar.
3. Ordem de normalização. Pré-normalização no ramo residual, que é o padrão, mais uma normalização extra na skip connection do último bloco, o que estabiliza o fluxo de gradiente na camada final.

### Como confirmar na sua execução

- Registre a norma das queries e keys e o logit máximo de atenção por camada ao longo do treino; a divergência deve acompanhar o crescimento nas camadas profundas.
- Registre a norma do gradiente separada pela modalidade do token; predominância de gradientes de códigos de imagem aponta para a segunda mudança.
- Reinicie de um checkpoint anterior ao pico com QK-Norm ligado e compare as curvas de logits.

### A família alternativa

Um design contínuo que treina uma loss de difusão em patches de imagem ao lado da loss de texto evita o softmax compartilhado sobre códigos de imagem, mas traz um problema próprio de equilíbrio: as duas losses vivem em escalas diferentes, e os pesos entre elas exigem uma busca própria.

## Follow-ups

- **Level 3:** Por que normalizar queries e keys limita os logits? Expected: o produto escalar de dois vetores normalizados é limitado pela escala deles, então os logits não podem crescer sem limite conforme o fluxo residual cresce.
- **Level 3:** Por que não apenas reduzir a taxa de aprendizado? Expected: uma taxa menor desacelera o crescimento mas não remove o mecanismo; as normas continuam sofrendo drift com a profundidade, e a execução paga em passos por um problema que a normalização remove.
- **Level 4:** O que o artigo relatou em 34B sem as mudanças? Expected: divergência repetida em vários checkpoints, causada pelo crescimento dos logits de atenção, uma explosão de norma, que as três mudanças eliminaram.
- **Level 4:** Como o design contínuo de duas losses troca esse problema por outro? Expected: ele remove o softmax compartilhado sobre códigos de imagem, mas introduz duas losses de magnitudes diferentes, em que uma cabeça pode dominar sem pesos e agendamentos cuidadosos.

## Wrong answers

- "Early fusion é instável por natureza; use modelos menores." A receita publicada convergiu em 34B com as três mudanças; a instabilidade é um problema de receita.
- "Faça clipping mais agressivo dos gradientes." O clipping limita a atualização, não o crescimento dos logits que causa a saturação; as normas continuam sofrendo drift sob o clipping.
- "Use pós-normalização em tudo; ela é mais estável." A receita manteve pré-normalização no ramo residual e adicionou normalização onde as normas cresciam: nas queries, nas keys e na skip do último bloco.

## Taught in

A [lição de Chameleon](../../../phases/12-multimodal-ai/11-chameleon-early-fusion-tokens/) documenta as três mudanças de estabilidade e a divergência em escala, e a [lição de Transfusion](../../../phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion/) apresenta a alternativa contínua e seu próprio problema de equilíbrio.
