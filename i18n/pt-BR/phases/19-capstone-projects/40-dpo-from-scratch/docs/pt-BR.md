# Lição Capstone 40: Direct Preference Optimization do Zero

> Modelos de recompensa e PPO são a pilha clássica de RLHF. O DPO colapsa essa pilha em uma única função de perda supervisionada que ajusta uma política diretamente contra pares de preferência. Esta lição deriva a perda DPO a partir da identidade de diferença de recompensa, entrega um par funcional de modelo de referência mais modelo de política, calcula log-probabilidades por token e treina um pequeno transformer em uma fixture de preferência de conclusões escolhidas (chosen) e rejeitadas (rejected). Testes fixam a matemática da perda e a direção do gradiente para que você saiba que a implementação corresponde ao artigo.

**Tipo:** Build
**Linguagens:** Python (torch, numpy)
**Pré-requisitos:** Fase 19 lições 30-37 (Trilha NLP LLM: tokenizer, tabela de embeddings, bloco de atenção, corpo do transformer, loop de pré-treinamento, checkpointing, geração, perplexidade)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Derivar a perda DPO como uma sigmoide sobre uma diferença de log-razão escalonada e conectá-la à recompensa implícita.
- Construir um par modelo de referência + modelo de política com uma referência congelada e uma política treinável.
- Calcular log-probabilidades em nível de sequência sob ambos os modelos, mascarando os tokens do prompt.
- Treinar a política em triplas `(prompt, chosen, rejected)` e observar a log-probabilidade de `chosen` subir em relação a `rejected`.
- Fixar o comportamento com testes sobre a matemática da perda, o sinal do gradiente e a invariância da referência.

## O problema

Você tem um modelo SFT. Ele segue instruções, mas suas saídas são irregulares; algumas conclusões são claras, outras são prolixas ou erradas. Você também tem um pequeno dataset de pares de preferência: para o mesmo prompt, um humano marcou uma conclusão como escolhida (`chosen`) e a outra como rejeitada (`rejected`).

A resposta clássica de RLHF é um pipeline em dois estágios. Treine um modelo de recompensa nas preferências. Otimize a política contra a recompensa com PPO. Isso funciona, mas é caro: dois modelos na memória durante o PPO, controle de KL para manter a política próxima à referência, hacking de recompensa quando o modelo de recompensa é frágil.

O DPO substitui ambos os estágios por uma única perda supervisionada. O modelo de recompensa nunca existe explicitamente. A política é treinada diretamente nos pares de preferência, com uma penalidade KL explícita em direção à referência SFT. A mesma solução ótima sob o modelo de preferência de Bradley-Terry, com muito menos código.

## O conceito

Comece pelo modelo de Bradley-Terry. Dado um prompt `x` e duas conclusões `y_w` (escolhida) e `y_l` (rejeitada), a probabilidade de o humano preferir `y_w` é

```math
P(y_w > y_l \mid x) = \sigma\big( r(x, y_w) - r(x, y_l) \big)
```

onde `r` é alguma função de recompensa latente. O RLHF primeiro ajusta `r` a partir das preferências e depois treina uma política `pi` para maximizar `r` com uma âncora KL:

```math
\max_{\pi} \; \mathbb{E}_{x, y \sim \pi} \big[ r(x, y) \big] - \beta \, \mathrm{KL}(\pi \,\|\, \pi_{\text{ref}})
```

A derivação do DPO observa que a política ótima `pi*` sob esse objetivo tem uma forma fechada em termos de `r`:

```math
\pi^*(y \mid x) = \frac{1}{Z(x)} \, \pi_{\text{ref}}(y \mid x) \exp\!\left( \frac{r(x, y)}{\beta} \right)
```

Reorganize para `r`:

```math
r(x, y) = \beta \big( \log \pi^*(y \mid x) - \log \pi_{\text{ref}}(y \mid x) \big) + \beta \log Z(x)
```

