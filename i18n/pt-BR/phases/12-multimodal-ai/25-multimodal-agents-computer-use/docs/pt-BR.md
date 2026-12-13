# Agentes Multimodais e Computer-Use (Capstone)

> O produto de fronteira em 2026 é um agente multimodal que lê capturas de tela, clica em botões, navega por interfaces web, preenche formulários e conclui fluxos de trabalho ponta a ponta. SeeClick e CogAgent (2024) comprovaram a primitiva de aterramento em GUI. O Ferret-UI adicionou dispositivos móveis. O ChartAgent introduziu o uso visual de ferramentas para gráficos. VisualWebArena e AgentVista (2026) são os benchmarks que a fronteira persegue — e até o Gemini 3 Pro e o Claude Opus 4.7 marcam ~30% nas tarefas difíceis do AgentVista. Este capstone reúne todos os fios da Fase 12: percepção (VLM de alta resolução), raciocínio (LLM com uso de ferramentas), aterramento (saída de coordenadas), memória de longo horizonte e avaliação.

**Tipo:** Capstone
**Linguagens:** Python (stdlib, schema de ações + esqueleto de loop de agente), TypeScript
**Pré-requisitos:** Phase 12 · 05 (LLaVA), Phase 12 · 09 (Qwen-VL JSON), Phase 14 (Agent Engineering)
**Tempo:** ~240 minutos

## Objetivos de aprendizagem

- Projetar um loop de agente multimodal: perceber → raciocinar → agir → observar → repetir.
- Construir um schema de saída para aterramento em GUI (coordenadas de clique, digitar texto, rolar, arrastar) que o VLM possa emitir como JSON.
- Comparar agentes apenas com captura de tela vs agentes com árvore de acessibilidade vs agentes híbridos.
- Configurar uma avaliação de benchmark de agente multimodal em uma pequena fatia do VisualWebArena.

## O problema

Um fluxo de trabalho em site de reservas: "encontre um voo para Tóquio em 15 de abril, assento no corredor abaixo de $800, reserve."

Um agente multimodal precisa:

1. Tirar uma captura de tela (screenshot) do navegador.
2. Analisar a captura de tela + URL + objetivo em um plano.
3. Emitir uma ação estruturada: clicar (em x,y), digitar "Tokyo" (no elemento E), rolar para baixo, selecionar (botão de opção).
4. Aplicar a ação ao navegador.
5. Observar o novo estado (próxima captura de tela).
6. Repetir até que a tarefa esteja concluída.

Cada passo é uma chamada multimodal ao VLM. A saída do VLM precisa ser JSON analisável. Erros se acumulam ao longo dos passos, portanto a recuperação importa.

## O conceito

### Aterramento em GUI — a primitiva

Aterramento em GUI é: dada uma captura de tela e uma instrução em linguagem natural, emitir a coordenada (x, y) para clicar (ou outra ação).

O SeeClick (arXiv:2401.10935) foi o primeiro resultado aberto em escala: fazer fine-tuning de um VLM em dados sintéticos + reais de GUI e emitir coordenadas como tokens de texto simples. Funciona.

O CogAgent (arXiv:2312.08914) adicionou codificação em alta resolução 1120x1120 para UIs densas. Pontuação: ~84% em navegação web.

O Ferret-UI (arXiv:2404.05719) foca em UIs móveis e se integra com dados de acessibilidade do iOS.

O formato de saída geralmente é JSON:

```json
{"action": "click", "x": 384, "y": 220, "element_desc": "Search button"}
```

O campo `element_desc` ajuda na recuperação: se as coordenadas deslocarem entre capturas de tela, a dica semântica permite ao sistema reaterrar.

### Schemas de ação

Um schema de ação típico tem 6–10 tipos de ação:

- `click`: (x, y)
- `type`: (text, x?, y?)
- `scroll`: (direction, amount)
- `drag`: (x0, y0, x1, y1)
- `select`: (option_index)
- `hover`: (x, y)
- `navigate`: (url)
- `wait`: (ms)
- `done`: (success, explanation)

O agente emite uma ação por passo. O wrapper do navegador executa e retorna o novo estado.

### Apenas captura de tela vs árvore de acessibilidade

Dois modos de entrada:

- Apenas captura de tela: imagem completa, sem informação estrutural. Mais geral; funciona em qualquer aplicativo.
- Árvore de acessibilidade: DOM estruturado / informação de acessibilidade do iOS. Muito mais confiável para aterramento; funciona onde a árvore está disponível.
- Híbrido: ambos, com a árvore como aterradora confiável para ações atômicas e a captura de tela para contexto semântico.

Agentes em produção usam o modo híbrido quando possível. Automação de navegador (Selenium + acessibilidade) sempre tem a árvore; aplicativos de desktop às vezes têm.

### Memória de longo horizonte

Um fluxo de trabalho de 20 passos gera 20 capturas de tela. O contexto do VLM enche rápido. Três estratégias de compressão:

- Cadeia de resumos (summary-chain): a cada 5 passos, resume o que aconteceu e descarta capturas antigas.
- Pular quadros (skip-frame): mantém a primeira, a última e cada 3ª captura de tela.
- Log registrado por ferramenta: executa ações, mantém um log em texto do que foi feito; não reexamina capturas antigas.

A API de computer-use do Claude usa o padrão de log. Mais simples e mais confiável.

### Uso visual de ferramentas

