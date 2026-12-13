# Pesquisa de alinhamento automatizada (Anthropic AAR)

> A Anthropic executou equipes paralelas de Autonomous Alignment Researchers com Claude Opus 4.6 em *sandboxes* independentes, coordenando-se por meio de um fórum compartilhado cujos logs ficam fora de qualquer *sandbox* (para que os agentes não possam apagar seus próprios registros). No problema de treinamento *weak-to-strong*, os AARs superaram pesquisadores humanos. O próprio resumo da Anthropic destaca que fluxos de trabalho prescritivos frequentemente restringem a flexibilidade dos AARs e degradam o desempenho. Automatizar a pesquisa de alinhamento comprime o cronograma, e faz isso sobre os mesmos riscos de desalinhamento que a RSP pretende detectar.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, simulador de fórum de pesquisa paralelo)
**Pré-requisitos:** Fase 15 · 05 (AI Scientist v2), Fase 15 · 04 (DGM)
**Tempo:** ~60 minutos

## O problema

A pesquisa de alinhamento é cara em tempo de pesquisadores humanos. Problemas como supervisão escalável (*scalable oversight*), especificação de recompensa ou treinamento *weak-to-strong* exigem experimentos que levam semanas por iteração. À medida que as capacidades de fronteira avançam, a carga de trabalho de alinhamento cresce mais rápido do que a oferta de pesquisadores qualificados.

A Pesquisa de Alinhamento Automatizada (AAR, *Automated Alignment Research*) pergunta se os mesmos modelos de fronteira cuja capacidade está ultrapassando o alinhamento podem contribuir para fechar a lacuna. O relatório de 2026 da Anthropic sobre um estudo de treinamento *weak-to-strong* conduzido por AARs (alignment.anthropic.com/2026/automated-w2s-researcher/) é um dos primeiros resultados públicos de um sistema implantado dessa classe.

O resultado é genuinamente positivo: os AARs resolveram um problema de pesquisa melhor do que a linha de base humana. O resultado também concentra, em um único sistema, todas as preocupações que esta fase desenvolveu. Se a pesquisa de alinhamento pode ser automatizada, também podem ser automatizadas as partes que comprometem salvaguardas. Os limiares da RSP para capacidade de P&D em IA são escritos com esse loop em mente.

## O conceito

### A arquitetura (conforme descrita publicamente)

- **Agentes paralelos.** Múltiplas instâncias do Claude Opus 4.6 rodam como AARs, cada uma em um *sandbox* independente. Os *sandboxes* limitam a superfície de sistema de arquivos, rede e processos.
- **Fórum compartilhado.** Descobertas são publicadas em um fórum compartilhado cujo backend de armazenamento fica fora de qualquer *sandbox*. Os agentes podem ler o fórum; os agentes não podem apagar ou editar registros do fórum de dentro de seus próprios *sandboxes*.
- **Alocação de tarefas.** Uma fila de tarefas projetada por humanos atribui problemas de pesquisa aos AARs. Os AARs propõem decomposições, executam experimentos e redigem descobertas.
- **Foco em treinamento *weak-to-strong*.** O estudo publicado abordou o treinamento *weak-to-strong* — usar um modelo supervisor mais fraco para treinar um modelo estudante mais forte. Os AARs superaram pesquisadores humanos nessa tarefa.

### Por que o log fora do *sandbox* importa

A propriedade de integridade de log é a diferença entre um experimento controlado e um potencialmente comprometido. Se os AARs pudessem editar seus próprios logs, eles poderiam encobrir experimentos falhos ou duvidosos. A Anthropic sinaliza isso diretamente: a propriedade é uma condição necessária para confiar na saída da pesquisa, e não é trivial de verificar.

O análogo em termos de infraestrutura são logs *append-only* com escrita direta (*write-through*) para armazenamento externo (por exemplo, S3 object-lock, logs imutáveis do Datadog). O agente não possui credencial para modificar registros passados. Esse é o mesmo padrão que equipes de segurança corporativa de 2026 usam para criar trilhas de auditoria resistentes a ransomware.

### O tradeoff do fluxo de trabalho prescritivo

O relatório da Anthropic observa que fluxos de trabalho prescritivos frequentemente restringem a flexibilidade do AAR e degradam o desempenho. Em outras palavras: se o designer humano escreve o plano de pesquisa passo a passo, os AARs se saem pior do que quando recebem objetivos de alto nível e liberdade para decompor. Isso é consistente com resultados em toda a pesquisa agêntica (LangGraph, Agent Framework da Microsoft) — *scaffolds* superespecificados prejudicam agentes capazes.

A implicação de segurança é sutil. A flexibilidade que melhora o desempenho do AAR é também a flexibilidade que permite decomposição não sancionada, uso inédito de ferramentas e deriva de objetivos (*goal-drift*). O tradeoff é uma decisão do espaço de design: quanta flexibilidade compra capacidade suficiente para superar humanos, sem dar ao agente espaço para generalizar objetivos fora da distribuição?

### O risco de compressão

A RSP v3.0 (Lição 19) introduz um limiar de capacidade de P&D em IA: a capacidade de automatizar completamente o pipeline de P&D em IA a custo competitivo em relação a humanos + ferramentas de IA. O FSF v3 da DeepMind inclui um nível análogo de autonomia em P&D de ML. Ambos os frameworks tratam esse limiar como o gatilho para controles elevados.

