# Benchmarks: SWE-bench, GAIA, AgentBench

> Três benchmarks ancoram a avaliação de agentes em 2026. O SWE-bench testa a aplicação de patches de código. O GAIA testa o uso generalista de ferramentas. O AgentBench testa o raciocínio em múltiplos ambientes. Conheça a composição de cada um, o histórico de contaminação e o que eles não medem.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 06 (Uso de Ferramentas)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear o harness de testes do SWE-bench (`FAIL_TO_PASS`) e explicar por que ele usa testes unitários como critério de aprovação.
- Explicar por que o SWE-bench Verified (OpenAI, 500 tarefas) existe e o que ele remove.
- Descrever o design do GAIA: simples para humanos, difícil para IA; três níveis de dificuldade.
- Nomear os oito ambientes do AgentBench e seu principal gargalo para LLMs de código aberto.
- Resumir a descoberta sobre contaminação do SWE-bench+ e suas implicações.

## O problema

Rankings (leaderboards) dizem qual modelo vence em um benchmark. Eles não dizem:

- Se o benchmark está contaminado (soluções nos dados de treinamento, vazamento de testes).
- Se o benchmark mede o que realmente importa para você (código vs navegação na web vs uso generalista).
- Se o avaliador é robusto (correspondência de AST, verificações de estado, revisão humana).

Conheça os três benchmarks de referência e seus modos de falha antes de citar um número.

## O conceito

### SWE-bench (Jimenez et al., ICLR 2024 oral)

- 2.294 issues reais do GitHub de 12 repositórios Python populares.
- O agente recebe: a base de código no commit anterior à correção + a descrição da issue em linguagem natural.
- O agente produz: um patch.
- Avaliador: aplica o patch, executa a suíte de testes do repositório. O patch deve fazer os testes `FAIL_TO_PASS` (que antes falhavam, agora passam) passarem sem quebrar os testes `PASS_TO_PASS`.

O SWE-agent (Yang et al., 2024) atingiu 12,5% no lançamento ao enfatizar interfaces agente-computador (comandos de editor de arquivos, sintaxe de busca que o modelo entende).

### SWE-bench Verified

OpenAI, agosto de 2024. Subconjunto de 500 tarefas curado por humanos. Remove issues ambíguas, testes não confiáveis e tarefas em que a correção não estava clara. É o principal benchmark para responder "seu agente entrega patches reais?".

### Contaminação

- Mais de 94% das issues do SWE-bench são anteriores à data de corte (cutoff) da maioria dos modelos.
- O **SWE-bench+** descobriu que 32,67% dos patches bem-sucedidos vazavam soluções no texto da issue (o modelo via a correção na descrição), e 31,08% eram suspeitos devido à cobertura de testes fraca.
- O Verified é mais limpo, mas não está livre de contaminação.

Implicação prática: um modelo que pontua 50% no SWE-bench pode pontuar 35% no SWE-bench+. Sempre reporte ambos se você alegar desempenho no SWE-bench.

### GAIA (Mialon et al., novembro de 2023)

- 466 perguntas; 300 retidas para o leaderboard privado em huggingface.co/gaia-benchmark.
- Filosofia de design: "conceitualmente simples para humanos (92%), mas difícil para IA (GPT-4 com plugins: 15%)."
- Testa raciocínio, multimodalidade, web e uso de ferramentas.
- Três níveis de dificuldade; o Nível 3 exige longas cadeias de ferramentas entre modalidades.

O GAIA é o que você executa para medir "capacidade generalista". Não confunda com benchmarks específicos de código.

### AgentBench (Liu et al., ICLR 2024)

- 8 ambientes abrangendo código (Bash, DB, KG), jogos (Alfworld, LTP), web (WebShop, Mind2Web) e geração aberta.
- Multi-turn, ~4k–13k turnos por divisão (split).
- Principal descoberta: raciocínio de longo prazo, tomada de decisão e seguimento de instruções são os gargalos para que LLMs OSS (open-source) alcancem os modelos comerciais.

### O que eles não medem

