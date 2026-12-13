---
id: mobile-ui-agent-vlm
title: Projetar um VLM para agente de UI no dispositivo
card: multimodal
kind: design
level: 4
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [system-design]
tags: [vlm-design, ui-agent, resolution, grounding]
minutes: 20
lessons: [phases/12-multimodal-ai/07-open-weight-vlm-recipes, phases/04-computer-vision/25-vision-language-models, phases/12-multimodal-ai/05-llava-visual-instruction-tuning]
manuals: []
practice: []
cheatsheet: [vlm-model-families, vlm-architectures]
related: [multimodal/which-knob-first, multimodal/spatial-reasoning-limit]
updated: 2026-11-03
---

Desenhe um modelo visão-linguagem para um assistente móvel no dispositivo que lê a tela do celular e toca, digita e rola a página. Mantenha o modelo de linguagem em cerca de 2B de parâmetros. Escolha o codificador, a ponte, o plano de resolução e a mistura de dados, justifique cada escolha com a evidência de ablação e nomeie a capacidade em que você evitaria prometer demais.

## Short answer

Codificador: o codificador contrastivo mais forte em resolução nativa, com as features de um codificador autossupervisionado concatenadas para um sinal espacial denso, porque o codificador explica cerca de 20 por cento da variância e features autossupervisionadas lideram testes centrados em visão. Ponte: um MLP de duas camadas, já que o conector explica cerca de 5 por cento, com features de várias profundidades do codificador empilhadas para que a posição fina chegue ao modelo de linguagem. Resolução: uma rampa de baixa para alta, com resolução dinâmica até cerca de 1280 pixels no lado maior, porque telas são densas em texto e leitura ganha mais com pixels. Dados: descrições humanas densas de telas mais rastros de ação ancorados, não legendas destiladas; e modere a promessa em relações espaciais, onde modelos gerais pontuam de 50 a 60 por cento e o agente precisa acertar o elemento certo toda vez.

## Full answer

### Restrições primeiro

Um modelo de linguagem de 2B impõe um teto baixo de raciocínio: um modelo de linguagem maior soma pontos em benchmarks de raciocínio, e esse design não pode aumentá-lo. Portanto todos os outros eixos precisam carregar mais peso, e a tarefa deve ser enquadrada como percepção mais ações curtas, não raciocínio longo.

### Codificador

| Escolha | Por quê |
|---|---|
| O codificador contrastivo forte em resolução nativa | adiciona 3 ou mais pontos sobre o comum nas ablações; resolução nativa mantém o texto da tela legível |
| Features autossupervisionadas concatenadas | lideram benchmarks centrados em visão por 5 a 7 pontos sobre o contrastivo; ancoragem de UI é centrada em visão |
| Features de várias profundidades do codificador | camadas profundas carregam semântica e camadas rasas carregam posição fina; empilhar ambas aperta a ancoragem, de que um agente que toca precisa |

### Ponte

Um MLP de duas camadas. O conector explica cerca de 5 por cento da variância em uma contagem fixa de tokens, e o MLP é o mais simples de retreinar quando o codificador ou o modelo de linguagem mudam. A contagem de tokens é o botão que importa: telas são documentos, então orce na ponta superior do ponto ideal de 576 a 1024, e acima disso para telas densas.

### Agendamento de resolução

Comece baixo e suba em rampa. Treino plano em baixa resolução estagna; uma rampa treina mais rápido e termina mais alto. Resolução dinâmica com mínimo de 256 e máximo perto de 1280 pixels no lado maior lida com a faixa de densidades de tela, e os ganhos de 3 a 5 pontos em leitura de documentos com divisão em recortes se aplicam a telas.

### Mistura de dados

- Descrições humanas densas de telas: o que está na tela, onde e o que é interativo. Descrições feitas por humanos venceram a destilação em toda a linha na comparação de referência.
- Rastros de ação ancorados: captura de tela, instrução, o elemento e a ação, com coordenadas. O benchmark de agentes visuais que modelos de fronteira lideram tem esse formato.
- Dados de instrução específicos da tarefa para as famílias de aplicativos que você entrega.
- Dados sintéticos apenas onde uma descrição humana servir de âncora, filtrados para ancoragem.

### A capacidade a resguardar

Relações espaciais. Modelos gerais pontuam de 50 a 60 por cento em acima, abaixo, esquerda, direita e contagem, e um agente que toca o elemento errado falha na tarefa. Construa a eval a partir de telas reais com as perguntas exatas de seleção de elemento, meça antes de qualquer promessa e mantenha um passo de verificação no loop do agente: leia a tela de volta após a ação e confira o estado.

### Servindo no dispositivo

Um modelo de linguagem de 2B e um codificador forte em alta resolução ainda exigem contar o orçamento de tokens visuais por tela; meça a latência por passo na sua resolução antes de fixar o agendamento.

## Follow-ups

- **Level 3:** Por que empilhar camadas rasas e profundas do codificador para um agente e não para um gerador de legendas? Expected: um gerador de legendas precisa de semântica; um agente precisa saber exatamente onde, o que as camadas rasas carregam e a última camada borra.
- **Level 4:** O modelo de linguagem é fixo em 2B. Em qual eixo você apoia mais pesado, e qual é o limite dele? Expected: resolução e contagem de tokens, porque telas são densas em texto; o limite é a latência por passo no dispositivo, que a contagem de tokens define.
- **Level 4:** Como tornar o agente robusto a errar um elemento? Expected: uma releitura após cada ação que compara a nova tela com o estado esperado, e uma parada quando não coincidirem; a confiança do próprio modelo não é um sinal seguro.
- **Level 4:** O que a evidência de ablação não diz sobre esse design? Expected: ela vem de benchmarks gerais em GPUs de datacenter; a latência no dispositivo, o domínio de UI e o formato de ação precisam da sua própria ablação, um eixo por execução.

## Wrong answers

- "Use uma ponte baseada em queries para economizar tokens no dispositivo." Ela limita os tokens a uma contagem baixa demais para texto denso de tela, e as ablações colocam 64 tokens como pouco demais para leitura; gaste tokens aqui e economize em outro lugar.
- "Gere as descrições de tela com um modelo proprietário forte." Descrições destiladas herdam alucinações, e um agente que toca um elemento alucinado falha; descrições humanas densas venceram a comparação de referência.
- "Um modelo de 2B com um ótimo codificador iguala um agente de 70B." O modelo de linguagem define o teto de raciocínio; enquadre a tarefa como percepção mais ações curtas e verifique cada passo, em vez de prometer raciocínio longo.

## Taught in

A [lição de receitas open-weight](../../../phases/12-multimodal-ai/07-open-weight-vlm-recipes/) fornece a evidência de ablação para cada eixo e propõe este exercício, e a [lição de modelos visão-linguagem](../../../phases/04-computer-vision/25-vision-language-models/) cobre features multinível, agentes visuais e o limite de raciocínio espacial.
