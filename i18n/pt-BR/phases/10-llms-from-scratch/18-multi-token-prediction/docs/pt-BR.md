# Predição Multi-Token (MTP)

> Todo LLM autorregressivo do GPT-2 ao Llama 3 treina com uma única função de perda por posição: prever o próximo token. O DeepSeek-V3 adicionou uma segunda perda por posição: prever o token seguinte a esse. Os 14B de parâmetros extras (em um modelo de 671B) foram destilados de volta para o modelo principal por meio do fluxo de gradientes, e os heads MTP treinados foram reaproveitados na inferência como rascunhos de decodificação especulativa com mais de 80% de aceitação. Uma vazão de geração 1,8× maior veio de graça. Esta lição constrói o módulo MTP sequencial a partir do relatório técnico da DeepSeek, calcula a perda e o layout de parâmetros do head compartilhado e explica por que o MTP mantém a cadeia causal enquanto o MTP paralelo original de Gloeckle et al. a quebrava.

**Tipo:** Build
**Linguagens:** Python (stdlib), Rust
**Pré-requisitos:** Fase 10 · 04 (pré-treinando um mini GPT), Fase 10 · 15 (decodificação especulativa)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enunciar o objetivo de treinamento MTP e derivar a perda conjunta através das profundidades de predição.
- Explicar a diferença entre os heads MTP paralelos de Gloeckle et al. (2024) e os módulos MTP sequenciais do DeepSeek-V3 e por que o design sequencial preserva a cadeia causal.
- Calcular a sobrecarga de parâmetros e memória de adicionar módulos MTP a uma execução de pré-treinamento.
- Implementar um módulo MTP do zero: o embedding compartilhado, o bloco transformer por profundidade, a projeção e o head de saída compartilhado.

## O problema

A predição do próximo token é o objetivo padrão de treinamento de LLMs. Cada estado oculto é supervisionado para prever exatamente uma coisa: o token imediatamente seguinte. Esse é um sinal surpreendentemente fraco. A maior parte da informação em uma sequência se estende além de um token — estrutura, coerência, factualidade, fluxo aritmético. O modelo precisa aprender isso acumulando muitos sinais de um token ao longo de trilhões de tokens.

O MTP pergunta: e se cada estado oculto fosse supervisionado para prever múltiplos tokens futuros de uma vez? Gloeckle et al. (Meta, 2024) mostraram que isso ajuda. A implementação deles colocou vários heads de saída independentes no topo do backbone, cada um prevendo um deslocamento diferente. Paralelo, simples, mas os heads viam o mesmo estado oculto sem nenhum refinamento hierárquico — e as predições não se encadeavam causalmente, então não podiam ser usadas para decodificação especulativa.

O DeepSeek-V3 (dezembro de 2024) reprojetou o MTP como módulos sequenciais que mantêm a cadeia causal em cada profundidade de predição. O modelo prevê `t+1` a partir de `h_i^(0)`, depois prevê `t+2` a partir de um novo estado oculto `h_i^(1)` que combinou `h_i^(0)` com o embedding `E(t+1)`, e assim por diante. Cada profundidade é seu próprio pequeno bloco transformer. O embedding compartilhado e o head de saída compartilhado mantêm a sobrecarga de parâmetros modesta. Na escala do DeepSeek-V3, 14B de parâmetros extras nos módulos MTP sobre 671B de pesos do modelo principal. Essa sobrecarga de 2% comprou sinais de treinamento mais densos E um rascunho pronto de decodificação especulativa na inferência.

Esta lição constrói um único módulo MTP e a perda de profundidade D do zero. A matemática é limpa. A implementação tem 150 linhas.

## O conceito

### A receita do MTP sequencial

O DeepSeek-V3 adiciona `D` módulos MTP no topo do modelo principal. O modelo principal prevê `t_{i+1}`. Cada módulo `k` (para `k = 1..D`) prevê o token `k` passos adiante, `t_{i+k+1}`, dado um prefixo até a posição `i`.

O módulo `k` consiste em:

- Um bloco transformer `T_k` com sua própria atenção e MLP.
- Uma matriz de projeção `M_k` que combina o estado oculto da profundidade anterior com o embedding do token verdadeiro da próxima profundidade.
- O embedding compartilhado `E` (o mesmo do modelo principal).
- O head de saída compartilhado `Out` (o mesmo do modelo principal).

No treinamento, para um prefixo até a posição `i`, o estado oculto por profundidade é:

