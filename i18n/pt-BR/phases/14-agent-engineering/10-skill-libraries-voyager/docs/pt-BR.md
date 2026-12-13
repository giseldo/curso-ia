# Bibliotecas de Skills e Aprendizado Contínuo (Voyager)

> O Voyager (Wang et al., TMLR 2024) trata código executável como uma skill. Skills são nomeadas, recuperáveis, componíveis e refinadas pelo feedback do ambiente. Essa é a arquitetura de referência para as skills do Claude Agent SDK, o skillkit e o padrão de biblioteca de skills de 2026.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 07 (MemGPT), Fase 14 · 08 (Blocos do Letta)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Nomear os três componentes do Voyager — currículo automático, biblioteca de skills, prompting iterativo — e o papel de cada um.
- Explicar por que o Voyager torna o espaço de ações código, não comandos primitivos.
- Implementar uma biblioteca de skills em stdlib com registro, recuperação, composição e refinamento guiado por falhas.
- Mapear o padrão do Voyager para as skills do Claude Agent SDK de 2026 e o ecossistema skillkit.

## O problema

Agentes que reconstroem cada capacidade do zero em toda sessão fazem três coisas erradas:

1. **Desperdiçam tokens.** Toda tarefa re-elicita o mesmo raciocínio.
2. **Perdem progresso.** Uma correção aprendida na sessão A não se transfere para a sessão B.
3. **Falham na composição de longo horizonte.** Tarefas complexas precisam de hierarquias de capacidades; prompts de disparo único não conseguem expressá-las.

A resposta do Voyager: tratar cada capacidade reutilizável como um trecho nomeado de código armazenado em uma biblioteca, recuperável por similaridade, componível com outras skills e refinado por feedback de execução.

## O conceito

### Três componentes

O Voyager (arXiv:2305.16291) estrutura um agente em torno de:

1. **Currículo automático.** Um propositor movido por curiosidade escolhe a próxima tarefa com base no conjunto atual de skills do agente e no estado do ambiente. A exploração é bottom-up.
2. **Biblioteca de skills.** Cada skill é código executável. Novas skills são adicionadas quando uma tarefa tem sucesso. Skills são recuperadas por similaridade entre consulta e descrição.
3. **Mecanismo de prompting iterativo.** Na falha, o agente recebe erros de execução, feedback do ambiente e saída de autoverificação, e então refina a skill.

A avaliação no Minecraft (Wang et al., 2024): 3,3x mais itens únicos, ferramentas de pedra 8,5x mais rápidas, ferramentas de ferro 6,4x mais rápidas, travessia de mapa 2,3x maior em comparação aos baselines. Os números são específicos do Minecraft, mas o padrão se transfere.

### Espaço de ações = código

A maioria dos agentes emite comandos primitivos. O Voyager emite funções JavaScript. Uma skill é:

```
async function craftIronPickaxe(bot) {
  await mineIron(bot, 3);
  await mineStick(bot, 2);
  await placeCraftingTable(bot);
  await craft(bot, 'iron_pickaxe');
}
```

Composta a partir de sub-skills. Armazenada chaveada por descrição e embedding. Recuperada como um programa, não um prompt.

Essa é a skill do Claude Agent SDK de 2026: um trecho nomeado e recuperável de código mais instruções que o agente carrega sob demanda.

### Recuperação de skills

Nova tarefa "fazer uma picareta de diamante". O agente:

1. Gera o embedding da descrição da tarefa.
2. Consulta a biblioteca de skills pelas top-k skills similares.
3. Recupera `craftIronPickaxe`, `mineDiamond`, `placeCraftingTable` etc.
4. Compõe a nova skill a partir das primitivas recuperadas + nova lógica.

Esse é o padrão que recursos MCP (Fase 13) e skills do Agent SDK implementam: recuperação sobre uma superfície de conhecimento/código, escopada para a tarefa atual.

### Refinamento iterativo

O loop de feedback do Voyager:

1. O agente escreve uma skill.
2. A skill roda contra o ambiente.
3. Um de três sinais retorna: `success`, `error` (com stack trace), `self-verification failure`.
4. O agente reescreve a skill usando o sinal como contexto.
5. Loop até o sucesso ou máximo de rodadas.

Isso é Self-Refine (Lição 05) aplicado à geração de código com verificação ancorada no ambiente. CRITIC (Lição 05) é o mesmo padrão com ferramentas externas como verificador.

### Currículo e exploração

O módulo de currículo do Voyager propõe tarefas como "construir um abrigo perto do lago" com base no que o agente tem e no que ainda não fez. O propositor usa o estado do ambiente + inventário de skills para escolher uma tarefa logo acima da capacidade atual — o ponto ideal de exploração.

