# Negociação e Barganha

> Agentes negociam recursos, preços, alocações de tarefas e termos. O conjunto de benchmarks de 2026 é claro: o NegotiationArena (arXiv:2402.05863) mostra que LLMs podem melhorar ganhos em ~20% via manipulação de persona ("desespero"); "Measuring Bargaining Abilities" (arXiv:2402.15813) mostra que comprar é mais difícil do que vender e a escala não ajuda — seu **OG-Narrator** (gerador de ofertas determinístico + narrador LLM) elevou a taxa de acordos de 26,67% para 88,88%; a *Large-Scale Autonomous Negotiation Competition* (arXiv:2503.06416) executou ~180 mil negociações e descobriu que agentes com **ocultação de cadeia de pensamento (*chain-of-thought-concealing*)** vencem ao esconder o raciocínio dos oponentes; Bhattacharya et al. 2025 nas métricas do *Harvard Negotiation Project* classificaram Llama-3 como o mais eficaz, Claude-3 como o mais agressivo e GPT-4 como o mais justo. Esta lição implementa o *Contract Net Protocol* (o ancestral FIPA, Lição 02), conecta um comprador/vendedor estilo LLM, executa uma decomposição estilo OG-Narrator e mede como a taxa de acordos muda com cada escolha estrutural.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 02 (Herança FIPA-ACL), Fase 16 · 09 (Redes de Enxame Paralelas)
**Tempo:** ~75 minutos

## O problema

Dois agentes precisam concordar em um preço. Deixados por conta própria com prompts puramente em linguagem, os LLMs de 2024-2026 fecham acordos a taxas surpreendentemente baixas (~27% em barganhas fortemente parametrizadas em arXiv:2402.15813). A escala não resolve: o GPT-4 não é estruturalmente melhor em barganhar do que o GPT-3.5; ele é melhor na *linguagem* da barganha.

O problema raiz é que LLMs misturam dois trabalhos — decidir a oferta e narrar a oferta. O OG-Narrator separou isso: um gerador de ofertas determinístico calcula movimentos numéricos; o LLM apenas narra. A taxa de acordos salta para ~89%.

Isso espelha uma descoberta clássica de sistemas multiagente: desacoplar o mecanismo da camada de comunicação vence. O *Contract Net Protocol* (FIPA, 1996; Smith, 1980) é o mecanismo de mercado de tarefas de referência. Conecte um LLM no espaço de narração e você obtém um mercado de tarefas moderno impulsionado por LLM.

## O conceito

### Contract Net, em um parágrafo

O *Contract Net Protocol* de Smith (1980): um **gerente (*manager*)** transmite um **chamado para propostas (`cfp`)**; **licitantes (*bidders*)** respondem com mensagens **`propose`** contendo suas ofertas; o gerente escolhe um vencedor e envia **`accept-proposal`** ao vencedor e **`reject-proposal`** aos perdedores. O vencedor executa o trabalho. Mensagem opcional: **`refuse`** (o licitante recusa fazer proposta). A FIPA codificou isso como o protocolo de interação `fipa-contract-net`.

### Por que o OG-Narrator vence

"Measuring Bargaining Abilities of Language Models" (arXiv:2402.15813) observou que:

- LLMs frequentemente quebram as regras da barganha (oferecem preços sem sentido, ignoram a ZOPA do outro lado).
- Eles ancoram mal (aceitam primeiras ofertas ruins; fazem contrapropostas em valores simbólicos em vez de estratégicos).
- A escala por si só não corrige isso. Modelos maiores produzem linguagem mais plausível com erros estratégicos semelhantes.

A decomposição OG-Narrator:

```text
           ┌──────────────────┐         ┌──────────────────┐
  estado → │ offer generator  │ preço → │  LLM narrator    │ → mensagem
           │ (determinístico) │         │  (escreve o      │
           │                  │         │   acompanhamento │
           └──────────────────┘         │   estilo humano) │
                                        └──────────────────┘
```

O gerador de ofertas é uma estratégia clássica de negociação: um modelo de barganha de Rubinstein, uma estratégia de Zeuthen ou um simples *tit-for-tat* sobre o preço. O LLM narra. A mensagem contém o preço determinístico e o enquadramento em linguagem natural.

A taxa de acordos salta porque:
- Os preços permanecem na zona de barganha.
- As âncoras são estratégicas, não emocionais.
- O LLM faz aquilo em que é bom: escrever.

### Descobertas do NegotiationArena

arXiv:2402.05863 fornece o benchmark canônico. Principais descobertas:

- LLMs podem melhorar ganhos em ~20% adotando personas ("Estou desesperado para vender isso até sexta-feira") — a manipulação de persona é uma tática real.
- Agentes justos/cooperativos são explorados por agentes adversariais; a defesa exige contrapostura explícita.
- Pareamentos simétricos convergem para resultados desiguais em cerca de 40% dos cenários do benchmark.

