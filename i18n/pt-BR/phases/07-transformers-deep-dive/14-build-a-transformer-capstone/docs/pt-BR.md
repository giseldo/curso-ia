# Construa um Transformer do Zero — O Projeto Final

> Treze lições. Um modelo. Sem atalhos.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 7 · 01 até 13. Não pule.
**Tempo:** ~120 minutos

## O problema

Você leu todos os artigos. Implementou atenção, divisões multi-head, codificações posicionais, blocos de encoder e decoder, perdas de BERT e GPT, MoE, KV cache. Agora faça tudo trabalhar junto em uma tarefa real.

O projeto final (capstone): treinar um pequeno transformer decoder-only ponta a ponta em uma tarefa de modelagem de linguagem em nível de caractere. Ele lê Shakespeare. Ele gera novo Shakespeare. É pequeno o suficiente para treinar em um notebook em menos de 10 minutos. É correto o suficiente para que trocar por um dataset maior e treinar por mais tempo dê a você um LM real.

Este é o "nanoGPT" do curso. Não é original — o tutorial nanoGPT de 2023 do Karpathy é a implementação de referência que todo estudante escreve pelo menos uma vez. Nós pegamos o formato e o reformulamos em torno do que cobrimos.

## O conceito

![Diagrama de blocos do transformer do zero](../assets/capstone.svg)

A arquitetura, anotada:

```
input tokens (B, N)
   │
   ▼
token embedding + positional embedding  ◀── Lesson 04 (RoPE option)
   │
   ▼
┌──── block × L ────────────────────┐
│  RMSNorm                          │  ◀── Lesson 05
│  MultiHeadAttention (causal)      │  ◀── Lesson 03 + 07 (causal mask)
│  residual                         │
│  RMSNorm                          │
│  SwiGLU FFN                       │  ◀── Lesson 05
│  residual                         │
└────────────────────────────────── ┘
   │
   ▼
final RMSNorm
   │
   ▼
lm_head (tied to token embedding)
   │
   ▼
logits (B, N, V)
   │
   ▼
shift-by-one cross-entropy            ◀── Lesson 07
```

### O que entregamos

- `GPTConfig` — um lugar para configurar todos os hiperparâmetros.
- `MultiHeadAttention` — causal, em lote, com caminho estilo Flash opcional (`scaled_dot_product_attention` do PyTorch).
- `SwiGLUFFN` — FFN moderna.
- `Block` — pre-norm, atenção + FFN envolvidas em residuais.
- `GPT` — embeddings, blocos empilhados, cabeça de LM, generate().
- Laço de treinamento com AdamW, LR cosseno, clipping de gradiente.
- Tokenizer em nível de caractere sobre o texto de Shakespeare.

### O que não entregamos

- RoPE — implementado conceitualmente na Lição 04. Aqui usamos embeddings posicionais aprendidos pela simplicidade. Os exercícios pedem que você troque para RoPE.
- KV cache durante a geração — cada passo de geração recalcula a atenção sobre o prefixo completo. Mais lento, porém mais simples. Os exercícios pedem que você adicione um KV cache.
- Flash Attention — PyTorch 2.0+ despacha automaticamente se as entradas forem compatíveis; usamos `F.scaled_dot_product_attention`.
- MoE — uma única FFN por bloco. Você viu MoE na Lição 11.

### Métricas alvo

Em um notebook Mac M2, um GPT de 4 camadas, 4 cabeças, d_model=128 treinado por 2.000 passos em `tinyshakespeare.txt`:

- A perda de treinamento converge de ~4,2 (aleatório) para ~1,5 em cerca de 6 minutos.
- A saída amostrada parece ter formato shakespeariano: palavras arcaicas, quebras de linha, nomes próprios como "ROMEO:" emergem.
- A perda de validação (últimos 10% do texto separados) acompanha a perda de treinamento de perto; sem overfitting nesse tamanho/orçamento.

```figure
n5-block-stack
```

## Construa na prática

Esta lição usa PyTorch. Instale `torch` (a versão CPU serve). Veja `code/main.py`. O script cuida de:

- Baixar `tinyshakespeare.txt` se estiver faltando (ou ler uma cópia local).
- Tokenizer de caracteres em nível de byte.
- Divisão treino/validação em 90/10.
- Laço de treinamento com autocast bf16 em hardware compatível.
- Amostragem após a conclusão do treinamento.

### Passo 1: dados

```python
text = open("tinyshakespeare.txt").read()
chars = sorted(set(text))
stoi = {c: i for i, c in enumerate(chars)}
itos = {i: c for c, i in stoi.items()}
encode = lambda s: [stoi[c] for c in s]
decode = lambda xs: "".join(itos[x] for x in xs)
```