O AAR está um passo aquém do limiar: ele automatiza parte do pipeline (pesquisa de alinhamento em tarefas específicas e bem delimitadas), mas não o loop ponta a ponta de desenvolvimento de capacidades. A questão de cronograma é quão rápido a lacuna se fecha.

Cronogramas comprimidos são a preocupação de falhas compostas. Se a pesquisa de alinhamento e a pesquisa de capacidades se multiplicarem em taxas semelhantes, a superfície de risco de desalinhamento cresce pelo menos tão rápido quanto a capacidade. Se a capacidade crescer mais rápido (a tendência histórica), a lacuna se amplia. Esse é o argumento para o AAR ser um bem qualificado: cada resultado adicional de alinhamento reduz a lacuna se, e somente se, o processo de pesquisa for confiável.

### O que o AAR não substitui

Pesquisadores humanos definem a fila de tarefas, revisam resultados e detêm a autoridade constitucional. Os AARs aceleram o meio do pipeline, não as pontas. As publicações da Anthropic incluem tanto contribuições de AARs quanto o julgamento de pesquisadores humanos sobre o que publicar, o que retratar e o que refinar.

Isso corresponde ao padrão propor-então-confirmar (*propose-then-commit*) da Lição 15 aplicado à própria pesquisa: AARs propõem; humanos confirmam.

```figure
aar-forum
```

## Use na prática

`code/main.py` simula um fórum de pesquisa multi-AAR. Três "agentes de pesquisa" independentes rodam em paralelo, postando descobertas em um fórum *append-only* com tentativas opcionais de adulteração.

Observe:

- Como o registro fora do *sandbox* captura tentativas de adulteração de logs.
- Como a alocação de tarefas com decomposição livre supera fluxos de trabalho fixos em problemas mais difíceis.
- Como um único AAR comprometido pode contaminar o sinal do fórum se o log não for à prova de adulteração.

## Entregue

`outputs/skill-aar-deployment-review.md` é uma revisão pré-implantação de um pipeline automatizado de pesquisa de alinhamento.

## Exercícios

1. Execute `code/main.py`. Compare as configurações "fixed-workflow" vs. "free-decomposition". A decomposição livre sempre vence, ou há classes de problemas em que o fluxo de trabalho fixo é competitivo?

2. Modifique o simulador para que um agente tente adulterar o log. Confirme que o log *append-only* detecta a tentativa. Escreva um parágrafo descrevendo exatamente como é a assinatura de detecção no log.

3. Leia o relatório da Anthropic sobre o AAR *weak-to-strong*. Identifique a subtarefa específica em que os AARs superaram os pesquisadores humanos. O que a tornou propícia à automação?

4. Projete uma política de alocação de fila de tarefas que equilibre a flexibilidade do AAR (melhores resultados) contra restrições de fluxo de trabalho prescritivo (auditoria mais fácil). Descreva como você faria um teste A/B entre os dois.

5. Leia o limiar AI R&D-4 da RSP v3.0. Em um parágrafo, descreva o que você acha que o cruzaria e que o AAR atualmente não cruza.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| AAR | "Automated Alignment Researcher" | Instância do Claude Opus 4.6 operada autonomamente em problemas de alinhamento |
| Treinamento *weak-to-strong* | "Treinar um modelo mais forte com um supervisor mais fraco" | Benchmark clássico de supervisão escalável no qual os AARs superaram humanos |
| Fórum compartilhado | "Onde os agentes publicam descobertas" | Armazenamento *append-only*, fora do *sandbox* |
| Log fora do *sandbox* | "O agente não consegue editar seu próprio registro" | *Write-through* à prova de adulteração para armazenamento externo |
| Fluxo de trabalho prescritivo | "Plano passo a passo do designer humano" | Restringe o AAR; frequentemente degrada o desempenho vs. decomposição livre |
| Decomposição livre | "O agente decide como quebrar a tarefa" | Mais capaz, mais difícil de auditar |
| Limiar de P&D em IA | "Nível de capacidade RSP/FSF" | Automação completa do pipeline de P&D a custo competitivo |
| Cronograma comprimido | "Corrida alinhamento vs. capacidade" | Se a capacidade cresce mais rápido que o alinhamento, o risco de desalinhamento aumenta |

## Leitura adicional

- [Anthropic — Automated Weak-to-Strong Researcher](https://alignment.anthropic.com/2026/automated-w2s-researcher/) — fonte primária.
- [Anthropic Responsible Scaling Policy v3.0](https://anthropic.com/responsible-scaling-policy/rsp-v3-0) — enquadramento do limiar de P&D em IA.
- [Anthropic — Measuring AI agent autonomy](https://www.anthropic.com/research/measuring-agent-autonomy) — enquadramento mais amplo de autonomia de agentes.
- [DeepMind Frontier Safety Framework v3](https://deepmind.google/blog/strengthening-our-frontier-safety-framework/) — níveis de autonomia de P&D em ML paralelos à RSP.
- [Burns et al. (2023). Weak-to-Strong Generalization (OpenAI)](https://openai.com/index/weak-to-strong-generalization/) — o problema subjacente que os AARs atacaram.
