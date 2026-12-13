---
id: two-hundred-tools-in-the-catalog
title: Duzentas ferramentas registradas, quarenta visíveis por vez
card: agents
kind: design
level: 4
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [tool-registry, progressive-disclosure, tool-catalog, schema, dispatcher]
minutes: 15
lessons: [phases/19-capstone-projects/21-tool-registry-schema-validation, phases/14-agent-engineering/31-agent-workbench-why-models-fail]
manuals: []
practice: []
cheatsheet: [tool-calling, agent-harness]
related: [agents/error-paths-the-model-can-fix]
updated: 2026-11-03
---

Seu harness cresceu para perto de duzentas opções de ferramentas entre times. O modelo não consegue manter todas no contexto, dois times uma vez registraram o mesmo nome e o segundo substituiu o primeiro silenciosamente, e a taxa de sucesso caiu conforme o catálogo cresceu. Projete o registro e a política para o que o modelo enxerga em cada turno.

## Short answer

Faça do registro a única fonte da verdade para o que existe, qual formato os argumentos têm e qual handler roda, e exponha apenas de dez a quarenta ferramentas por turno. O registro guarda um registro tipado por ferramenta, recusa um segundo cadastro do mesmo nome a menos que o chamador peça para sobrescrever e valida toda chamada contra um subconjunto pequeno de schema com erros em formato de ponteiro. A política de exposição carrega metadados de ferramenta no contexto apenas quando a tarefa precisa, e quanto menos ferramentas o modelo vê, melhor ele as chama.

## Full answer

### O registro

| Campo | Finalidade |
|---|---|
| `name` | Único, segmentos em minúsculas separados por ponto |
| `description` | Uma linha exibida ao modelo |
| `schema` | Um subconjunto de JSON Schema com oito palavras-chave |
| `handler` | O chamável, opaco para o validador |
| `idempotent` | Permite ao dispatcher decidir se uma nova tentativa é segura |
| `timeout_ms` | Sobrescrita por ferramenta do padrão do dispatcher |

O schema é dado e o handler é código. Mantenha-os separados para que a validação nunca acabe dentro dos handlers.

### Três regras do registro

1. **Sem sobrescrita silenciosa.** `register` lança erro em um nome já conhecido a menos que `override=True`. O incidente da pergunta é justamente a falta dessa regra.
2. **Valide antes do despacho.** Uma travessia pura e recursiva sobre o schema retorna `Ok` ou uma lista de erros com caminhos em ponteiro JSON. Sem coerção, sem chamada de handler, sem I/O, para que o validador consiga rodar de novo sobre um log de replay.
3. **O registro é formato, não segurança.** Timeouts e sandboxing moram no dispatcher. Uma chamada validada ainda pode se comportar mal.

### A política de exposição

Um catálogo de duzentas ferramentas e um contexto que comporta quarenta é um problema de roteamento. Exponha um subconjunto por turno com base na tarefa e carregue o restante sob demanda. A lição do workbench descreve o padrão como skills reveladas passo a passo: um registro de funções cujos metadados entram no contexto apenas quando necessários. A mesma lição relata um time que removeu 80 por cento das ferramentas do seu agente e viu a taxa de sucesso subir de 80 por cento para 100 por cento. Mais ferramentas à vista significam mais escolhas erradas, prompts mais longos e mais schema para interpretar errado.

Sinais práticos de seleção: o contrato de escopo ativo, o tipo de tarefa no quadro, as ferramentas usadas nos últimos turnos e um pedido explícito do modelo por uma família nomeada. Registre em log o conjunto exposto por turno para que uma falha possa ser rastreada até uma ferramenta ausente em vez de uma chamada errada.

### O que cresce em seguida

Passando de cerca de cinquenta ferramentas, adicione `$ref` apontando para um bloco local de definições para que formatos compartilhados de argumento sejam escritos uma vez, e `additionalProperties: false` para que um argumento extra seja erro em vez de descarte silencioso. Ambos são pequenos. Ambos são comuns.

## Follow-ups

- **Level 3:** Dois times querem o mesmo nome de ferramenta para handlers diferentes. O que você faz? Expected: recuse a colisão, faça namespace por segmento separado por ponto e deixe a política de exposição escolher a família de que a tarefa precisa.
- **Level 3:** Como provar que o validador continua correto após uma refatoração? Expected: rode-o sobre um log de replay salvo de chamadas reais, o que funciona porque ele não tem I/O, relógio nem globais.
- **Level 4:** O que falha se a seleção de ferramentas expostas depender de uma chamada ao modelo? Expected: um segundo passo não determinístico em todo turno, então a seleção deve ser baseada em regras a partir do contrato e do quadro, com o modelo autorizado apenas a pedir uma família nomeada.
- **Level 4:** O dispatcher tenta novamente uma chamada que falhou. Qual campo do registro decide se ele pode? Expected: `idempotent`, porque tentar de novo uma ferramenta não idempotente pode repetir um efeito colateral.

## Wrong answers

- "Entregue ao modelo o catálogo inteiro e deixe que ele escolha." O modelo não consegue segurar duzentos schemas, e o sucesso caiu conforme o catálogo cresceu, então a correção é menos ferramentas à vista.
- "Coloque validação em cada handler, perto do código que ela protege." Validação dentro de handlers diverge por time e transforma o dispatcher em um jogo de adivinhação que termina em stack trace.
- "Permita recadastro para que times façam hot-fix de uma ferramenta." Uma substituição silenciosa é o incidente da pergunta, e uma correção deve passar um override explícito que apareça em revisão.

## Taught in

A [lição de registro de ferramentas](../../../phases/19-capstone-projects/21-tool-registry-schema-validation/) constrói o registro e o validador, e a [lição por que modelos capazes ainda falham](../../../phases/14-agent-engineering/31-agent-workbench-why-models-fail/) posiciona skills e catálogos de ferramentas entre as primitivas do harness.