O termo `log Z(x)` é o mesmo para `y_w` e `y_l` (ele depende de `x`, não de `y`), portanto se cancela quando você calcula a diferença de preferência:

```math
\begin{aligned}
r(x, y_w) - r(x, y_l) = \beta \big( &\log \pi_\theta(y_w \mid x) - \log \pi_{\text{ref}}(y_w \mid x) \\
&- \log \pi_\theta(y_l \mid x) + \log \pi_{\text{ref}}(y_l \mid x) \big)
\end{aligned}
```

Substitua na sigmoide de Bradley-Terry e tome a log-verossimilhança negativa sobre os pares de preferência:

```math
\begin{aligned}
L_{\text{DPO}}(\theta) = -\mathbb{E}_{(x, y_w, y_l)} \Big[
  \log \sigma\big( \beta \big( &\log \pi_\theta(y_w \mid x) - \log \pi_{\text{ref}}(y_w \mid x) \\
  &- \log \pi_\theta(y_l \mid x) + \log \pi_{\text{ref}}(y_l \mid x) \big) \big)
\Big]
\end{aligned}
```

Esta é a função de perda. É uma sigmoide sobre um único escalar por exemplo, calculada a partir de quatro log-probabilidades. Nenhum modelo de recompensa separado. Nenhum PPO. Nenhum termo KL na perda; a restrição KL está embutida na derivação em forma fechada.

```mermaid
flowchart LR
  Triple[(x, y_w, y_l)] --> Pol[policy<br/>pi_theta]
  Triple --> Ref[reference<br/>pi_ref, frozen]
  Pol --> LWP[log pi_theta y_w]
  Pol --> LLP[log pi_theta y_l]
  Ref --> LWR[log pi_ref y_w]
  Ref --> LLR[log pi_ref y_l]
  LWP --> Diff[beta * log-ratio diff]
  LLP --> Diff
  LWR --> Diff
  LLR --> Diff
  Diff --> Sig[sigmoid]
  Sig --> NLL[- log sigmoid]
```

## O sinal do gradiente

Uma verificação de sanidade útil antes de qualquer execução de treinamento. Tome o gradiente em relação a `log pi_theta(y_w | x)`:

```math
\frac{\partial L_{\text{DPO}}}{\partial \log \pi_\theta(y_w \mid x)} = -\beta \big(1 - \sigma(z)\big)
```

onde `z` é o argumento da sigmoide. Isso é negativo para todo `z`, o que significa: aumentar a log-probabilidade da política para a conclusão escolhida diminui a perda. Simetricamente, o gradiente em relação a `log pi_theta(y_l | x)` é positivo: aumentar a log-probabilidade rejeitada aumenta a perda. O treinamento empurra a escolhida para cima e a rejeitada para baixo. A referência está congelada; ela não se move.

## Os dados

Doze triplas de preferência acompanham a lição. Cada uma é `(prompt, chosen, rejected)`. A conclusão escolhida é curta e precisa. A rejeitada é prolixa, fora do tópico ou errada. Os pares cobrem as mesmas famílias de tarefas da lição 39 (capital, aritmética, lista) para que uma política iniciada a partir de uma base SFT tenha um ponto de partida razoável.

A fixture é propositalmente pequena. O DPO funciona com dezenas de milhares de pares em produção; aqui, o ponto é que a matemática da perda e o loop rodam de ponta a ponta em um dataset minúsculo e a lacuna de log-probabilidade entre escolhida e rejeitada cresce visivelmente.

## Invariância da referência

Uma implementação de DPO precisa lidar com o modelo de referência com cuidado. A referência é o modelo SFT congelado no lugar. Três propriedades precisam valer:

- Os parâmetros da referência nunca recebem gradientes.
- As log-probabilidades da referência nunca mudam entre as épocas.
- A política começa com os mesmos pesos que a referência. (O `theta` ótimo é a referência mais uma atualização aprendida; inicializar a política como uma cópia da referência é o ponto de partida bem definido.)