Para agentes em produção isso se traduz em um operador de "o que está faltando": dada a biblioteca de skills atual e um domínio, quais skills ainda não estamos cobrindo? Equipes tipicamente implementam isso manualmente como revisão de currículo.

### Onde esse padrão dá errado

- **Apodrecimento da biblioteca de skills.** Mesma skill adicionada 10 vezes com descrições ligeiramente diferentes. Adicione deduplicação na escrita; a recuperação retorna apenas uma.
- **Deriva de skill composta.** Skill pai depende de um filho que foi refinado. Versione skills; um pai fixado na v1 não deve pegar a v3 magicamente.
- **Qualidade da recuperação.** Recuperação vetorial sobre descrições de skills degrada conforme a biblioteca passa de algumas centenas. Complemente com filtros de tags e restrições rígidas ("apenas skills com `category=tooling`").

```figure
voyager-skills
```

## Construa na prática

`code/main.py` implementa uma biblioteca de skills em stdlib:

- `Skill` — name, description, code (como string), version, tags, dependencies.
- `SkillLibrary` — register, search (sobreposição de tokens), compose (ordenação topológica de dependências) e refine (incremento de versão na atualização).
- Um agente roteirizado que registra três skills primitivas, compõe uma quarta, encontra uma falha e refina.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra escritas na biblioteca, recuperação, composição, uma execução falha e um refinamento v2 — o loop do Voyager de ponta a ponta.

## Use na prática

- **Skills do Claude Agent SDK** (Anthropic) — a referência de 2026: cada skill tem uma descrição, código e instruções; carregada sob demanda durante uma sessão do agente.
- **skillkit** (npm: skillkit) — gerenciamento de skills entre agentes para 32+ agentes de código com IA.
- **Bibliotecas de skills customizadas** — específicas de domínio (skills SQL para agentes de dados, skills Terraform para agentes de infraestrutura). O padrão Voyager escala para baixo.
- **`tools` do OpenAI Agents SDK** — na ponta mais simples; cada ferramenta é uma skill leve.

## Entregue

`outputs/skill-skill-library.md` gera uma biblioteca de skills no formato Voyager com registro, recuperação, versionamento e refinamento conectados para qualquer runtime alvo.

## Exercícios

1. Adicione um detector de ciclo de dependências em `compose()`. O que acontece quando a skill A depende de B que depende de A? Erro vs aviso?
2. Implemente fixação de versão por skill. Quando uma skill pai compõe o filho `crafting@1`, um refinamento para `crafting@2` não deve atualizar silenciosamente o pai.
3. Substitua a recuperação por sobreposição de tokens por embeddings de sentence-transformers (ou uma implementação BM25 em stdlib). Meça retrieval@5 em uma biblioteca de brinquedo de 50 skills.
4. Adicione um agente de "currículo": dada a biblioteca atual e uma descrição de domínio, proponha 5 skills faltantes. Chame-o semanalmente.
5. Leia a documentação de skills do Claude Agent SDK da Anthropic. Porte a biblioteca de brinquedo para o schema de skills do SDK. O que muda na descoberta?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Skill | "Capacidade reutilizável" | Trecho nomeado de código + descrição, recuperável por similaridade |
| Biblioteca de skills | "Memória de como fazer do agente" | Armazenamento persistente de skills, pesquisável e componível |
| Currículo | "Propositor de tarefas" | Gerador de objetivos bottom-up guiado pela lacuna atual de capacidade |
| Composição | "DAG de skills" | Skills invocando skills; ordenadas topologicamente na execução |
| Refinamento iterativo | "Loop autocorretivo" | Feedback do ambiente + erros + autoverificação voltam para a próxima versão |
| Espaço de ações como código | "Ações programáticas" | Emitir funções, não comandos primitivos, para comportamento temporalmente estendido |
| Deduplicação na escrita | "Colapso de skills" | Descrições quase duplicadas colapsam em uma skill canônica |

## Leitura adicional

- [Wang et al., Voyager (arXiv:2305.16291)](https://arxiv.org/abs/2305.16291) — o artigo original de biblioteca de skills
- [Claude Agent SDK overview](https://platform.claude.com/docs/en/agent-sdk/overview) — skills como a produtização de 2026
- [Anthropic, Building agents with the Claude Agent SDK](https://www.anthropic.com/engineering/building-agents-with-the-claude-agent-sdk) — skills e subagentes na prática
- [Madaan et al., Self-Refine (arXiv:2303.17651)](https://arxiv.org/abs/2303.17651) — o loop de refinamento por baixo do Voyager
