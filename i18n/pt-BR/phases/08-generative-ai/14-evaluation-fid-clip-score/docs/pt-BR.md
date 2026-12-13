# Avaliação — FID, CLIP Score, Preferência Humana

> Todo ranking de modelos generativos cita FID, CLIP score e uma taxa de vitória de uma arena de preferência humana. Cada número tem um modo de falha que um pesquisador determinado consegue manipular. Se você não conhece os modos de falha, não consegue distinguir uma melhoria real de uma execução manipulada.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 01 (Taxonomia), Fase 2 · 04 (Métricas de Avaliação)
**Tempo:** ~45 minutos

## O problema

Um modelo generativo é julgado por *qualidade das amostras* e *aderência ao condicionamento*. Nenhum dos dois tem uma medida em forma fechada. Seu modelo precisa renderizar 10.000 imagens; algo precisa atribuir números a elas; você precisa confiar nos números entre famílias de modelos, entre resoluções, entre arquiteturas. Três métricas sobreviveram ao crivo de 2014-2026:

- **FID (Fréchet Inception Distance).** Uma distância entre duas distribuições — real e gerada — no espaço de features de uma rede Inception. Quanto menor, melhor.
- **CLIP score.** Similaridade do cosseno entre o embedding CLIP-image de uma imagem gerada e o embedding CLIP-text de um prompt. Quanto maior, melhor. Mede aderência ao prompt.
- **Preferência humana.** Coloque dois modelos frente a frente no mesmo prompt, peça para humanos (ou um modelo da classe GPT-4) escolherem o melhor, e agregue em um score Elo.

Você também verá: IS (Inception Score, amplamente aposentado), KID, CMMD, ImageReward, PickScore, HPSv2, MJHQ-30k. Cada um corrige uma falha do anterior.

## O conceito

![FID, CLIP e preferência: três eixos, modos de falha diferentes](../assets/evaluation.svg)

### FID — qualidade das amostras

Heusel et al. (2017). Passos:

1. Extraia features do Inception-v3 (2048-D) para N imagens reais e N geradas.
2. Ajuste uma Gaussiana a cada conjunto: calcule a média $\mu_r, \mu_g$ e a covariância $\Sigma_r, \Sigma_g$.
3. $\text{FID} = \lVert \mu_r - \mu_g \rVert^2 + \mathop{\mathrm{Tr}}\left(\Sigma_r + \Sigma_g - 2 \cdot (\Sigma_r \cdot \Sigma_g)^{0.5}\right)$.

Interpretação: distância de Fréchet entre duas Gaussianas multivariadas no espaço de features. Menor = distribuições mais semelhantes.

Modos de falha:
- **Enviesado em N pequeno.** O FID é quadrático médio sobre a distribuição de features — N pequeno subestima a covariância e dá FID falsamente baixo. Sempre use $N \ge 10{,}000$.
- **Dependente do Inception.** O Inception-v3 foi treinado no ImageNet. Domínios distantes do ImageNet (rostos, arte, imagens com texto) produzem FID sem sentido. Use um extrator de features específico do domínio.
- **Manipulação (Gaming).** Fazer overfit na priori do Inception dá FID baixo sem melhoria visual de qualidade. Combata com CMMD (abaixo).

### CLIP score — aderência ao prompt

Radford et al. (2021). Para uma imagem gerada + prompt:

```
clip_score = cos_sim( CLIP_image(x_gen), CLIP_text(prompt) )
```

Média ao longo de 30k imagens geradas → um escalar comparável entre modelos.

Modos de falha:
- **Pontos cegos do próprio CLIP.** O CLIP tem raciocínio composicional fraco ("um cubo vermelho sobre uma esfera azul" frequentemente falha). Modelos podem pontuar bem no CLIP score sem realmente seguir prompts complexos.
- **Viés para prompts curtos.** Prompts curtos têm mais correspondências CLIP-image na natureza. Prompts mais longos têm CLIP scores mecanicamente menores.
- **Manipulação de prompt.** Incluir "high quality, 4k, masterpiece" no prompt infla o CLIP score sem melhorar a ligação imagem-texto.

CMMD (Jayasumana et al., 2024) corrige parte disso: usa features do CLIP em vez do Inception e maximum-mean discrepancy em vez de Fréchet. Melhor para detectar diferenças sutis de qualidade.

### Preferência humana — o ground truth

Escolha um conjunto de prompts. Gere com o modelo A e o modelo B. Mostre os pares para humanos (ou um juiz LLM forte). Agregue as vitórias em um score Elo ou Bradley-Terry. Benchmarks:

