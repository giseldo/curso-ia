# Economias de Agentes, Incentivos em Tokens e Reputação

> Agentes autônomos de longo horizonte (a curva de trabalho de 1 hora a 8 horas da METR) precisam de agência econômica. A **pilha emergente de 5 camadas** é: **DePIN** (computação física) → **Identidade** (W3C DIDs + capital de reputação) → **Cognição** (RAG + MCP) → **Liquidação (*Settlement*)** (*account abstraction*) → **Governança** (*Agentic DAOs*). Redes de incentivo de agentes em produção incluem **Bittensor** (sub-redes TAO recompensam modelos específicos por tarefa), **Fetch.ai / ASI Alliance** (LLM ASI-1 Mini + token FET) e **Gonka** (PoW baseado em *transformer* que realoca computação para tarefas produtivas de IA). Trabalho acadêmico: o LaMAS descentralizado da AAMAS 2025 usa **atribuição de crédito por valor de Shapley** para recompensar de forma justa os agentes contribuintes; "Mechanism design for large language models" do Google Research propõe **leilões de tokens** com pagamento de segundo preço sob agregação monotônica. Esta lição constrói um mercado mínimo de agentes, aplica atribuição de crédito por valor de Shapley a um *pipeline* multiagente e executa um leilão de tokens de segundo preço para que a maquinaria da teoria dos jogos se fixe de forma concreta.

**Tipo:** Aprender
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 16 (Negociação e Barganha), Fase 16 · 09 (Redes de Enxame Paralelas)
**Tempo:** ~75 minutos

## O problema

Sistemas multiagente ficam complicados quando os agentes produzem valor em conjunto, mas precisam ser recompensados individualmente. Mecanismos clássicos — divisão igualitária, o último contribuinte leva tudo — são injustos ou manipuláveis. A recompensa baseada em coalizão via valores de Shapley é justa por construção, mas cara de calcular. A literatura de 2025-2026 impulsiona aproximações úteis: amostragem de Shapley, leilões de agregação monotônica e reputação *on-chain* que se acumula a partir de contribuições confirmadas.

Além da atribuição de crédito, o campo voltou-se para agentes econômicos reais: Bittensor TAO recompensa mineração de computação para fazer *fine-tuning* de modelos específicos de sub-rede, Fetch.ai/ASI recompensa o uso do LLM ASI-1 Mini com tokens FET, e Gonka realoca *proof-of-work* de *transformer* para tarefas produtivas de IA. Agentes que transacionam autonomamente existem hoje; a questão é como alinhar incentivos.

Esta lição trata economias de agentes como uma família específica de problemas — atribuição de crédito, design de mecanismos e reputação — e constrói cada uma com a matemática mínima para que as ideias fiquem.

## O conceito

### A pilha de 5 camadas da economia de agentes

1. **DePIN (computação física).** Infraestrutura descentralizada que aluga GPU, armazenamento, largura de banda. Sub-redes Bittensor, Render Network, Akash. Não é específica de agentes; os agentes a utilizam.
2. **Identidade.** Identificadores Descentralizados W3C (DIDs) dão a cada agente um ID durável independente de qualquer plataforma. A reputação se acumula no DID. O *Agent Network Protocol* (ANP) usa DID como camada de descoberta.
3. **Cognição.** O ciclo de raciocínio do agente: LLM + RAG + MCP. É o que as outras fases constroem.
4. **Liquidação (*Settlement*).** *Account abstraction* (ERC-4337) permite que agentes paguem *gas* a partir de seus próprios saldos sem possuir ETH. Agentes podem pagar por serviços, uns aos outros ou por computação.
5. **Governança.** *Agentic DAOs*: estruturas de governança onde humanos *e* agentes votam em mudanças de protocolo, com poder de voto ligado à reputação.

Nem todo sistema em produção usa todas as cinco. O Bittensor usa 1, 2, parcialmente 3, parcialmente 4, nada de 5. Agentes da OpenAI não usam nenhuma exceto a 3. A pilha é um mapa de referência, não um requisito.

### Bittensor, Fetch.ai, Gonka — o que roda na prática

**Bittensor (TAO).** Sub-redes são tarefas especializadas (modelagem de linguagem, geração de imagens, previsão). Mineradores submetem saídas de modelos. Validadores as ranqueiam; pontuação ponderada por *stake* distribui as recompensas em TAO. Cada sub-rede tem sua própria avaliação. A lição econômica: pague pela qualidade da saída específica da tarefa, não pela computação gasta.

**Fetch.ai / ASI Alliance.** O LLM ASI-1 Mini roda na rede da Fetch.ai; usuários pagam tokens FET pela inferência. A narrativa de agentes como pares é mais forte aqui: um agente na Fetch pode chamar outro para uma tarefa e pagar em FET.

