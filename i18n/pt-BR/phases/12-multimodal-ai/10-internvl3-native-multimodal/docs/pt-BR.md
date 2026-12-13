# InternVL3: Pré-treinamento Multimodal Nativo

> Todo VLM aberto antes do InternVL3 seguia a mesma receita em três passos: pegue um LLM de texto treinado em trilhões de tokens de texto, acople um codificador de visão e faça o ajuste fino das emendas. Isso funciona, mas gera dívida de alinhamento — o LLM de texto gastou todo o seu orçamento de pré-treinamento em texto puro e não entende tokens visuais nativamente. Quando você adiciona visão post-hoc, o LLM precisa reaprender como relacionar entrada visual ao seu raciocínio textual sem esquecer o texto. O InternVL3 (Zhu et al., abril de 2025) rejeita a abordagem post-hoc: uma única execução de pré-treinamento, texto e multimodal intercalados desde o passo um. O resultado empata com o Gemini 2.5 Pro no MMMU-Pro com 78B de parâmetros abertos. Esta lição lê o argumento a favor do pré-treinamento nativo e o que muda quando você o adota.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, misturador de corpus de treinamento)
**Pré-requisitos:** Fase 12 · 05, Fase 12 · 07 (receitas)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Explicar por que o treinamento post-hoc de VLMs acumula dívida de alinhamento, citando os três sintomas mensuráveis (esquecimento catastrófico, deriva de resposta, inconsistência visual-textual).
- Descrever a mistura de corpus do pré-treinamento nativo do InternVL3 e por que a proporção texto : intercalado : legenda importa.
- Comparar V2PE (codificação posicional visual variável) ao M-RoPE do Qwen2-VL.
- Nomear as otimizações de implantação Visual Resolution Router (ViR) e Decoupled Vision-Language (DvD).

## O problema

O treinamento post-hoc de VLMs é o padrão. LLaVA, BLIP-2, Qwen-VL, Idefics — todos pegam um LLM já pré-treinado (Llama, Vicuna, Qwen, Mistral) e adicionam visão. Os estágios de treinamento tipicamente se parecem com:

1. LLM congelado + codificador de visão congelado + projetor treinável, treinado em pares de legendas para alinhar embeddings.
2. Descongelar o LLM, treinar em dados de instrução (LLaVA-Instruct, ShareGPT4V).
3. Ajuste fino opcional específico de tarefa.

Três sintomas de dívida de alinhamento aparecem:

- Esquecimento catastrófico. O VLM post-hoc esquece habilidades puramente textuais. Pontuações no GSM8K caem 5–10 pontos. Pontuações no Hellaswag caem. Agentes puramente textuais regridem.
- Deriva de resposta. Pequenas variações na formulação da mesma pergunta visual recebem respostas diferentes. O codificador de visão se conecta ao LLM com vínculos mais fracos do que os próprios tokens do LLM.
- Inconsistência visual-textual. O VLM consegue descrever uma imagem corretamente e depois responder a uma pergunta contradizendo sua própria descrição. Tokens visuais não participam das verificações internas de consistência do LLM da mesma forma que o texto.

Esses sintomas são bem documentados. A Seção 4 do MM1.5 os quantifica. As ablações do LLaVA-OneVision dão pistas deles. O pré-treinamento nativo é a resposta.

## O conceito

### Pré-treinamento multimodal nativo

O InternVL3 treina do zero em um corpus que é nativamente multimodal desde o passo um. A mistura é:

- 40% dados apenas de texto (FineWeb, Proof-Pile-2, etc.)
- 35% dados intercalados imagem-texto (OBELICS, estilo MMC4)
- 20% dados pareados imagem-legenda
- 5% dados vídeo-texto

Tokens de visão, tokens de texto e interações intermodais participam todos da mesma perda desde o primeiro passo de gradiente. Sem pré-treinamento de alinhamento, sem estágio de congelamento do projetor, sem esquecimento catastrófico para recuperar.

O treinamento é um único estágio para o modelo base. O ajuste por instrução vem depois, mas o modelo base já entende tokens visuais como cidadãos de primeira classe.