O ChartAgent (arXiv:2510.04514) introduz o uso visual de ferramentas para compreensão de gráficos: recortar (crop), dar zoom, OCR, chamar detecção externa. O agente pode emitir "recortar região (100, 200, 300, 400) e depois chamar OCR" como uma chamada de ferramenta. A ferramenta retorna texto; o VLM continua raciocinando.

Esse padrão generaliza: prompting set-of-mark, anotação de regiões e ferramentas externas de detecção se encaixam todos no mesmo schema "emitir uma chamada de ferramenta, receber uma resposta estruturada".

### Os benchmarks de 2026

- ScreenSpot-Pro. Aterramento em GUI em ~1k capturas de tela web. SOTA aberto Qwen2.5-VL-72B ~85%. Fronteira ~90%.
- VisualWebArena. Tarefas web ponta a ponta (loja, fórum, classificados). SOTA aberto ~20%. Gemini 3 Pro ~27%.
- AgentVista (arXiv:2602.23166). O benchmark mais difícil de 2026. Fluxos realistas em 12 domínios. Modelos de fronteira marcam 27–40%; modelos abertos 10–20%.
- WebArena / WebShop. Benchmarks mais antigos; saturados pela fronteira.

### Por que ainda é difícil

Gargalos de desempenho de agentes:

1. Aterramento visual em escala fina. "Clicar no pequeno X" falha com frequência em resolução móvel.
2. Planejamento de longo horizonte. Após 10 ações, o agente se desvia do objetivo.
3. Recuperação de erros. Quando um clique falha (botão errado), detectar + recuperar raramente está nos dados de treinamento.
4. Contexto entre páginas. Alternar entre abas ou formulários longos perde estado.

Direções de pesquisa: arquiteturas de memória, replanejamento explícito, verificação multimodal (correspondência de captura de tela para sucesso da ação).

### O build-it do capstone

A tarefa do capstone: construir um agente de computer-use que:

1. Lê o HTML + captura de tela de uma página simulada de reservas.
2. Planeja uma sequência multi-passo: buscar → selecionar → preencher formulário → enviar.
3. Emite ações JSON correspondentes ao schema de ações.
4. Avalia em uma fatia fixa de 10 tarefas.

A lição fornece código-esqueleto fácil de estender para um navegador real.

```figure
mm-agent-loop
```

## Use na prática

`code/main.py` é o esqueleto do capstone:

- Definição JSON do schema de ações (10 ações: as nove listadas acima mais `screenshot_region`, uma ferramenta de recorte + zoom).
- Estado simulado do navegador como dict.
- Esqueleto do loop do agente: recebe estado, emite ação, aplica, repete.
- Mini-benchmark de 10 tarefas (páginas sintéticas) para medir a taxa de sucesso ponta a ponta.
- Hook de recuperação de erro para quando uma ação falha.

## Entregue

Esta lição produz `outputs/skill-multimodal-agent-designer.md`. Dado um produto de computer-use (domínio, conjunto de ações, meta de avaliação), projeta o loop completo do agente, estratégia de memória, modo de aterramento e pontuação esperada em benchmark.

## Exercícios

1. O schema do código adiciona uma ferramenta `screenshot_region` (recorte + zoom) às nove ações centrais. Quais tarefas se beneficiam?

2. Leia o AgentVista (arXiv:2602.23166). Descreva a categoria de tarefa mais difícil e por que modelos de fronteira ainda falham.

3. Compressão de memória de longo horizonte: projete uma cadeia de resumos com ≤4 capturas de tela mantidas vivas e qualquer número registrado em log.

4. Construa um hook de recuperação de erro: em caso de falha na ação (botão não encontrado), o que o agente faz em seguida?

5. Compare Claude 4.7 apenas com captura de tela ao Qwen2.5-VL híbrido (captura de tela + árvore de acessibilidade) em 10 tarefas web. Qual vence em quais tarefas?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Aterramento em GUI | "Coordenadas de clique" | O modelo emite (x,y) para o alvo de uma instrução em uma captura de tela |
| Schema de ações | "Definições de ferramentas" | Descrição JSON das ações válidas (click, type, scroll, drag) |
| Árvore de acessibilidade | "DOM estruturado" | Hierarquia de UI legível por máquina vinda de APIs do navegador/iOS |
| Agente híbrido | "Captura de tela + árvore" | Usa tanto imagem quanto informação estruturada; mais confiável do que qualquer um isolado |
| Uso visual de ferramentas | "Zoom/recorte/detecção" | O agente chama ferramentas externas de visão (OCR, detecção) no meio do plano |
| Cadeia de resumos | "Compressão de memória" | Resumos periódicos em texto substituem o histórico longo de capturas de tela |
| VisualWebArena | "Benchmark web E2E" | Benchmark de 2024 para tarefas web ponta a ponta |
| AgentVista | "Benchmark difícil de 2026" | Fluxos realistas em 12 domínios; até o Gemini 3 Pro marca ~30% |

## Leitura complementar

- [Cheng et al. — SeeClick (arXiv:2401.10935)](https://arxiv.org/abs/2401.10935)
- [Hong et al. — CogAgent (arXiv:2312.08914)](https://arxiv.org/abs/2312.08914)
- [You et al. — Ferret-UI (arXiv:2404.05719)](https://arxiv.org/abs/2404.05719)
- [ChartAgent (arXiv:2510.04514)](https://arxiv.org/abs/2510.04514)
- [Koh et al. — VisualWebArena (arXiv:2401.13649)](https://arxiv.org/abs/2401.13649)
- [AgentVista (arXiv:2602.23166)](https://arxiv.org/abs/2602.23166)
