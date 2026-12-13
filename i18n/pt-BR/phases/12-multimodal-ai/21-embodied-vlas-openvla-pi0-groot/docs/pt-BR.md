# VLAs Incorporados: RT-2, OpenVLA, π0, GR00T

> A primeira vez que um modelo leu uma receita de um site e a executou em um robô de cozinha foi com o RT-2 (Google DeepMind, julho de 2023). O RT-2 discretizou ações como tokens de texto, fez co-fine-tuning de um VLM em dados da web mais dados de ação robótica e provou que o conhecimento visão-linguagem em escala da web se transfere para controle robótico. O OpenVLA (junho de 2024) lançou a referência aberta de 7B. A série π0 da Physical Intelligence (2024–2025) adicionou especialistas de ação por flow matching. O GR00T N1 da NVIDIA (março de 2025) entregou controle de sistema duplo (Sistema 1 / Sistema 2) para robôs humanoides em escala. A primitiva VLA — vision-language-action, um único modelo que vê, lê e age — é a ponte entre os modelos de compreensão desta fase e os sistemas autônomos da Fase 15.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, tokenizer de ação + esqueleto de inferência VLA), TypeScript
**Pré-requisitos:** Phase 12 · 05 (LLaVA), Phase 15 (Autonomous Systems, referenced)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Descrever a tokenização de ações: codificação em bins discretos (RT-2), tokens eficientes FAST e ações contínuas por flow matching (π0).
- Explicar por que o co-fine-tuning em dados da web + robô preserva a transferência de conhecimento geral para tarefas inéditas.
- Comparar OpenVLA (Llama+VLM aberto de 7B), π0 (flow matching) e GR00T N1 (sistema duplo) na mesma tarefa robótica.
- Nomear o conjunto de dados Open X-Embodiment e seu papel como corpus de treinamento do RT-X.

## O problema

Um robô que realiza tarefas domésticas a partir de instruções em linguagem natural é um alvo de pesquisa desde a década de 1970. A resposta da década de 2020: um modelo vision-language-action (VLA). A mesma arquitetura VLM usada para VQA, mas a saída são ações (torques de juntas, poses do efetuador final, comandos discretos) em vez de texto.

Desafios específicos dos VLAs:

1. Espaços de ação são contínuos (ângulos de juntas, forças) e de alta dimensão (braço de 7-DOF + garra de 3-DOF = 10 dimensões a 30 Hz).
2. Dados de treinamento específicos de robôs são escassos. O Open X-Embodiment tem ~1M de trajetórias; texto-imagem da web tem 5B+.
3. A frequência de controle importa. Um loop de controle de 30 Hz significa orçamento de 33ms por ação.
4. Segurança. Uma ação errada danifica hardware, humanos ou propriedade.

## O conceito

### Tokenização de ações (RT-2)

O truque do RT-2: representar cada alvo de junta como um token de texto quantizado. Discretize a faixa normalizada [-1, 1] em 256 bins e mapeie cada bin para um ID de vocabulário. Uma ação de 10-DOF vira 10 tokens em cada passo de controle.

Faça co-fine-tuning de um VLM PaLM-X em uma mistura:

- Pares imagem-texto da web (legendagem, VQA).
- Demonstrações robóticas, ação como tokens.

O modelo vê "pegue o cubo vermelho" (linguagem) → imagem (visão) → sequência de ação de 10 tokens (alvos discretizados de juntas). O pré-treinamento na web preserva a transferência de conhecimento geral: o RT-2 consegue seguir "mova-se em direção ao objeto que se move rápido" mesmo que "que se move rápido" não esteja nos dados de treinamento.

Inferência a 3–5 Hz no artigo do RT-2, limitada pela decodificação autorregressiva do VLM.

### OpenVLA — a referência aberta de 7B

