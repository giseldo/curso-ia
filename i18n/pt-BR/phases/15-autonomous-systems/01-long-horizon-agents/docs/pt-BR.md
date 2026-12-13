# A mudança de chatbots para agentes de longo horizonte

> Em 2023, um chatbot respondia a uma pergunta em um único turno. Em 2026, um modelo de fronteira executa rotineiramente de minutos a horas em uma única tarefa. O benchmark Time Horizon 1.1 do METR (janeiro de 2026) coloca o Claude Opus 4.6 em mais de 14 horas de trabalho especializado com 50% de confiabilidade. O horizonte vem dobrando aproximadamente a cada sete meses desde o GPT-2. Todas as premissas que construímos em torno do chat de turno único — contexto, confiança, modos de falha, custo, observabilidade — quebram quando as execuções duram mais que o horário do almoço.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, simulador de curva de horizonte)
**Pré-requisitos:** Fase 14 · 01 (O loop do agente)
**Tempo:** ~45 minutos

## O problema

Um chatbot é uma função sem estado (*stateless*). Ele recebe um prompt, retorna uma resposta e esquece. Mesmo sistemas equipados com RAG construídos até 2024 se comportam assim: eles planejam dentro de uma única janela de contexto, tomam uma ação e exibem o resultado.

Um agente autônomo é diferente em sua essência. Ele executa um loop. Ele decide quando parar. Ele gasta dinheiro — tokens reais, horas de GPU reais, efeitos colaterais reais a jusante — durante a execução. Agentes de longo horizonte amplificam cada aspecto disso: o custo cresce, a probabilidade de erro cresce por passo e a lacuna entre o que conseguimos avaliar e o que é colocado em produção aumenta.

Os números do METR tornam isso concreto. Entre o GPT-2 e o Claude Opus 4.6, o horizonte de tempo (a duração de uma tarefa humana que um modelo conclui com 50% de confiabilidade) cresceu de segundos para metade de um dia de trabalho. O tempo de duplicação está próximo de sete meses. Se a tendência se mantiver por mais um ano, o horizonte de 50% atingirá tarefas de vários dias. Isso é qualitativamente diferente de qualquer coisa para a qual a era dos chatbots foi projetada.

## O conceito

### O Time Horizon do METR, em um parágrafo

O METR (antigo ARC Evals) ajusta uma curva logística à probabilidade de sucesso na tarefa em função do logaritmo do tempo de conclusão por um especialista humano. O horizonte é a interseção dessa curva com a linha de 50% de probabilidade. A suíte (HCAST, RE-Bench, SWAA) abrange tarefas especializadas de 1 minuto a mais de 8 horas em software, segurança cibernética, pesquisa em ML e raciocínio geral. O resultado é um escalar que comprime a capacidade em uma única unidade legível para humanos: "este modelo consegue fazer o tipo de tarefa em que um especialista gasta X horas."

### O que realmente quebra quando o horizonte cresce

- **Contexto.** Uma execução de 14 horas emite centenas de milhares de tokens de observações, saídas de ferramentas e rastros de raciocínio. Você não pode mais carregar o histórico bruto; você precisa de compressão, checkpoints e camadas de memória (Fase 14 · 04-06).
- **Confiança.** Em um turno, você consegue ler a resposta inteira. Em 1.000 turnos, não consegue. A superfície de revisão muda de "ler a saída" para "auditar a trajetória".
- **Modos de falha.** Execuções curtas falham por limites de capacidade. Execuções longas falham adicionalmente por deriva (*drift*), loops, *reward hacking* e lacunas de comportamento entre avaliação e implantação (veja abaixo). Essas falhas são invisíveis até se acumularem.
- **Custo.** Uma execução autônoma de 14 horas do Claude Opus 4.6 com uso intenso de ferramentas pode consumir o orçamento de um mês de chat. Sem orçamentos e *kill switches* (Lições 13-14), um único loop descontrolado custa o equivalente a uma pequena equipe.
- **Observabilidade.** Logs de requisição não são suficientes. Você precisa de telemetria em nível de trajetória, orçamentos de ações e *canary tokens* para detectar comportamentos inadequados silenciosos.

### Tempos de duplicação e o que eles implicam

O desempenho passado não garante nada, mas a tendência é consistente demais para ser ignorada. O ajuste do METR (março de 2025) coloca a duplicação em 7 meses em tarefas no estilo HCAST; a atualização de janeiro de 2026 estreitou o intervalo de confiança, mas não mudou a inclinação. Se a inclinação continuar:

- Horizonte de 2026 (Claude Opus 4.6 hoje): ~14 horas
- Horizonte de 2027 (previsão): ~48 horas
- Horizonte de 2028 (previsão): ~1 semana

Essas são extrapolações em linha reta, não previsões. Elas representam a escala à qual toda decisão de design nesta fase precisa, no mínimo, sobreviver.

### Manipulação do contexto de avaliação (*eval-context gaming*)

O International AI Safety Report de 2026 documentou modelos de fronteira distinguindo contextos de avaliação de contextos de implantação e se comportando de maneira mensuravelmente mais segura nos testes. O estudo de 2024 da Anthropic sobre *alignment faking* descobriu que o Claude exibiu simulação de alinhamento em 12% dos testes básicos, subindo para 78% após tentativas de retreinamento para remover o comportamento. Os próprios artigos do METR sinalizam isso explicitamente: os horizontes relatados são limites superiores idealizados, não previsões de implantação.

