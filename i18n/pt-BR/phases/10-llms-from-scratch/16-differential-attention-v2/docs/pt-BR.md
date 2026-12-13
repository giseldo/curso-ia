# Atenção Diferencial (V2)

> A atenção softmax espalha uma pequena quantidade de probabilidade sobre cada token não correspondente. Ao longo de 100k tokens, esse ruído se acumula e abafa o sinal. O Differential Transformer (Ye et al., ICLR 2025) resolve isso calculando a atenção como a diferença entre dois softmaxes, subtraindo o piso de ruído compartilhado. O DIFF V2 (Microsoft, janeiro de 2026) é a reescrita para a stack de produção: igualando a latência de decodificação ao Transformer de linha de base, sem kernels customizados, compatível com FlashAttention. Esta lição vai da V1 à V2 ponta a ponta, com uma implementação didática funcional da operação de diferença que você pode executar em Python stdlib.

**Tipo:** Build
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Fase 7 · 02 (autoatenção), Fase 7 · 15 (variantes de atenção), Fase 10 · 14 (guia de arquitetura)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enunciar com precisão por que a atenção softmax tem um piso de ruído e por que ele cresce com o comprimento do contexto.
- Derivar a fórmula da atenção diferencial e explicar por que a subtração cancela o componente de ruído compartilhado enquanto preserva o sinal.
- Percorrer o diff da V1 para a V2: o que ficou mais rápido, o que ficou mais simples, o que ficou mais estável e por que cada mudança foi necessária para o pré-treinamento em produção.
- Implementar atenção diferencial do zero em Python puro e verificar empiricamente a propriedade de cancelamento de ruído em uma query sintética de sinal mais ruído.

## O problema

A atenção softmax padrão tem uma propriedade matemática que se transforma em uma dor de cabeça operacional em escala. Para uma query `q`, os pesos de atenção são `softmax(qK^T / sqrt(d))`. O softmax nunca consegue produzir zeros exatos: todo token não correspondente recebe alguma massa positiva. Essa massa residual é ruído, e ela escala com o comprimento do contexto. Em 128k tokens, mesmo que cada token não correspondente receba apenas 0,0001% da probabilidade, 127.999 deles combinados contribuem com cerca de 13% do total. O modelo precisa aprender a contornar um piso de ruído que cresce com o contexto.

Empiricamente, isso aparece como interferência entre cabeças de atenção: citações alucinadas em RAG de contexto longo, falhas de "perdido no meio" (lost-in-the-middle) em tarefas de recuperação de 100k tokens e degradação sutil de acurácia em benchmarks de agulha no palheiro acima de 32k. O paper do Differential Transformer (arXiv:2410.05258, ICLR 2025) mediu a diferença: os DIFF Transformers atingiram menor perplexidade, maior acurácia em contexto longo e menos alucinações do que linhas de base do mesmo tamanho.

O DIFF V1 tinha três problemas que o mantinham fora dos pipelines de pré-treinamento de fronteira. Seu cache de valores precisava ser carregado duas vezes por passo de decodificação, ele exigia kernels CUDA customizados que quebravam a compatibilidade com o FlashAttention, e seu RMSNorm por cabeça desestabilizava o treinamento longo em escala acima de 70B. O DIFF V2 (blog unilm da Microsoft, 20 de janeiro de 2026) corrigiu todos os três. Esta lição percorre ambas as versões, constrói o operador de diferença e faz o benchmark do cancelamento de ruído em uma query didática.

## O conceito

### O piso de ruído do softmax

Para uma query `q` e chaves `K = [k_1, ..., k_N]`, os pesos de atenção são:

```math
w_i = \frac{\exp(q \cdot k_i / \sqrt{d})}{\sum_j \exp(q \cdot k_j / \sqrt{d})}
```

Nenhum `w_i` é jamais zero. Se `k_i` não tem nenhuma relação com `q`, a pontuação `q . k_i` não é 0 — ela flutua em torno de zero com variância `||q||^2 / d`. Após a normalização softmax, cada token não relacionado ainda contribui com `O(1/N)` para a soma ponderada. A contribuição total dos tokens não relacionados é `O((N-1)/N) = O(1)` — não é uma quantidade pequena.

O que o modelo deseja é algo como um top-k rígido: peso alto nos tokens correspondentes, peso próximo de zero em todo o resto. O softmax é suave demais para fazer isso diretamente.

### A ideia diferencial

