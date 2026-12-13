# Família Qwen-VL e Vídeo com FPS Dinâmico

> A família Qwen-VL — Qwen-VL (2023), Qwen2-VL (2024), Qwen2.5-VL (2025), Qwen3-VL (2025) — é a linhagem de modelos visão-linguagem abertos mais influente de 2026. Cada geração fez uma única aposta arquitetural decisiva que o restante do ecossistema aberto copiou em doze meses: resolução dinâmica nativa via M-RoPE, amostragem com FPS dinâmico e alinhamento de tempo absoluto, atenção em janela (window attention) no ViT e formatos estruturados de saída para agentes. No Qwen3-VL, a receita já havia se estabilizado: um codificador ViT com 2D-RoPE e entradas em razão de aspecto nativa, um projetor MLP para uma grande base de linguagem Qwen3 e estágios de treinamento que enfatizaram OCR, ancoragem (grounding) e comportamento de agente como alvos de primeira classe. Esta lição percorre a família cronologicamente para que você entenda por que cada controle está onde está.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, codificador M-RoPE + amostrador de FPS dinâmico)
**Pré-requisitos:** Fase 12 · 06 (patch-n'-pack)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Calcular as rotações nos três eixos do M-RoPE (temporal, altura, largura) e explicar por que todos os três são necessários.
- Escolher uma estratégia de amostragem com FPS dinâmico para um vídeo e raciocinar sobre tokens por segundo vs acurácia na detecção de eventos.
- Nomear as quatro atualizações geracionais do Qwen-VL em ordem e o que cada uma habilitou.
- Conectar um formato de saída JSON de agente estilo Qwen2.5-VL e analisar chamadas de ferramenta estruturadas a partir da resposta de um VLM.

## O problema

O Qwen-VL foi lançado em agosto de 2023 como resposta direta ao LLaVA-1.5 e ao BLIP-2. A lacuna que a equipe do Qwen mirou era tripla: resolução, vídeo e saída estruturada.

Resolução: o LLaVA-1.5 rodava em 336x336. Bom para fotos, inútil para uma nota fiscal em chinês ou uma captura de tela de planilha densa. A primeira inovação do Qwen-VL foi 448x448 e saída ancorada com caixas delimitadoras, permitindo que o modelo apontasse para as coisas.

Vídeo: o Video-LLaMA empilhava codificadores por quadro e os alimentava ao LLM. Funcionava para clipes curtos, não para vídeos de vários minutos onde o eixo temporal é o sinal. A equipe do Qwen queria um único codificador que entendesse tempo.

Saída estruturada: o LLaVA emitia texto livre. Um agente precisa de JSON. O Qwen-VL treinou em formatos explícitos de saída JSON, incluindo coordenadas de caixas delimitadoras como texto.

Cada geração do Qwen-VL estende um desses três eixos.

## O conceito

### Qwen-VL (agosto de 2023)

A primeira geração: OpenCLIP ViT-bigG/14 como codificador (2,5B de parâmetros), Q-Former compatível com LLaMA (1 passo com 256 queries), base Qwen-7B. Contribuições:

- Resolução 448x448 (então SOTA para um VLM aberto).
- Ancoragem (grounding): treinado em pares imagem-texto com saída explícita de tokens de coordenadas. `"The cat is at <box>(112, 204), (280, 344)</box>"`.
- Treinamento multilíngue em chinês + inglês desde o início.

Benchmarks na época: competitivo com o GPT-4V em inglês, dominante em chinês. A supervisão de ancoragem foi a verdadeira manchete.

### Qwen2-VL (setembro de 2024) — M-RoPE e resolução nativa

O Qwen2-VL substituiu a pilha de resolução fixa + Q-Former por um codificador ViT nativamente de resolução dinâmica. Principais mudanças:

- Resolução dinâmica nativa. O ViT aceita qualquer HxW divisível por 28 (patch 14 com mesclagem espacial 2x). Uma imagem em 1120x672 (40x24 patches mesclados) produz 960 tokens visuais. Sem redimensionamento, sem fatiamento, sem miniatura.
- M-RoPE (Multimodal RoPE). Cada token carrega uma posição 3D `(t, h, w)` em vez de 1D. Para imagens `t=0`, para vídeo `t = indice_quadro`. O RoPE rotaciona vetores de query/key por uma frequência por eixo. Sem tabela de embeddings posicionais.
- Projetor MLP. Abandona o Q-Former; usa uma MLP de 2 camadas sobre os patch tokens mesclados.
- Vídeo com FPS dinâmico. Vídeo amostrado a 1–2 FPS por padrão, mas o modelo aceita contagens arbitrárias de quadros.

Resultado: o Qwen2-VL-7B empatou com o GPT-4o em vários benchmarks multimodais e o superou no DocVQA (94,5 vs 88,4). A mudança de arquitetura foi a jogada decisiva.

### Qwen2.5-VL (fevereiro de 2025) — FPS dinâmico + tempo absoluto

A grande virada do Qwen2.5-VL foi o vídeo. FPS dinâmico não é apenas "amostrar mais quadros quando necessário". O artigo formalizou:

- Tempo absoluto nos IDs de posição. Em vez de índices de quadros (quadro 0, 1, 2...), o eixo temporal do M-RoPE acompanha timestamps reais, de modo que a distância entre os IDs de dois quadros reflete os segundos entre eles. "Em 0:04, o gato pula." Nenhum token de texto extra carrega o tempo, então a codificação não adiciona comprimento à sequência.
- FPS dinâmico. Amostre a 1 FPS para filmagem lenta, 4+ FPS para ação. O usuário ou o treinador escolhe; o M-RoPE se adapta.
- Atenção em janela no ViT. A atenção espacial é em janela (local dentro de blocos) para vazão; atenção global a cada poucas camadas.
- Formato explícito de saída JSON. Treinado em dados de chamada de ferramenta: `"{\"tool\": \"click\", \"coords\": [380, 220]}"`. Pronto para agentes de fábrica.
- Escalonamento MRoPE-v2. As posições escalam com o tamanho máximo de entrada para que um vídeo de 10 minutos não fique sem faixa de frequência.

Benchmarks: o Qwen2.5-VL-72B supera o GPT-4o na maioria dos benchmarks de vídeo, empata com o Gemini 2.0 em documentos e estabelece o SOTA de modelos abertos para ancoragem em GUI (ScreenSpot: 84% de acurácia vs 38% do GPT-4o).

### Qwen3-VL (novembro de 2025)

O Qwen3-VL é uma atualização incremental que consolida em vez de reinventar: backbone de LLM maior (Qwen3-72B), dados de treinamento expandidos, OCR aprimorado, raciocínio mais forte via o "modo de pensamento" do Qwen3. O ViT e o M-RoPE permanecem. O artigo foca em melhorias de dados e treinamento sobre arquitetura.

A lição da linhagem: em 2025 a arquitetura do Qwen-VL havia se estabilizado. Gerações adicionais escalam computação e dados, não primitivas.

### M-RoPE matematicamente

O RoPE clássico rotaciona uma query `q` de dimensão `d` pela posição `m` usando coordenadas pareadas:

```math
\begin{aligned}
q_{\text{rot}}[2i] &= q[2i] \cos(m \theta_i) - q[2i+1] \sin(m \theta_i) \\
q_{\text{rot}}[2i+1] &= q[2i] \sin(m \theta_i) + q[2i+1] \cos(m \theta_i) \\
\theta_i &= 10000^{-2i/d}
\end{aligned}
```

O M-RoPE divide a dimensão oculta em três bandas. Digamos `d = 96`. Atribua 32 dimensões para temporal, 32 para altura, 32 para largura. Cada banda rotaciona pela sua própria posição de eixo. Um patch em `(t=5, h=10, w=20)` recebe as rotações `R_t(5)`, `R_h(10)`, `R_w(20)` aplicadas às suas três bandas.

Tokens de texto usam `t = indice_texto, h = 0, w = 0` (ou uma escolha normalizada), mantendo compatibilidade. Quadros de vídeo usam `t = tempo_quadro, h = linha, w = coluna`. Imagens únicas usam `t = 0`.

O benefício: uma única codificação posicional lida com texto, imagem e vídeo sem código ramificado nem tabelas de posição diferentes.

### Lógica de amostragem com FPS dinâmico

Dado um vídeo de duração `T` segundos e um orçamento de tokens alvo `B`:

1. Calcule o FPS máximo que você pode pagar: `fps_max = B / (T * tokens_por_quadro)`.
2. Escolha um FPS alvo em `{1, 2, 4, 8}` que satisfaça `fps <= fps_max`.
3. Se o movimento for alto (heurística de fluxo óptico ou pedido explícito do usuário), escolha um FPS maior. Se o movimento for baixo, escolha um menor.
4. Amostre uniformemente no FPS escolhido; defina o ID temporal do M-RoPE de cada quadro a partir de seu timestamp em segundos.

O Qwen2.5-VL treina essa lógica implicitamente; na inferência o usuário controla via parâmetro `fps`. Uma sequência de ação de 60 segundos a 4 FPS com 81 tokens por quadro = 19440 tokens, gerenciável em um contexto de 32k.

### Saída estruturada de agente

O treinamento de agente do Qwen2.5-VL mira explicitamente chamadas de ferramenta estruturadas:

```
{
  "tool": "mouse_click",
  "coords": [1024, 512],
  "button": "left",
  "modifier": null
}
```

A análise (parsing) é determinística: `JSON.parse` sobre a saída do modelo. Compare com texto livre "clique em (1024, 512)", que exigia regex e tratamento de ambiguidade. Essa mudança explica por que a pontuação do Qwen2.5-VL no ScreenSpot saltou de 55% no Qwen2-VL para 84%.

```figure
mm-mrope-axes
```

## Use na prática

`code/main.py` implementa:

- Cálculo de posição M-RoPE para uma sequência empacotada misturando texto, patches de imagem e quadros de vídeo.
- Amostrador de FPS dinâmico: dado `(duração, orçamento, nível_movimento)`, escolhe o FPS e emite timestamps de quadros.
- Um analisador de saída JSON de brinquedo estilo Qwen2.5-VL que lida com respostas de chamada de ferramenta com campos de coordenadas.

Execute-o e sinta a diferença ao trocar FPS fixo por FPS dinâmico em um vídeo de 5 minutos.

## Entregue

Esta lição produz `outputs/skill-qwen-vl-pipeline-designer.md`. Dada uma tarefa de vídeo (monitoramento, agente, reconhecimento de ação, acessibilidade), ela emite a configuração do Qwen2.5-VL (orçamento de quadros, estratégia de FPS, flag de atenção em janela, modo de saída de agente) e uma estimativa de latência. Use sempre que implantar um modelo da família Qwen-VL para um produto de vídeo.

## Exercícios

1. Calcule as rotações M-RoPE para um patch em `(t=3, h=5, w=7)` com dimensão oculta 48 (16 por banda, base theta 10000). Mostre os ângulos de rotação para os três primeiros pares em cada banda.

2. Uma gravação de câmera de segurança de 10 minutos a 1 FPS produz quantos quadros? Na resolução 384 com pooling 3x, quantos tokens totais? O contexto padrão de 32k do Qwen2.5-VL dá conta?

3. Escolha o FPS para uma troca de bola no tênis de 30 segundos vs uma demonstração de receita de 30 segundos vs uma gravação de agente de UI de 30 segundos. Justifique cada um com a lógica de FPS dinâmico.

4. O Qwen2.5-VL abandona o Q-Former completamente. Por que uma MLP simples funciona em 2025, mas não em 2023? (Dica: escala de dados e qualidade do codificador.)

5. Analise três saídas JSON de chamada de ferramenta do Qwen2.5-VL em dicionários Python. O que falha para JSON malformado e qual estratégia de recuperação o cookbook do Qwen recomenda?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| M-RoPE | "RoPE multimodal" | Embedding posicional rotativo 3D com bandas temporal, de altura e de largura na dimensão oculta |
| FPS dinâmico | "Amostragem inteligente" | Taxa de amostragem de quadros escolhida por vídeo com base em movimento, duração e orçamento de tokens |
| Codificação de tempo absoluto | "M-RoPE alinhado ao tempo" | IDs de posição temporal definidos pelo timestamp de cada quadro, para que o modelo veja segundos reais, não índice de quadro, sem tokens extras |
| Atenção em janela | "Atenção local" | Autoatenção espacial restrita a janelas pequenas para velocidade; atenção global adicionada periodicamente |
| Saída estruturada de agente | "Modo JSON" | Supervisão nos dados de treinamento ensinando o VLM a emitir JSON analisável com coordenadas e nomes de ferramentas |
| min_pixels / max_pixels | "Limites de resolução" | Controles por requisição do Qwen2.5-VL que limitam a contagem total de pixels e, portanto, de tokens |
| Ancoragem (Grounding) | "Apontar para o objeto" | Emitir coordenadas de caixas delimitadoras como tokens de texto; usado desde o Qwen-VL v1 |

## Leitura complementar

- [Bai et al. — Qwen-VL (arXiv:2308.12966)](https://arxiv.org/abs/2308.12966)
- [Wang et al. — Qwen2-VL (arXiv:2409.12191)](https://arxiv.org/abs/2409.12191)
- [Qwen Team — Qwen2.5-VL Technical Report (arXiv:2502.13923)](https://arxiv.org/abs/2502.13923)
- [Qwen Team — Qwen3-VL (arXiv:2511.21631)](https://arxiv.org/abs/2511.21631)
- [Zhu et al. — InternVL3 (arXiv:2504.10479)](https://arxiv.org/abs/2504.10479)