O OpenVLA (Kim et al., junho de 2024) é o equivalente de pesos abertos ao RT-2. Backbone Llama de 7B, encoder de visão duplo DINOv2 + SigLIP, tokenização de ações em 256 bins.

Treinado no Open X-Embodiment (970k trajetórias em 22 robôs). Vem com suporte a fine-tuning com LoRA para adaptação a novos robôs.

Inferência: 4–5 Hz em uma A100 com quantização. Rápido o suficiente para manipulação lenta, não para controle de alta frequência.

### Tokenizer FAST — decodificação de ação mais rápida

Pertsch et al. (2024) mostraram que a tokenização em bins discretos é ineficiente — a maioria das ações se agrupa em uma pequena região do espaço de bins. O FAST (Frequency-domain Action Sequence Tokenizer) comprime sequências de ação via DCT e quantiza os coeficientes.

Uma trajetória de ação de 30 passos vira ~10 tokens FAST em vez de 300 tokens de bins discretos. A inferência acelera 3–5x sem perda de qualidade.

### π0 e ações por flow matching

O π0 da Physical Intelligence (Black et al., outubro de 2024) substitui tokens discretos de ação por um especialista de ação por flow matching:

- Um pequeno transformer de ação lê os estados ocultos do VLM e emite uma sequência contínua de ações de 50 passos via rectified flow.
- A cabeça de ação treina com perda de flow matching; o pré-treinamento do VLM permanece inalterado.
- Inferência: sequência completa de ações emitida em ~5 passos de denoising, efetivamente controle a 50 Hz.

A tese do π0: supera o OpenVLA e o Octo em um amplo conjunto de tarefas de manipulação. A formulação contínua de ações preserva a suavidade que a discretização destrói.

π0.5 e π0-FAST são atualizações incrementais. O π0-FAST combina tokenização FAST com flow matching.

### GR00T N1 — sistema duplo para humanoides

O GR00T N1 da NVIDIA (março de 2025) foi construído para robôs humanoides (>30 DOF, corpo inteiro):

- Sistema 2: um VLM grande que lê cena + instrução, produzindo subobjetivos de alto nível a ~1 Hz.
- Sistema 1: um pequeno transformer de cabeça de ação que produz comandos de juntas de baixo nível a 50–100 Hz condicionados nos subobjetivos.

A divisão mapeia para o pensamento rápido e devagar de Kahneman: o Sistema 2 planeja, o Sistema 1 age. Benefícios: o planejamento lento do porte de um VLM não bloqueia o controle rápido; o Sistema 1 permanece pequeno para baixa latência.

O GR00T N1.7 (final de 2025) melhora o escalonamento de dados. O GR00T faz fine-tuning com dados sim-to-real do Omniverse.

### Open X-Embodiment

Os dados de treinamento. O RT-X (outubro de 2023) reuniu 22 conjuntos de dados cobrindo 1M de trajetórias em 22 robôs. O Open X-Embodiment é o corpus que todos usam:

- ALOHA / Bridge V2 / Droid / RT-2 Kitchen / Language Table.
- Cada amostra: (estado do robô, visões de câmera, instrução, sequência de ações).
- Higiene de treinamento: unificar espaço de ação, normalizar faixas de juntas, redimensionar câmeras.

OpenVLA e π0 treinam no Open X-Embodiment. A lacuna de domínio para qualquer robô específico é fechada com fine-tuning LoRA em 100–1000 demonstrações específicas da tarefa.

### Co-fine-tuning vs apenas robô

O co-fine-tuning mistura dados de VQA da web com trajetórias robóticas. A proporção importa: VQA demais e o modelo esquece ações; dados de robô demais e o modelo perde conhecimento geral.

Proporção do RT-2: ~1:1. OpenVLA: ~0,5:1 web-para-robô. π0: semelhante. A proporção precisa é um hiperparâmetro a ajustar pelo tamanho do conjunto de dados.

