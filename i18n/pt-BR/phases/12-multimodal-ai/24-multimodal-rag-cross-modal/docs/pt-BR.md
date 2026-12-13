# RAG Multimodal e Recuperação Cross-Modal

> O RAG de documentos nativo em visão é apenas uma fatia. O RAG multimodal em produção vai mais longe — recuperando entre texto, imagens, áudio e vídeo para fluxos como planejamento de viagens ("encontre um brunch vegano silencioso com luz natural"), triagem médica ("qual lesão corresponde a esta foto + estas anotações"), e-commerce ("looks parecidos com esta selfie, no meu tamanho") e serviço de campo ("diagnostique este som de motor mais a foto da peça"). Três levantamentos de 2025 — Abootorabi et al., Mei et al., Zhao et al. — codificaram os subproblemas: recuperação cross-modal, fusão de recuperação, aterramento da geração e avaliação multimodal. Esta lição percorre os levantamentos e projeta um pipeline de produção.

**Tipo:** Construir
**Linguagens:** Python (stdlib, recuperador cross-modal com fusão + gerador aterrado), TypeScript
**Pré-requisitos:** Phase 12 · 23 (ColPali), Phase 11 (RAG basics)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Projetar recuperação cross-modal: texto → imagem, imagem → texto, áudio → vídeo, etc.
- Comparar três estratégias de fusão: fusão de pontuações (score fusion), fusão baseada em atenção e fusão MoE.
- Explicar o aterramento da geração: como é "citar suas fontes" quando as fontes são uma mistura de modalidades.
- Nomear os três levantamentos canônicos de RAG multimodal de 2025 e sua taxonomia de subproblemas.

## O problema

O RAG de modalidade única é um padrão resolvido: gere embedding da consulta, gere embeddings dos blocos, recupere e insira no LLM. O RAG multimodal exige:

1. Múltiplas cabeças de recuperação (cada modalidade precisa de embeddings em um espaço compatível).
2. Fusão dos resultados de recuperação entre modalidades.
3. Aterramento da geração que cite fontes entre modalidades.
4. Métricas de avaliação que cubram o sinal cross-modal.

Os levantamentos de 2025 chegam todos à mesma taxonomia.

## O conceito

### Recuperação cross-modal

Recuperar documentos da modalidade B dada uma consulta da modalidade A. Três padrões:

1. Espaço de embedding compartilhado. CLIP e CLAP produzem embeddings de texto + imagem / texto + áudio em um espaço compartilhado. A similaridade do cosseno entre modalidades funciona diretamente. Limitado a pares treinados com CLIP.

2. Encoder por modalidade + tradução. Encoder de texto + encoder de imagem + um pequeno módulo tradutor mapeando entre espaços. Sen2Sen de Gupta et al. e outros designs de 2024. Flexível, mas adiciona complexidade.

3. VLM como encoder. Use os estados ocultos de um VLM como representação de recuperação. Qualquer modalidade que o VLM suporte funciona. Qualidade maior, mais caro.

Escolha: CLIP / SigLIP 2 para texto+imagem; CLAP para texto+áudio; estados ocultos de VLM para cross-modal com qualidade de fronteira.

### Estratégias de fusão

Você recuperou 10 resultados: 5 imagens, 3 passagens de texto, 2 clipes de áudio. Como combinar?

Fusão de pontuações (mais barata). Cada modalidade tem seu próprio recuperador e cada um retorna pontuações. Normalize as pontuações dentro da modalidade e some. Simples e frequentemente funciona.

Fusão baseada em atenção. Concatene todos os itens recuperados e deixe uma pequena rede de atenção ponderá-los. Precisa de treinamento.

Fusão MoE. Uma rede de roteamento (gating) direciona para especialistas específicos de modalidade. Diferentes tipos de consulta roteiam de forma diferente — uma pergunta visual dá peso maior às imagens.

Padrão de produção: fusão de pontuações com um leve viés para a modalidade dominante da consulta. Evolua para MoE se testes A/B mostrarem ganhos claros no seu domínio.

### Aterramento da geração

O LLM deve citar qual item recuperado fundamentou cada afirmação. Para multimodal:

- Fonte de texto: citação padrão `[1]`.
- Fonte de imagem: `[img 3]` com uma legenda curta.
- Áudio: `[audio 2 at 0:34]`.

Treine o gerador com dados conscientes de aterramento: cada afirmação no alvo de treinamento é marcada com o índice da fonte. Na inferência, o modelo emite citações naturalmente.

### Os levantamentos de 2025

Abootorabi et al. (arXiv:2502.08826, "Ask in Any Modality"): taxonomia para RAG multimodal. Cobre recuperação, fusão e geração. Cobertura mais ampla.

Mei et al. (arXiv:2504.08748, "A Survey of Multimodal RAG"): foca em benchmarks de subtarefas e modos de falha. Útil para design de avaliação.

Zhao et al. (arXiv:2503.18016): levantamento focado em visão. Forte em trabalhos da família ColPali.

Ler os três entrega o estado da arte da primavera de 2025. A maioria dos subproblemas ainda está em aberto.

