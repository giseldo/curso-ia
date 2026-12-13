# Reflexion: Aprendizado por Reforço Verbal

> O RL baseado em gradiente precisa de milhares de tentativas e um cluster de GPUs para corrigir um modo de falha. O Reflexion (Shinn et al., NeurIPS 2023) faz isso em linguagem natural: após cada tentativa falha, o agente escreve uma reflexão, armazena na memória episódica e condiciona a próxima tentativa nessa memória. Esse é o padrão por trás do sleep-time compute do Letta, dos aprendizados em CLAUDE.md do Claude Code e do learn-rule do pro-workflow.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 02 (ReWOO)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear os três componentes do Reflexion (Actor, Evaluator, Self-Reflector) e o papel da memória episódica.
- Implementar um loop Reflexion em stdlib com avaliador binário, buffer de reflexões e novas tentativas do zero.
- Escolher entre fontes de feedback escalar, heurístico e autoavaliado para uma dada tarefa.
- Explicar por que o reforço verbal captura erros que o RL baseado em gradiente precisaria de milhares de tentativas para corrigir.

## O problema

Um agente falha em uma tarefa. No RL padrão, você rodaria milhares de outras tentativas, calcularia gradientes e atualizaria pesos. Caro, lento, e a maioria dos agentes em produção não tem orçamento de treinamento para cada falha.

O Reflexion (Shinn et al., arXiv:2303.11366) faz uma pergunta diferente: e se o agente apenas pensasse sobre por que falhou e tentasse de novo com esse pensamento no prompt? Sem atualizações de pesos. Sem gradiente. Apenas linguagem natural armazenada entre tentativas.

O resultado: no ALFWorld ele supera o ReAct e outros baselines sem fine-tuning. No HotpotQA ele melhora sobre o ReAct. Em geração de código (HumanEval/MBPP) ele estabeleceu o estado da arte da época. Tudo sem um único passo de gradiente.

## O conceito

### Os três componentes

```
Actor         : generates a trajectory (ReAct-style loop)
Evaluator     : scores the trajectory — binary, heuristic, or self-eval
Self-Reflector: writes a natural-language reflection on the failure
```

Mais uma estrutura de dados:

```
Episodic memory: list of prior reflections, prepended to the next trial's prompt
```

Uma tentativa executa o Actor. O Evaluator a pontua. Se a pontuação for baixa, o Self-Reflector produz uma reflexão ("Escolhi a ferramenta errada porque entendi que a pergunta era sobre X quando era sobre Y"). A reflexão vai para a memória episódica. A próxima tentativa começa do zero, mas enxerga a reflexão.

### Três tipos de avaliadores

1. **Escalar** — um sinal binário externo. ALFWorld tem sucesso ou falha. Testes do HumanEval passam ou falham. Mais simples, maior sinal.
2. **Heurístico** — assinaturas de falha predefinidas. "Se o agente produziu a mesma ação duas vezes seguidas, marque como travado." "Se a trajetória passar de 50 passos, marque como ineficiente."
3. **Autoavaliado** — o LLM pontua sua própria trajetória. Necessário quando não há ground truth disponível. Sinal mais fraco; combina bem com verificação ancorada em ferramentas (Lição 05 — CRITIC).

O padrão de 2026 é uma mistura: escalar quando disponível, autoavaliação quando não há, heurísticas como trilhos de segurança.

### Por que isso generaliza

O Reflexion não é tanto um algoritmo novo quanto um padrão nomeado. Quase todo agente de produção "auto-reparável" roda alguma variante:

- Sleep-time compute do Letta (Lição 08): um agente separado reflete sobre conversas passadas e escreve em blocos de memória.
- Padrão `CLAUDE.md` / "save memory" do Claude Code: reflexões capturadas como aprendizados, prefixadas a sessões futuras.
- Comando `/learn-rule` do pro-workflow: correções capturadas como regras explícitas.
- Nós de reflexão do LangGraph: um nó que pontua a saída e roteia para refinar se necessário.

Todos derivam da mesma percepção: a linguagem natural é um meio rico o bastante para carregar "o que aprendi com a falha" entre execuções.

### Quando funciona e quando não funciona

O Reflexion funciona quando:

- Há um sinal claro de falha (falha em teste, erro de ferramenta, resposta errada).
- A classe de tarefa é reprodutível (o mesmo tipo de pergunta pode ser feito novamente).
- A reflexão tem margem para melhorar a trajetória (orçamento de ações suficiente).

O Reflexion não ajuda quando:

