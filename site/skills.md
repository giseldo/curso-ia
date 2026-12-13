# Skills · AI Engineering from Scratch

> For AI agents: the index of this site is [/llms.txt](https://aiengineeringfromscratch.com/llms.txt). Each page listed there is also served as Markdown: append .md to its URL, or send Accept: text/markdown. Search the course at https://aiengineeringfromscratch.com/.well-known/search?q=<question>.

Canonical page: https://aiengineeringfromscratch.com/skills

Install every skill: `npx skills add giseldo/curso-ia`. One skill: add `--skill <name>`. Works with Claude, Cursor, Codex, OpenClaw, Hermes ou qualquer agente que leia SKILL.md.

## 01 Comece

Use uma vez, no seu primeiro dia no curso.

### start-learning (v1.0.0)

Pergunta sobre seus objetivos e seu tempo, aplica o teste de nivelamento e escreve um plano de estudos que as outras skills seguem.

- Say: "start learning", "set up the course"
- Writes: LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill start-learning`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/start-learning/SKILL.md

### find-your-level (v1.0.0)

Um quiz adaptativo curto que indica em qual fase começar e quais lições você pode pular.

- Say: "find my level", "where should I start"
- Writes: Nada. Ela mostra um ponto de partida.
- Install: `npx skills add giseldo/curso-ia --skill find-your-level`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/find-your-level/SKILL.md

### course-guide (v1.0.0)

Informe um tema, uma pergunta ou um erro. Ela indica as lições que ensinam o assunto e o próximo comando a executar.

- Say: "which lesson covers RAG", "I am stuck on attention"
- Writes: Nada. Ela aponta lições para você.
- Install: `npx skills add giseldo/curso-ia --skill course-guide`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/course-guide/SKILL.md

## 02 Aprenda e pratique

Use em toda sessão de estudo. Elas leem e atualizam seu plano.

### learn (v1.0.0)

Ensina sua próxima lição seção por seção no terminal, faz perguntas e registra o que você concluiu.

- Say: "/learn", "teach me the next lesson"
- Writes: LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill learn`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/learn/SKILL.md

### lesson-screen (v1.0.0)

Abre uma tela no navegador ao lado do terminal. Ela mostra a figura da lição em cada passo e acompanha o código com valores reais. Também cria uma figura para a sua lição enquanto você estuda, do esboço ao modelo 3D. Depois do quiz, gera uma página de prática com exercício cronometrado e revisão espaçada. Sem um navegador local, ela entrega a página da lição.

- Say: "open the lesson screen", "build a figure for this lesson"
- Writes: Uma pasta .lesson-screen com cada tela exibida
- Install: `npx skills add giseldo/curso-ia --skill lesson-screen`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/lesson-screen/SKILL.md

### check-understanding (v1.0.0)

Faz um quiz sobre uma fase e indica quais lições reler antes de avançar.

- Say: "quiz me on phase 3", "check my understanding"
- Writes: Nada. Ela mostra sua pontuação e o que revisar.
- Install: `npx skills add giseldo/curso-ia --skill check-understanding`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/check-understanding/SKILL.md

### build-project (v1.0.0)

Guia uma etapa de um projeto do curso por sessão. Ela só dá dicas. Você escreve o código e executa o avaliador da etapa.

- Say: "build a project", "continue my project"
- Writes: PROJECTS-LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill build-project`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/build-project/SKILL.md

## 03 Trilhas focadas

Use para estudar um tema lição por lição.

### learn-mcp (v1.0.0)

Uma lição por vez na trilha do Model Context Protocol: clientes, servidores, transportes, segurança, gateways e conformidade.

- Say: "teach me MCP", "continue the MCP path"
- Writes: MCP-LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill learn-mcp`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/learn-mcp/SKILL.md

### learn-agent-skills (v1.0.0)

Uma lição por vez na trilha de Agent Skills: escrever, encontrar, executar, proteger, testar, empacotar e portar skills.

- Say: "teach me agent skills", "continue the skills path"
- Writes: AGENT-SKILLS-LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill learn-agent-skills`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/learn-agent-skills/SKILL.md

### learn-reverse-engineering (v1.0.0)

Uma lição por vez na trilha de Engenharia Reversa: ler um programa compilado que você construiu, decodificá-lo, elevá-lo a pseudocódigo, registrar evidências e provar que uma reconstrução é equivalente.

- Say: "teach me reverse engineering", "continue the reverse engineering path"
- Writes: REVERSE-ENGINEERING-LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill learn-reverse-engineering`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/learn-reverse-engineering/SKILL.md

## 04 Preparação para certificações

Use para se preparar para uma prova com lições, laboratórios e prática cronometrada.

### claude-certification (v1.0.0)

Tutor das quatro trilhas independentes de certificação do Claude: escolha uma trilha, estude lição por lição, faça laboratórios e simulados.

- Say: "prepare for the Claude certification", "resume my certification"
- Writes: CLAUDE-CERTIFICATION.md
- Install: `npx skills add giseldo/curso-ia --skill claude-certification`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/claude-certification/SKILL.md

### mcpa-certification (v1.0.0)

Tutor para a prova Model Context Protocol Associate: lições, laboratórios práticos e questões de treino com feedback.

- Say: "prepare for MCPA", "MCPA practice exam"
- Writes: MCPA-CERTIFICATION.md
- Install: `npx skills add giseldo/curso-ia --skill mcpa-certification`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/mcpa-certification/SKILL.md

### google-certification (v0.1.0)

Introdução às trilhas planejadas do Google Cloud: escolha uma credencial e encontre as fontes oficiais de estudo.

- Say: "prepare for a Google Cloud certification", "choose a Google Cloud certification"
- Writes: Nada durante a prévia do programa.
- Install: `npx skills add giseldo/curso-ia --skill google-certification`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/google-certification/SKILL.md

## 05 Prática de entrevistas

Use para treinar para uma entrevista de engenharia de IA, uma pergunta ou um incidente por vez.

### interview-prep (v1.0.0)

Faz uma pergunta de entrevista ou apresenta um cenário de incidente e espera sua resposta. Depois avalia a resposta com base no banco de entrevistas, faz perguntas de aprofundamento uma por vez e encaminha cada lacuna para a lição ou seção de manual que ensina o tema.

- Say: "mock interview", "run an incident scenario"
- Writes: INTERVIEW-LEARNING.md
- Install: `npx skills add giseldo/curso-ia --skill interview-prep`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/interview-prep/SKILL.md

## 06 Crie figuras e manuais

Use para criar figuras e manuais no mesmo estilo deste site.

### course-style (v1.0.0)

Cores para tema claro e escuro, fontes, rótulos de figuras e as regras de escrita técnica simples. As outras skills deste grupo consultam esta.

- Say: "use the course style", "check this text for plain English"
- Writes: Nada. Outras skills a consultam.
- Install: `npx skills add giseldo/curso-ia --skill course-style`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/course-style/SKILL.md

### blueprint-figure (v1.0.0)

Figuras SVG estáticas para lições, READMEs e manuais. Tem nove tipos de figura, regras de cor e verificações de tamanho de rótulo e sobreposição.

- Say: "draw a figure of the request path", "make FIG_012 for this lesson"
- Writes: Um arquivo SVG
- Install: `npx skills add giseldo/curso-ia --skill blueprint-figure`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/blueprint-figure/SKILL.md

### motion-figure (v1.1.0)

Figuras animadas e interativas: animações SVG, widgets com controle deslizante, figuras com controles e resultado calculado, e faixas de dither como a do topo desta página.

- Say: "animate this concept", "show how this system works"
- Writes: Uma figura de lição, uma figura independente ou uma faixa de dither
- Install: `npx skills add giseldo/curso-ia --skill motion-figure`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/motion-figure/SKILL.md

### isometric-explainer (v1.0.0)

Uma máquina isométrica interativa que mostra um processo passo a passo. Um modelo de estados testado a controla. Os controles permitem quebrar uma peça e ver o que falha.

- Say: "explain how a cache evicts entries as a machine", "make an isometric explainer for this lesson"
- Writes: Uma página HTML independente e seu código-fonte
- Install: `npx skills add giseldo/curso-ia --skill isometric-explainer`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/isometric-explainer/SKILL.md

### write-manual (v1.1.0)

Um manual longo sobre uma ferramenta em uma versão fixa, com fontes, sumário, capturas offline de cada listagem, figuras e auditoria.

- Say: "write a manual for this tool", "start a 101 manual"
- Writes: Uma pasta de manual: manual.json, seções, figuras, capturas
- Install: `npx skills add giseldo/curso-ia --skill write-manual`
- Source: https://github.com/giseldo/curso-ia/blob/main/skills/write-manual/SKILL.md

## 07 Lesson artifacts

409 skills and 100 prompts live under `phases/**/outputs/`. Install with `python3 scripts/install_skills.py <target> --phase <n>` or `--tag <tag>`.