### MuRAG — o artigo fundamental

O MuRAG (Chen et al., 2022) foi o primeiro RAG multimodal. Recuperou imagem + texto de uma base de conhecimento multimodal e gerou respostas. Mostrou viabilidade antes da onda de VLMs. Sistemas modernos (REACT, VisRAG, M3DocRAG) constroem sobre ele.

### Um exemplo de planejador de viagens em produção

Consulta: "encontre um brunch vegano silencioso com luz natural."

Pipeline:

1. Decompor a consulta. "silencioso" → palavra-chave de áudio/avaliação; "brunch vegano" → item de cardápio; "luz natural" → característica de imagem.
2. Recuperar por modalidade:
   - Recuperação de texto em avaliações: "brunch vegano, ambiente silencioso."
   - Recuperação de imagem em fotos de restaurantes: "luz natural, arejado."
   - Recuperação de áudio em clipes de som ambiente: "baixo decibel, sem música."
3. Fundir pontuações. Cada restaurante recebe uma pontuação composta.
4. Restaurantes top-k → gerador VLM com todas as evidências → resposta com citações.

Isso vai muito além do text-RAG. Cada modalidade adiciona sinal que o texto sozinho perde.

### RAG multimodal agêntico

Múltiplos saltos (multi-hop): se a primeira recuperação não retornar respostas de alta confiança, o LLM reformula e recupera novamente. Padrões de RAG agêntico da Fase 14 se aplicam aqui. Exemplos:

- Recuperar top-10 inicial → LLM pede "barulhento demais, filtre para <40 dB" → recuperar novamente.
- Recuperar imagens → LLM vê que uma tem um cardápio → recuperar o texto do cardápio → responder.

Adiciona complexidade, mas resolve consultas que a recuperação em único disparo não consegue.

### Avaliação

A avaliação cross-modal ainda é imatura. Proxies comuns:

- Recall@k por modalidade.
- Acurácia do top-k fundido.
- Satisfação ponta a ponta julgada por humanos.
- Específica da tarefa (reservas concluídas, compras realizadas).

Nenhum benchmark padrão cobre todas as modalidades. A maioria dos artigos avalia em tarefas específicas de domínio.

```figure
contrastive-matrix
```

## Use na prática

`code/main.py`:

- Três recuperadores simulados (texto, imagem, áudio) operando em um corpus compartilhado de restaurantes.
- Fusão de pontuações que combina pontuações de modalidades com pesos configuráveis.
- Um stub de gerador que emite uma resposta final com citações.
- Um loop agêntico simples que reformula a consulta se a confiança estiver baixa.

## Entregue

Esta lição produz `outputs/skill-multimodal-rag-designer.md`. Dada uma especificação de produto com um fluxo de consulta multimodal, projeta recuperadores, fusão, gerador e avaliação.

## Exercícios

1. Proponha um RAG multimodal de triagem médica: consulta = foto da lesão + sintomas em texto. Quais modalidades recuperam de qual base de conhecimento?

2. A fusão de pontuações é uma soma ponderada simples. Qual modo de falha ela tem que a fusão MoE evita?

3. Leia a taxonomia de Abootorabi et al. (Seção 3). Quais são os três subproblemas canônicos e como eles se mapeiam para o produto escolhido por você?

4. Projete uma especificação de avaliação para um RAG multimodal planejador de viagens. Quais métricas cobrem recall de imagem, recall de áudio e correção composta?

5. O RAG agêntico multi-hop tem uma taxa de latência por ida e volta. Em qual dificuldade de consulta o ganho de acurácia justifica a latência?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Recuperação cross-modal | "Consultar uma modalidade, recuperar outra" | Consulta em texto recupera imagens; consulta em imagem recupera texto; exige espaço compartilhado ou tradutor |
| Fusão de pontuações | "Combinar pontuações" | Soma ponderada das pontuações de recuperação por modalidade; fusão mais simples |
| Fusão MoE | "Especialistas roteados por modalidade" | Rede de roteamento escolhe em quais pontuações de modalidade confiar por consulta |
| Geração aterrada | "Cite suas fontes" | Cada afirmação na resposta marcada com o índice da fonte |
| MuRAG | "Primeiro RAG multimodal" | Artigo de 2022 que estabeleceu o padrão de RAG multimodal |
| Multi-hop agêntico | "Reformular e tentar de novo" | O LLM reconsulta os recuperadores quando a confiança da primeira passagem é baixa |

## Leitura complementar

- [Abootorabi et al. — Ask in Any Modality (arXiv:2502.08826)](https://arxiv.org/abs/2502.08826)
- [Mei et al. — A Survey of Multimodal RAG (arXiv:2504.08748)](https://arxiv.org/abs/2504.08748)
- [Zhao et al. — Vision RAG Survey (arXiv:2503.18016)](https://arxiv.org/abs/2503.18016)
- [Chen et al. — MuRAG (arXiv:2210.02928)](https://arxiv.org/abs/2210.02928)
- [Liu et al. — REACT (arXiv:2301.10382)](https://arxiv.org/abs/2301.10382)