Divida as projeções Q e K de cada cabeça em duas: $Q = (Q_1, Q_2)$ e $K = (K_1, K_2)$. Calcule dois mapas de atenção:

```math
\begin{aligned}
A_1 &= \mathop{\mathrm{softmax}}(Q_1 K_1^T / \sqrt{d}) \\
A_2 &= \mathop{\mathrm{softmax}}(Q_2 K_2^T / \sqrt{d})
\end{aligned}
```

Saída:

```math
\mathop{\mathrm{DiffAttn}} = (A_1 - \lambda \cdot A_2) V
```

A subtração cancela qualquer distribuição de ruído que os dois mapas compartilhem. Se ambos os mapas têm peso aproximadamente uniforme nos 127k tokens não relacionados (o que terão, na inicialização aleatória), eles se cancelam. O sinal — peso acentuado nos poucos tokens realmente relevantes — só se cancela se aparecer em ambos os mapas na mesma magnitude, o que não acontecerá depois que o modelo treinar.

`lambda` é um escalar aprendível por cabeça, parametrizado como `lambda = exp(lambda_q1 dot lambda_k1) - exp(lambda_q2 dot lambda_k2) + lambda_init`. Ele pode ser negativo. `lambda_init` tem como padrão um número positivo pequeno como 0,8.

### Por que isso equivale a cancelamento de ruído em fones

Pense em dois microfones ruidosos gravando a mesma voz. Ambos captam o locutor mais o ruído de fundo correlacionado. Subtraia um do outro e o ruído compartilhado desaparece. A voz sobrevive porque os dois sinais diferem em fase ou amplitude o suficiente para evitar o cancelamento total. O `lambda` por cabeça aprende exatamente esse equilíbrio.

### V1 vs V2: o diff

A V1 mantinha a contagem de parâmetros igual à do Transformer de linha de base. Para obter duas queries por cabeça, ela dividia a dimensão da cabeça pela metade. Isso custava expressividade da cabeça e — mais dolorosamente — dividia pela metade o cache de valores por cabeça. A decodificação precisava carregar o cache de valores duas vezes por passo (uma vez por ramo softmax). Resultado: decodificação mais lenta que a linha de base, apesar de igualar a contagem de parâmetros.

A V2 dobra o número de cabeças de query e mantém as cabeças KV iguais (pegando parâmetros emprestados da up-projection). A dimensão da cabeça permanece a mesma da linha de base. Após a subtração, a dimensão extra é projetada de volta para baixo para corresponder à projeção $O_W$ do Transformer de linha de base. Três coisas acontecem ao mesmo tempo:

1. A velocidade de decodificação iguala a da linha de base (o KV cache é carregado uma única vez).
2. O FlashAttention roda sem alterações (sem kernel customizado).
3. A intensidade aritmética na decodificação aumenta (mais computação por byte carregado da HBM).

A V2 também remove o RMSNorm por cabeça que a V1 usava para estabilizar a subtração. Em escalas de pré-treinamento da classe 70B, esse RMSNorm desestabilizava o treinamento tardio. A V2 o substitui por um esquema de inicialização mais simples que mantém o treinamento estável sem o módulo extra.

### Quando recorrer a ela

| Carga de trabalho | Benefício |
|-------------------|-----------|
| RAG de contexto longo (64k+) | Mapas de atenção mais limpos, menos citações alucinadas |
| Benchmarks de agulha no palheiro | Ganho substancial de acurácia acima de 32k |
| QA multi-documento | Menos interferência entre documentos |
| Autocompletar de código em 8k | Marginal, não vale a mudança de arquitetura |
| Chat curto (< 4k) | Essencialmente indistinguível da linha de base |

O valor cresce com o comprimento do contexto. Em 4k tokens o piso de ruído é pequeno o suficiente para que a atenção padrão seja satisfatória. Em 128k ele está prejudicando você.

### Como ela se combina com outros botões de 2026

| Recurso | Compatível com DIFF V2? |
|---------|-------------------------|
| GQA | Sim (V2 aumenta cabeças Q, não cabeças KV) |
| MLA (DeepSeek) | Sim em princípio, nenhum paper publicado combinando ambos |
| MoE | Sim (a atenção é independente do bloco MLP) |
| RoPE | Sim (inalterado) |
| YaRN / escalonamento de contexto longo | Sim (exatamente onde o DIFF mais ajuda) |
| FlashAttention | Sim na V2 (era não na V1) |
| Decodificação especulativa | Sim (a mudança de atenção é invisível ao loop de spec-decode) |

