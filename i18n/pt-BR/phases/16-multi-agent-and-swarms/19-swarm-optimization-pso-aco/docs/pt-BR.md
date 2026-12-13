# Otimização por Enxame para LLMs (PSO, ACO)

> A otimização bioinspirada está voltando com força nos LLMs. **LMPSO** (arXiv:2504.09247) usa PSO onde a velocidade de cada partícula é um prompt e o LLM gera o próximo candidato; funciona bem em saídas de sequência estruturada (expressões matemáticas, programas). **Model Swarms** (arXiv:2410.11163) trata cada LLM especialista como uma partícula de PSO em uma variedade (*manifold*) de pesos do modelo e relata **ganho médio de 13,3%** sobre 12 linhas de base em 9 conjuntos de dados com apenas 200 instâncias. **SwarmPrompt** (ICAART 2025) hibridiza PSO + *Grey Wolf* para otimização de prompts. **AMRO-S** (arXiv:2603.12933) traz especialistas com feromônio inspirados em ACO para roteamento multiagente de LLMs — **aceleração de 4,7x**, evidência de roteamento interpretável e atualização assíncrona controlada por qualidade que desacopla inferência de aprendizado. Esta lição implementa PSO no espaço de parâmetros de prompt e ACO no roteamento de agentes, mede por que esses algoritmos clássicos se encaixam na era dos LLMs e quando não se encaixam.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 09 (Redes de Enxame Paralelas), Fase 16 · 14 (Consenso e BFT)
**Tempo:** ~75 minutos

## O problema

Você tem um prompt que pontua 62% na avaliação da sua tarefa. Você quer melhorá-lo. O caminho ingênuo é o ajuste manual sem gradiente, que escala mal. Aprendizado por reforço precisa de sinais de recompensa e *rollouts* suficientes para treinar. Fazer *backpropagation* através de prompts não é realmente possível — o prompt é uma string discreta, não um parâmetro diferenciável.

A otimização bioinspirada clássica — PSO para espaços de busca contínuos, ACO para seleção de caminhos — foi projetada exatamente para esse regime: sem gradiente, baseada em população, barata por avaliação. Combine-os com LLMs para o passo de busca sem gradiente e você obtém um otimizador surpreendentemente prático.

Os mesmos padrões se aplicam ao *roteamento* de agentes em sistemas multiagente. Uma trilha de feromônio estilo ACO registra qual agente funcionou melhor em qual tipo de tarefa, permite que o roteador explore a trilha e decai os feromônios para que rotas possam ser redescobertas.

## O conceito

### Revisão de PSO (Kennedy & Eberhart 1995)

*Particle Swarm Optimization*: população de partículas em um espaço de busca contínuo. Cada partícula tem posição `x_i` e velocidade `v_i`. A cada iteração:

```text
v_i <- w * v_i + c1 * r1 * (p_best_i - x_i) + c2 * r2 * (g_best - x_i)
x_i <- x_i + v_i
evaluate fitness(x_i)
update p_best_i if improved
update g_best if global best
```

Onde `p_best` é o melhor da própria partícula, `g_best` é o melhor do enxame, `w, c1, c2` são pesos de inércia + cognitivo + social, e `r1, r2` são fatores aleatórios.

### PSO em saídas de LLM — LMPSO

arXiv:2504.09247 adapta o PSO para saídas estruturadas geradas por LLM (expressões matemáticas, programas). Cada partícula é uma saída candidata. A velocidade é um *prompt* que descreve como modificar a saída atual em direção ao melhor pessoal/global. O LLM gera a nova saída a partir do prompt de velocidade. A "inércia" da velocidade é um prompt como "faça pequenas mudanças incrementais".

Isso funciona bem quando:
- A saída é estruturada (analisável por *parser*, avaliável).
- A aptidão (*fitness*) é automática (execuções de teste, avaliação aritmética).
- A população é pequena (~10-30 partículas) para que o total de chamadas de LLM permaneça gerenciável.

Não funciona bem quando a aptidão precisa de revisão humana — o custo por iteração se torna proibitivo.

### Model Swarms

arXiv:2410.11163 tira o PSO da camada de saída e o leva para a camada de *modelo*. Cada "partícula" é um LLM especialista (parâmetros). O enxame move os parâmetros em direção ao melhor coletivo por meio de uma atualização sem gradiente. Relatado: ganho médio de 13,3% sobre 12 linhas de base em 9 conjuntos de dados, com apenas 200 instâncias por iteração.

