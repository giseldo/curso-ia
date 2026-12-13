# Benchmarks: WebArena e OSWorld

> O WebArena testa a capacidade de agentes web em quatro aplicações auto-hospedadas. O OSWorld testa a capacidade de agentes de desktop no Ubuntu, Windows e macOS. No lançamento (2023–2024), ambos mostraram uma grande lacuna entre os melhores agentes e humanos. A lacuna está diminuindo; os modos de falha não mudaram.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 19 (SWE-bench, GAIA)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever as quatro aplicações auto-hospedadas do WebArena e por que a avaliação baseada em execução importa.
- Explicar por que o OSWorld usa capturas de tela reais do SO em vez de APIs de acessibilidade.
- Nomear os dois principais modos de falha do OSWorld: grounding de GUI e conhecimento operacional.
- Resumir o que o OSWorld-G e o OSWorld-Human adicionam sobre o benchmark base.

## O problema

Agentes generalistas conseguem chamar ferramentas. Eles conseguem operar um navegador ao longo de 20 cliques para concluir um checkout de compras? Eles conseguem configurar uma máquina Linux usando apenas teclado e mouse? Essas são as perguntas que o WebArena e o OSWorld respondem.

## O conceito

### WebArena (Zhou et al., ICLR 2024)

- 812 tarefas de longo horizonte em quatro aplicações web auto-hospedadas: um site de compras, um fórum, uma ferramenta de desenvolvimento estilo GitLab e um CMS empresarial.
- Mais utilitários: mapa, calculadora, bloco de notas.
- A avaliação é baseada em execução via APIs de gym — o pedido foi feito, a issue foi fechada, a página do CMS foi atualizada?
- No lançamento: o melhor agente GPT-4 atingiu 14,41% de sucesso contra 78,24% dos humanos.

O formato auto-hospedado importa — o benchmark não é instável (flaky) porque as aplicações-alvo têm versões fixas e reproduzíveis.

### Extensões

- **VisualWebArena** — tarefas visualmente ancoradas em que o sucesso depende da interpretação de imagens (capturas de tela como observações de primeira classe).
- **TheAgentCompany** (dezembro de 2024) — adiciona terminal + programação; mais próximo de um ambiente real de trabalho remoto.

### OSWorld (Xie et al., NeurIPS 2024)

- 369 tarefas reais de computador no Ubuntu, Windows e macOS.
- Controle livre de teclado e mouse em aplicações reais.
- Capturas de tela 1920×1080 como observação.
- No lançamento: melhor modelo 12,24% contra 72,36% dos humanos.

### Principais modos de falha

1. **Grounding de GUI.** Mapeamento pixel → elemento. Modelos têm dificuldade para localizar elementos de interface de forma confiável em 1920×1080.
2. **Conhecimento operacional.** Qual menu tem a configuração, qual atalho de teclado, qual painel de preferências. Cauda longa de conhecimento que humanos constroem ao longo de anos.

### Desdobramentos

- **OSWorld-G** — suíte de grounding com 564 amostras + conjunto de treinamento Jedi. Separa o grounding do planejamento para que você possa medi-los isoladamente.
- **OSWorld-Human** — trajetórias de ação de referência (gold) curadas manualmente. Mostra que os melhores agentes usam de 1,4 a 2,7x mais passos do que o necessário (a lacuna de eficiência de trajetória).

### Por que isso importa

Claude computer use, OpenAI CUA e Gemini 2.5 Computer Use (Lição 21) todos treinam em cargas de trabalho moldadas pelo WebArena e pelo OSWorld. Os benchmarks são o alvo; os modelos em produção são a resposta entregue.

### Onde o benchmarking dá errado

- **Avaliações apenas com capturas de tela.** O OSWorld é orientado a capturas de tela; avaliar um agente que usa DOM ou APIs de acessibilidade no OSWorld deixa escapar o desafio de grounding.
- **Ignorar o comprimento da trajetória.** Pontuar apenas a taxa de sucesso oculta a ineficiência de 1,4–2,7x em passos que o OSWorld-Human revela.
- **Aplicações auto-hospedadas desatualizadas.** As aplicações do WebArena fixam versões específicas; atualizar sem nova curadoria quebra a comparabilidade.

```figure
ae-agent-human-gap
```

## Construa na prática

`code/main.py` implementa um harness simplificado de agente web:

- Uma máquina de estados mínima de "aplicação de compras": `list_items`, `add_to_cart`, `checkout`.
- Trajetórias de referência (gold) para 3 tarefas.
- Um agente scriptado que tenta realizar cada tarefa.
- Avaliador baseado em execução (verificação de estado) e métrica de eficiência de trajetória (passos vs referência).

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: taxa de sucesso por tarefa e eficiência de trajetória, espelhando a metodologia do OSWorld-Human.

## Use na prática

- **WebArena Verified** auto-hospedado em um cluster interno para avaliação contínua.
- **OSWorld** em uma frota de VMs para agentes de desktop.
- **Agentes de computer-use** (Lição 21) — Claude, OpenAI CUA, Gemini — todos treinados em cargas de trabalho como essas.
- **Seus próprios fluxos de produto** — capture trajetórias de referência para suas 20 principais tarefas; execute agentes contra elas semanalmente.

## Entregue

`outputs/skill-web-desktop-harness.md` constrói um harness de agente web/desktop com avaliação baseada em execução e métrica de eficiência de trajetória.

## Exercícios

1. Estenda o harness simplificado com uma segunda aplicação (um fórum). Escreva 3 tarefas mais trajetórias de referência.
2. Adicione relatórios de eficiência de trajetória por tarefa. No seu exemplo simplificado, o agente está 1x, 2x ou 3x acima da referência?
3. Implemente uma ferramenta "distratora" — uma que a trajetória de referência nunca usa. O agente scriptado cai na tentação?
4. Leia sobre o OSWorld-G. Como você separaria falhas de grounding de falhas de planejamento nas suas próprias avaliações?
5. Leia o README das aplicações do WebArena. O que quebra quando você atualiza uma das versões fixadas das aplicações?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| WebArena | "Benchmark de agente web" | 812 tarefas em 4 aplicações auto-hospedadas; avaliação estilo gym |
| VisualWebArena | "WebArena Visual" | WebArena visualmente ancorado; capturas de tela são observações |
| OSWorld | "Benchmark de agente de desktop" | 369 tarefas em Ubuntu/Windows/macOS reais |
| Grounding de GUI | "Mapeamento pixel-para-elemento" | Modelo localizando elementos de UI em 1920x1080 |
| Conhecimento operacional | "Domínio do SO" | Qual menu, qual atalho, qual painel de preferências |
| OSWorld-G | "Suíte de grounding" | 564 amostras apenas de grounding + conjunto de treino |
| OSWorld-Human | "Trajetórias de referência" | Sequências manuais de ações de especialistas para medir eficiência |
| Eficiência de trajetória | "Passos sobre a referência" | Contagem de passos do agente dividida pelo mínimo humano |

## Leitura complementar

- [Zhou et al., WebArena (arXiv:2307.13854)](https://arxiv.org/abs/2307.13854) — benchmark web com quatro aplicações
- [Xie et al., OSWorld (arXiv:2404.07972)](https://arxiv.org/abs/2404.07972) — benchmark de desktop multi-SO
- [Anthropic, Introducing computer use](https://www.anthropic.com/news/3-5-models-and-computer-use) — capacidade do Claude moldada por benchmarks
- [OpenAI, Computer-Using Agent](https://openai.com/index/computer-using-agent/) — números no OSWorld e WebArena
