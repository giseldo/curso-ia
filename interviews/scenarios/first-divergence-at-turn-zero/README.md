---
id: first-divergence-at-turn-zero
title: Um check instável de agente que comparou sessões erradas
card: scenarios
kind: incident
level: 3
roles: [ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [debugging, design-review]
tags: [agents, regression-test, sessions, cassettes, determinism]
minutes: 25
lessons: []
manuals: [docker-sandboxes-101#s-session-db-sessions-diff-and-eval]
practice: []
cheatsheet: []
related: [scenarios/eval-failed-with-zero-cost]
updated: 2026-11-03
system:
  version: docker-agent v1.149.0 e sbx v0.47.0
  model: uma fita gravada de ai/qwen3:4b, reproduzida sem modelo
  hardware: um Mac, sem GPU
source:
  - manuals/docker-sandboxes-101/capture/out/21-two-runs.txt
  - manuals/docker-sandboxes-101/capture/out/18-transcript.txt
  - manuals/docker-sandboxes-101/capture/out/21-sessions-diff.txt
  - manuals/docker-sandboxes-101/capture/out/21-sessions-diff.json
  - manuals/docker-sandboxes-101/capture/out/20-restricted.txt
  - manuals/docker-sandboxes-101/capture/out/21-session-db.txt
  - manuals/docker-sandboxes-101/sections/5-6-session-db-sessions-diff-and-eval.md
---

## Situation

Uma equipe mantém um pequeno agente que lista os arquivos de um repositório e conta linhas. Toda alteração no arquivo do agente passa por uma checagem: executar o agente, comparar a sessão mais recente com a anterior usando `sessions diff` e falhar o job quando as duas diferirem. Em uma semana, a checagem deu três resultados diferentes. Uma vez imprimiu `Error: unknown shorthand flag: '1' in -1`. Outra vez passou. Outra vez falhou com `sessions diverged` e uma primeira divergência no turno 0, onde um lado chamou `list_directory` e o outro chamou `shell`.

A equipe lê os três resultados como prova de que o agente é não determinístico, e um pull request propõe apagar a checagem. Você tem as linhas de comando, as saídas das três comparações e o banco de sessões da máquina que as executou.

## Evidence

- [duas execuções do agente de arquivos a partir da mesma fita](evidence/two-replays-of-one-cassette.txt)
- [a transcrição que a fita reproduz](evidence/the-five-turns.txt)
- [a primeira tentativa, na forma que o texto de ajuda traz](evidence/the-help-form.txt)
- [os dois replays comparados](evidence/identical-over-five-turns.txt)
- [a sessão mais nova contra a terceira mais nova, com a flag de CI](evidence/the-divergence.txt)
- [o primeiro turno da execução restricted do agente protegido](evidence/the-third-newest-session.txt)
- [a tabela sessions e os cinco títulos mais novos](evidence/the-sessions-table.txt)

## Questions

1. Qual dos três resultados diz algo sobre o agente, e quais dizem algo sobre o comando?
2. Duas execuções da mesma gravação concordaram entre si. O que uma fita fixa, e o que ela deixa livre?
3. A divergência cita `list_directory` contra `shell` no turno 0. Quais são as duas sessões, e como você sabe?
4. O que a comparação compara, e por que ela para na primeira diferença?
5. Reescreva a checagem para que uma divergência só possa vir de uma alteração no agente.

## Walkthrough

1. **Leia as duas execuções.** Mesmas flags, mesmo diretório de trabalho, mesma fita, mesmas duas mensagens e a mesma resposta final nas duas vezes. Uma fita guarda as respostas gravadas do modelo, e `--fake` as reproduz sem modelo. O modelo está fora do loop, então as únicas partes livres são os operandos e a métrica.
2. **Conte os turnos.** A transcrição que a fita reproduz tem cinco respostas do modelo: uma chamada `list_directory`, uma resposta, uma chamada `shell` que o usuário rejeitou, uma chamada `read_file` e uma resposta. Essas cinco respostas são os cinco turnos que a comparação reporta.
3. **Leia o comando que falhou.** O texto de ajuda dá a forma com referências negativas nuas, e o parser lê a primeira como uma flag. O erro nomeia o parser de flags e nada mais. Coloque `--` antes das referências, como faz o segundo comando. Esse resultado não diz nada sobre o agente.
4. **Leia a aprovação.** Os dois replays compararam idênticos ao longo de todos os cinco turnos, e o formato JSON conta `turns_a` 5, `turns_b` 5, `turns_matched` 5. Esse é o resultado para o qual a checagem existe.
5. **Leia a falha.** A comparação é entre a sessão mais nova, com 5 turnos, e a terceira mais nova, com 6 turnos. A mais nova chamou `list_directory` primeiro. A terceira mais nova chamou `shell` com `echo m101-ok` primeiro. Essa primeira chamada bate com a execução restricted de outro arquivo de agente, o agente protegido, que responde a outra mensagem de usuário. A referência `-3` não apontava para uma execução do agente de arquivos.
6. **Leia o armazenamento de sessões.** Referências relativas contam toda sessão em um único `session.db` por tempo de criação, e a tabela guarda execuções de todo arquivo de agente mais as sub-sessões das execuções em equipe. As cinco linhas mais novas têm todas o título `Running agent`, então um título não distingue execuções. O que quer que tenha rodado por último nessa máquina é `-1`.
7. **Leia o que a comparação mede.** Ela compara a sequência de chamadas de ferramenta e ignora a prosa do assistente. Após a primeira diferença, todo turno posterior é consequência dela, então ela reporta uma divergência e para.

## Resolution

O agente não mudou. O resultado instável veio dos operandos: uma referência relativa em um armazenamento de sessões compartilhado que guardava execuções de outros agentes, e uma forma de comando do texto de ajuda que o parser rejeita. A única comparação honesta, dois replays de uma fita, bateu em todos os cinco turnos.

A checagem corrigida fixa três coisas. Ela fixa o modelo, gravando uma fita com `--record=PATH` e `--models-gateway` e reproduzindo ambos os lados com `--fake`, uma chamada de ferramenta por mensagem, porque um turno com duas chamadas paralelas responde 500 no replay. Ela fixa os operandos, dando à checagem seu próprio diretório de dados com `--data-dir`, para que seu `session.db` guarde apenas suas próprias execuções, e escrevendo `--` antes das referências. Ela fixa a métrica, executando `sessions diff --fail-on-divergence` e lendo apenas a primeira divergência. A prova é a aprovação que já existe: com uma fita nos dois lados, o relatório contou 5 turnos correspondentes de 5, e o código de saída foi 0.

## Wrong turns

- "O agente é não determinístico, então apague a checagem." Dois replays de uma fita bateram em todos os cinco turnos. A comparação que falhou comparou dois agentes diferentes.
- "Coloque a referência entre aspas como `'-1'` para corrigir o erro de flag." O parser ainda vê um hífen inicial. `--` encerra o parsing de flags.
- "Compare o texto do assistente em vez das chamadas de ferramenta." A prosa varia entre execuções ao vivo, e a comparação a ignora de propósito. As chamadas de ferramenta são o comportamento.
- "Leia os turnos após o turno 0 para encontrar mais bugs." Tudo após a primeira divergência é consequência dela e não é comparado.

## Generalize

Uma checagem de regressão em um agente precisa de três coisas fixas: as respostas do modelo, os operandos e a métrica. Uma fita fixa a primeira. Um armazenamento de sessões privado e referências explícitas fixam a segunda. Uma comparação de chamadas de ferramenta que para na primeira diferença fixa a terceira. Quando uma checagem oscila entre aprovação e falha, descubra o que ela comparou antes de culpar o que ela mediu.

## Taught in

[A seção de sessões](../../../manuals/docker-sandboxes-101/sections/5-6-session-db-sessions-diff-and-eval.md#sessions-diff) mostra a forma da ajuda, a forma que funciona e essa divergência.