### V2PE (codificação posicional visual variável)

O Qwen2-VL usa M-RoPE com alocação fixa de eixos. O InternVL3 introduz V2PE: a codificação posicional varia por tipo de modalidade (texto, imagem, vídeo) com escalonamento treinável. Na prática:

- Tokens de texto recebem posição 1D (índice do texto).
- Patches de imagem recebem posição 2D (linha, coluna).
- Quadros de vídeo recebem posição 3D (tempo, linha, coluna).

Os três compartilham a mesma base de frequência do RoPE, mas a alocação da dimensão oculta por banda é um parâmetro aprendido em vez de uma divisão fixa. Liberdade para trocar resolução de frequência temporal vs espacial durante o pré-treinamento.

A alegação da ablação do V2PE: 1–2 pontos em benchmarks de vídeo sobre o M-RoPE com a mesma computação. Não é uma revolução, mas é mais limpo.

### Visual Resolution Router (ViR)

Otimização de implantação. Nem toda imagem precisa de codificação em resolução total. Uma foto com um objeto em baixo detalhe desperdiça tokens quando codificada em 1280px nativos. O ViR é um pequeno classificador que prevê a resolução mínima necessária para responder à pergunta, antes da codificação.

O roteamento tem três níveis: baixa resolução (256 tokens), média (576), alta (2048+). Para 60% das consultas em tráfego de produção, baixa ou média é suficiente. Efeito líquido: 2–3x de vazão com qualidade igual.

### Implantação Visão-Linguagem Desacoplada (DvD)

Quando você serve um VLM grande, o codificador de visão roda uma vez por imagem, mas o LLM roda autorregressivamente para cada token de saída. Os dois componentes têm gargalos diferentes (visão = largura de banda de memória da GPU para conv + atenção; LLM = cache KV). O DvD os separa em GPUs distintas com streaming entre elas.

Para um modelo de 8B + codificador de 400M, o DvD aproximadamente dobra a vazão por nó em comparação com a colocação conjunta.

### Qualidade de estágio único vs múltiplos estágios

A principal alegação de benchmark do InternVL3: com 78B de parâmetros, empata com o MMMU-Pro do Gemini 2.5 Pro. Com 38B, empata com o GPT-4o. Com 8B, lidera a tabela aberta de 8B. Tudo em uma receita de pré-treinamento em estágio único + ajuste por instrução.

A hipótese da dívida de alinhamento é mensurável: o InternVL3-8B perde menos pontos em benchmarks de texto (MMLU, GSM8K) do que o Qwen2.5-VL-7B por unidade de ganho em benchmarks de visão. O modelo é mais generalista porque o treinamento foi uma única peça, não duas.

### InternVL3.5 e InternVL-U

O InternVL3.5 (agosto de 2025) escala a receita. Mesma abordagem de pré-treinamento nativo, mais dados, mais parâmetros. As melhorias no MMMU são incrementais.

O InternVL-U (2026) adiciona geração unificada — saída de imagem via cabeçotes MMDiT em cima do mesmo backbone. O "U" significa "Understanding + generation" (compreensão + geração), buscando modelos unificados estilo Transfusion (Lição 12.13). O mesmo backbone pré-treinado nativamente suporta cabeçotes tanto de compreensão quanto de geração.

### Trade-offs do pré-treinamento nativo

O pré-treinamento nativo não é gratuito:

- Computação. Treinar um novo VLM do zero custa o mesmo que treinar um LLM de texto — milhões de horas de GPU. A adaptação post-hoc reutiliza pesos de LLM existentes e economiza a maior parte do custo.
- Dados. Corpora intercalados imagem-texto em escala são raros. O OBELICS tem 141M de documentos; o MMC4 tem 571M. Texto puro chega a 15T de tokens. A escassez de dados multimodais de pré-treinamento é uma restrição rígida.
- Reúso de LLM base. O pré-treinamento nativo abre mão da opção de encaixar um novo LLM depois. O post-hoc permite trocar Llama-3.1 por Llama-4 retreinando apenas o adaptador.