```math
\begin{aligned}
h_i^{(0)} &= \text{main model backbone at position } i \\
h_i^{(k)} &= T_k\Big( M_k \cdot \mathop{\mathrm{concat}}\big(\mathop{\mathrm{RMSNorm}}(h_i^{(k-1)}), \mathop{\mathrm{RMSNorm}}(E(t_{i+k}))\big) \Big) \quad \text{for } k \ge 1
\end{aligned}
```

A predição por profundidade é:

```math
\text{logits}_{i+k+1} = \mathop{\mathrm{Out}}(h_i^{(k)}) \quad \text{for } k = 1, \ldots, D
```

A perda por profundidade é a entropia cruzada contra o verdadeiro `t_{i+k+1}`:

```math
L_k = \mathop{\mathrm{CE}}(\text{logits}_{i+k+1}, t_{i+k+1})
```

A perda conjunta através das profundidades:

```math
L_{\text{MTP}} = \frac{\lambda}{D} \sum_{k=1}^{D} L_k
```

`lambda` é um pequeno fator de ponderação — o DeepSeek-V3 usa 0,3 nos primeiros 10% do treinamento e 0,1 depois. A perda total de treinamento é `L_main + L_MTP`.

### Por que sequencial, não paralelo

O MTP paralelo original de Gloeckle tinha D heads de saída, cada um aplicado diretamente a `h_i^(0)`. Cada head prevê `t_{i+k}` a partir do mesmo estado oculto do backbone. Isso treina bem, mas as predições não são condicionadas umas nas outras. Você não pode usar a saída do `head_1` para ajudar o `head_2` — os heads disparam em paralelo.

O design sequencial do DeepSeek-V3 constrói `h_i^(k)` a partir de `h_i^(k-1)` mais o embedding real do próximo token `E(t_{i+k})`. Isso preserva a cadeia causal: para prever `t_{i+k+1}`, o módulo na profundidade `k` vê o que estava em `t_{i+k}`. Isso é estruturalmente idêntico a como um decodificador autorregressivo consome sua própria saída, o que torna os módulos MTP diretamente utilizáveis como rascunhadores de decodificação especulativa.

Na inferência: alimente `h_i^(k-1)` e o `t_{i+k}` rascunhado no módulo `k`, obtenha uma predição para `t_{i+k+1}`. Repita. Isso é exatamente um rascunho estilo EAGLE, usando o módulo MTP treinado como a rede de rascunho. O DeepSeek-V3 relata mais de 80% de aceitação no primeiro módulo MTP e ~1,8× de aceleração.

### Contabilidade de parâmetros

Para um modelo com dimensão oculta `h` e vocabulário `V`:

- Modelo principal: bilhões de parâmetros, mais um head de saída de tamanho `V * h`.
- Head de saída compartilhado: reutiliza o head do modelo principal. Sem parâmetros extras.
- Embedding compartilhado: reutiliza o embedding do modelo principal. Sem parâmetros extras.
- Por módulo MTP:
  - Projeção `M_k`: `(2h) * h = 2h^2`.
  - Bloco transformer `T_k`: atenção (`4h^2` para MHA) mais MLP (tipicamente `8h^2` para SwiGLU com razão 8/3). Cerca de `12h^2` por bloco.

Total extra por módulo: `~14h^2`. Para o `h = 7168` do DeepSeek-V3, D = 1 módulo: `~14 * 7168^2 = ~720M` parâmetros no papel. O DeepSeek-V3 reporta 14B — a diferença se deve principalmente às camadas de especialistas que também são MoE no módulo MTP.

### O retorno da decodificação especulativa

Durante o pré-treinamento, os módulos MTP desaceleram o treinamento em cerca de 10% (mais computação de forward, perda extra). O retorno é duplo:

1. Sinal de treinamento mais denso. Cada estado oculto vê D+1 alvos de supervisão. Efeito medido em MMLU, GSM8K, MATH, HumanEval: melhorias consistentes de alguns pontos percentuais nas ablações do DeepSeek-V3.

2. Rascunho gratuito de decodificação especulativa na inferência. O módulo MTP já está treinado para prever os próximos tokens. Reaproveitado como rede de rascunho, ele entrega taxas de aceitação de 80%+. Nesse nível, a decodificação especulativa com N=3 ou N=5 dá 1,8× de vazão. O custo de 10% no tempo de treinamento se paga na primeira vez que você executa inferência.

### Relação com o EAGLE