- **PartiPrompts (Google)**: 1.600 prompts diversos, 12 categorias.
- **HPSv2**: 107k anotações humanas, amplamente usado como proxy automatizado.
- **ImageReward**: 137k pares de preferência prompt-imagem, licença MIT.
- **PickScore**: treinado em 2.6M de preferências do Pick-a-Pic.
- **Arenas de imagem estilo Chatbot-Arena**: https://imagearena.ai/ e outras.

Modos de falha:
- **Variância dos juízes.** Não especialistas têm preferências diferentes de especialistas. Use ambos.
- **Distribuição de prompts.** Prompts escolhidos a dedo favorecem uma família. Sempre documente.
- **Reward hacking do juiz LLM.** O juiz GPT-4 é enganado por saídas bonitas, porém erradas. Triangule com humanos.

## Use juntos

Um relatório de avaliação em produção deve incluir:

1. FID em 10-30k amostras contra uma distribuição real reservada (qualidade das amostras).
2. CLIP score / CMMD nas mesmas amostras vs seus prompts (aderência).
3. Taxa de vitória em uma arena cega contra o modelo anterior (preferência geral).
4. Análise de modos de falha: 50 saídas amostradas aleatoriamente, marcadas para problemas conhecidos (anatomia de mãos, renderização de texto, contagem consistente de objetos).

Qualquer métrica isolada é uma mentira. Três métricas corroborantes + revisão qualitativa formam uma afirmação sólida.

```figure
gx-fid-distributions
```

## Construa na prática

`code/main.py` implementa FID, algo estilo CLIP-score e agregação Elo em "vetores de features" sintéticos (usamos vetores 4-D como substitutos para features do Inception). Você vê:

- Cálculo de FID em N pequeno e em N grande — o viés.
- "CLIP score" como similaridade do cosseno entre conjuntos de features.
- Regra de atualização Elo a partir de um fluxo sintético de preferências.

### Passo 1: FID em quatro linhas

```python
def fid(real_features, gen_features):
    mu_r, cov_r = mean_and_cov(real_features)
    mu_g, cov_g = mean_and_cov(gen_features)
    mean_diff = sum((a - b) ** 2 for a, b in zip(mu_r, mu_g))
    trace_term = trace(cov_r) + trace(cov_g) - 2 * sqrt_cov_product(cov_r, cov_g)
    return mean_diff + trace_term
```

### Passo 2: similaridade do cosseno estilo CLIP

```python
def clip_like(image_feat, text_feat):
    dot = sum(a * b for a, b in zip(image_feat, text_feat))
    norm = math.sqrt(dot_self(image_feat) * dot_self(text_feat))
    return dot / max(norm, 1e-8)
```

### Passo 3: agregação Elo

```python
def elo_update(r_a, r_b, winner, k=32):
    expected_a = 1 / (1 + 10 ** ((r_b - r_a) / 400))
    actual_a = 1.0 if winner == "a" else 0.0
    r_a_new = r_a + k * (actual_a - expected_a)
    r_b_new = r_b - k * (actual_a - expected_a)
    return r_a_new, r_b_new
```

## Armadilhas

- **FID com N=1000.** A heurística não é confiável abaixo de N=10k. Artigos que relatam FID com N baixo estão manipulando.
- **Comparar FID entre resoluções.** O redimensionamento para 299×299 do Inception altera a distribuição de features. Compare apenas na mesma resolução.
- **Relatar uma única seed.** Rode no mínimo 3 seeds. Relate o desvio padrão.
- **Inflação do CLIP score via prompts negativos.** Alguns pipelines inflam o CLIP fazendo overfit no prompt. Verifique se há saturação visual.
- **Viés de Elo por sobreposição de prompts.** Se ambos os modelos viram um prompt de benchmark durante o treinamento, o Elo não tem sentido. Use conjuntos de prompts reservados.
- **Viés de multidão paga na avaliação humana.** Anotadores do Prolific e MTurk tendem a ser mais jovens / familiarizados com tecnologia. Misture com especialistas em arte/design recrutados.

## Use na prática

Protocolo de avaliação em produção em 2026:

| Pilar | Mínimo | Recomendado |
|-------|--------|-------------|
| Qualidade das amostras | FID em 10k vs real reservado | + CMMD em 5k + FID em subconjunto por categoria |
| Aderência ao prompt | CLIP score em 30k | + HPSv2 + ImageReward + resposta a perguntas estilo VQA |
| Preferência | 200 pares cegos vs baseline | + 2000 pares humanos + juiz LLM + Chatbot Arena |
| Análise de falhas | 50 marcadas manualmente | 500 marcadas manualmente + classificador automático de segurança |