A aposta que o InternVL3 faz: a dívida de alinhamento é pior do que a perda de reúso. Os benchmarks sustentam a afirmação. O custo de produção impede futuros laboratórios de replicarem barato. VLMs post-hoc continuarão existindo porque permanecem mais baratos para a maioria dos projetos.

```figure
l5-native-pretrain
```

## Use na prática

`code/main.py` é um misturador de corpus de treinamento e simulador do roteador ViR. Ele:

- Recebe uma mistura de corpus alvo (%texto, %intercalado, %legenda, %vídeo) e calcula os passos esperados por modalidade.
- Simula o roteamento ViR em um batch de consultas (distribuição: 50% baixo detalhe, 30% médio, 20% alto detalhe) e reporta a contagem média de tokens.
- Reporta estimativas de vazão do DvD dados os FLOPs do codificador vs LLM.
- Imprime um comparativo lado a lado de pré-treinamento post-hoc vs nativo em parâmetros, computação, dados e sintomas esperados de dívida de alinhamento.

## Entregue

Esta lição produz `outputs/skill-native-vs-posthoc-auditor.md`. Dado um plano de treinamento de VLM proposto, ela audita se vale ir para nativo ou post-hoc, sinaliza riscos de dívida de alinhamento e recomenda uma mistura de corpus. Use quando estiver dimensionando um novo projeto de VLM aberto e precisar escolher a estratégia de treinamento.

## Exercícios

1. Estime o delta de computação entre InternVL3-8B (pré-treino nativo) e LLaVA-OneVision-7B (post-hoc). Qual a razão aproximada de horas de GPU? O que explica a diferença?

2. O InternVL3 reporta 40% texto / 35% intercalado / 20% legenda / 5% vídeo. Se sua tarefa-alvo for pesada em vídeo, proponha uma nova proporção e argumente por que o modelo base ainda precisa de dados substanciais de texto e legenda.

3. Leia a Seção 4 do MM1.5 sobre esquecimento. Nomeie o benchmark exato onde o treinamento post-hoc mostrou a maior regressão. Quanto custou a regressão?

4. O ViR roteia 60% do tráfego para codificação em baixa resolução. Que tipos de consultas ele roteia errado (envia para baixa resolução quando alta resolução era necessária)? Proponha três modos de falha do roteador.

5. O DvD separa visão e LLM em GPUs distintas. Sob qual padrão de tráfego o DvD prejudica a vazão em vez de ajudar?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Pré-treinamento multimodal nativo | "Do zero juntos" | Tokens de texto + imagem + vídeo participam da perda desde o passo 1, não acoplados depois |
| Dívida de alinhamento | "Penalidade post-hoc" | Regressão mensurável em habilidades textuais e consistência de resposta que vem de acoplar visão a um LLM congelado |
| V2PE | "Codificação posicional visual variável" | Alocação treinável de codificação posicional por modalidade; sucessor do M-RoPE no InternVL3 |
| ViR | "Roteador de resolução" | Pequeno classificador que escolhe a resolução mínima necessária por consulta antes da codificação, economizando tokens na inferência |
| DvD | "Implantação desacoplada" | Codificador de visão em uma GPU, LLM em outra, com repasse em stream; dobra a vazão para VLMs grandes |
| InternVL-U | "Compreensão + geração unificadas" | Continuação de 2026 que adiciona cabeçotes de geração de imagem ao backbone pré-treinado nativamente |
| Corpus intercalado | "OBELICS / MMC4" | Documentos com texto e imagens em ordem natural de leitura; a matéria-prima para o pré-treinamento nativo |

## Leitura complementar

- [Chen et al. — InternVL 1 (arXiv:2312.14238)](https://arxiv.org/abs/2312.14238)
- [Zhu et al. — InternVL3 (arXiv:2504.10479)](https://arxiv.org/abs/2504.10479)
- [InternVL3.5 (arXiv:2508.18265)](https://arxiv.org/abs/2508.18265)
- [InternVL-U (arXiv:2603.09877)](https://arxiv.org/abs/2603.09877)
- [Zhang et al. — MM1.5 (arXiv:2409.20566)](https://arxiv.org/abs/2409.20566)