- O agente já acerta na primeira tentativa.
- A falha é externa (rede fora do ar, ferramenta quebrada) — refletir sobre "a rede estava fora do ar" não ajuda execuções futuras.
- A reflexão vira superstição — armazenar uma narrativa sobre uma execução instável pontual.

Armadilha de 2026: apodrecimento de memória (memory rot). Reflexões se acumulam; algumas ficam obsoletas ou erradas; reexecuções ficam mais lentas conforme o buffer episódico cresce. Mitigação: compactação periódica (Lição 06), TTL nas reflexões ou um agente separado de limpeza em tempo de sono (Letta).

```figure
react-trace
```

## Construa na prática

`code/main.py` implementa o Reflexion em um quebra-cabeça de brinquedo: produzir uma lista de 3 elementos cuja soma atinja um alvo. O Actor emite listas candidatas; o Evaluator verifica a soma; o Self-Reflector escreve uma linha sobre o que deu errado. A reflexão vai para a memória episódica para a próxima tentativa.

Componentes:

- `Actor` — uma política roteirizada que melhora quando vê reflexões.
- `Evaluator.binary()` — passa/falha na soma alvo.
- `SelfReflector` — gera um diagnóstico de uma linha da falha.
- `EpisodicMemory` — uma lista limitada com semântica de TTL.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra três tentativas. A tentativa 1 falha, uma reflexão é armazenada, a tentativa 2 vê a reflexão e melhora, mas ainda falha, a tentativa 3 acerta. Compare com uma execução baseline (sem reflexão) — ela fica presa na resposta da tentativa 1.

## Use na prática

O LangGraph entrega reflexão como um padrão de nó. O comando `/memory` do Claude Code e o `/learn-rule` do pro-workflow externalizam o buffer episódico como um arquivo markdown. O sleep-time compute do Letta executa o Self-Reflector em tempo ocioso para que o agente principal continue limitado pela latência. O OpenAI Agents SDK não traz o Reflexion diretamente; você o constrói com um Guardrail customizado que rejeita trajetórias por pontuação e uma `Session` de memória que sobrevive entre execuções.

## Entregue

`outputs/skill-reflexion-buffer.md` cria e mantém um buffer episódico com captura de reflexão, TTL e deduplicação. Dada uma classe de tarefa e uma falha, ele emite uma reflexão que realmente ajuda a próxima tentativa (não um genérico "tenha mais cuidado").

## Exercícios

1. Troque o avaliador binário por um escalar que retorne uma métrica de distância (o quão longe do alvo). Ele converge mais rápido?
2. Adicione um TTL de 10 tentativas às reflexões. Reflexões mais antigas atrapalham ou ajudam depois desse ponto?
3. Implemente um avaliador heurístico: marque a tentativa como travada se a mesma ação se repetir. Como isso interage com o Self-Reflector?
4. Execute o Reflexion com um Actor adversarial que ignora reflexões. Qual é a engenharia de prompt mínima na reflexão que força o Actor a notá-las?
5. Leia a Seção 4 do artigo do Reflexion sobre AlfWorld. Reproduza conceitualmente a melhoria de 130% na taxa de sucesso: qual é o delta-chave em relação ao ReAct puro?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Reflexion | "Autocorreção" | Shinn et al. 2023 — Actor, Evaluator, Self-Reflector mais memória episódica |
| Reforço verbal | "Aprendizado sem gradientes" | Reflexão em linguagem natural prefixada ao prompt da próxima tentativa |
| Memória episódica | "Reflexões por tarefa" | Buffer limitado de reflexões anteriores para uma classe de tarefa |
| Avaliador escalar | "Sinal binário de sucesso" | Passa/falha ou pontuação numérica a partir do ground truth |
| Avaliador heurístico | "Detector baseado em padrões" | Assinaturas de falha predefinidas (ex.: loop travado, passos demais) |
| Autoavaliador | "LLM-as-judge no próprio rastro" | Alternativa de sinal mais fraco quando não há ground truth — combine com verificação por ferramenta |
| Memory rot | "Reflexões obsoletas" | Buffer episódico enche com entradas obsoletas; corrija com compactação/TTL |
| Reflexão em tempo de sono | "Autorreflexão assíncrona" | Rodar o Self-Reflector fora do caminho crítico para o agente principal continuar rápido |

## Leitura adicional

- [Shinn et al., Reflexion: Language Agents with Verbal Reinforcement Learning (arXiv:2303.11366)](https://arxiv.org/abs/2303.11366) — o artigo canônico
- [Letta, Sleep-time Compute](https://www.letta.com/blog/sleep-time-compute) — reflexão assíncrona em produção
- [Anthropic, Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) — gerenciando o buffer episódico como parte do contexto
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — padrão de nó de reflexão