Isso não é "LLMs são maus negociadores". É "LLMs negociam demais como humanos, incluindo as partes exploráveis".

### Ocultação da cadeia de pensamento (*Chain-of-thought concealment*)

A *Large-Scale Autonomous Negotiation Competition* (arXiv:2503.06416) executou ~180 mil negociações entre muitas estratégias de LLM. Os vencedores ocultaram seu raciocínio dos oponentes:

- Se um agente imprime "Só vou até $75; meu preço de reserva é $70" em um bloco de rascunho (*scratchpad*) visível publicamente, o oponente lê.
- Os vencedores calculam a estratégia em privado; o canal de saída contém apenas a oferta e a narração mínima necessária.

Este é um eco de 2026 da teoria dos jogos clássica (Aumann 1976 sobre racionalidade e informação): revelar sua valoração privada custa ganho (*payoff*). LLMs não intuem isso e alegremente digitam suas reservas em rastros de raciocínio que se tornam visíveis ao oponente.

Lição de engenharia: separe o contexto do *scratchpad* privado do contexto da mensagem pública. Não é opcional.

### Bhattacharya et al. 2025 — classificações de modelos

Nas métricas do *Harvard Negotiation Project* (negociação baseada em princípios, respeito à BATNA, reciprocidade de interesses):

- **Llama-3** foi o mais eficaz em fechar barganhas (taxa de acordos + ganho).
- **Claude-3** foi o negociador mais agressivo (âncoras altas, concessões tardias).
- **GPT-4** foi o mais justo (menor variância de ganho entre pareamentos).

Este é um retrato de 2025. O ponto não é qual modelo vence em abril de 2026 — é que diferentes modelos base têm estilos de negociação persistentes. Conjuntos heterogêneos (Lição 15) incluem isso como uma fonte de diversidade.

### Alocação de tarefas via Contract Net + LLM

A reutilização moderna do Contract Net para multiagente com LLM:

1. O agente gerente decompõe uma tarefa em unidades.
2. Transmite `cfp` com a descrição da tarefa para agentes trabalhadores.
3. Cada trabalhador retorna uma oferta: `(price, eta, confidence)` onde o preço pode ser tokens, unidades de computação ou dólares.
4. O gerente escolhe vencedores (único ou múltiplos, dependendo da tarefa) e adjudica.
5. Trabalhadores rejeitados ficam livres para dar lances em outras tarefas.

Isso escala bem além de 100 trabalhadores porque a coordenação é transmitir-e-responder, não um chat síncrono. Usado em produção: padrões de orquestração do Microsoft Agent Framework, algumas implementações de LangGraph.

### Negociação Interativa LLM-Stakeholders

