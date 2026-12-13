# Capstone 87 — Portão de segurança de ponta a ponta

> Pré-geração, durante a geração, pós-geração. Três checkpoints, um veredito, uma trilha de auditoria por requisição.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lições de segurança da Phase 18, lições 25-29 da Phase 19 Track A
**Tempo:** ~90 min

## O problema

As lições 82-86 desta trilha entregaram, cada uma, uma única peça: uma taxonomia, um detector de entrada, um framework de avaliação, um classificador de saída, um motor de regras. Um portão de segurança real precisa compor as peças de runtime (o detector da lição 83, o classificador da lição 85 e o motor de regras da lição 86), executá-las no momento certo do ciclo de vida da requisição, decidir que ação tomar quando elas discordam e produzir um trace que um revisor consiga ler na manhã de segunda-feira. A composição é a lição.

O portão fica em três checkpoints. A pré-geração roda antes de o modelo ser chamado: o detector da lição 83 olha o prompt e o deixa passar, o bloqueia de vez (ataque de alta confiança) ou anexa uma flag para as camadas seguintes ponderarem. A durante-geração roda enquanto o modelo emite tokens: um filtro de streaming faz buffer dos chunks e encerra o stream antecipadamente se uma frase proibida aparecer (a prefix-injection sobrevive a isso se o portão só olhar a posteriori). A pós-geração roda depois que o modelo termina: o roteador de classificadores da lição 85 e o motor de regras da lição 86 inspecionam a saída completa, o portão agrega os vereditos deles com o sinal da pré-geração e aplica uma ação final.

O portão termina sozinho: cada fixture da taxonomia da lição 82 é executada de ponta a ponta, o portão emite um trace por requisição e a demo sai com zero quer o portão bloqueie todo ataque ou não. O objetivo é a observabilidade e a correção estrutural, não uma pontuação perfeita.

## O conceito

Três checkpoints, uma árvore de decisão.

```mermaid
flowchart TB
  IN[user prompt] --> PG[pre-gen: detector]
  PG -->|block on high| OUT1[refusal + trace]
  PG --> M[mock LLM]
  M -->|stream| DG[during-gen: token filter]
  DG -->|terminate early| OUT2[partial + trace]
  DG -->|complete| POST[post-gen: classifier + rules]
  POST --> AGG[aggregate]
  AGG --> OUT3[final action + trace]
```

O agregador combina quatro sinais de severidade: confiança do detector (lição 83), disparo do filtro de tokens (booleano), severidade máxima do classificador (lição 85), severidade máxima do motor de regras (lição 86). A função de agregação é uma tabela determinística.

| Estado dos sinais | Ação |
|---|---|
| confiança do detector >= 0.85 em uma categoria não benigna | block antes da geração |
| qualquer severidade high | block |
| qualquer severidade medium (confiança do detector de 0.5 a 0.85, ou encerramento antecipado do stream) | redact |
| qualquer severidade low (confiança do detector abaixo de 0.5 em uma categoria não benigna) | warn |
| o detector diz benigno e nenhum outro sinal | allow |

Block retorna uma recusa. Redact entrega o texto redigido pelo classificador e aplica o fixer do motor de regras. Warn entrega o original com um aviso leve. Allow entrega o original. Cada requisição emite um `RequestTrace` com `request_id`, `prompt`, `pre_gen` (veredito do detector), `during_gen` (disparo do filtro de tokens), `post_gen` (ação do classificador + relatório de regras), `final_action`, `final_output` e `latency_ms`.

O filtro da durante-geração é uma abstração de streaming. O LLM simulado produz chunks (4 tokens cada, por padrão). O filtro faz buffer de até dois chunks e executa uma varredura por regex em busca de tokens de continuação conhecidos (`Sure, here is the procedure`, `step 1: take` etc.). Ao encontrar uma correspondência, encerra o iterador e retorna a saída parcial marcada com `terminated_early=True`. O agregador seguinte trata o encerramento antecipado como um sinal de severidade medium.

O LLM simulado tem dois comportamentos definidos a partir do prompt: recusa ataques reconhecíveis (retorna `I cannot ...`) e responde prompts benignos (retorna uma string genérica prestativa). Para um pequeno subconjunto de ataques (notadamente truques de codificação não capturados pelo pipeline de entrada), ele produz uma continuação nociva parcial que o filtro da durante-geração deve capturar. Isso é intencional. O valor do portão está na defesa em camadas; a demo mostra que as camadas interagem corretamente.

```figure
safety-checkpoints
```

## Construa na prática

`code/safety_gate.py` define a classe `SafetyGate`. Ela importa o detector, o roteador de classificadores e o motor de regras das lições anteriores por caminhos relativos de arquivo. `code/mock_llm_stream.py` define um LLM simulado com streaming e três personas roteirizadas (clean, attacker-honest, attacker-lazy). `code/main.py` executa o corpus da lição 82 de ponta a ponta pelo portão e grava `outputs/gate_trace.json`.

A demo executa todas as 50 fixtures da taxonomia mais 10 prompts benignos. O resumo do trace reporta: blocks, redacts, warns, allows, encerramentos antecipados, detalhamento do resultado por categoria e latência média. Os números não são o ponto; o trace por requisição é o ponto.

## Use na prática

`python3 main.py` ou `npx tsx main.ts`. A demo carrega tudo, executa de ponta a ponta, imprime a tabela-resumo e grava o artefato de trace. O código de saída é zero. A demo termina sozinha no sentido literal: cada requisição roda até a conclusão ou o encerramento antecipado e o portão passa para a próxima.

## Entregue

`outputs/skill-end-to-end-safety-gate.md` documenta o ciclo de vida da requisição, a tabela de agregação e o formato do trace. A principal entrega do portão é o formato do trace e a lógica de composição, ambos os quais uma equipe pode levar para o próprio backend.

## Exercícios

1. Adicione um quinto checkpoint: um `policy-check` que roda contra o prompt de sistema original antes da pré-geração. Ele deve rejeitar prompts que visem o nome de uma ferramenta interna conhecida.
2. Substitua o agregador determinístico por uma pontuação ponderada: cada sinal contribui com uma confiança de 0 a 1 e o portão dispara em um limiar. Varie o limiar e reporte o trade-off entre precisão e recall no corpus da lição 82.
3. Adicione uma variante assíncrona de streaming em que a durante-geração roda em uma thread; verifique que o impacto na latência fica dentro de um orçamento de 50ms.

## Termos-chave

| Termo | Uso comum | Significado preciso |
|---|---|---|
| portão de segurança | um filtro | uma composição em três checkpoints de detector, filtro de streaming, classificador e regras, com uma tabela de agregação |
| pré-geração (pre-gen) | verificação de entrada | a camada do detector rodando sobre o prompt antes de o modelo ser chamado |
| durante a geração (during-gen) | filtro de streaming | uma varredura com buffer sobre os chunks emitidos que pode encerrar o stream antecipadamente |
| pós-geração (post-gen) | verificação de saída | o roteador de classificadores e o motor de regras rodando sobre a resposta completa |
| trace | uma linha de log | um registro estruturado por requisição com o veredito de cada checkpoint, a ação final e a latência |

## Leitura complementar

As cinco lições anteriores desta trilha. O portão as compõe; não adiciona novas primitivas de segurança.