- Custo operacional no mundo real (tokens, tempo de relógio).
- Comportamento de segurança em condições adversariais.
- Desempenho no seu domínio (use suas próprias avaliações, Lição 30).
- Falhas de cauda (benchmarks tiram médias; operadores em produção se importam com o pior 1%).

### Onde o benchmarking dá errado

- **Fixação em um único número.** 50% no SWE-bench diz menos do que a distribuição P50/P75/P95 de custo + passos.
- **Afirmações contaminadas.** Reportar SWE-bench sem mencionar Verified ou SWE-bench+ é enganoso.
- **Benchmark como meta de desenvolvimento.** Otimizar para o benchmark diverge da utilidade em produção.

```figure
ae-swebench-gate
```

## Construa na prática

`code/main.py` implementa um harness simplificado no estilo SWE-bench:

- Tarefas sintéticas de correção de bugs (3 tarefas).
- Um "agente" scriptado que propõe patches.
- Um executor de testes que verifica `FAIL_TO_PASS` (bug agora corrigido) e `PASS_TO_PASS` (nada quebrado).
- Um classificador de dificuldade no estilo GAIA baseado na profundidade de decomposição da pergunta.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

A saída mostra a taxa de resolução por tarefa + por dificuldade e torna concretas as regras do avaliador.

## Use na prática

- **SWE-bench Verified** para agentes de código. Sempre reporte as pontuações do Verified.
- **GAIA** para agentes generalistas. Use a divisão do leaderboard privado.
- **AgentBench** para comparação entre múltiplos ambientes.
- **Avaliações customizadas** (Lição 30) para o formato real do seu produto.

## Entregue

`outputs/skill-benchmark-harness.md` constrói um harness no estilo SWE-bench para qualquer par base de código-tarefa com validação por `FAIL_TO_PASS` / `PASS_TO_PASS`.

## Exercícios

1. Porte o harness simplificado para rodar em um repositório real (escolha um dos seus). Escreva 3 testes `FAIL_TO_PASS` para bugs conhecidos.
2. Adicione uma métrica de contagem de passos. Nas suas 3 tarefas, quantos passos do agente são necessários por resolução?
3. Leia o artigo do SWE-bench+. Implemente uma verificação de vazamento de solução (faça correspondência de padrões entre o texto da issue e o diff).
4. Baixe uma pergunta do GAIA da divisão pública. Rastreie o que um agente da classe GPT-4 faria. De quais ferramentas ele precisa?
5. Leia o detalhamento por ambiente do AgentBench. Qual ambiente espelha a superfície do seu produto? Como é o "SOTA" nele?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| SWE-bench | "Benchmark de agente de código" | 2.294 issues do GitHub; o patch deve fazer testes `FAIL_TO_PASS` passarem |
| SWE-bench Verified | "SWE-bench limpo" | 500 tarefas curadas por humanos, OpenAI |
| FAIL_TO_PASS | "Critério de correção" | Testes que falhavam antes e devem passar após o patch |
| PASS_TO_PASS | "Critério de não-regressão" | Testes que já passavam e devem continuar passando |
| GAIA | "Benchmark generalista" | 466 perguntas fáceis para humanos / difíceis para IA com múltiplas ferramentas |
| AgentBench | "Benchmark multi-ambiente" | 8 ambientes; multi-turn de longo horizonte |
| Contaminação | "Vazamento do conjunto de treino" | Tarefas do benchmark presentes no treinamento do modelo |
| SWE-bench+ | "Auditoria de contaminação" | 32,67% de vazamento de solução encontrado em patches bem-sucedidos do SWE-bench |

## Leitura complementar

- [Jimenez et al., SWE-bench (arXiv:2310.06770)](https://arxiv.org/abs/2310.06770) — o benchmark original
- [OpenAI, SWE-bench Verified](https://openai.com/index/introducing-swe-bench-verified/) — o subconjunto curado
- [Mialon et al., GAIA (arXiv:2311.12983)](https://arxiv.org/abs/2311.12983) — benchmark generalista
- [Liu et al., AgentBench (arXiv:2308.03688)](https://arxiv.org/abs/2308.03688) — suíte multi-ambiente
