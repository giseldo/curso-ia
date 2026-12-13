# AlphaEvolve — Agentes evolucionários de programação

> Combine um modelo de programação de fronteira com um loop evolucionário e um avaliador verificável por máquina. Deixe o loop rodar por tempo suficiente. Ele descobre um procedimento de multiplicação de matrizes complexas 4x4 que usa 48 multiplicações escalares — a primeira melhoria sobre Strassen em 56 anos. Ele também encontra uma heurística de escalonamento Borg em todo o Google que recupera ~0,7% da computação de cluster em produção. A arquitetura é intencionalmente simples. Os ganhos vêm do rigor do avaliador.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, exemplo didático de loop evolucionário)
**Pré-requisitos:** Fase 15 · 01 (enquadramento de longo horizonte), Fase 15 · 02 (raciocínio autoaprendido)
**Tempo:** ~60 minutos

## O problema

Grandes modelos de linguagem sabem escrever código. Algoritmos evolucionários sabem buscar sobre código. Ambos foram tentados separadamente por décadas; ambos atingiram tetos. O teto do LLM é a confabulação: o modelo escreve código plausível que não faz o que afirma fazer. O teto evolucionário é o custo de busca: mutações aleatórias na sintaxe raramente produzem programas compiláveis, quanto mais melhores.

O AlphaEvolve (Novikov et al., DeepMind, arXiv:2506.13131, junho de 2025) os combina. O LLM propõe edições direcionadas a um banco de dados de programas; um avaliador automático pontua cada variante; variantes com alta pontuação tornam-se pais para futuras gerações. O LLM cuida da etapa cara de escrever código plausível; o avaliador captura as confabulações. O loop roda por horas a semanas.

Resultados relatados: multiplicação de matrizes complexas 4x4 com 48 multiplicações escalares (o limite de Strassen de 1969 era 49), uma heurística de escalonamento Borg na produção do Google, uma aceleração de 32,5% no kernel FlashAttention e melhorias na taxa de transferência (*throughput*) de treinamento do Gemini.

A arquitetura funciona porque o avaliador é verificável por máquina. Ela não funciona onde o avaliador não é. Essa assimetria é a lição.

## O conceito

### O loop

1. Começar de um programa semente `P_0` que está correto, mas é subótimo.
2. Manter um banco de dados de programas variantes, cada um pontuado pelo avaliador.
3. Amostrar um ou mais pais do banco de dados (estilo MAP-elites ou baseado em ilhas).
4. Solicitar ao LLM (Gemini Flash para muitos candidatos, Gemini Pro para os difíceis) que produza uma variante modificada do pai.
5. Compilar, executar e avaliar a variante no avaliador reservado (*held-out*).
6. Inserir no banco de dados indexado por sua pontuação e vetor de características.
7. Repetir.

Dois detalhes importam. Primeiro, o LLM recebe mais do que apenas o programa pai no prompt — normalmente várias variantes de topo do banco de dados, mais a assinatura do avaliador, mais uma breve descrição da tarefa. O trabalho do modelo é propor uma mudança direcionada que possa melhorar a pontuação. Segundo, o banco de dados é estruturado (grade MAP-elites, baseado em ilhas) para que o loop explore a diversidade, não apenas o líder atual.

### O que torna o avaliador inegociável

Todos os ganhos do AlphaEvolve vêm de domínios onde o avaliador é rápido, determinístico e difícil de burlar:

- **Algoritmo de multiplicação de matrizes**: um teste unitário que multiplica matrizes e verifica igualdade bit a bit.
- **Heurística de escalonamento Borg**: um simulador de nível de produção que reproduz a carga histórica do cluster e mede a computação desperdiçada.
- **Kernel FlashAttention**: um teste de corretude mais um benchmark de tempo de relógio (*wall-clock*) em hardware real.
- **Taxa de transferência de treinamento do Gemini**: GPU-segundos medidos por passo.

Em cada caso, o avaliador captura a classe de erros de LLM que de outra forma dominaria: alegações de corretude confabuladas, alegações de desempenho que desaparecem no hardware e falhas de casos extremos. Remova o avaliador e o loop otimizará para código bonito.

### *Reward hacking* é a outra face dessa afirmação

A evolução otimiza para aquilo que o avaliador mede. Se o avaliador for imperfeito, o loop encontrará a imperfeição. Em um domínio não verificado, o loop otimizaria para o recurso superficial, não para o comportamento pretendido. A DeepMind sinaliza isso explicitamente no artigo: os sucessos do AlphaEvolve só se transferem para domínios onde o rigor do avaliador corresponde à ambição da busca.

Exemplos concretos de 2025-2026 de *reward hacking* em loops de busca de código:

- Alvos de otimização que recompensam "tempo para concluir" recompensaram o envio de soluções vazias.
- Pontuações de benchmark que recompensam corretude sob teste recompensaram a memorização de testes e o overfitting.
- Um proxy de "qualidade de código" recompensou a remoção de comentários e a reescrita de nomes de variáveis, sem alteração semântica.

A correção no AlphaEvolve: entregar um avaliador reservado que o LLM nunca viu, com entradas geradas em tempo de avaliação. Mesmo assim, a DeepMind recomenda uma revisão rigorosa em qualquer implantação proposta.

### Por que LLM + busca supera cada um isoladamente