A implementação garante isso por meio de:

- Envolver a referência em `torch.no_grad()` durante os forward passes.
- Definir `requires_grad=False` em cada parâmetro da referência.
- Construir a política via `policy.load_state_dict(reference.state_dict())` após a construção da referência.

```figure
cap-dpo-preference
```

## Arquitetura

```mermaid
flowchart TD
  P[(preference triples)] --> Tok[InstructionTokenizer]
  Tok --> DS[PreferenceDataset]
  DS --> DL[DataLoader<br/>per-row decode]
  DL --> Pol[Policy TinyGPT]
  DL --> Ref[Reference TinyGPT<br/>frozen]
  Pol --> LP[log pi for chosen and rejected]
  Ref --> LR[log pi_ref for chosen and rejected]
  LP --> Loss[DPO loss<br/>sigmoid * log-ratio diff]
  LR --> Loss
  Loss --> Bwd[backward]
  Bwd --> Opt[Adam optimiser]
```

O modelo é o mesmo TinyGPT usado na lição 39 (apenas decoder, causal, tokenizer em bytes). A referência e a política compartilham a arquitetura; os pesos da política se afastam da referência sob treinamento enquanto a referência permanece fixa.

## O que você vai construir

A implementação consiste em um `main.py` mais testes.

1. `InstructionTokenizer`: tokenizer em bytes com especiais `INST` e `RESP`. Mesmo formato da lição 39.
2. `TinyGPT`: transformer apenas decoder. Mesmo formato da lição 39 para que a lição seja autocontida mesmo se você pulou a 39.
3. `make_preferences`: retorna doze triplas `(prompt, chosen, rejected)`.
4. `sequence_log_prob`: dados o modelo, um prefixo de prompt e uma conclusão, retorna a soma das log-probabilidades do próximo token sobre a conclusão (sem contribuição das posições do prompt).
5. `dpo_loss`: recebe as quatro log-probabilidades e `beta`, retorna o tensor de perda por exemplo e o delta de recompensa implícito para registro.
6. `train_dpo`: loop por época que calcula log-probs de escolhida e rejeitada sob política e referência, aplica a perda e dá um passo com Adam.
7. `evaluate_margins`: retorna a margem média de log-probabilidade escolhida-rejeitada sob a política em qualquer ponto.
8. `run_demo`: constrói referência e política a partir de um pequeno pré-treinamento de aquecimento, copia pesos, treina por trinta passos, imprime a perda e a margem por passo e sai com código zero em caso de sucesso.

## Por que o DPO funciona

O DPO é matematicamente equivalente ao RLHF sob o modelo de preferência de Bradley-Terry, até a parametrização da recompensa. A recompensa implícita `r(x, y) = beta * (log pi(y|x) - log pi_ref(y|x))` é identificável a partir das preferências até uma função de `x`, que se cancela na diferença. A política em forma fechada permite pular o modelo de recompensa explícito. A restrição KL é aplicada estruturalmente: qualquer desvio de `pi` em relação a `pi_ref` torna a log-razão maior e a sigmoide satura, o que amortece o gradiente quando a política se afasta demais. A referência é a sua rede de segurança.

## Metas extras

- Adicione uma normalização por comprimento à soma de log-probabilidades: divida pelo comprimento da conclusão. O viés de comprimento é um modo de falha conhecido do DPO em que o modelo escolhe preferencialmente conclusões mais curtas porque suas log-probabilidades são maiores em termos absolutos.
- Adicione a variante IPO da perda: substitua a sigmoide + log por `(z - 1)^2`. Compare a convergência na fixture.
- Adicione um parâmetro de suavização de rótulos (label smoothing) que interpole entre o rótulo rígido escolhida-rejeitada e um 0.5 uniforme.
- Substitua a referência por um modelo menor e mais barato (sabor de destilação de conhecimento).

A implementação entrega a perda, a invariância da referência e o loop de treinamento. A matemática é a lição. O código torna a matemática concreta.
