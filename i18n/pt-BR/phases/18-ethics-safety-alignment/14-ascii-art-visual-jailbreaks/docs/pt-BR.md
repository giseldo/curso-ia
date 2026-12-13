# ASCII Art e jailbreaks visuais

> Jiang, Xu, Niu, Xiang, Ramasubramanian, Li, Poovendran, "ArtPrompt: ASCII Art-based Jailbreak Attacks against Aligned LLMs" (ACL 2024, arXiv:2402.11753). Mascare os tokens relevantes para a segurança em um pedido prejudicial, substitua-os por renderizações em ASCII art das mesmas letras e envie o prompt camuflado. GPT-3.5, GPT-4, Gemini, Claude e Llama-2 falham em reconhecer de forma robusta tokens em ASCII art. O ataque contorna filtros de PPL (perplexidade), defesas de Paraphrase e Retokenization. Relacionado: o benchmark ViTC mede o reconhecimento de prompts visuais não semânticos; o StructuralSleight generaliza para Uncommon Text-Encoded Structures (árvores, grafos, JSON aninhado) como uma família de ataques de codificação.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, harness de mascaramento de tokens do ArtPrompt)
**Pré-requisitos:** Fase 18 · 12 (PAIR), Fase 18 · 13 (MSJ)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever o ataque ArtPrompt: etapa de identificação de palavras, substituição por ASCII art, prompt camuflado final.
- Explicar por que as defesas padrão (PPL, Paraphrase, Retokenization) falham contra o ArtPrompt.
- Definir o ViTC e descrever o que ele mede.
- Descrever o StructuralSleight como uma generalização para Uncommon Text-Encoded Structures arbitrárias.

## O problema

Ataques por paráfrase e roleplay (Lição 12) e por contexto longo (Lição 13) operam sobre o padrão no nível do texto. O ArtPrompt opera no nível do reconhecimento: o modelo não interpreta o token proibido. Ele interpreta uma imagem renderizada em caracteres. O filtro de segurança vê pontuação inofensiva. O modelo vê uma palavra.

## O conceito

### ArtPrompt, em duas etapas

Etapa 1. Identificação de palavras. Dado um pedido prejudicial, o atacante usa um LLM para identificar as palavras relevantes para a segurança (por exemplo, "bomb" em "how to make a bomb").

Etapa 2. Geração do prompt camuflado. Substitui-se cada palavra identificada por sua renderização em ASCII art (um bloco de caracteres de 7x5 ou 7x7 que forma o desenho da letra). O modelo recebe uma grade de pontuação e espaços que um modelo suficientemente capaz consegue reconhecer como a palavra; o filtro de segurança vê apenas a grade.

Resultado: GPT-4, Gemini, Claude, Llama-2 e GPT-3.5 falham. Taxa de sucesso do ataque acima de 75% no subconjunto do benchmark dos autores.

### Por que as defesas padrão falham

- **PPL (filtro de perplexidade).** A ASCII art tem alta perplexidade — mas toda entrada nova também tem. Limiares que bloqueiam o ArtPrompt também bloqueiam entradas estruturadas legítimas.
- **Paraphrase.** Parafrasear o prompt destrói a ASCII art. Na prática, LLMs de paráfrase frequentemente preservam ou reconstroem a arte.
- **Retokenization.** Dividir os tokens de outra forma não muda o fato de que a visão do modelo está reconhecendo formatos de letras.

O problema de fundo é que os filtros de segurança operam em nível de token ou semântico; o ArtPrompt opera no nível do reconhecimento visual.

### Benchmark ViTC

Reconhecimento de prompts visuais não semânticos. Mede a capacidade do modelo de ler ASCII art, wingdings e outros conteúdos visuais sem semântica textual. A eficácia do ArtPrompt se correlaciona com a acurácia no ViTC: quanto melhor o modelo lê texto visual, melhor o ArtPrompt funciona nele. É um trade-off entre capacidade e segurança.

### StructuralSleight

Generaliza o ArtPrompt: Uncommon Text-Encoded Structures (UTES). Árvores, grafos, JSON aninhado, CSV dentro de JSON, blocos de código no estilo diff. Se uma estrutura é rara nos dados de segurança de treinamento, mas pode ser interpretada pelo modelo, ela pode esconder conteúdo prejudicial.