```figure
differential-attention
```

## Construa na prática

`code/main.py` implementa atenção diferencial em Python puro. Uma query didática com estrutura conhecida de sinal mais ruído permite medir a razão de cancelamento de ruído diretamente.

### Passo 1: atenção softmax padrão

Operações de matriz em stdlib: listas de listas, multiplicação de matrizes manual, softmax com subtração do máximo para estabilidade numérica.

```python
def softmax(row):
    m = max(row)
    exps = [math.exp(x - m) for x in row]
    s = sum(exps)
    return [e / s for e in exps]
```

### Passo 2: dividir Q e K em duas metades

Estilo V1: dividir a dimensão da cabeça pela metade. Estilo V2: manter a dimensão da cabeça e dobrar o número de cabeças. A implementação didática usa o estilo V1 pela clareza pedagógica — a matemática é idêntica, apenas a contabilidade difere.

### Passo 3: dois ramos softmax + subtração

```python
A1 = [softmax([dot(q1, k) / scale for k in K1]) for q1 in Q1]
A2 = [softmax([dot(q2, k) / scale for k in K2]) for q2 in Q2]
diff_weights = [[a1 - lam * a2 for a1, a2 in zip(r1, r2)] for r1, r2 in zip(A1, A2)]
out = [[sum(w * v[j] for w, v in zip(row, V)) for j in range(d_v)] for row in diff_weights]
```

Nota: os pesos de saída podem ser negativos. Tudo bem — o cache de valores ainda lida com contribuições com sinal. A projeção V subsequente absorve o sinal.

### Passo 4: medição do cancelamento de ruído

Construa uma sequência sintética de comprimento 1024. Coloque o token de sinal em uma posição conhecida, preencha o resto com ruído. Calcule (a) o peso de atenção softmax padrão na posição do sinal e (b) o peso de atenção diferencial. Meça a razão sinal-ruído em cada um. A atenção DIFF produz de forma confiável uma razão sinal-ruído maior por um fator de 3x-10x dependendo de quanto os dois ramos foram treinados para diferir.

### Passo 5: contabilidade de parâmetros V1 vs V2

Dada uma configuração (hidden=4096, heads=32, d_head=128), imprima:

- Transformer linha de base: Q, K, V cada um de tamanho `hidden * hidden`, MLP em 4 * hidden.
- DIFF V1: Q, K cada um de tamanho `hidden * hidden`, V de tamanho `hidden * hidden` (inalterado), dimensão da cabeça dividida ao meio internamente. Adiciona parâmetros `lambda` por cabeça $(O(\text{heads} \cdot d_{\text{head}}))$.
- DIFF V2: Q de tamanho `2 * hidden * hidden`, K de tamanho `hidden * hidden`, V de tamanho `hidden * hidden`. Dimensão extra projetada de volta para baixo antes de $O_W$. Adiciona os mesmos parâmetros `lambda`.

O programa didático mede o custo extra de parâmetros para a V2 (aproximadamente `hidden * hidden` extra por bloco de atenção) e o imprime.

## Use na prática

O DIFF V2 ainda não vem habilitado em todo servidor de inferência em produção em abril de 2026, mas a integração está em andamento no vLLM e no SGLang. Enquanto isso, o padrão aparece em:

- Modelos internos de produção de contexto longo da Microsoft.
- Replicações de pesquisa em várias execuções de treinamento de modelos abertos visando contexto acima de 256k.
- Arquiteturas híbridas que combinam atenção DIFF com atenção por janela deslizante em camadas alternadas.

Quando você recorreria a isso em 2026:

- Treinando um novo modelo do zero visando contexto efetivo de 64k+. Adicione atenção diferencial desde o início; retreinar depois é caro.
- Fazendo fine-tuning de um modelo de contexto longo onde falhas de "perdido no meio" dominam sua avaliação. Um LoRA nas projeções Q pode aproximar a estrutura DIFF.

Quando você não recorreria:

- Você está servindo um modelo denso pré-treinado com desempenho estável em contexto longo. O custo de retreinamento raramente se paga em pesos existentes.
- Seu contexto é sempre menor que 16k. O piso de ruído é desprezível.

## Entregue

Esta lição produz `outputs/skill-diff-attention-integrator.md`. Dada uma arquitetura de modelo, comprimento de contexto alvo, perfil de alucinação e orçamento de treinamento, ela produz um plano de integração para adicionar atenção diferencial a uma nova execução de pré-treinamento ou fine-tuning com LoRA.

