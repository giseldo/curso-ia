# Society of Mind e debate multiagente

> A premissa de Minsky de 1986 — inteligência é uma sociedade de especialistas — é redescoberta a cada década. Em 2023, Du et al. a transformaram em um algoritmo concreto: várias instâncias de LLM propõem respostas, leem as respostas umas das outras, criticam e atualizam. Ao longo de N rodadas, convergem para um consenso que supera o CoT zero-shot e a reflexão em seis tarefas de raciocínio e factualidade. Dois achados importam: tanto **vários agentes** quanto **várias rodadas** contribuem de forma independente. A sociedade supera um monólogo de agente único; a troca em múltiplas rodadas supera a votação em uma única rodada.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo)
**Tempo:** ~60 minutos

## O problema

Self-consistency — amostrar um modelo muitas vezes e pegar a resposta majoritária — é a melhoria de raciocínio mais barata que você pode acoplar. Funciona, mas satura rápido. Você pode dobrar as amostras e não ver outro salto significativo.

O debate quebra a saturação. Em vez de N amostras independentes de um modelo, N agentes leem o raciocínio uns dos outros e revisam. A correlação entre amostras cai (elas deixam de ser i.i.d.), e o ponto de convergência costuma estar correto onde a votação i.i.d. estava confiantemente errada.

## O conceito

### O algoritmo de Du et al. 2023

De arXiv:2305.14325 (ICML 2024):

1. Cada um dos N agentes produz uma resposta inicial à pergunta.
2. Para a rodada r = 2..R: cada agente vê as respostas dos outros agentes na rodada r-1 e é solicitado: "considerando estas, dê sua resposta atualizada."
3. Após R rodadas, faz-se votação majoritária das respostas finais.

O artigo testa em MMLU, GSM8K, biografias, MATH e benchmarks de factualidade. O debate supera consistentemente o CoT e a Self-Reflection.

### Dois botões independentes

Ablações do mesmo artigo:

- **Apenas o número de agentes** (1 rodada, voto majoritário de N) supera o agente único na maioria das tarefas, mas atinge um platô.
- **Apenas o número de rodadas** (1 agente vendo seu próprio raciocínio anterior) mal ajuda — a fraqueza conhecida da reflexão.
- **Os dois juntos** produzem os grandes saltos. A troca em múltiplas rodadas entre vários agentes é o que gera o ganho.

### Por que funciona

Dois mecanismos:

1. **Exposição à discordância.** Quando um agente vê a cadeia de raciocínio de outro com conclusão diferente, ele precisa justificar ou atualizar. De qualquer forma, o contexto da rodada r+1 é mais rico que o da rodada r.
2. **Redução de erro correlacionado.** Na self-consistency, todas as amostras vêm do mesmo modelo, então os erros se correlacionam — você faz a média até uma resposta confiantemente errada. Modelos ou seeds diferentes descorrelacionam. Diferentes *visões debatidas* descorrelacionam ainda mais.

### Debate heterogêneo

O A-HMAD e trabalhos relacionados usam *modelos-base diferentes* para agentes diferentes. Llama + Claude + GPT debatendo reduz o colapso por monocultura (Lição 26), porque os erros correlacionados de uma família de modelos não são compartilhados pelas outras.

Desvantagem: um modelo fraco participando do debate pode arrastar o consenso para a sua resposta errada (veja "Should we be going MAD?", arXiv:2311.17371).

### NLSOM — a extensão de 129 agentes

Zhuge et al. ("Mindstorms in Natural Language-Based Societies of Mind", arXiv:2305.17066) escalaram essa ideia para sociedades de 129 membros. O resultado: especialização e auto-organização emergem com a escala, e o sistema supera o agente único em tarefas como resposta visual a perguntas.

### Modos de falha

- **Cascata de bajulação (sycophancy).** Todos os agentes cedem ao agente que soa mais confiante. O debate colapsa para a voz mais alta. Ajuda instruir papéis adversariais ("um agente deve defender a posição contrária").
- **Desvio de tópico.** Debates de muitas rodadas se afastam da pergunta original. Mitigação: reinjetar a pergunta a cada rodada.
- **Explosão de computação.** N agentes × R rodadas = N·R chamadas de LLM, cada uma com um contexto crescente. Um debate de 5 agentes e 5 rodadas são 25 chamadas com contexto crescente. O custo por pergunta pode exceder 10× o de uma única chamada de CoT.