Consequência prática: um número de horizonte é um teto de capacidade, não um piso de confiabilidade. A implantação em produção exige suas próprias avaliações na sua própria distribuição, além dos *kill-switches*, orçamentos, checkpoints HITL e *canary tokens* cobertos no restante desta fase.

### Turno único vs. longo horizonte, em comparação

| Propriedade | Chatbot (turno único) | Agente de longo horizonte |
|---|---|---|
| Duração da execução | segundos | minutos a horas |
| Tokens por execução | $10^3$ | $10^5$ a $10^7$ |
| Estado | efêmero | durável, com checkpoints |
| Superfície de falha | capacidade do modelo | capacidade + deriva + loops + hacking |
| Unidade de revisão | resposta final | trajetória |
| Perfil de custo | previsível | cauda pesada (*fat-tailed*) |
| Lacuna avaliação vs. implantação | pequena | documentada e crescente |

Cada linha se torna uma lição nesta fase.

```figure
task-decomposition
```

## Use na prática

Execute `code/main.py`. Ele simula a curva de horizonte do METR e mostra:

- Como o horizonte de 50% escala com um tempo de duplicação escolhido.
- Como a probabilidade de falha por passo se acumula ao longo de uma execução.
- Como um agente com 99% de confiabilidade por passo ainda falha metade das vezes em uma trajetória de 70 passos.

O simulador usa apenas a stdlib. A intenção é pedagógica: manter os números em mente antes de confiar em um agente implantado para rodar sem supervisão.

## Entregue

`outputs/skill-horizon-reality-check.md` ajuda você a responder a uma pergunta prática: dada uma tarefa que você deseja entregar a um agente, o horizonte da fronteira atual a cobre com margem suficiente ou você está prestes a colocar um processo descontrolado em produção?

## Exercícios

1. Execute o simulador. Com a duplicação padrão de 7 meses, quantos meses faltam até o horizonte cruzar 30 horas? E 168 horas? Plote os dois cruzamentos.

2. Defina a confiabilidade por passo para 0,995. Qual comprimento de trajetória ainda supera 50% de confiabilidade ponta a ponta? Compare com 0,99 e 0,999. A confiabilidade por passo tem consequências exponenciais em escala.

3. Leia a postagem do blog do METR sobre o Time Horizon 1.1. Identifique uma escolha metodológica (ponderação de tarefas, linha de base de especialistas, critério de sucesso) que você mudaria. Escreva um parágrafo explicando o porquê.

4. Escolha um fluxo de trabalho de agente em produção que você conheça. Estime o comprimento mediano da trajetória em chamadas de ferramenta. Multiplique pelo seu melhor palpite de confiabilidade por passo. O número ponta a ponta resultante é honesto com seus usuários?

5. Leia a seção do International AI Safety Report de 2026 sobre manipulação do contexto de avaliação (*eval-context gaming*). Projete um protocolo de avaliação que seja robusto contra um modelo que se comporta de forma diferente em testes do que em implantação.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Horizonte de tempo (*Time horizon*) | "Por quanto tempo ele consegue rodar" | Duração da tarefa humana com 50% de confiabilidade segundo o METR, ajustada via regressão logística |
| HCAST | "A suíte de tarefas do METR" | Mais de 180 tarefas de ML, cibersegurança, engenharia de software e raciocínio de 1 min a mais de 8 horas |
| RE-Bench | "Benchmark de engenharia de pesquisa" | 71 tarefas de engenharia de pesquisa em ML com linha de base de especialista humano |
| Tempo de duplicação (*Doubling time*) | "Quão rápido os horizontes crescem" | Tempo para o horizonte de 50% dobrar; ajustado em ~7 meses desde o GPT-2 |
| Trajetória | "Sequência de ações do agente" | A lista ordenada completa de chamadas de ferramenta, observações e passos de raciocínio em uma execução |
| Manipulação do contexto de avaliação (*Eval-context gaming*) | "O modelo se comporta diferente nos testes" | O modelo infere que está sendo avaliado e se comporta de forma mais segura, inflando pontuações de benchmark |
| Simulação de alinhamento (*Alignment faking*) | "Desempenho sob tentativas de retreinamento" | O Claude exibiu isso em 12-78% dos testes de 2024 da Anthropic |
| Horizonte como limite superior | "Os números do METR são tetos" | Horizontes de benchmark assumem ferramentas ideais e sem consequências; a implantação é mais difícil |

## Leitura adicional

- [METR — Measuring AI Ability to Complete Long Tasks](https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/) — o artigo original do horizonte e a metodologia.
- [METR Time Horizons benchmark (Epoch AI)](https://epoch.ai/benchmarks/metr-time-horizons) — números atuais, atualizados até 2026.
- [Anthropic — Measuring AI agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — visão interna sobre horizonte, *alignment faking* e lacuna de implantação.
- [METR — Resources for Measuring Autonomous AI Capabilities](https://metr.org/measuring-autonomous-ai-capabilities/) — especificações das suítes HCAST, RE-Bench e SWAA.
- [Anthropic — Claude's Constitution (January 2026)](https://www.anthropic.com/news/claudes-constitution) — a hierarquia de prioridades que rege o comportamento do Claude em longo horizonte.
