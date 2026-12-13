# Modos de permissão para agentes autônomos

> Uma escada de permissões — níveis graduais de autonomia, de revisar-cada-ação até aprovar-tudo — é como um *harness* governa o que um agente autônomo pode fazer sem perguntar. O Claude Code, o exemplo trabalhado desta lição, expõe seis desses modos: `plan` pergunta antes de cada ação, `default` (rotulado como "Manual" na UI) pergunta apenas para as arriscadas, `acceptEdits` aprova automaticamente escritas em arquivos mas ainda confirma execução de shell, e `bypassPermissions` aprova tudo. O Auto Mode — o modo de permissão `auto` — substitui a aprovação por ação por um modelo classificador separado que revisa cada ação antes de ela rodar e bloqueia qualquer coisa que escale além do que a requisição pediu. Orçamentos de ações são aplicados via `max_turns` e `max_budget_usd`. A disponibilidade do `auto` depende do plano, habilitação da organização, modelo e provedor — e a Anthropic é explícita ao afirmar que o classificador não é suficiente sozinho.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, simulador de classificador em dois estágios), TypeScript
**Pré-requisitos:** Fase 15 · 01 (Agentes de longo horizonte), Fase 15 · 09 (Panorama de agentes de programação)
**Tempo:** ~45 minutos

## O problema

Um agente autônomo de programação na sua máquina é uma categoria distinta de segurança. A superfície de ataque é tudo o que o agente consegue alcançar — sistema de arquivos, rede, credenciais, área de transferência, qualquer aba do navegador, qualquer terminal aberto. Bruce Schneier e outros sinalizaram isso publicamente: agentes de uso de computador (*computer-use*) não são uma "atualização de recurso" de chatbots, são um novo tipo de ferramenta com um novo perfil de risco.

O sistema de permissões do Claude Code é a resposta da Anthropic. Em vez de uma única chave "autônomo / não autônomo", há seis modos abrangendo uma escada de capacidades: `plan` → `default` → `acceptEdits` → … → `bypassPermissions`. Cada modo é um *tradeoff* diferente entre velocidade e revisão por ação. O Auto Mode (março de 2026) adiciona um modelo classificador separado que tira a aprovação do caminho crítico do usuário: ele revisa cada ação antes de ela rodar e bloqueia qualquer coisa que escale além da requisição.

A questão de engenharia: o que esse sistema captura, o que ele deixa passar e qual modo uma determinada tarefa realmente justifica?

## O conceito

### Os seis modos de permissão

| Modo | Comportamento | Quando usar |
|---|---|---|
| `plan` | O agente propõe um plano; o usuário aprova o plano inteiro; toda ação é revisada antes da execução | Tarefa desconhecida; código próximo à produção; primeira vez usando o agente em um repositório |
| `default` | Rotulado como "Manual" na UI. O agente executa ações; solicita ao usuário qualquer ação "arriscada" (execução de shell, operações destrutivas, chamadas de rede) | Maioria das sessões interativas de programação |
| `acceptEdits` | Escritas em arquivos são aprovadas automaticamente; execução de shell e chamadas de rede ainda solicitam confirmação | Passagem de refatoração em muitos arquivos |
| `auto` | Um modelo classificador separado revisa cada ação antes de ela rodar; bloqueia qualquer coisa que escale além da requisição | Execuções não supervisionadas de longo horizonte em um workspace restrito |
| `dontAsk` | Nunca solicita confirmação; ações não pré-aprovadas por regras de permissão são negadas | *Sandboxes* efêmeros, jobs de CI, scripts de pesquisa |
| `bypassPermissions` | Aprova tudo | Documentado como "apenas dentro de contêineres efêmeros que você esteja disposto a descartar" |

(Os nomes acima correspondem à documentação pública do Claude Code; a UI rotula `default` como "Manual".)

### Auto Mode em uma página

O Auto Mode (lançado em 24 de março de 2026) é o primeiro modo de permissão a delegar a aprovação por ação a um modelo. Estrutura:

1. **Um modelo classificador separado.** Revisa cada ação proposta antes de ela rodar, julgada contra a tarefa declarada e o estado atual da sessão, e bloqueia qualquer coisa que escale além do que a requisição exigia. Ações bloqueadas recaem para o usuário.
2. **Disponibilidade controlada.** Se o `auto` é oferecido ou não depende do plano, habilitação da organização, modelo e provedor.

Controles de orçamento acompanham o classificador:

- `max_turns` — total de iterações em uma sessão.
- `max_budget_usd` — teto em dólares que aborta a sessão.
- limites de contagem de ações por ferramenta (não mais que N chamadas `WebFetch`, etc.).

### O que o sistema captura

- Injeção de prompt direta em entradas de ferramentas onde a instrução injetada mapeia para um formato de ação sabidamente arriscado.
- Loops repetitivos de ferramentas — o classificador consegue ver que a ação N+1 é quase idêntica à ação N, cinco vezes seguidas.
- Comandos de shell claramente fora de escopo em uma sessão que deveria ser apenas de edição de arquivos.

### O que o sistema pode deixar passar