**Gonka.** *Proof-of-work* de *transformer*: o "trabalho" são passagens *forward* de um *transformer*. Mineradores ganham executando tarefas de inferência que têm saídas corretas conhecidas (dos dados de treinamento). PoW produtivo em recursos em vez de PoW baseado em *hash*.

Todos os três estão em grau de produção em abril de 2026. A distribuição de ganhos difere. O Bittensor recompensa qualidade relativa aos validadores da sub-rede; Fetch recompensa utilidade medida por usuários pagantes; Gonka recompensa trabalho de inferência verificável.

### Atribuição de crédito por valor de Shapley

Três agentes colaboram em uma tarefa. A saída pontua 0,8. Quem contribuiu com o quê?

Valor de Shapley: a alocação de crédito única que satisfaz quatro axiomas (eficiência, simetria, linearidade, nulidade). Para o agente `i`:

```text
shapley(i) = (1/N!) * sum over all orderings O of (v(S_i_O ∪ {i}) - v(S_i_O))
```

onde `S_i_O` é o conjunto de agentes antes de `i` na ordenação `O`. Na prática: enumere todas as permutações, registre a contribuição marginal de cada agente em cada permutação e tire a média.

Para N=3 agentes, há 6 permutações. Para N=10, 3,6M — então na prática você amostra ordenações em vez de enumerar.

### Leilão de segundo preço para agregação

O Google Research ("Mechanism design for large language models") propõe leilões de tokens de segundo preço para agregar saídas de LLM. Configuração: N agentes propõem cada um uma completação; cada um tem um valor privado por ser selecionado. O leiloeiro escolhe a proposta de maior valor e paga o *segundo maior* valor. Sob agregação monotônica (o valor depende de qual proposta é escolhida, não de quantos lances foram dados), isso é veraz (*truthful*) — os agentes dão lances pelo seu valor verdadeiro.

Por que isso importa para sistemas LLM: você pode terceirizar tarefas de completação para múltiplos agentes com precificações diferentes; o leilão escolhe o melhor + paga de forma justa, e os agentes não têm incentivo para informar valores falsos.

### Capital de reputação

Uma pontuação de reputação vinculada a um DID se acumula a partir de contribuições confirmadas. Uma regra simples de atualização:

```math
\text{rep}(i, t+1) = \alpha \cdot \text{rep}(i, t) + (1 - \alpha) \cdot \text{contribution\_quality}(i, t)
```

Com fator de decaimento `alpha` próximo de 1. A reputação:

- É barata de ler para decisões de roteamento ("envie tarefas difíceis para agentes de alta reputação").
- É cara de falsificar (acumula ao longo do tempo, vinculada ao DID).
- Pode sofrer *slashing*: contribuições que falham na verificação subtraem pontos.

### LaMAS descentralizado da AAMAS 2025

A proposta LaMAS (AAMAS 2025) combina: identidade DID, atribuição de crédito por valor de Shapley e um mecanismo simples de leilão. A afirmação principal: descentralizar a etapa de atribuição de crédito torna o sistema auditável e imune a manipulação de ponto único.

### Onde a economia desmorona

- **Manipulação de oráculo de preço.** Se a função de crédito puder ser burlada, os agentes vão burlá-la. Todo mecanismo precisa de um teste adversarial.
- **Ataques Sybil.** Um operador cria N agentes falsos para inflar sua própria contribuição. DIDs desaceleram, mas não param isso; o custo de forjar reputação é a mitigação.
- **Custo de verificação.** A atribuição de crédito só é tão justa quanto o verificador. Se a verificação é barata (LLM pequeno), pode ser burlada; se é cara (painel humano), o sistema não escala.
- **Incerteza regulatória.** Economias de agentes cruzam com regulação financeira. Bittensor, Fetch e Gonka operam todos em áreas cinzentas legais em algumas jurisdições em 2026.

### Quando economias de agentes fazem sentido

- **Redes abertas com operadores heterogêneos.** Nenhuma equipe única controla todos os agentes.
- **Saídas verificáveis.** Sem verificação, a atribuição de crédito é um palpite.
- **Fluxos de trabalho de longo horizonte.** Tarefas pontuais não se beneficiam do acúmulo de reputação.
- **Pagamentos tokenizados são legalmente viáveis** na sua jurisdição.

Em sistemas corporativos fechados, a economia dá lugar a alocações mais simples (gerentes atribuem trabalho, métricas são internas). A literatura econômica aplica-se principalmente a redes abertas.

```figure
swarm-auction
```

## Construa na prática

`code/main.py` implementa:

- `shapley(value_fn, agents)` — cálculo exato de Shapley por enumeração para N pequeno.
- `second_price_auction(bids)` — mecanismo veraz; o vencedor paga o segundo maior lance.
- `Reputation` — reputação vinculada a DID com decaimento exponencial e *slashing*.
- Demo 1: três agentes colaboram, Shapley exato atribui o crédito.
- Demo 2: cinco agentes dão lances por um espaço de tarefa; leilão de segundo preço escolhe o vencedor + pagamento.
- Demo 3: 100 rodadas de atribuição de tarefas a agentes com reputação heterogênea; o roteamento ponderado por reputação supera o aleatório.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: valores de Shapley para cada agente; resultado do leilão mostrando equilíbrio de lances verazes; roteamento ponderado por reputação mostrando ganho de qualidade de 10-20% sobre o aleatório após aquecimento.

## Use na prática

`outputs/skill-economy-designer.md` projeta uma economia mínima de agentes: escolha da camada de identidade, mecanismo de atribuição de crédito, mecanismo de pagamento, regra de reputação.

## Entregue

Operando uma economia de agentes em 2026:

- **Comece com reputação, não com tokens.** Reputação é barata de implementar e valiosa por si só; tokens adicionam complexidade jurídica e econômica.
- **Verifique antes de recompensar.** Nunca distribua crédito sem uma etapa independente de verificação. Qualidade autorrelatada gera jogos Sybil.
- **Faça amostragem de Shapley, não Shapley exato.** Amostre 100-1000 ordenações; enumeração exata não escala.
- **Limite o fator de decaimento e defina piso de reputação.** Decaimento ilimitado apaga contribuintes legítimos; decaimento lento demais recompensa agentes obsoletos de alta reputação.
- **Audite mecanismos de forma adversarial.** Execute cenários de *red-team* antes de abrir a rede. Todo mecanismo tem uma teoria dos jogos; você quer encontrar as brechas, não os atacantes.

## Exercícios

1. Execute `code/main.py`. Confirme que os valores de Shapley somam o valor total (axioma da eficiência). Mude a função de valor; as alocações de Shapley mudam na direção esperada?
2. Implemente a *amostragem* de Shapley (Monte Carlo sobre K ordenações). Como K afeta a acurácia da aproximação? Compare com o exato para N=4.
3. Implemente uma etapa de formação de coalizões antes do leilão: agentes podem se fundir em equipes e dar lances como uma unidade. Quais coalizões se formam? O resultado é Pareto-superior ao lance individual?
4. Leia o post de design de mecanismos do Google Research. Identifique uma premissa que, se violada, quebra a veracidade (*truthfulness*). Como esse modo de falha se parece em um cenário de LLM?
5. Leia o artigo LaMAS descentralizado da AAMAS 2025. Implemente a etapa de Shapley deles em 10 agentes em uma tarefa sintética. Quanto tempo leva o cálculo exato? Quão perto chega a amostragem com 100 sorteios?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| DePIN | "Infraestrutura física descentralizada" | Computação/armazenamento/largura de banda incentivados por token. Bittensor, Akash, Render. |
| DID | "Identificador descentralizado" | Especificação W3C para IDs portáteis. A reputação do agente se vincula ao DID, não a uma plataforma. |
| ERC-4337 | "Account abstraction" | Contas de contrato que podem patrocinar *gas*, viabilizando pagamentos de agentes. |
| Valor de Shapley | "Atribuição justa de crédito" | Alocação única que satisfaz eficiência, simetria, linearidade e nulidade. |
| Leilão de segundo preço | "Leilão de Vickrey" | Mecanismo veraz: o vencedor paga o segundo maior lance. Compatível com agregação monotônica. |
| Capital de reputação | "Pontuação de qualidade acumulada" | Pontuação vinculada ao DID a partir de contribuições confirmadas; decai ao longo do tempo. |
| Agentic DAO | "Agentes + humanos governam" | DAO com agentes eleitores de primeira classe, poder de voto ligado à reputação. |
| TAO / FET / créditos GPU | "Denominações de tokens" | Bittensor TAO, Fetch.ai FET, vários tokens DePIN. |

## Leitura adicional

- [The Agent Economy](https://arxiv.org/abs/2602.14219) — levantamento de 2026 da pilha de 5 camadas da economia de agentes
- [Google Research — Mechanism design for large language models](https://research.google/blog/mechanism-design-for-large-language-models/) — leilões de tokens com agregação monotônica
- [AAMAS 2025 — decentralized LaMAS](https://www.ifaamas.org/Proceedings/aamas2025/pdfs/p2896.pdf) — atribuição de crédito por valor de Shapley
- [Documentação Bittensor TAO](https://docs.bittensor.com/) — estrutura de sub-redes e distribuição de recompensas
- [Fetch.ai / ASI Alliance](https://fetch.ai/) — LLM ASI-1 Mini e token FET
- [Especificação W3C Decentralized Identifiers (DIDs)](https://www.w3.org/TR/did-core/) — base de identidade
