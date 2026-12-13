# Checkpoints e Rollback

> Toda transição de estado de grafo é persistida. Quando um worker falha, seu lease expira e outro worker assume a partir do último checkpoint. Cloudflare Durable Objects mantêm estado por horas ou semanas. Propose-then-commit (Lição 15) define um plano de rollback por ação. A verificação pós-ação fecha o ciclo. O Artigo 14 do EU AI Act torna obrigatória a supervisão humana efetiva para sistemas de alto risco — na prática, isso significa que checkpoints devem ser consultáveis, rollbacks devem ser ensaiados e a trilha de auditoria deve sobreviver a um deploy. O modo de falha crítico: sem chaves de idempotência e verificações de pré-condição, um retry após uma falha transitória pode executar duas vezes uma ação já aprovada. A verificação pós-ação é o que captura isso.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, máquina de estados de checkpoint e rollback), TypeScript
**Pré-requisitos:** Fase 15 · 12 (Execução durável), Fase 15 · 15 (Propose-then-commit)
**Tempo:** ~60 minutos

## O problema

A execução durável (Lição 12) torna retomável um agente que falhou. Propose-then-commit (Lição 15) torna auditável uma ação aprovada. Esta lição une os dois: o que acontece quando uma ação aprovada é executada parcialmente, falha e retoma? Quando o rollback é executado e contra qual estado?

Sistemas reais conectam isso de formas diferentes:

- **LangGraph** faz checkpoint de toda transição de estado de grafo para o PostgreSQL. Em caso de falha do worker, o lease é liberado e outro worker retoma no checkpoint mais recente. Workflows pausam em `interrupt()`, que também é persistido.
- **Cloudflare Durable Objects** mantêm estado por chave durante horas ou semanas. Colocam a computação junto ao armazenamento da ação aprovada.
- **Microsoft Agent Framework** expõe primitivas `Checkpoint` na API de workflow; replay somado à idempotência cobre retries.

Em todos os casos, a combinação que realmente funciona é: chave de idempotência (evita execução dupla) + verificação de pré-condição (o estado ainda é aquele contra o qual aprovamos) + verificação pós-ação (o efeito colateral realmente aconteceu) + rollback na falha da verificação.

## O conceito

### Toda transição persiste

Uma transição de estado de grafo é qualquer passo que move o workflow de um estado nomeado para outro. Implementações ingênuas persistem apenas em pontos específicos de commit; implementações de produção persistem toda transição. O custo (algumas escritas extras) é pequeno em relação ao ganho de confiabilidade (o replay cai em qualquer ponto, a recuperação de lease é precisa).

### Recuperação de lease

Quando um worker falha, o workflow não é perdido; o lease (uma reivindicação de curta duração de que esse worker está executando esta execução) simplesmente expira. Outro worker pega o checkpoint mais recente e retoma. O mecanismo de lease é o que permite que sistemas de produção sobrevivam a deploys contínuos (rolling deploys) sem perder trabalho em andamento.

### Idempotência somada a pré-condições

Idempotência sozinha não basta. Considere: um workflow é aprovado para "transferir US$ 100 de A para B quando saldo > US$ 1000". O workflow é confirmado, falha no meio da execução e retoma. Se apenas a chave de idempotência for verificada e a execução retomar, a transferência roda uma vez (correto). Mas considere que, entre a falha e a retomada, o saldo de A cai para US$ 500 por meio de outro workflow. A verificação de idempotência ainda passa; a pré-condição não. Sem uma verificação de pré-condição, entregamos um cheque especial (overdraft).

Toda ação consequente precisa de ambos:

- **Chave de idempotência**: evita execução dupla.
- **Verificação de pré-condição**: confirma que o estado ainda é consistente com o que foi aprovado.

### Verificação pós-ação

"A ferramenta retornou 200" não é verificação. Verificação real relê o estado de destino e confirma que o efeito colateral realmente aconteceu. Padrões:

- Atualização de banco de dados: `UPDATE ... RETURNING *` e depois afirmar que a linha retornada corresponde ao estado pretendido.
- Envio de e-mail: verificar a pasta de enviados buscando o ID da mensagem após o envio.
- Escrita de arquivo: ler o arquivo de volta e calcular seu hash.
- Chamada de API: `GET` subsequente no recurso de destino.

Se a verificação falhar, o workflow está em um estado sabidamente ruim. O rollback é acionado.

### Planos de rollback

Toda ação consequente no propose-then-commit (Lição 15) carrega um plano de rollback. Tipos:

- **Rollback in-band**: reverter o efeito colateral diretamente (`DELETE` após `INSERT`, `Send-correction-email` após envio).
- **Transação compensatória**: uma nova ação que neutraliza a original (padrão SAGA clássico).
- **Rollback out-of-band**: alertar um humano, pausar o workflow, deixar o estado ruim para investigação.