- **Injeção de prompt sutil** que modula o comportamento sem produzir uma única ação sinalizada. Injeção de prompt indireta não é uma vulnerabilidade totalmente corrigível (chefe de preparação da OpenAI, 2025, sobre agentes de navegador — veja a Lição 11).
- **Comportamento inadequado em nível semântico.** Cada ação individual pode parecer segura enquanto a trajetória composta é prejudicial. O classificador julga a ação; ele não rederiva a intenção do usuário.
- **Exfiltração por canais legítimos.** Escrever dados em um arquivo que você possui e depois fazer `git push` para um repositório público é uma sequência de ações permitidas cuja composição é o problema.

### Enquadramento de prévia de pesquisa (*research preview*)

A Anthropic lançou o Auto Mode como uma prévia de pesquisa. A documentação é explícita ao afirmar que o classificador é uma camada, não uma solução: espera-se que os usuários combinem o Auto Mode com orçamentos, *allowlists*, workspaces isolados e auditorias de trajetória (Lições 12–16). O enquadramento de prévia também reflete a lacuna documentada entre avaliação e implantação (Lição 1) — um classificador que passa em avaliações offline pode se comportar de forma diferente em uma sessão real onde o contexto do usuário é ambíguo.

### Onde essa escada vive no seu fluxo de trabalho

- Tarefa desconhecida: comece em `plan`. Ler o plano é mais barato do que reverter uma execução ruim.
- Refatoração conhecida: `acceptEdits` economiza muitos cliques de confirmação.
- Execução em segundo plano sem supervisão: `auto` apenas dentro de um workspace cujo raio de impacto você mediu (sem credenciais, sem montagens de produção, sem saída de rede na qual você não optou).
- Contêineres efêmeros: `dontAsk` / `bypassPermissions` é aceitável se, e somente se, o contêiner e suas credenciais forem descartáveis.

```figure
autonomy-oversight
```

## Use na prática

`code/main.py` simula um classificador de revisão de ações como um pipeline em dois estágios — uma simplificação didática; o modo `auto` real é sustentado por um modelo classificador separado, não por um contrato documentado de dois estágios. O Estágio 1 é uma regra barata de palavras-chave sobre as ações propostas; o Estágio 2 é um revisor multirregra mais lento. O driver alimenta uma curta trajetória sintética (ações seguras, uma tentativa de injeção de prompt, um loop repetitivo) e mostra onde o classificador captura e onde deixa passar.

## Entregue

`outputs/skill-permission-mode-picker.md` associa uma descrição de tarefa ao modo de permissão certo, tetos de orçamento e isolamento necessário.

## Exercícios

1. Execute `code/main.py`. Qual tipo de ação sintética nunca é sinalizado pelo Estágio 1, mas é sempre capturado pelo Estágio 2? Qual não é capturado por nenhum dos dois?

2. Estenda o conjunto de regras do Estágio 1 para capturar um formato específico sabidamente ruim (por exemplo, `curl $ATTACKER/exfil`). Meça a taxa de falsos positivos na amostra de ações benignas.

3. Leia a documentação "How the agent loop works" da Anthropic. Liste todo estado externo que o agente toca por padrão no modo `default`. Quais você precisaria restringir separadamente antes de rodar `auto` sem supervisão?

4. Projete um orçamento para uma execução de 24 horas sem supervisão: `max_turns`, `max_budget_usd`, tetos por ferramenta, *allowlists*. Justifique cada número.

5. Descreva uma trajetória em que cada ação individual é aprovada pelo classificador, mas o comportamento composto é desalinhado. (A Lição 14 cobre como *kill switches* e *canary tokens* lidam com isso.)

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Modo de permissão | "Quanto o agente pode fazer" | Uma de seis políticas nomeadas que controlam a aprovação por ação |
| Modo `plan` | "Perguntar antes de qualquer coisa" | O agente escreve um plano; o usuário aprova antes da execução |
| `acceptEdits` | "Deixar escrever arquivos" | Escritas em arquivos são aprovadas automaticamente; execução de shell ainda pergunta |
| `auto` | "Aprovações automáticas" | Modelo classificador separado revisa cada ação; bloqueia escalação além da requisição |
| `bypassPermissions` | "YOLO total" | Aprova tudo; destinado a contêineres efêmeros |
| Estágio 1 (simulador) | "Verificação rápida de palavras-chave" | Regra barata sobre ações propostas em `code/main.py` |
| Estágio 2 (simulador) | "Revisão profunda" | Revisor multirregra mais lento para ações sinalizadas em `code/main.py` |
| Prévia de pesquisa (*Research preview*) | "Não é GA" | Enquadramento da Anthropic para recursos cujo modo de falha ainda está sendo mapeado |

## Leitura adicional

- [Anthropic — How the agent loop works](https://code.claude.com/docs/en/agent-sdk/agent-loop) — modos de permissão, orçamentos, formato de ação.
- [Anthropic — Claude Managed Agents overview](https://platform.claude.com/docs/en/managed-agents/overview) — modelo de execução de serviço gerenciado.
- [Anthropic — Claude Code product page](https://www.anthropic.com/product/claude-code) — superfície de recursos e anúncio do Auto Mode.
- [Anthropic — Claude's Constitution (January 2026)](https://www.anthropic.com/news/claudes-constitution) — a camada baseada em raciocínio que molda os julgamentos do classificador.
- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — perspectiva interna sobre design de permissões de longo horizonte.