```figure
multi-agent-debate
```

## Construa na prática

`code/main.py` executa um debate de 3 agentes × 3 rodadas sobre uma questão de matemática, em que cada agente começa com uma resposta diferente (possivelmente errada). Os agentes são roteirizados — cada um "atualiza" fazendo a média das respostas dos vizinhos ponderada por uma confiança roteirizada. A convergência é visível no log rodada a rodada.

A demo mostra dois efeitos principais:

- Uma única rodada de troca aproxima os agentes da resposta correta.
- Rodadas extras após a rodada 2 mostram retornos decrescentes (condiz com o platô de Du et al.).

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

## Use na prática

`outputs/skill-debate-configurator.md` configura um debate para uma nova tarefa: número de agentes, número de rodadas, heterogeneidade (mesmo modelo vs misto), atribuição de papéis (simétrico vs um adversarial). Também estima o custo em tokens antes de você executar.

## Entregue

Se for entregar debate:

- **Limite as rodadas em 3.** Du et al. mostram que 3 rodadas capturam a maior parte do ganho. Mais é custo, não qualidade.
- **Limite os agentes em 5.** Acima de 5, o inchaço de contexto e o custo dominam.
- **Heterogêneo por padrão.** Pelo menos dois modelos-base diferentes no pool.
- **Vaga adversarial.** Um agente instruído a discordar de qualquer forma. Quebra a bajulação.
- **Registre cada rodada.** Sistemas de debate que escondem rodadas intermediárias não podem ser depurados nem auditados.

## Exercícios

1. Execute `code/main.py`, depois defina o número de rodadas como 5 e observe os retornos decrescentes. Em qual rodada a convergência adicional para?
2. Adicione um quarto agente com papel adversarial: sempre discordar da maioria atual. Isso quebra ou melhora a convergência?
3. Plote (imprima) a pontuação de concordância por rodada (fração de agentes na resposta majoritária). Quando chega a 1,0 e isso equivale a "correto"?
4. Leia as ablações da Seção 4 de Du et al. Replique o resultado "apenas agentes" vs "apenas rodadas" vs "ambos" usando este código.
5. Leia "Should we be going MAD?" (arXiv:2311.17371) e liste duas variantes de debate além do round-robin — por exemplo, conduzido por juiz, chain-of-debate, adversarial.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Society of Mind | "A ideia do Minsky" | Inteligência como especialistas que interagem; o enquadramento de 1986 agora operacionalizado via debate de LLMs. |
| Debate multiagente | "Agentes discutem" | N agentes propõem, criticam uns aos outros, revisam ao longo de R rodadas e votam por maioria. |
| Consenso | "Eles concordam" | Não é verdade epistêmica — apenas a fração na resposta majoritária. Pode estar confiantemente errado. |
| Rodadas | "Passos de troca" | Uma rodada = cada agente lê os outros e atualiza uma vez. |
| Debate heterogêneo | "Misturar famílias de modelos" | Usar modelos-base diferentes para descorrelacionar erros. |
| Cascata de bajulação | "Todos concordam com o mais barulhento" | Falha de debate em que agentes cedem ao agente mais confiante, independentemente de estar correto. |
| NLSOM | "Sociedade de 129 agentes" | Natural-language society of mind; a versão em escala de Zhuge et al. |
| Erro correlacionado | "Mesmo modelo, mesmo bug" | Por que a self-consistency satura; o debate entre visões diferentes descorrelaciona. |

## Leitura complementar

- [Du et al. — Improving Factuality and Reasoning in Language Models through Multiagent Debate](https://arxiv.org/abs/2305.14325) — o artigo de referência, ICML 2024
- [Zhuge et al. — Mindstorms in Natural Language-Based Societies of Mind](https://arxiv.org/abs/2305.17066) — NLSOM de 129 agentes
- [Should we be going MAD? A Look at Multi-Agent Debate Strategies for LLMs](https://arxiv.org/abs/2311.17371) — avalia variantes de debate em benchmarks
- [Debate project page](https://composable-models.github.io/llm_debate/) — código, demos e detalhes das ablações de Du et al.
