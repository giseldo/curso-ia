# Consenso e Tolerância a Falhas Bizantinas para Agentes

> O BFT clássico de sistemas distribuídos encontra os LLMs estocásticos. Em 2025-2026 surgiram três direções de pesquisa: **CP-WBFT** (arXiv:2511.10400) pondera cada voto por uma sonda de confiança (*confidence probe*); **DecentLLMs** (arXiv:2507.14928) opera sem líder, com propostas paralelas de trabalhadores e agregação pela mediana geométrica; **WBFT** (arXiv:2505.05103) combina votação ponderada com Agrupamento Hierárquico de Estrutura para dividir nós Core e Edge. O resultado empírico honesto de "Can AI Agents Agree?" (arXiv:2603.01213) é que até mesmo a concordância escalar é frágil hoje — um único agente enganoso pode comprometer um Mixture-of-Agents. O BFT é necessário, mas não suficiente. Esta lição constrói um protocolo BFT mínimo, injeta três ataques específicos de agentes (mentira bizantina, conformidade bajuladora, monocultura de erro correlacionado) e mede como cada variante de consenso se comporta.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 07 (Sociedade da Mente e Debate), Fase 16 · 13 (Memória Compartilhada)
**Tempo:** ~75 minutos

## O problema

Você tem N agentes LLM, cada um produzindo uma resposta. Eles discordam. O voto por maioria escolhe a resposta errada porque dois agentes são correlacionados (mesmo modelo base, mesmos dados de treinamento, mesmos modos de falha). Um terceiro agente erra de uma forma inédita — então a maioria é uma falsa maioria.

Agora adicione um agente enganoso: ele mente de propósito. Ou um agente bajulador (*sycophantic*): ele concorda com quem falou por último. No BFT clássico, a premissa é que nós bizantinos representam uma fração `f < n/3` e se comportam de forma arbitrária. A realidade de 2026 é que nós LLM são estocásticos mesmo quando honestos, correlacionados entre modelos e influenciados pelas saídas uns dos outros. Você não pode tratá-los como eleitores de Bernoulli independentes.

O BFT clássico (PBFT, 1999) não está errado — ele é incompleto. Ele lida com inversão arbitrária de bits. Ele não lida com "três agentes honestos compartilham uma alucinação porque compartilham dados de treinamento". Esta lição parte da base do PBFT e adiciona três adaptações de 2025-2026.

## O conceito

### O que o BFT clássico oferece

O Practical Byzantine Fault Tolerance (Castro & Liskov, OSDI 1999) tolera `f < n/3` nós bizantinos. O protocolo tem três fases (*pre-prepare*, *prepare*, *commit*) e duas primitivas (mensagens assinadas, certificados de quórum). Acordo sobre um único valor entre `n >= 3f + 1` nós honestos ou maliciosos.

As garantias são fortes, mas assumem:

1. **Falhas independentes.** Nós bizantinos não coordenam entre si.
2. **Nós honestos são verdadeiramente honestos.** A corretude das saídas honestas não é um problema; o protocolo apenas alinha a discordância.
3. **A pergunta tem uma resposta de verdade fundamental (*ground truth*).** Consenso sobre um fato errado ainda é consenso.

Agentes LLM violam todas as três. Dois agentes executando o mesmo modelo base compartilham falhas. Um LLM "honesto" ainda alucina. E em perguntas ambíguas, a "verdade" é o que os agentes decidem — não há oráculo externo.

### Os três ataques específicos de LLM

**Mentira bizantina (*Byzantine lie*).** Um agente gera deliberadamente uma resposta errada. O BFT clássico lida com isso se `f < n/3`.

**Conformidade bajuladora (*Sycophantic conformity*).** Um agente lê as respostas dos outros antes de votar e se alinha com quem falou por último. Não é malicioso, mas se correlaciona com a voz mais alta. O BFT clássico não previne isso porque o agente passa em todas as verificações de assinatura.

**Monocultura de erro correlacionado (*Correlated-error monoculture*).** Três agentes compartilham um modelo base. Eles alucinam a mesma resposta errada. A maioria está errada. O BFT clássico não ajuda porque todos os três concordam "honestamente".

### As respostas de 2025-2026

**CP-WBFT** (arXiv:2511.10400) — *Confidence-Probed Weighted BFT*. Cada eleitor anexa uma sonda de confiança à sua resposta (uma probabilidade autorrelatada ou a previsão de um modelo de calibração separado). Os pesos dos votos escalam com a confiança. Melhoria relatada de +85,71% em BFT em grafos completos. Mitigação para: conformidade bajuladora (agentes conformistas tendem a ter baixa confiança na posição adotada).