Todos os quatro pilares em um relatório = afirmação sólida. Qualquer um sozinho = marketing.

## Entregue

Salve `outputs/skill-eval-report.md`. A skill recebe um novo checkpoint de modelo + baseline e retorna um plano completo de avaliação: tamanhos de amostra, métricas, sondas de modos de falha e critérios de aprovação.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Compare o FID em N=100 vs N=1000 nas mesmas distribuições sintéticas. Relate a magnitude do viés.
2. **Médio.** Implemente o CMMD a partir de features sintéticas estilo CLIP (veja Jayasumana et al., 2024 para a fórmula). Compare a sensibilidade a diferenças de qualidade vs FID.
3. **Difícil.** Replique a configuração do HPSv2: pegue 1000 pares imagem-prompt de um subconjunto do Pick-a-Pic, faça fine-tuning de um pequeno pontuador baseado em CLIP nas preferências e meça sua concordância com um conjunto reservado.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| FID | "Fréchet Inception Distance" | Distância de Fréchet de Gaussianas ajustadas às features do Inception reais vs geradas. |
| CLIP score | "Similaridade texto-imagem" | Similaridade do cosseno entre embeddings de imagem e texto do CLIP. |
| CMMD | "Substituto do FID" | MMD com features do CLIP; menos enviesado, sem suposição Gaussiana. |
| IS | "Inception score" | Exp KL(p(y|x) || p(y)); correlaciona mal em modelos modernos, aposentado. |
| HPSv2 / ImageReward / PickScore | "Proxies aprendidos de preferência" | Pequenos modelos treinados em preferências humanas; usados como juízes automáticos. |
| Elo | "Rating de xadrez" | Agregação Bradley-Terry de vitórias par a par. |
| PartiPrompts | "O conjunto de prompts de benchmark" | 1.600 prompts selecionados pelo Google em 12 categorias. |
| FD-DINO | "Substituto auto-supervisionado" | FD usando features do DINOv2; melhor para domínios fora do ImageNet. |

## Nota de produção: avaliação também é uma carga de trabalho de inferência

Rodar FID em 10k amostras significa gerar 10k imagens. Para uma base SDXL de 50 passos em 1024² em uma única L4, isso dá ~11 horas de inferência por requisição única. Orçamentos de avaliação são reais, e o enquadramento é exatamente o cenário de inferência offline (maximizar throughput, ignorar TTFT):

- **Faça batch pesado, esqueça a latência.** Avaliação offline = batching estático no maior tamanho que couber na memória. `pipe(...).images` com `num_images_per_prompt=8` em uma H100 de 80GB roda 4-6× mais rápido em tempo de relógio do que requisição única.
- **Faça cache das features reais.** A extração de features do Inception (FID) ou CLIP (CLIP-score, CMMD) sobre o conjunto de referência real é executada *uma vez* e armazenada como um `.npz`. Não recalcule a cada avaliação.

Para portões de CI / regressão: rode FID + CLIP score em um subconjunto de 500 amostras por PR (~30 min); rode o FID completo de 10k + HPSv2 + Elo todas as noites.

## Leitura complementar

- [Heusel et al. (2017). GANs Trained by a Two Time-Scale Update Rule Converge to a Local Nash Equilibrium (FID)](https://arxiv.org/abs/1706.08500) — artigo do FID.
- [Jayasumana et al. (2024). Rethinking FID: Towards a Better Evaluation Metric for Image Generation (CMMD)](https://arxiv.org/abs/2401.09603) — CMMD.
- [Radford et al. (2021). Learning Transferable Visual Models from Natural Language Supervision (CLIP)](https://arxiv.org/abs/2103.00020) — CLIP.
- [Wu et al. (2023). HPSv2: A Comprehensive Human Preference Score](https://arxiv.org/abs/2306.09341) — HPSv2.
- [Xu et al. (2023). ImageReward: Learning and Evaluating Human Preferences for Text-to-Image Generation](https://arxiv.org/abs/2304.05977) — ImageReward.
- [Yu et al. (2023). Scaling Autoregressive Models for Content-Rich Text-to-Image Generation (Parti + PartiPrompts)](https://arxiv.org/abs/2206.10789) — PartiPrompts.
- [Stein et al. (2023). Exposing flaws of generative model evaluation metrics](https://arxiv.org/abs/2306.04675) — levantamento de modos de falha.
