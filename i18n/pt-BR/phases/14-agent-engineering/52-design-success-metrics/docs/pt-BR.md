# Projete Métricas de Sucesso Antes que o Resultado Exista

> A medição deve responder a uma decisão, não decorar um dashboard. Comece pelo objetivo, derive perguntas e então escolha as menores métricas que as respondam.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lições 47 e 51
**Tempo:** ~70 minutos

## Objetivos de aprendizagem

- Derivar perguntas e métricas a partir de um objetivo de resultado.
- Definir limiares, janelas, fontes e direções antes de observar resultados.
- Parear métricas de resultado com guardrails e contramétricas.
- Alinhar a evidência de avaliação à decisão que a construção deve sustentar.

## Objetivo, Pergunta, Métrica

Comece com um objetivo:

> Reduzir o tempo para identificar o serviço afetado sem aumentar ações inseguras.

Derive perguntas:

- Com que rapidez o serviço correto é identificado?
- Com que frequência o serviço identificado está correto?
- O diagnóstico permanece somente leitura?
- O fluxo de trabalho aumenta o descarte de alertas ou a carga de trabalho do operador?

Em seguida, escolha métricas que operacionalizem essas perguntas.

```mermaid
flowchart LR
  G[Objetivo] --> Q1[Pergunta sobre resultado]
  G --> Q2[Pergunta sobre risco]
  Q1 --> M1[Métrica de resultado]
  Q2 --> M2[Métrica guardrail]
  M1 --> D[Regra de decisão]
  M2 --> D
```

## Uma métrica precisa de um contrato

Toda métrica precisa de:

| Campo | Exemplo |
|---|---|
| Nome | `median_identification_seconds` |
| Direção | no máximo |
| Limiar | 120 |
| Janela | dez replays de incidente |
| Fonte | log de eventos do replay |
| População | engenheiros de plantão no piloto |
| Tipo | resultado ou guardrail |

Sem fonte e janela, um número não pode ser reproduzido. Sem um limiar, ele não pode conduzir uma decisão.

## Resultado, guardrail e contramétrica

- **Métrica de resultado:** o estado desejado melhorou?
- **Guardrail:** uma restrição fixa permaneceu verdadeira?
- **Contramétrica:** a melhoria local deslocou custo ou dano para outro lugar?

Para um fluxo de trabalho de incidentes, velocidade não basta. Correção, escritas em produção, carga de trabalho do operador e alertas perdidos protegem contra um resultado rápido, porém inseguro.

## Evidência offline e online

O replay offline é útil para repetibilidade e cobertura de casos de borda. Um piloto delimitado é útil para comportamento real, confiança e efeitos de fluxo de trabalho. Nenhum substitui o outro.

Use a evidência mais barata capaz de responder à decisão atual. Não exponha usuários reais apenas porque a implementação está pronta.

## Decida antes de medir

Escreva os caminhos de aprovação, reprovação e ambiguidade antes de ver os resultados. Caso contrário, a equipe moverá o limiar para proteger a construção.

Exemplo:

- aprovação (`pass`): taxa de serviço correto de pelo menos 0,9 e tempo mediano de no máximo 120 segundos;
- reprovação (`fail`): qualquer escrita em produção ou taxa de acerto abaixo de 0,75;
- ambíguo (`ambiguous`): melhoria pequena com variância ampla, exigindo um conjunto maior de replay.

## Construa na prática

O laboratório valida um plano de medição, avalia limiares inclusivos, registra valores ausentes e grava `outputs/measurement-report.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Remova a métrica guardrail e observe por que o plano se torna inválido mesmo quando as métricas de resultado permanecem.

## Exercícios

1. Derive três perguntas a partir de um único objetivo de resultado.
2. Adicione uma contramétrica que capture custo deslocado para outro papel.
3. Defina a fonte, a população e a janela para cada métrica.
4. Escreva decisões de aprovação, reprovação e ambiguidade antes de gerar valores.
5. Identifique uma métrica fácil de coletar, mas que não consegue mudar a decisão. Remova-a.

## Leitura complementar

- [Basili, Software Modeling and Measurement: The Goal/Question/Metric Paradigm](https://drum.lib.umd.edu/items/8119803a-362b-42ec-b6ce-2311713e7236), para derivar medições operacionais a partir de objetivos explícitos.
- [Basili, Caldiera, and Rombach, The Goal Question Metric Approach](https://www.cs.toronto.edu/~sme/CSC444F/handouts/GQM-paper.pdf), para aplicar o método como um sistema de feedback e melhoria.

## O que você guarda

Guarde `outputs/measurement-report.json`. Ele define o portão de evidência para o estágio de protótipo, piloto ou produção.