A percepção-chave é que modelos LLM especialistas já estão próximos em uma variedade compartilhada de parâmetros (pesos de adaptadores, deltas de LoRA). PSO nesse subespaço de baixa dimensão é barato e eficaz.

### Revisão de ACO (Dorigo 1992)

*Ant Colony Optimization*: formigas percorrem um grafo; cada caminho tem uma trilha de feromônio. As probabilidades de movimento das formigas são ponderadas pela força do feromônio. Formigas que completam a tarefa depositam feromônio proporcional à qualidade da solução. O feromônio decai ao longo do tempo.

### AMRO-S — ACO para roteamento de agentes

arXiv:2603.12933 usa ACO para roteamento multiagente. Cada tipo de tarefa é um "destino"; cada agente é uma rota possível. Feromônios fortalecem rotas que produzem boas saídas. Principais contribuições:

- **Evidência de roteamento interpretável.** A força do feromônio é um sinal legível por humanos.
- **Atualização assíncrona controlada por qualidade (*quality-gated*).** Feromônios são atualizados apenas após verificações de qualidade passarem, desacoplando a inferência do aprendizado.
- **Aceleração de 4,7x** no benchmark de roteamento multiagente.

A trava de qualidade importa: sem ela, agentes rápidos mas errados acumulam feromônio e o sistema trava em rotas ruins.

### Quando usar PSO / ACO para LLMs

**Use PSO quando:**
- O espaço de busca é contínuo ou mapeia para parâmetros contínuos (*embeddings* de prompt, pesos de LoRA, parâmetros numéricos de geração).
- A aptidão é barata e automática.
- A população pode ser pequena (10-30).

**Use ACO quando:**
- Você tem um problema de roteamento ou seleção de caminhos.
- As decisões se reforçam ao longo do tempo (os mesmos tipos de tarefa retornam).
- Você precisa de evidência interpretável para decisões de roteamento.

**Não use nenhum dos dois quando:**
- A aptidão exige revisão humana (caro demais por iteração).
- O espaço de busca é discreto e combinatório de uma forma que o PSO não cobre (use algoritmos genéticos em vez disso).
- Decisões em tempo real precisam de latência estrita (PSO/ACO convergem lentamente em relação a heurísticas de passagem única).

### Por que o bioinspirado ainda vence

Métodos baseados em gradiente precisam de sinais diferenciáveis. Saídas de LLM e decisões de roteamento não são trivialmente diferenciáveis. Métodos de pseudogradiente (roteadores por aprendizado por reforço, ajustadores de prompt estilo DPO) funcionam, mas exigem treinamento caro.

PSO e ACO precisam apenas de uma função *avaliadora*. Se você consegue pontuar uma saída candidata ou uma decisão de roteamento, consegue otimizar sobre o espaço. Isso torna a barreira de aplicabilidade muito menor.

### Limites práticos

- **Orçamento populacional.** N partículas × T iterações × custo por avaliação. Para avaliações de LLM a ~$0,02 / chamada, um PSO de 20 partículas rodando por 50 iterações custa ~$20. Planeje de acordo.
- **Exploração vs explotação.** A taxa de decaimento do feromônio e a inércia do PSO fazem um *trade-off*; decaimento rápido demais → esquece soluções; lento demais → fica preso em ótimos locais iniciais.
- **Deriva catastrófica.** Ambos os algoritmos podem convergir e depois divergir se a paisagem de aptidão mudar (nova distribuição de dados). Monitore a estabilidade da melhor aptidão.

```figure
swarm-stigmergy
```

## Construa na prática

`code/main.py` implementa:

- `LMPSO` — PSO sobre parâmetros numéricos de prompt (temperatura, pesos de `top_k`). A "geração de LLM" de cada partícula é simulada como uma função de aptidão roteirizada. Executa o algoritmo por 30 iterações e mostra a convergência de `g_best`.
- `AMRO_S` — roteamento estilo ACO. 3 agentes, 4 tipos de tarefa, matriz de feromônio, 100 tarefas roteadas. Imprime a distribuição `(task_type → escolhas de agente)` ao longo do tempo para mostrar a formação da trilha.
- Comparação: roteamento aleatório vs roteamento ACO no mesmo fluxo de tarefas. Mede qualidade e latência.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada:
- LMPSO: a aptidão `g_best` melhora de aleatória para quase ótima ao longo de 30 iterações.
- AMRO-S: a tabela de feromônio estabiliza no agente certo por tipo de tarefa; o roteamento ACO vence o aleatório em ~30-40% na qualidade e também reduz a latência (menos retentativas).