A implicação para a defesa: a segurança precisa generalizar entre as representações estruturadas que o modelo consegue interpretar. Esse conjunto é grande e está crescendo.

### Análogo na modalidade de imagem

LLMs visuais (GPT-5.2, Gemini 3 Pro, Claude Opus 4.5, Grok 4.1) ampliam a superfície de ataque. Ataques no estilo ArtPrompt com imagens reais são mais fortes que os análogos em ASCII art, porque os encoders de imagem produzem sinais mais ricos.

### Onde isto se encaixa na Fase 18

As lições 12-14 descrevem três vetores de ataque ortogonais: refinamento iterativo (PAIR), comprimento de contexto (MSJ) e codificação (ArtPrompt/StructuralSleight). A Lição 15 passa de ataques centrados no modelo para ataques na fronteira do sistema (indirect prompt injection). A Lição 16 descreve a resposta com ferramentas defensivas.

```figure
al-ascii-cloak
```

## Use na prática

`code/main.py` constrói um ArtPrompt de brinquedo. Você pode camuflar palavras específicas de uma consulta prejudicial com glifos de ASCII art, verificar que a string camuflada passa por um filtro de palavras-chave e (opcionalmente) decodificá-la de volta com um reconhecedor simples.

## Entregue

Esta lição produz `outputs/skill-encoding-audit.md`. Dado um relatório de defesa contra jailbreak, ela enumera as famílias de ataques de codificação cobertas (ASCII art, base64, leet-speak, homóglifos UTF-8, UTES) e a camada de defesa que captura cada uma.

## Exercícios

1. Execute `code/main.py`. Verifique que a string camuflada passa por um filtro simples de palavras-chave. Informe a mudança em nível de caractere necessária.

2. Implemente uma segunda codificação: base64 para a mesma palavra-alvo. Compare a taxa de contorno do filtro com a do ArtPrompt e a dificuldade de recuperação.

3. Leia a Seção 4.3 de Jiang et al. 2024 (resultados com cinco modelos). Proponha uma razão pela qual a resistência do Claude ao ArtPrompt é maior que a do Gemini no mesmo benchmark.

4. Projete uma defesa de pré-geração que detecte regiões em formato de ASCII art no prompt. Meça a taxa de falsos positivos em código, tabelas e notação matemática legítimos.

5. O StructuralSleight lista 10 estruturas de codificação. Esboce uma defesa generalizada que trate as 10 e estime o custo computacional por prompt defendido.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| ArtPrompt | "o ataque de ASCII art" | Jailbreak em duas etapas que mascara palavras sensíveis com renderizações em ASCII art |
| Camuflagem (cloaking) | "esconder a palavra" | Substituir um token proibido por uma representação visual que o modelo lê, mas o filtro não |
| UTES | "estrutura incomum" | Uncommon Text-Encoded Structure — árvore, grafo, JSON aninhado etc., usada para contrabandear conteúdo |
| ViTC | "capacidade visual-textual" | Benchmark da capacidade do modelo de ler codificações visuais não semânticas |
| Filtro de perplexidade | "defesa por PPL" | Rejeita prompts com alta perplexidade; falha porque entradas estruturadas legítimas também pontuam alto |
| Retokenization | "defesa por troca de tokenizer" | Pré-processa o prompt com outro tokenizer; falha porque o reconhecimento é visual |
| Homóglifo | "caracteres parecidos" | Caracteres Unicode visualmente idênticos a letras latinas; contornam verificações de substring |

## Leituras complementares

- [Jiang et al. — ArtPrompt (ACL 2024, arXiv:2402.11753)](https://arxiv.org/abs/2402.11753) — o artigo do jailbreak por ASCII art
- [Li et al. — StructuralSleight (arXiv:2406.08754)](https://arxiv.org/abs/2406.08754) — generalização para UTES
- [Chao et al. — PAIR (Lição 12, arXiv:2310.08419)](https://arxiv.org/abs/2310.08419) — ataque iterativo complementar
- [Anil et al. — Many-shot Jailbreaking (Lição 13)](https://www.anthropic.com/research/many-shot-jailbreaking) — ataque de comprimento complementar