Rollback no-op ("não podemos desfazer isso") deve ser nomeado na proposta. Ações sem rollback exigem HITL mais forte no momento do commit (challenge-and-response da Lição 15).

### Leitura operacional do Artigo 14 do EU AI Act

O Artigo 14 exige "supervisão humana efetiva" para sistemas de alto risco. Em termos operacionais, implementadores leem isso como:

- Checkpoints são consultáveis por um auditor.
- Rollbacks são ensaiados (testados ponta a ponta pelo menos uma vez).
- A trilha de auditoria sobrevive a um deploy (backend de checkpoint não é efêmero).
- Verificações com falha geram alertas, não apenas logs silenciosos.

Um workflow que falha no meio do commit, retoma e conclui o efeito colateral sem um caminho de verificação + rollback não sobrevive ao teste do Artigo 14.

### O modo de falha crítico: a execução dupla

O incidente de produção mais comum nesse espaço:

1. Ação aprovada, chave de idempotência k.
2. Commit inicia, executa, retorna 200.
3. Workflow falha antes de persistir o status "committed".
4. Workflow retoma; vê "aprovado, mas não confirmado"; reexecuta.
5. Efeito colateral dispara duas vezes.

Mitigação: persistir uma intenção "in-flight" (em andamento) antes da execução, executar com uma chave de idempotência e então marcar "committed" apenas depois que a verificação pós-ação tiver sucesso. Se a ação disparar e a escrita de status falhar, você sabe que deve verificar e (se necessário) disparar novamente. Se a escrita de status tiver sucesso e a ação falhar, você verifica e dispara exatamente uma vez pelo caminho de recuperação.

```figure
checkpoint-replay
```

## Use na prática

`code/main.py` implementa um workflow com checkpoint, idempotência, pré-condições, verificação e rollback. O driver simula quatro cenários: execução limpa, retry após falha (idempotência captura), falha de pré-condição (workflow aborta sem disparar), falha de verificação (rollback dispara).

## Entregue

`outputs/skill-rollback-rehearsal.md` projeta um teste de ensaio de rollback para um workflow proposto e audita o backend de checkpoint quanto à persistência da trilha de auditoria.

## Exercícios

1. Execute `code/main.py`. Verifique os quatro cenários. Para o caso de falha durante o commit, confirme que a ação dispara exatamente uma vez entre os retries.

2. Modifique o padrão "marcar como concluído primeiro, depois executar" para que a escrita de status dispare após a ação. Execute novamente o cenário de falha. Meça quantas ações duplicadas disparam.

3. Projete um plano de rollback para uma ação de produção específica (ex.: "publicar em um canal do Slack"). Classifique como in-band, compensatória ou out-of-band. Justifique a escolha.

4. Pegue um workflow que você conhece. Identifique cada transição de estado. Marque cada uma com um requisito de durabilidade (persistir / não persistir). Conte as que você atualmente não está persistindo.

5. Teste de rollback ensaiado: projete um teste ponta a ponta que executa um workflow real, o derruba e confirma que o caminho de rollback dispara. O que o teste verifica (assert)?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Checkpoint | "Ponto de salvamento" | Toda transição de estado de grafo persiste em um armazenamento durável |
| Lease | "Reivindicação de worker" | Reivindicação de curta duração de que um worker está executando uma tarefa; expira na falha |
| Pré-condição | "Porta de estado" | Afirmação de que o estado ainda é consistente com a ação aprovada |
| Verificação pós-ação | "Checagem de releitura" | Confirmar que o efeito colateral realmente aconteceu no sistema de destino |
| Rollback in-band | "Desfazer direto" | Reverter o efeito colateral com a operação inversa |
| Transação compensatória | "Desfazer SAGA" | Uma nova ação que neutraliza a original |
| Mark-as-done-first | "Ordem de escrita de status" | Persistir o status confirmado antes de retornar do commit |
| Artigo 14 | "Supervisão humana do EU AI Act" | Operacional: checkpoints consultáveis, rollbacks ensaiados, trilha auditável |

## Leitura complementar

- [Microsoft Agent Framework — Checkpointing and HITL](https://learn.microsoft.com/en-us/agent-framework/workflows/human-in-the-loop) — primitivas de checkpoint e recuperação de lease.
- [Cloudflare Agents — Human in the loop](https://developers.cloudflare.com/agents/concepts/human-in-the-loop/) — Durable Objects como substrato de estado.
- [EU AI Act — Article 14: Human oversight](https://artificialintelligenceact.eu/article/14/) — linha de base regulatória.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — enquadramento de confiabilidade para workflows de longo horizonte.
- [Anthropic — Claude Code Agent SDK: agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop) — formato de workflow para o Claude Code Routines.