## Use na prática

`outputs/skill-swarm-optimizer.md` ajuda a escolher entre PSO, ACO, algoritmos genéticos e otimizadores baseados em gradiente para problemas de otimização de LLM / agentes.

## Entregue

- **Comece pequeno.** 10-20 partículas, 20-50 iterações. Escale apenas se a curva de convergência mostrar ganho claro.
- **Registre feromônios ou `g_best` por iteração.** Depurar otimizadores de enxame sem um rastro é doloroso.
- **Controle a qualidade das atualizações.** Especialmente para roteamento ACO: agentes rápidos e errados não devem acumular feromônio.
- **Reinicie o decaimento em mudança de distribuição.** Quando sua distribuição de avaliação muda, feromônios antigos ficam obsoletos; reinicie ou dobre a taxa de decaimento temporariamente.
- **Limite o custo por iteração.** Emita uma métrica de custo por iteração. Um PSO que custa $500 / iteração e ganha 0,5% não é entregável.

## Exercícios

1. Execute `code/main.py`. Observe a convergência do LMPSO. Varie o tamanho da população em 5, 10, 20, 50. Em qual tamanho o tempo até convergir satura?
2. Implemente um experimento de "deriva catastrófica": após a iteração 30, mude a função de aptidão. Quão rápido o PSO se adapta? Reiniciar `p_best` ajuda?
3. Adicione uma trava de qualidade ao AMRO-S: depósito de feromônio apenas em execuções com pontuação de avaliação > 0,7. Como isso muda a convergência em relação à versão sem trava?
4. Leia LMPSO (arXiv:2504.09247). Mapeie a "velocidade como um prompt" do artigo de volta para a sua velocidade numérica. O que se perde na simulação e o que é preservado?
5. Leia AMRO-S (arXiv:2603.12933). Implemente o "caminho rápido de inferência" desacoplado com atualização assíncrona de feromônio. Como isso muda a latência do sistema sob carga sustentada?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| PSO | "Particle Swarm Optimization" | Kennedy-Eberhart 1995. Otimizador sem gradiente baseado em população. |
| ACO | "Ant Colony Optimization" | Dorigo 1992. Otimização de caminho/rota via trilhas de feromônio. |
| LMPSO | "PSO com geração por LLM" | arXiv:2504.09247. Velocidade é um prompt; LLM produz candidatos. |
| Model Swarms | "PSO em pesos de especialistas" | arXiv:2410.11163. Atualização sem gradiente em subespaço de parâmetros do modelo. |
| AMRO-S | "ACO para roteamento de agentes" | arXiv:2603.12933. Matriz de feromônio sobre tipo-de-tarefa × agente. |
| p_best / g_best | "Melhor pessoal / global" | Melhores soluções encontradas até agora por partícula e pelo enxame. |
| Feromônio | "Memória de roteamento" | Força em uma aresta; decai ao longo do tempo; deposita na qualidade. |
| Atualização controlada por qualidade | "Só aprender com execuções boas" | Depósito de feromônio condicionado à verificação de qualidade. |
| Deriva catastrófica | "Mudança de distribuição" | A paisagem de aptidão muda; `p_best` e feromônios antigos ficam obsoletos. |

## Leitura adicional

- [Kennedy & Eberhart — Particle Swarm Optimization](https://ieeexplore.ieee.org/document/488968) — o artigo de PSO de 1995
- [Dorigo — Ant Colony Optimization](https://www.aco-metaheuristic.org/about.html) — fundamentos de ACO de 1992
- [LMPSO — Language Model Particle Swarm Optimization](https://arxiv.org/abs/2504.09247) — PSO para saídas estruturadas de LLM
- [Model Swarms — gradient-free LLM expert optimization](https://arxiv.org/abs/2410.11163) — PSO no subespaço de pesos do modelo
- [AMRO-S — ant-colony multi-agent routing](https://arxiv.org/abs/2603.12933) — roteamento orientado a feromônio com trava de qualidade