O treinamento apenas com robôs produz modelos específicos de tarefa que falham em instruções fora da distribuição. O co-fine-tuning é a diferença entre "pegue o cubo vermelho (na demonstração)" e "pegue o terceiro maior objeto da esquerda (frase inédita)".

### Segurança e limites de ação

Todo VLA em produção vem com:

- Limites rígidos de junta (não pode aplicar torque além da especificação).
- Limites de velocidade (recorte suave).
- Limites de espaço de trabalho (o efetuador final não pode sair da mesa).
- Aprovação humana no loop para tarefas inéditas.

Esses ficam fora do VLA como verificações na camada de controle. A saída do VLA é uma sugestão, não um comando.

```figure
mm-action-tokens
```

## Use na prática

`code/main.py`:

- Implementa tokenização e destokenização de ações em 256 bins.
- Esboça um tokenizer FAST baseado em DCT + quantização.
- Compara a contagem de tokens por passo de ação entre (bins discretos, FAST, fluxo contínuo).
- Imprime um resumo da linhagem RT-2 → OpenVLA → π0 → GR00T.

## Entregue

Esta lição produz `outputs/skill-vla-action-format-picker.md`. Dada uma tarefa robótica (manipulação, navegação, corpo inteiro humanoide), escolhe entre bins discretos + RT-2, FAST + OpenVLA, flow matching + π0 ou sistema duplo + GR00T.

## Exercícios

1. Um braço de 10-DOF a uma taxa de controle de 30 Hz. A tokenização em bins discretos a 256 bins emite quantos tokens por segundo? Um VLM de 7B consegue acompanhar?

2. A tokenização FAST comprime trajetórias de 30 passos para ~10 tokens. O que o usuário perde se a trajetória tiver movimento de alta frequência (por exemplo, tocar bateria)?

3. A cabeça de flow matching do π0 faz denoising em ~5 passos. Compare o throughput à decodificação autorregressiva do OpenVLA a 4–5 Hz.

4. A divisão Sistema 1 / Sistema 2 do GR00T mapeia para Kahneman. Proponha uma divisão diferente (Sistema 3?) que possa ajudar na caminhada bípede.

5. Leia a Seção 4 do Open X-Embodiment sobre curadoria de dados. Nomeie as três regras de curadoria que evitam vazamento de domínio.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| VLA | "Vision-language-action" | Modelo que recebe imagem + instrução e emite comandos de ação |
| Tokenização de ações | "Bins discretos" | Quantiza alvos contínuos de juntas em 256 bins por dimensão, cada um um ID de vocabulário |
| Tokenizer FAST | "Tokens de ação em frequência" | DCT + quantização para comprimir trajetórias de 30 passos em ~10 tokens |
| Co-fine-tuning | "Misturar web + robô" | Treinar em dados de VQA da web junto com demonstrações robóticas para preservar conhecimento geral |
| Cabeça de ação por flow matching | "Saída contínua do π0" | Pequeno transformer que emite uma sequência de ação de 50 passos via rectified flow |
| Sistema 1 / Sistema 2 | "Controle de sistema duplo" | VLM grande planeja devagar, pequena cabeça de ação age rápido; padrão do GR00T |
| Open X-Embodiment | "Dataset RT-X" | Conjunto de dados de 1M de trajetórias entre múltiplos robôs; o corpus de treinamento |

## Leitura complementar

- [Brohan et al. — RT-2 (arXiv:2307.15818)](https://arxiv.org/abs/2307.15818)
- [Kim et al. — OpenVLA (arXiv:2406.09246)](https://arxiv.org/abs/2406.09246)
- [Black et al. — π0 (arXiv:2410.24164)](https://arxiv.org/abs/2410.24164)
- [NVIDIA — GR00T N1 (arXiv:2503.14734)](https://arxiv.org/abs/2503.14734)
- [Open X-Embodiment Collab — RT-X (arXiv:2310.08864)](https://arxiv.org/abs/2310.08864)