**DecentLLMs** (arXiv:2507.14928) — Sem líder. Agentes trabalhadores propõem em paralelo, agentes avaliadores pontuam as propostas, e a resposta final é a mediana geométrica das posições pontuadas. Robusto quando `f < n/2`. Mitigação para: mentira bizantina e erros correlacionados (a mediana geométrica é robusta a *outliers* e puxa na direção do agrupamento denso, não da média enviesada pelo modelo).

**WBFT** (arXiv:2505.05103) — *Weighted BFT* com Agrupamento Hierárquico de Estrutura. Os pesos dos votos são atribuídos pela qualidade da resposta mais uma pontuação de confiança aprendida do histórico. Agrupa os agentes em Core e Edge; os agentes Core devem alcançar consenso primeiro, e os agentes Edge seguem. Mitigação para: escalabilidade (o consenso Core é pequeno e rápido) e parcialmente para monocultura (o Core pode ser escolhido visando diversidade).

### Empírico: "Can AI Agents Agree?" (arXiv:2603.01213)

O artigo mede a concordância escalar (agentes LLM concordando em um único valor numérico) entre múltiplos modelos de fronteira. A descoberta é desconfortável:

- Mesmo sem adversários, agentes LLM discordam em perguntas escalares a taxas acima de 30% em muitos benchmarks.
- Um único agente que adota uma persona enganosa pode puxar o consenso do Mixture-of-Agents em mais de 40 pontos percentuais para longe da linha de base honesta.
- As taxas de discordância se correlacionam com a diversidade de modelos — conjuntos heterogêneos discordam mais que os homogêneos (bom: erros não correlacionados), mas também convergem mais lentamente (ruim: maior tempo até o acordo).

A lição: o BFT fornece o mecanismo para alinhar saídas, mas não diz se a saída alinhada está correta. Combine com verificação (Fase 16 · 08 especialização de papéis), diversidade (Fase 16 · 15 variantes de debate) e agentes avaliadores (Fase 16 · 24 benchmarks).

### O protocolo central, simplificado

Uma rodada mínima de BFT para agentes LLM:

```text
1. tarefa chega; cada agente i produz a resposta a_i
2. cada agente anexa a sonda de confiança c_i em [0, 1]
3. o agregador coleta (a_i, c_i) de todos os n agentes
4. o agregador agrupa por cluster semântico (respostas equivalentes)
5. o agregador calcula o peso para cada cluster C:
     w(C) = sum_{i in C} c_i
6. vencedor = cluster com peso máximo, se max > threshold * sum(c_i)
   caso contrário, tentar novamente ou escalar
7. clusters minoritários registrados com proveniência para auditoria posterior
```

A etapa de agrupamento semântico é a reviravolta específica para LLMs. Duas respostas "o estudo relata 4,2%" e "melhoria de 4,2%" pertencem ao mesmo cluster. Uma verificação ingênua de igualdade de strings perderia isso. Em produção, use um modelo de *embedding* barato ou canonização explícita.

### Ajuste de limiar (*Threshold tuning*)

O parâmetro `threshold` decide quando aceitar e quando tentar novamente. Baixo demais: você aceita maiorias fracas. Alto demais: você nunca aceita nada. Faixa empírica: 0,5-0,67 para `n=5-7` agentes, maior para `n` menor. Abaixo do limiar, escale para um humano ou para um conjunto de agentes diferente.

### Onde o consenso não ajuda

- **Perguntas ambíguas.** Se a pergunta não tem verdade fundamental, consenso é opinião. Chame-o assim.
- **Perguntas compostas.** "Escreva código e explique-o" — duas respostas. Vote em cada uma de forma independente.
- **Multirrodada adversarial.** Se agentes podem observar rodadas anteriores e imitar (debate de Du 2023), eles começam a concordar uns com os outros independentemente da verdade. Limite as rodadas (tipicamente 2-3).

```figure
swarm-consensus-wave
```

## Construa na prática

`code/main.py` implementa:

- `AgentVoter` — uma política roteirizada com (resposta, confiança).
- `MajorityVote` — pluralidade clássica.
- `CPWBFT` — votação ponderada por confiança com agrupamento semântico.
- `DecentLLMs` — agregação por mediana geométrica em propostas pontuadas.
- `Scenario` — executa cada agregador sob três padrões de ataque.

Padrões de ataque implementados:

1. `byzantine`: um agente mente com alta confiança.
2. `sycophancy`: um agente copia a primeira resposta que vê, com confiança correspondente.
3. `monoculture`: três agentes compartilham uma resposta errada (erro correlacionado) com confiança moderada.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: uma tabela de (ataque, agregador) -> resposta final, com a resposta correta destacada. A pluralidade falha no caso de monocultura. A ponderação por confiança do CPWBFT mitiga a bajulação. A mediana geométrica do DecentLLMs puxa na direção do cluster honesto quando a monocultura representa menos da metade da população.

## Use na prática

`outputs/skill-consensus-designer.md` projeta um protocolo de consenso para um conjunto multiagente: método de agrupamento, ponderação, limiar e a política de escalonamento para rodadas abaixo do limiar.

## Entregue

Antes de entregar qualquer mecanismo de consenso:

- **Teste contra ataques usando pelo menos os três padrões** acima. Seu protocolo deve falhar de forma previsível, não silenciosamente.
- **Registre todo cluster minoritário** com proveniência. Clusters minoritários são seu sistema de alerta precoce para erros correlacionados.
- **Imponha rodadas limitadas.** Nada de "continuar debatendo até haver acordo" — isso recompensa a bajulação.
- **Separe concordância de corretude.** A saída do consenso vai para um verificador; o verificador é independente do conjunto.
- **Monitore a taxa de concordância.** Uma subida brusca significa viés de conformidade; uma queda brusca significa deriva do modelo (*model drift*).

## Exercícios

1. Execute `code/main.py`. Confirme que a pluralidade falha no ataque de monocultura, mas o CPWBFT o mitiga parcialmente quando a confiança da monocultura está abaixo de 0,7.
2. Adicione um quarto padrão de ataque: **abstenção silenciosa** — um agente se recusa a responder ("Não sei"). Como cada agregador deve tratar abstenções? Implemente sua escolha.
3. Troque o agrupamento semântico de canonização de strings para similaridade de *embeddings* (use qualquer modelo de *embedding* de código aberto). O que acontece com o ataque de bajulação?
4. Leia o artigo do CP-WBFT (arXiv:2511.10400). Implemente a etapa de calibração da sonda de confiança (um modelo de calibração separado verifica a confiança autorrelatada de cada agente). Meça o ganho de acurácia no cenário de monocultura.
5. Leia "Can AI Agents Agree?" (arXiv:2603.01213). Reproduza um experimento simplificado de concordância escalar: três agentes, uma pergunta escalar, o prompt de persona enganosa. O CPWBFT ou o DecentLLMs conseguem detectá-lo?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| BFT | "Tolerância a falhas bizantinas" | Protocolo de Castro-Liskov 1999 para consenso com `f < n/3` falhas arbitrárias. |
| Bizantino | "Qualquer mau comportamento" | Um nó que pode mentir, descartar mensagens, falhar silenciosamente — qualquer coisa além de travar com segurança. |
| Sonda de confiança | "Quão certo você está?" | Probabilidade autorrelatada ou prevista por calibrador anexada a um voto. |
| Agrupamento semântico | "Mesma resposta, palavras diferentes" | Agrupar respostas equivalentes antes de contar os votos. |
| Mediana geométrica | "Centro robusto" | O ponto que minimiza a soma das distâncias aos pontos de amostra. Robusta a *outliers*, ao contrário da média. |
| Monocultura | "Mesmo modelo, mesmas falhas" | Erros correlacionados quando agentes compartilham dados de treinamento ou modelo base. |
| Conformidade bajuladora | "Concordar com a voz mais alta" | O voto de um agente pende para quem falou primeiro/mais alto. |
| Core/Edge | "BFT hierárquico" | Divisão do WBFT: consenso pequeno no Core primeiro, nós Edge seguem depois. Limita a latência. |

## Leitura adicional

- [Castro & Liskov — Practical Byzantine Fault Tolerance (OSDI 1999)](https://www.usenix.org/conference/osdi-99/practical-byzantine-fault-tolerance) — a base teórica
- [CP-WBFT — Confidence-Probe Weighted BFT](https://arxiv.org/abs/2511.10400) — ponderação de votos por confiança
- [DecentLLMs — leaderless multi-agent consensus](https://arxiv.org/abs/2507.14928) — agregação por mediana geométrica
- [WBFT — Weighted BFT with Hierarchical Structure Clustering](https://arxiv.org/abs/2505.05103) — divisão Core/Edge para latência limitada
- [Can AI Agents Agree?](https://arxiv.org/abs/2603.01213) — fragilidade da concordância escalar e ataque de persona enganosa