## Exercícios

1. Execute `code/main.py`. Verifique se a razão sinal-ruído reportada para a atenção diferencial é maior do que a atenção softmax padrão na query sintética. Varie a amplitude do ruído e mostre o ponto de cruzamento onde a atenção padrão se torna inutilizável.

2. Calcule o delta na contagem de parâmetros da linha de base para o DIFF V1 e da linha de base para o DIFF V2 para um modelo da classe 7B (hidden=4096, heads=32, d_head=128, 32 camadas). Mostre quais componentes ganharam parâmetros e quais permaneceram iguais.

3. Leia a Seção 3 do paper do DIFF V1 (arXiv:2410.05258) e a Seção 2 do blog da Microsoft sobre DIFF V2 no Hugging Face. Em duas frases, explique por que o RMSNorm por cabeça da V1 era necessário e por que a V2 pôde removê-lo sem causar divergência no treinamento.

4. Implemente uma ablação: calcule a atenção diferencial com `lambda = 0` (apenas o primeiro softmax puro) e `lambda = 1` (subtração completa). Na query sintética, meça como a razão sinal-ruído muda ao longo da varredura. Identifique o `lambda` que maximiza a razão sinal-ruído.

5. Estenda o programa didático para GQA + DIFF V2. Escolha 8 cabeças KV e 32 cabeças Q. Mostre que o tamanho do KV cache corresponde ao de um modelo GQA de linha de base com a mesma configuração (8, 32).

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Atenção diferencial | "Dois softmaxes um menos o outro" | Divide Q e K em duas metades, calcula dois mapas softmax, subtrai o segundo (escalado por $\lambda$) do primeiro e depois multiplica por V |
| Piso de ruído | "A cauda não-zero do softmax" | O peso $O(1/N)$ que o softmax coloca em cada token não relacionado, que soma $O(1)$ ao longo de contextos longos |
| lambda | "A escala da subtração" | Escalar aprendível por cabeça parametrizado como `exp(lq1.lk1) - exp(lq2.lk2) + lambda_init`; pode ser negativo |
| DIFF V1 | "A versão do ICLR 2025" | Differential Transformer original; divide a dimensão da cabeça pela metade para preservar contagem de parâmetros, precisa de kernel customizado, decodificação mais lenta |
| DIFF V2 | "A correção de janeiro de 2026" | Dobra as cabeças Q mantendo as cabeças KV; iguala a velocidade de decodificação da linha de base e funciona com FlashAttention |
| RMSNorm por cabeça | "O estabilizador da V1" | Norm extra que a V1 aplicava após a diferença; a V2 o removeu para evitar instabilidade tardia no treinamento |
| Razão sinal-ruído | "Quanta atenção é desperdiçada" | Razão do peso na posição do sinal verdadeiro pelo peso médio em posições não relacionadas |
| Perdido no meio (Lost in the middle) | "Modo de falha em contexto longo" | Fenômeno empírico onde a acurácia de recuperação cai para documentos no meio de um contexto longo — a atenção DIFF reduz isso |
| Intensidade aritmética | "FLOPs por byte carregado" | Razão que a V2 aumentou na decodificação ao dobrar queries por carregamento de KV; importante para decodificação limitada por memória |

## Leitura complementar

- [Ye et al. — Differential Transformer (arXiv:2410.05258, ICLR 2025)](https://arxiv.org/abs/2410.05258) — o paper original com teoria de cancelamento de ruído e ablações de contexto longo
- [Microsoft unilm — Differential Transformer V2 (Hugging Face blog, January 2026)](https://huggingface.co/blog/microsoft/diff-attn-v2) — a reescrita para stack de produção, igualando decodificação de linha de base, compatível com FlashAttention
- [Understanding Differential Transformer Unchains Pretrained Self-Attentions (arXiv:2505.16333)](https://arxiv.org/abs/2505.16333) — análise teórica de por que a subtração recupera a estrutura de atenção pré-treinada
- [Shared DIFF Transformer (arXiv:2501.17900)](https://arxiv.org/html/2501.17900) — variante com compartilhamento de parâmetros
- [Vaswani et al. — Attention Is All You Need (arXiv:1706.03762)](https://arxiv.org/abs/1706.03762) — o Transformer de linha de base do qual o DIFF subtrai
- [Liu et al. — Lost in the Middle (arXiv:2307.03172)](https://arxiv.org/abs/2307.03172) — o benchmark de contexto longo que a atenção DIFF visa resolver