O EAGLE treina um pequeno modelo de rascunho SEPARADAMENTE após o pré-treinamento. O MTP embute o rascunho no pré-treinamento. As duas abordagens convergem para taxas de aceitação semelhantes, mas por pipelines diferentes:

| Dimensão | EAGLE-3 | MTP (DeepSeek-V3) |
|----------|---------|-------------------|
| Quando é treinado | Pós-pré-treinamento | Durante o pré-treinamento |
| Retrocompatível com pesos existentes | Sim | Não (precisa retreinar) |
| Parâmetros do rascunho | 1-2 camadas transformer | 1 bloco transformer + projeção |
| Taxa de aceitação | 0.88-0.92 | 0.80+ na profundidade 1 |
| Benefício além da aceleração | Apenas decodificação especulativa | Sinal de treinamento mais denso + aceleração |

```figure
multi-token-predict
```

## Construa na prática

`code/main.py` constrói um único módulo MTP ponta a ponta: embedding compartilhado, projeção, bloco transformer, head de saída compartilhado. Em seguida, calcula a perda de entropia cruzada por profundidade em uma sequência sintética curta e imprime a contagem de parâmetros por componente. Um vocabulário didático de 32 tokens mantém os números legíveis.

### Passo 1: tabela de embedding compartilhada

Uma única tabela `vocab_size x hidden` é usada pelo modelo principal E por todo módulo MTP em cada profundidade. Não é uma segunda cópia — é literalmente o mesmo tensor.

### Passo 2: a combinação por profundidade

```python
def combine(prev_hidden, next_token_embed, M_k):
    # concatena ao longo da dimensão de features e projeta para hidden
    concat = rms_norm(prev_hidden) + rms_norm(next_token_embed)  # substituto por adição vetorial
    projected = matvec(M_k, concat)
    return projected
```

O DeepSeek-V3 real concatena os dois vetores normalizados com RMSNorm para `[2h]` e projeta com uma matriz `h x 2h`. O código didático usa adição vetorial para brevidade em stdlib.

### Passo 3: o bloco transformer na profundidade k

Autoatenção mais MLP. No código didático, um bloco de atenção linear de uma camada e um MLP SwiGLU mantêm a estrutura visível sem numpy.

### Passo 4: o head de saída compartilhado

Reutiliza a projeção de saída do modelo principal. Logits sobre o vocabulário.

### Passo 5: perda por profundidade

Entropia cruzada de `softmax(logits)` contra o token verdadeiro no deslocamento `k+1`. Agregue através das profundidades com o fator de escala `lambda / D`.

### Passo 6: contabilidade de parâmetros

Imprima a contagem total de parâmetros, a contagem compartilhada (embedding, head) e a contagem extra por módulo. Mostre a razão entre o extra do MTP e o tamanho do modelo principal.

## Use na prática

O MTP está integrado ao DeepSeek-V3 (dezembro de 2024) e à série DeepSeek-R1. Na inferência:

- A própria stack de serving da DeepSeek consome módulos MTP como decodificadores especulativos prontos para uso.
- vLLM e SGLang têm caminhos de integração para o MTP do DeepSeek-V3 em abril de 2026.
- O tutorial de SGLang em ROCm da AMD mostra uma configuração específica de decodificação especulativa MTP com 1,8× de aceleração medida no checkpoint V3.

Quando usar MTP em uma nova execução de pré-treinamento:

- Você controla o pipeline completo de pré-treinamento e quer acumular um sinal de treinamento mais denso.
- Você sabe que servirá o modelo em escala e quer decodificação especulativa de graça.
- Seu `hidden_size` é de pelo menos 4096. Na escala de 1B, a sobrecarga atrapalha mais do que o ganho ajuda.

Quando não usar:

- Fazendo fine-tuning de um modelo denso pré-treinado existente. O módulo MTP não está treinado.
- Modelos de pesquisa onde você quer uma linha de base limpa para comparar. O MTP altera a arquitetura.

## Entregue

Esta lição produz `outputs/skill-mtp-planner.md`. Dada uma especificação de execução de pré-treinamento (tamanho do modelo, dados, computação), ela retorna um plano para integrar o MTP: número de profundidades D, agendamento de `lambda`, sobrecarga de memória e a fiação da decodificação especulativa em tempo de inferência.

## Exercícios

1. Execute `code/main.py`. Mostre que a perda por profundidade diminui monotonicamente conforme o sinal sintético se fortalece. Modifique o sintético para usar um padrão fixo e verifique se tanto a perda de profundidade 1 quanto a de profundidade 2 convergem.

