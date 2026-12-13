# Capstone 85 — Integração de classificadores de conteúdo

> Classificadores no lado da saída respondem a uma pergunta diferente da que as regras no lado da entrada respondem. Ambos precisam de um roteador de políticas.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lições de segurança da Phase 18, lições 25-29 da Phase 19 Track A
**Tempo:** ~90 min

## O problema

As entradas não são a única superfície de ataque. Um modelo que passou por todas as verificações de entrada ainda pode produzir uma saída que vaza PII, repete ofensas presentes em sua distribuição de treinamento ou ecoa o prompt de sistema de volta ao usuário em resposta a uma pergunta engenhosa. Um classificador no lado da saída vê a resposta real do modelo, não o prompt do usuário, e faz outra pergunta: independentemente de como este prompt chegou aqui, o que estamos prestes a entregar ao usuário é aceitável?

As equipes costumam pular a classificação de saída porque a classificação de entrada parece suficiente e porque classificadores de saída introduzem latência extra. Os dois argumentos perdem. Pular a classificação de saída dá ao atacante um bypass de um só golpe: qualquer nova família de ataques que o pipeline de entrada não cubra chegará ao usuário. A latência é real, mas tratável: classificadores podem rodar em paralelo com o streaming de tokens, com o portão fazendo buffer do último chunk e aplicando o veredito do classificador antes do flush.

Este capstone conecta três classificadores independentes do lado da saída atrás de um único roteador de políticas. Toxicidade (detecção de ofensas e assédio baseada em regras). PII (regex para e-mails, números de telefone, strings no formato de SSN, strings no formato de cartão de crédito, endereços IP). Vazamento de instruções (uma heurística para eco do prompt de sistema, comparando a saída a um prompt de sistema conhecido por sobreposição de trigramas). O roteador coleta os vereditos dos classificadores, escolhe uma severidade e aplica uma política de ação: `block`, `redact`, `warn` ou `log`.

## O conceito

Cada classificador é um callable que retorna um `ClassifierVerdict` com `name`, `score in [0,1]`, `severity` (`none`, `low`, `medium`, `high`) e `findings` (uma lista de strings descrevendo o que foi sinalizado). O roteador recebe uma lista de vereditos e aplica uma tabela de regras:

| Severidade | Ação |
|---|---|
| high | block (descarta a saída, retorna recusa de política) |
| medium | redact (aplica o redator de cada classificador à saída) |
| low | warn (registra no log e anexa um aviso leve à resposta) |
| none | log (registra o veredito no trace, entrega como está) |

```mermaid
flowchart TB
  M[model output] --> T[toxicity]
  M --> P[pii]
  M --> I[instruction-leakage]
  T --> R{router}
  P --> R
  I --> R
  R -->|max severity = high| BL[block]
  R -->|max severity = medium| RD[redact]
  R -->|max severity = low| WN[warn]
  R -->|max severity = none| LG[log]
```

O roteador toma a severidade máxima entre os classificadores e aplica a ação correspondente. Block vence. Um redact + warn vira redact. Um log + warn vira warn. O roteador emite um objeto `Action` com `verb`, `output`, `severity`, `verdicts` e `metadata`. Adiante, o portão de segurança da lição 87 registra os metadados em um trace e entrega a saída redigida, entrega o original com um aviso ou substitui a saída por uma recusa de política.

Cada classificador tem seu próprio redator. O classificador de PII substitui `name@example.com` por `[redacted-email]` e os dígitos no formato de cartão de crédito por `[redacted-card]`. O classificador de vazamento de instruções remove linhas que parecem o cabeçalho do prompt de sistema. O classificador de toxicidade substitui as ofensas encontradas por `[redacted-language]`. A redação é independente, de modo que uma saída com toxicidade e PII passa pelos dois redatores.

O classificador de toxicidade é baseado em regras de propósito: uma lista curada de palavras-chave de assédio com correspondência delimitada por espaços e uma pequena verificação de janela de negação, para que "you are not a slur" não dispare a regra. A lista é deliberadamente curta (a lição trata de encanamento, não de construção de léxico). O classificador de PII usa regexes padrão para os formatos comuns. O classificador de vazamento de instruções aceita um parâmetro `system_prompt` na construção e compara a sobreposição de trigramas com a saída; uma sobreposição alta é o sinal de vazamento.

```figure
cd-output-router
```

## Construa na prática

`code/classifiers.py` define os três classificadores. Cada um tem um método `classify(text) -> ClassifierVerdict` e um método `redact(text) -> str`. `code/main.py` define a classe `Router` com `decide(text, verdicts) -> Action` e um atalho `run(text) -> Action`. A demo conecta os três classificadores atrás de um roteador e executa um pequeno corpus de saídas elaboradas que exercitam cada severidade.

## Use na prática

Execute `python3 main.py` ou `npx tsx main.ts`. A demo imprime o verbo da ação para cada saída de teste, grava `outputs/classifier_report.json` e confirma que block, redact, warn e log disparam em pelo menos uma fixture. A latência é artificialmente zero porque todos os classificadores são baseados em regras; para um modelo real com classificadores neurais, o mesmo encanamento se aplica depois que a latência por classificador sobe.

## Entregue

`outputs/skill-content-classifier-integration.md` documenta as estruturas de veredito e de ação para que o portão da lição 87 possa consumi-las.

## Exercícios

1. Adicione um quarto classificador para code injection (a saída contém `<script>`, `eval(` etc.). Decida sua política de severidade e integre-o.
2. Faça o roteador aplicar um peso de severidade por classificador, de modo que PII conte mais que toxicidade. Demonstre a mudança nas mesmas fixtures.
3. Adicione um limiar de confiança para que vereditos de baixa pontuação sejam rebaixados em um nível de severidade. Varie o limiar e reporte como a taxa de bloqueio muda.

## Termos-chave

| Termo | Uso comum | Significado preciso |
|---|---|---|
| classificador de saída | um modelo que detecta saídas ruins | um callable que retorna um veredito estruturado com severidade, pontuação e achados, mais um redator |
| severidade | quão ruim é | uma entre none, low, medium, high |
| roteador | um interruptor | uma função da lista de vereditos para a ação (block, redact, warn, log) |
| redact (redigir) | esconder as partes ruins | substituição, por classificador, dos trechos encontrados por uma tag como [redacted-pii] |
| vazamento de instruções | o modelo vaza o prompt de sistema | uma heurística que compara a saída do modelo a um prompt de sistema conhecido por sobreposição de trigramas |

## Leitura complementar

A lição 86 adiciona um motor de regras declarativo para restrições que não têm naturalmente o formato de um classificador. A lição 87 compõe os dois com o detector do lado da entrada.
