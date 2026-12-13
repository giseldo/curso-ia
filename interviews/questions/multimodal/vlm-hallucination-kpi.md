---
id: vlm-hallucination-kpi
title: Monitorar um VLM em produção para objetos inventados
card: multimodal
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, forward-deployed-ai-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [hallucination, monitoring, cmer, production]
minutes: 15
lessons: [phases/04-computer-vision/25-vision-language-models]
manuals: []
practice: []
cheatsheet: [vlm-model-families, genai-observability]
related: [multimodal/spatial-reasoning-limit]
updated: 2026-11-03
---

Seu modelo visão-linguagem em produção responde perguntas sobre fotos de produtos. Chamados de suporte dizem que ele inventa objetos e lê números errado, mas a pontuação no benchmark offline está boa. Desenhe o monitoramento em produção e o plano de resposta.

## Short answer

Trate alucinação como uma métrica de produção, não como uma propriedade do modelo. Pontue cada resposta com um indicador de divergência multimodal: gere embeddings da imagem e do texto gerado com um verificador contrastivo independente, e sinalize saídas onde a confiança do texto é alta mas a similaridade imagem-texto é baixa. Acompanhe essa taxa por endpoint, por tipo de prompt e por cliente, alerte em caso de alta e encaminhe as respostas sinalizadas para revisão humana em vez de enviá-las ao usuário. A equipe que introduziu a métrica reduziu sua taxa de alucinação em cerca de 35 por cento dessa forma, sem mudar o modelo.

## Full answer

### Por que o benchmark não enxerga

Cerca de 12 por cento dos pares de imagem e texto em dados de treino raspados descrevem coisas que não estão totalmente na imagem. Um modelo treinado neles aprende a dizer coisas plausíveis que a imagem não sustenta, e benchmarks montados com o mesmo tipo de dado recompensam plausibilidade. Em produção as entradas são suas fotos, suas perguntas e seus números, e essa falha é a dominante.

### A métrica

```python
def cross_modal_error_rate(image_emb, text_emb, text_confidence, sim_threshold=0.25, conf_threshold=0.8):
    image_emb = F.normalize(image_emb, dim=-1)
    text_emb = F.normalize(text_emb, dim=-1)
    sim = (image_emb * text_emb).sum(dim=-1)
    high_conf_low_sim = (text_confidence > conf_threshold) & (sim < sim_threshold)
    return high_conf_low_sim.float().mean().item()
```

A confiança do texto é a probabilidade média por token da resposta. O verificador é um modelo contrastivo imagem-texto independente do gerador. Os dois limiares vêm dos seus próprios dados: calibre-os em uma amostra rotulada de respostas ancoradas e alucinadas.

### O painel

- A taxa por endpoint, por tipo de prompt e por cliente, ao longo do tempo.
- A taxa dividida por fonte da imagem e resolução, porque uma câmera nova ou um novo caminho de upload a desloca.
- Uma amostra de respostas sinalizadas para leitura semanal, com o rótulo dado por um revisor.
- Um alerta quando houver alta acima de uma janela de baseline.

### O plano de resposta

1. Rotear. Uma resposta sinalizada vai para uma fila de revisão, ou retorna uma resposta cautelosa que mostra a região da imagem, não um número errado e confiante. Uma resposta cujos números falhem na verificação de reconhecimento de texto também vai para a fila de revisão, mesmo quando a taxa da imagem inteira não a sinaliza.
2. Ler. A amostra semanal mostra quais tipos de prompt falham: números, contagens, texto pequeno.
3. Corrigir no nível dos dados. Adicione exemplos ancorados para os tipos de prompt que falham, e recorte em grade ou resolução maior para texto pequeno e números.
4. Medir novamente com a mesma métrica antes e depois de cada mudança.

### Limites da métrica

Um verificador contrastivo pontua a similaridade da imagem inteira, então deixa passar um dígito errado em uma descrição que no resto combina. Combine-o com verificações de tarefa: faça parse dos números na resposta e compare-os com uma passada de reconhecimento de texto, ou peça ao modelo a região que ele leu e verifique se a região não está vazia.

## Follow-ups

- **Level 3:** Por que um verificador independente e não a própria confiança do modelo? Expected: o modelo fica confiante quando alucina, que é justamente a falha; o verificador dá uma segunda opinião que não compartilha os pontos cegos do gerador.
- **Level 3:** Como definir os dois limiares? Expected: rotule algumas centenas de respostas como ancoradas ou não, varra os limiares e escolha o par que captura a maioria das alucinações com uma carga de revisão que a equipe consegue pagar.
- **Level 4:** A taxa sobe apenas para um cliente. O que você verifica? Expected: a fonte de imagens dele: resolução, iluminação, uma nova linha de produtos com texto que o modelo lê errado; a divisão por cliente existe por esse motivo.
- **Level 4:** Como decidir entre uma mudança de modelo e uma mudança de roteamento? Expected: roteamento é barato e imediato e protege usuários hoje; uma mudança de modelo precisa de dados ancorados e nova medição; faça ambos nessa ordem e deixe a métrica arbitrar.

## Wrong answers

- "Suba a nota do benchmark e as alucinações vão sumir." O benchmark recompensa texto plausível; a falha em produção é texto confiante que a imagem não sustenta, o que o benchmark não mede.
- "Adicione um prompt de sistema dizendo para não alucinar." O modelo não sabe quando está alucinando; um prompt não cria ancoragem, e apenas medição e rota de revisão reduzem o dano.
- "Bloqueie toda resposta com baixa similaridade imagem-texto." Baixa similaridade com baixa confiança costuma ser uma resposta certa sobre uma imagem difícil; o sinal é alta confiança com baixa similaridade.

## Taught in

A [lição de modelos visão-linguagem](../../../phases/04-computer-vision/25-vision-language-models/) define a taxa de erro cross-modal, traz o código e relata o resultado em produção.