2. Calcule a sobrecarga de parâmetros para um modelo denso de 70B (hidden 8192, 80 camadas) com D=1 módulo MTP. Compare com a sobrecarga de 14B reportada pelo DeepSeek-V3. Explique por que o número da DeepSeek é maior: o bloco transformer do MTP herda a mesma estrutura MoE, inflando a contagem de parâmetros por módulo.

3. Implemente D=2 no código didático: adicione um segundo módulo MTP que recebe $h^{(1)}$ e prevê `t_{i+3}`. Verifique se a perda conjunta e a contabilidade de parâmetros correspondem às equações 19-21 do artigo da DeepSeek.

4. Mude o código didático para MTP paralelo (estilo Gloeckle): adicione D heads de saída no topo do estado oculto principal, cada um prevendo um deslocamento diferente. Meça como as perdas por profundidade se comparam à versão sequencial no mesmo sinal sintético. A versão sequencial deve produzir menor perda de profundidade k para k > 1 porque se condiciona nas predições intermediárias.

5. Use o módulo MTP treinado como um rascunho estilo EAGLE: chame o módulo k para propor `t_{i+k+1}` na inferência. Meça a taxa de aceitação desses tokens de rascunho contra as predições do modelo principal em uma sequência retida. Se você atingir 50%+ no código didático, terá reproduzido a propriedade empírica de MTP como rascunho.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Módulo MTP | "Bloco de perda extra" | Um pequeno bloco transformer mais projeção que prevê um token `k` posições à frente do modelo principal |
| Profundidade de predição | "Qual deslocamento" | O inteiro `k` tal que o módulo `k` prevê `t_{i+k+1}` a partir do prefixo até a posição `i` (o modelo principal é profundidade 0 e prevê `t_{i+1}`) |
| MTP paralelo | "Estilo Gloeckle" | D heads independentes no mesmo estado oculto do backbone, sem cadeia condicional |
| MTP sequencial | "Estilo DeepSeek-V3" | Cada módulo se condiciona no estado oculto da profundidade anterior mais o embedding do próximo token; preserva a cadeia causal |
| Head de saída compartilhado | "Reutilizar o head principal" | Os módulos MTP chamam o head de LM do modelo principal, não uma projeção de saída separada |
| Embedding compartilhado | "Reutilizar a tabela principal" | A mesma tabela de embedding de vocabulário é usada em toda parte; sem parâmetros duplicados |
| Matriz de projeção $M_k$ | "Combinar oculto + próximo token" | Uma camada linear `h x 2h` que dobra o estado oculto anterior e o embedding do token alvo na entrada da próxima profundidade |
| Perda conjunta $L_{\text{MTP}}$ | "Média das perdas extras" | Média aritmética das perdas de entropia cruzada por profundidade, escalada por `lambda` |
| Taxa de aceitação na profundidade 1 | "Com que frequência o rascunho MTP acerta" | A taxa em que a predição top-1 do módulo MTP D=1 iguala a predição top-1 do modelo principal; 80%+ no DeepSeek-V3 |
| Ponderação lambda | "Importância da perda extra" | Fator de escala por profundidade; 0,3 no início do treinamento, 0,1 depois no DeepSeek-V3 |

## Leitura complementar

- [DeepSeek-AI — DeepSeek-V3 Technical Report (arXiv:2412.19437)](https://arxiv.org/abs/2412.19437) — a descrição completa do MTP sequencial (Seção 2.2), incluindo as equações de perda conjunta e a aceleração de 1,8× na inferência
- [Gloeckle et al. — Better & Faster Large Language Models via Multi-token Prediction (arXiv:2404.19737)](https://arxiv.org/abs/2404.19737) — a linha de base de MTP paralelo que o design da DeepSeek aprimora
- [DeepSeek-V3 model card on Hugging Face](https://huggingface.co/deepseek-ai/DeepSeek-V3) — 685B total (671B principal + 14B MTP), notas de implantação
- [Leviathan et al. — Fast Inference from Transformers via Speculative Decoding (arXiv:2211.17192)](https://arxiv.org/abs/2211.17192) — o framework de decodificação especulativa no qual o MTP se encaixa
- [Li et al. — EAGLE-3 (arXiv:2503.01840)](https://arxiv.org/abs/2503.01840) — a arquitetura de rascunho de 2025 do EAGLE, a contraparte com a qual o MTP compete