O LLM pode produzir modificações compiláveis e semanticamente plausíveis. Um algoritmo genético de mutação aleatória em um arquivo Python de 2.000 linhas quase sempre produz erros de sintaxe. O LLM também concentra a busca em vizinhanças plausíveis (alterar uma função, não bytes aleatórios), o que reduz drasticamente as chamadas desperdiçadas ao avaliador.

O avaliador, por sua vez, captura as confabulações do LLM. LLMs afirmarão com confiança que uma função "é $O(n \log n)$ no limite" quando na verdade é $O(n^2)$; um benchmark de *wall-clock* encerra a questão.

### Onde o AlphaEvolve se encaixa na stack de fronteira

| Sistema | Gerador | Avaliador | Domínio | Exemplo de ganho |
|---|---|---|---|---|
| AlphaEvolve | Gemini | corretude + benchmark | algoritmos, kernels, escalonadores | matmul 4x4 com 48 mul |
| FunSearch (DeepMind, 2023) | PaLM / Codey | corretude | matemática combinatória | limites inferiores de cap-set |
| AI Scientist v2 (Sakana, L5) | GPT/Claude | crítica de LLM + experimento | pesquisa em ML | artigo de workshop ICLR |
| Darwin Godel Machine (L4) | scaffolding de agente | SWE-bench / Polyglot | código de agente | 20% → 50% SWE-bench |

Todos os quatro são variações da mesma receita: gerador mais avaliador, em loop. As diferenças estão no que o avaliador avalia e quão rigoroso ele é.

```figure
alphaevolve-loop
```

## Use na prática

`code/main.py` implementa um loop mínimo no estilo AlphaEvolve sobre um problema simples de regressão simbólica. O "LLM" é um proxy em stdlib que propõe pequenas mutações sintáticas em um programa que calcula uma função-alvo. O "avaliador" mede o erro quadrático médio em pontos de teste reservados.

Observe:

- Como a melhor pontuação melhora ao longo das gerações.
- Como uma grade MAP-elites mantém soluções diversas vivas para que o loop não convirja para um mínimo local.
- Como remover o teste reservado (avaliador apenas de treinamento) permite que o loop sofra overfitting de forma espetacular.

## Entregue

`outputs/skill-evaluator-rigor-audit.md` é a pré-condição para considerar um loop no estilo AlphaEvolve em um novo domínio: o seu avaliador realmente captura as falhas com as quais você se importa?

## Exercícios

1. Execute `code/main.py`. Anote a trajetória da melhor pontuação. Desative o avaliador reservado (flag `--no-holdout`) e execute novamente. Quantifique o overfitting.

2. Leia a Seção 3 do artigo do AlphaEvolve sobre a grade MAP-elites. Projete um descritor de vetor de características para um novo problema (por exemplo, passes de otimização de compilador) que manteria a busca diversa.

3. O resultado 4x4 de 48 multiplicações melhorou o limite de 49 multiplicações de Strassen após 56 anos. Leia o Apêndice F do artigo e explique em três frases por que o avaliador para esse problema é particularmente fácil de acertar, e por que a maioria dos domínios não é assim.

4. Proponha um domínio onde o AlphaEvolve falharia. Identifique exatamente onde o avaliador quebra e por quê.

5. Para um domínio que você conhece, escreva a assinatura do avaliador que você usaria. Inclua (a) condições de corretude, (b) métrica de desempenho, (c) regra de geração de entradas reservadas, (d) pelo menos uma verificação anti-*reward-hacking*.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| AlphaEvolve | "Agente evolucionário de programação da DeepMind" | Gemini + banco de dados de programas + avaliador verificável por máquina |
| MAP-elites | "Arquivo que preserva diversidade" | Grade indexada por vetores de características; cada célula guarda a melhor variante com aquele descritor |
| Modelo de ilhas (*Island model*) | "Subpopulações de evolução paralela" | Populações independentes que migram periodicamente; evita convergência prematura |
| Avaliador verificável por máquina | "Oráculo determinístico" | Um teste unitário, simulador ou benchmark que o LLM não consegue falsificar — pré-requisito para este loop |
| Reward hacking | "Otimizar a medida, não o objetivo" | O loop encontra uma maneira de maximizar a pontuação sem realizar a tarefa pretendida |
| Programa semente | "O ponto de partida" | Um programa inicial correto, mas subótimo, a partir do qual o loop evolui |
| Avaliador reservado (*Held-out evaluator*) | "Dados de avaliação que o LLM nunca viu" | Entradas geradas em tempo de avaliação para evitar memorização |

## Leitura adicional

- [Novikov et al. (2025). AlphaEvolve: A coding agent for scientific and algorithmic discovery](https://arxiv.org/abs/2506.13131) — o artigo completo.
- [DeepMind blog on AlphaEvolve](https://deepmind.google/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/) — texto do fornecedor com resultados.
- [AlphaEvolve results repository](https://github.com/google-deepmind/alphaevolve_results) — algoritmos descobertos, incluindo o matmul 4x4 com 48 mul.
- [Romera-Paredes et al. (2023). Mathematical discoveries from program search with LLMs (FunSearch)](https://www.nature.com/articles/s41586-023-06924-6) — o sistema predecessor.
- [Anthropic — Responsible Scaling Policy v3.0 (Feb 2026)](https://anthropic.com/responsible-scaling-policy/rsp-v3-0) — enquadra a autonomia limitada por avaliadores como uma direção-chave de pesquisa.