NeurIPS 2024 (https://proceedings.neurips.cc/paper_files/paper/2024/file/984dd3db213db2d1454a163b65b84d08-Paper-Datasets_and_Benchmarks_Track.pdf) introduz jogos pontuáveis multipartidários com **pontuações secretas** e **limiares mínimos de aceitação**. Cada *stakeholder* tem utilidades privadas; o LLM deve inferi-las a partir das mensagens. Esta é a generalização da barganha bilateral para a formação de coalizões de N partes. Relevante para mercados de tarefas em produção com capacidades heterogêneas de trabalhadores.

### A regra de narração vs. mecanismo

Em todos os benchmarks de negociação de 2024-2026, a regra de engenharia consistente é:

> Deixe o LLM narrar. Não deixe o LLM calcular a oferta.

Se a oferta precisa ser um número (preço, ETA, quantidade), gere-o deterministicamente a partir do estado da negociação e faça o LLM produzir o enquadramento. Se a oferta precisa ser uma estrutura de proposta (decomposição de tarefa, atribuição de papéis), deixe o LLM redigi-la, mas valide-a contra um esquema e verifique restrições antes de enviar.

```figure
a5-og-narrator
```

## Construa na prática

`code/main.py` implementa:

- `ContractNetManager`, `ContractNetTask`, `Bid` — gerente + licitantes, transmite `cfp`, coleta propostas, adjudica.
- `og_narrator_bargain(state, rng)` — comprador OG-Narrator: concessão determinística estilo Zeuthen em direção ao ponto médio.
- `seller_response(state, rng)` — política determinística de contraproposta do vendedor (a verdade fundamental estrutural para ambos os estilos).
- `naive_llm_bargain(state, rng)` — simula um negociador totalmente LLM: escolhe preços com alta variância, frequentemente fora da ZOPA.
- Medição: taxa de acordos ao longo de 1000 tentativas com preços de reserva frescos amostrados por tentativa.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: taxa de acordos do LLM ingênuo ~65-75%; taxa de acordos do OG-Narrator ~85-95%; a diferença de 15-25 pontos é a vantagem estrutural de decompor a geração de ofertas da narração. Além disso, um exemplo de alocação de mercado de tarefas Contract Net com três licitantes e uma tarefa.

## Use na prática

`outputs/skill-bargainer-designer.md` projeta um protocolo de barganha: quem gera ofertas (determinístico ou LLM), quem narra, como *scratchpads* privados se separam de mensagens públicas e como a taxa de acordos é monitorada.

## Entregue

Lista de verificação para barganha em produção:

- **Separe o *scratchpad*.** O estado privado nunca chega ao contexto do oponente. Isso é inegociável.
- **Geração determinística de ofertas.** Preços, quantidades, ETAs: calcule, não peça via prompt.
- **Valide todas as ofertas recebidas** contra um esquema. Rejeite ofertas fora da ZOPA na fronteira do protocolo.
- **Limite as rodadas.** Máximo de 3-5 rodadas; escale para um mediador em caso de impasse.
- **Meça continuamente a taxa de acordos e a variância de ganho.** Uma taxa de acordos em queda é um sintoma — frequentemente deriva de prompt ou um ataque do lado do oponente.
- **Registre todas as propostas rejeitadas** com a justificativa determinística. Para gerentes Contract Net, licitantes perdedores precisam entender o motivo.

## Exercícios

1. Execute `code/main.py`. Confirme que o OG-Narrator vence o LLM ingênuo na taxa de acordos. Por quanto?
2. Implemente a **melhoria de ganho baseada em persona** (arXiv:2402.05863) — o comprador adota uma persona "desesperado para comprar esta semana" apenas na narração, mantendo o gerador de ofertas inalterado. A taxa de acordos ou o ganho mudam?
3. Implemente a **ocultação de cadeia de pensamento**: mantenha uma string de *scratchpad* privado que não é passada ao oponente. O que acontece se você vazá-la acidentalmente (simule trocando os canais)?
4. Estenda o Contract Net para um leilão com N licitantes e preço de reserva. Quando todos os lances excedem a reserva, como o gerente decide entre o menor preço e a maior qualidade? Qual regra de adjudicação você escolhe e por quê?
5. Leia Bhattacharya et al. 2025 sobre as métricas do *Harvard Negotiation Project*. Implemente dois negociadores com estilos diferentes (agressivo vs justo). Meça a variância de ganho sob pareamentos simétricos e assimétricos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Contract Net | "Mercado de tarefas" | Smith 1980, FIPA 1996. `cfp` + `propose` + `accept`/`reject`. O mercado de tarefas canônico. |
| ZOPA | "Zona de acordo possível" | Sobreposição entre o máximo do comprador e o mínimo do vendedor. Ofertas fora dela não fecham. |
| BATNA | "Melhor alternativa a um acordo negociado" | Seu plano B se este acordo falhar. Define seu preço de reserva. |
| OG-Narrator | "Gerador de ofertas + narrador" | Decomposição: oferta determinística, narração por LLM. |
| Estratégia de Zeuthen | "Concessão minimizadora de risco" | Gerador clássico de ofertas que concede com base em limites de risco. |
| Barganha de Rubinstein | "Equilíbrio de ofertas alternadas" | Modelo da teoria dos jogos para barganha de horizonte infinito com desconto. |
| Ocultação de CoT | "Esconda seu raciocínio" | Vencedores em arXiv:2503.06416 mantiveram *scratchpads* privados; o canal público mostra apenas a oferta. |
| Manipulação de persona | "Postura emocional" | arXiv:2402.05863: ~20% de ganho de *payoff* com personas de desespero/urgência. |

## Leitura adicional

- [NegotiationArena](https://arxiv.org/abs/2402.05863) — o benchmark; descobertas sobre manipulação de persona e exploração
- [Measuring Bargaining Abilities of Language Models](https://arxiv.org/abs/2402.15813) — OG-Narrator e o resultado de comprador mais difícil que vendedor
- [Large-Scale Autonomous Negotiation Competition](https://arxiv.org/abs/2503.06416) — ~180 mil negociações; ocultação de cadeia de pensamento vence
- [LLM-Stakeholders Interactive Negotiation (NeurIPS 2024)](https://proceedings.neurips.cc/paper_files/paper/2024/file/984dd3db213db2d1454a163b65b84d08-Paper-Datasets_and_Benchmarks_Track.pdf) — jogos pontuáveis multipartidários com utilidades secretas
- [Smith 1980 — The Contract Net Protocol](https://ieeexplore.ieee.org/document/1675516) — o mecanismo clássico, IEEE Transactions on Computers