65 caracteres únicos. Vocabulário minúsculo. Cabe em um vocab_size de 4 bytes. Sem BPE, sem drama de tokenizer.

### Passo 2: modelo

Veja `code/main.py`. O bloco é de livro-texto da Lição 05 — pre-norm, RMSNorm, SwiGLU, MHA causal. Contagem de parâmetros para 4/4/128: ~800K.

### Passo 3: laço de treinamento

Pegue um lote aleatório de janelas de 256 tokens. Forward. Entropia cruzada deslocada por um. Backward. Passo do AdamW. Registre. Repita.

```python
for step in range(max_steps):
    x, y = get_batch("train")
    logits = model(x)
    loss = F.cross_entropy(logits.view(-1, vocab_size), y.view(-1))
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
    opt.step()
    opt.zero_grad()
```

### Passo 4: amostrar

Dado um prompt, faça forward repetidamente, amostre dos logits top-p, anexe e continue. Pare após 500 tokens.

### Passo 5: ler a saída

Após 2.000 passos:

```
ROMEO:
Away and mild will not thy friend, that thou shalt wit:
The chief that well shame and hath been his friends,
...
```

Não é Shakespeare. Mas tem formato de Shakespeare. Uma vitória clara para ~800K parâmetros e 6 minutos em um notebook.

## Use na prática

Este projeto final é uma arquitetura de referência. Três extensões para levá-lo a algo real:

1. **Troque o tokenizer.** Use BPE (ex.: `tiktoken.get_encoding("cl100k_base")`). O tamanho do vocabulário salta de 65 para ~50.000. A capacidade do modelo precisa escalar para compensar.
2. **Treine em um corpus maior.** Use `OpenWebText` ou `fineweb-edu` (HuggingFace). 10B de tokens em uma única A100 levam ~24 horas para um GPT de 125M de parâmetros.
3. **Adicione RoPE + KV cache + Flash Attention.** Os exercícios abaixo guiam você por cada um.

Isso termina como um GPT de 125M de parâmetros que gera inglês fluente. Não é um modelo de fronteira. Mas o mesmo caminho de código — apenas maior — é o que Karpathy, EleutherAI e o Allen Institute usam para treinar checkpoints de pesquisa em 2026.

## Entregue

Veja `outputs/skill-transformer-review.md`. A skill revisa uma implementação de transformer do zero quanto à corretude em todas as 13 lições anteriores.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Verifique se a perda de validação no passo final do seu modelo treinado está abaixo de 2.0. Mude `max_steps` de 2.000 para 5.000 — a perda de validação continua melhorando?
2. **Médio.** Substitua embeddings posicionais aprendidos por RoPE. Aplique a rotação a Q e K dentro de `MultiHeadAttention`. Treine e verifique se a perda de validação é pelo menos tão baixa quanto.
3. **Médio.** Implemente um KV cache no laço de amostragem. Gere 500 tokens com e sem cache. O tempo de execução deve melhorar de 5 a 20× em um notebook.
4. **Difícil.** Adicione uma segunda cabeça ao modelo que preveja o token seguinte-mais-um (MTP — Multi-Token Prediction do DeepSeek-V3). Treine conjuntamente. Isso ajuda?
5. **Difícil.** Substitua a FFN única por bloco por um MoE de 4 especialistas. Roteador + roteamento top-2. Veja como a perda de validação muda com parâmetros ativos equivalentes.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| nanoGPT | "O repo tutorial do Karpathy" | Código mínimo de treinamento de transformer decoder-only, ~300 LOC; a referência canônica. |
| tinyshakespeare | "O corpus de exemplo padrão" | ~1,1 MB de texto; todo tutorial de LM de caracteres desde 2015 o usa. |
| Embeddings compartilhados (Tied) | "Compartilhar matriz de entrada/saída" | Peso da cabeça de LM = transposta da matriz de embedding de tokens; economiza parâmetros, melhora qualidade. |
| Autocast bf16 | "Truque de precisão no treinamento" | Executa forward/backward em bf16, mantém estado do otimizador em fp32; padrão desde 2021. |
| Clipping de gradiente | "Evita picos" | Limita a norma global do gradiente em 1.0; evita explosões no treinamento. |
| Agendamento Cosine LR | "O padrão 2020+" | A LR sobe linearmente (warmup) e depois decai em formato de cosseno até 10% do pico. |
| MFU | "Model FLOP Utilization" | FLOPs alcançados / pico teórico; 40% denso, 30% MoE é forte em 2026. |
| Val loss | "Perda de validação" | Entropia cruzada em dados que o modelo nunca viu; detector de overfitting. |

## Leitura complementar

- [The Annotated Transformer (Harvard NLP)](https://nlp.seas.harvard.edu/annotated-transformer/) — a implementação clássica anotada.
