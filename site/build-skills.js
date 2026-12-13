'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { AGENT_DIRECTIVE_MARKDOWN } = require('../lib/agent-search');

const readText = (file, enc) => { const t = fs.readFileSync(file, enc); return typeof t === 'string' ? t.replace(/\r\n/g, '\n') : t; };
const ROOT = path.join(__dirname, '..');
const SKILLS = path.join(ROOT, 'skills');
const OUT = path.join(__dirname, 'skills.html');
const MARKDOWN = path.join(__dirname, 'skills.md');
const ORIGIN = 'https://aiengineeringfromscratch.com';
const REPO = 'giseldo/curso-ia';
const GITHUB = `https://github.com/${REPO}`;
const SITE_SKILL = 'ai-engineering-from-scratch';
const DISCOVERY_SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';
const AGENTS = 'Claude, Cursor, Codex, OpenClaw, Hermes ou qualquer agente que leia SKILL.md';

const GROUPS = [
  {
    id: 'start',
    title: 'Comece',
    when: 'Use uma vez, no seu primeiro dia no curso.',
    skills: {
      'start-learning': { line: 'Pergunta sobre seus objetivos e seu tempo, aplica o teste de nivelamento e escreve um plano de estudos que as outras skills seguem.', say: ['start learning', 'set up the course'], writes: 'LEARNING.md' },
      'find-your-level': { line: 'Um quiz adaptativo curto que indica em qual fase começar e quais lições você pode pular.', say: ['find my level', 'where should I start'], writes: 'Nada. Ela mostra um ponto de partida.' },
      'course-guide': { line: 'Informe um tema, uma pergunta ou um erro. Ela indica as lições que ensinam o assunto e o próximo comando a executar.', say: ['which lesson covers RAG', 'I am stuck on attention'], writes: 'Nada. Ela aponta lições para você.' },
    },
  },
  {
    id: 'learn',
    title: 'Aprenda e pratique',
    when: 'Use em toda sessão de estudo. Elas leem e atualizam seu plano.',
    skills: {
      learn: { line: 'Ensina sua próxima lição seção por seção no terminal, faz perguntas e registra o que você concluiu.', say: ['/learn', 'teach me the next lesson'], writes: 'LEARNING.md' },
      'lesson-screen': { line: 'Abre uma tela no navegador ao lado do terminal. Ela mostra a figura da lição em cada passo e acompanha o código com valores reais. Também cria uma figura para a sua lição enquanto você estuda, do esboço ao modelo 3D. Depois do quiz, gera uma página de prática com exercício cronometrado e revisão espaçada. Sem um navegador local, ela entrega a página da lição.', say: ['open the lesson screen', 'build a figure for this lesson'], writes: 'Uma pasta .lesson-screen com cada tela exibida' },
      'check-understanding': { line: 'Faz um quiz sobre uma fase e indica quais lições reler antes de avançar.', say: ['quiz me on phase 3', 'check my understanding'], writes: 'Nada. Ela mostra sua pontuação e o que revisar.' },
      'build-project': { line: 'Guia uma etapa de um projeto do curso por sessão. Ela só dá dicas. Você escreve o código e executa o avaliador da etapa.', say: ['build a project', 'continue my project'], writes: 'PROJECTS-LEARNING.md' },
    },
  },
  {
    id: 'paths',
    title: 'Trilhas focadas',
    when: 'Use para estudar um tema lição por lição.',
    skills: {
      'learn-mcp': { line: 'Uma lição por vez na trilha do Model Context Protocol: clientes, servidores, transportes, segurança, gateways e conformidade.', say: ['teach me MCP', 'continue the MCP path'], writes: 'MCP-LEARNING.md' },
      'learn-agent-skills': { line: 'Uma lição por vez na trilha de Agent Skills: escrever, encontrar, executar, proteger, testar, empacotar e portar skills.', say: ['teach me agent skills', 'continue the skills path'], writes: 'AGENT-SKILLS-LEARNING.md' },
      'learn-reverse-engineering': { line: 'Uma lição por vez na trilha de Engenharia Reversa: ler um programa compilado que você construiu, decodificá-lo, elevá-lo a pseudocódigo, registrar evidências e provar que uma reconstrução é equivalente.', say: ['teach me reverse engineering', 'continue the reverse engineering path'], writes: 'REVERSE-ENGINEERING-LEARNING.md' },
    },
  },
  {
    id: 'certify',
    title: 'Preparação para certificações',
    when: 'Use para se preparar para uma prova com lições, laboratórios e prática cronometrada.',
    skills: {
      'claude-certification': { line: 'Tutor das quatro trilhas independentes de certificação do Claude: escolha uma trilha, estude lição por lição, faça laboratórios e simulados.', say: ['prepare for the Claude certification', 'resume my certification'], writes: 'CLAUDE-CERTIFICATION.md' },
      'mcpa-certification': { line: 'Tutor para a prova Model Context Protocol Associate: lições, laboratórios práticos e questões de treino com feedback.', say: ['prepare for MCPA', 'MCPA practice exam'], writes: 'MCPA-CERTIFICATION.md' },
      'google-certification': { line: 'Introdução às trilhas planejadas do Google Cloud: escolha uma credencial e encontre as fontes oficiais de estudo.', say: ['prepare for a Google Cloud certification', 'choose a Google Cloud certification'], writes: 'Nada durante a prévia do programa.' },
    },
  },
  {
    id: 'interview',
    title: 'Prática de entrevistas',
    when: 'Use para treinar para uma entrevista de engenharia de IA, uma pergunta ou um incidente por vez.',
    skills: {
      'interview-prep': { line: 'Faz uma pergunta de entrevista ou apresenta um cenário de incidente e espera sua resposta. Depois avalia a resposta com base no banco de entrevistas, faz perguntas de aprofundamento uma por vez e encaminha cada lacuna para a lição ou seção de manual que ensina o tema.', say: ['mock interview', 'run an incident scenario'], writes: 'INTERVIEW-LEARNING.md' },
    },
  },
  {
    id: 'make',
    title: 'Crie figuras e manuais',
    when: 'Use para criar figuras e manuais no mesmo estilo deste site.',
    skills: {
      'course-style': { line: 'Cores para tema claro e escuro, fontes, rótulos de figuras e as regras de escrita técnica simples. As outras skills deste grupo consultam esta.', say: ['use the course style', 'check this text for plain English'], writes: 'Nada. Outras skills a consultam.' },
      'blueprint-figure': { line: 'Figuras SVG estáticas para lições, READMEs e manuais. Tem nove tipos de figura, regras de cor e verificações de tamanho de rótulo e sobreposição.', say: ['draw a figure of the request path', 'make FIG_012 for this lesson'], writes: 'Um arquivo SVG' },
      'motion-figure': { line: 'Figuras animadas e interativas: animações SVG, widgets com controle deslizante, figuras com controles e resultado calculado, e faixas de dither como a do topo desta página.', say: ['animate this concept', 'show how this system works'], writes: 'Uma figura de lição, uma figura independente ou uma faixa de dither' },
      'isometric-explainer': { line: 'Uma máquina isométrica interativa que mostra um processo passo a passo. Um modelo de estados testado a controla. Os controles permitem quebrar uma peça e ver o que falha.', say: ['explain how a cache evicts entries as a machine', 'make an isometric explainer for this lesson'], writes: 'Uma página HTML independente e seu código-fonte' },
      'write-manual': { line: 'Um manual longo sobre uma ferramenta em uma versão fixa, com fontes, sumário, capturas offline de cada listagem, figuras e auditoria.', say: ['write a manual for this tool', 'start a 101 manual'], writes: 'Uma pasta de manual: manual.json, seções, figuras, capturas' },
    },
  },
];

const LOADER = [
  { say: 'find my level', skill: 'find-your-level', refs: ['references/answer-key.md'] },
  { say: 'teach me MCP', skill: 'learn-mcp', refs: [] },
  { say: 'draw a figure of the request path', skill: 'blueprint-figure', refs: ['references/kinds.md', 'references/grammar.md', 'references/checks.md'] },
  { say: 'write a manual for this tool', skill: 'write-manual', refs: ['references/manual-json.md', 'references/section-template.md', 'references/research-and-sources.md', 'references/prose-rules.md'] },
];

const tokens = (text) => Math.round(Buffer.byteLength(text, 'utf8') / 4);

function description(text) {
  const head = /^---\n([\s\S]*?)\n---/.exec(text)[1].split('\n');
  const start = head.findIndex((line) => /^description:/.test(line));
  if (start < 0) return '';
  const inline = head[start].replace(/^description:\s*/, '');
  if (inline && !/^[>|][-+]?$/.test(inline)) return inline.replace(/^["']|["']$/g, '');
  const lines = [];
  for (let i = start + 1; i < head.length && /^\s+\S/.test(head[i]); i++) lines.push(head[i].trim());
  return lines.join(' ');
}

function loaderData() {
  const order = GROUPS.flatMap((group) => Object.keys(group.skills));
  const skills = order.map((name) => {
    const text = readText(path.join(SKILLS, name, 'SKILL.md'), 'utf8');
    return { name, tokens: tokens(`name: ${name}\ndescription: ${description(text)}`) };
  });
  let full = 0;
  for (const name of order) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.name.endsWith('.md')) full += tokens(readText(file, 'utf8'));
      }
    };
    walk(path.join(SKILLS, name));
  }
  const requests = LOADER.map((ask) => {
    const text = readText(path.join(SKILLS, ask.skill, 'SKILL.md'), 'utf8');
    const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
    const files = [{ path: `${ask.skill}/SKILL.md`, tokens: tokens(body) }].concat(ask.refs.map((ref) => ({ path: ref, tokens: tokens(readText(path.join(SKILLS, ask.skill, ref), 'utf8')) })));
    return { say: ask.say, skill: ask.skill, files };
  });
  return { skills, requests, full };
}

function loaderFigure() {
  const data = loaderData();
  const always = data.skills.reduce((sum, skill) => sum + skill.tokens, 0);
  const asks = data.requests.map((ask, i) => `<button type="button" class="sl-ask" data-ask="${i}" aria-pressed="${i === 0}">${escape(ask.say)}</button>`).join('');
  const rows = data.skills.map((skill) => `<li data-skill="${skill.name}"><span>${skill.name}</span><b>${skill.tokens}</b></li>`).join('');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<div class="sk-example sk-example--live"><figure class="sl" data-skill-loader>
            <div class="sl-head"><span>Carregador de skills · uma sessão do agente</span><button type="button" class="sl-replay">Repetir</button></div>
            <p class="sl-note">Escolha um pedido. O agente sempre mantém o nome e a descrição de todas as skills. Ele só lê um SKILL.md completo, e depois as referências que ele cita, quando um pedido corresponde.</p>
            <div class="sl-asks" role="group" aria-label="Pedidos">${asks}</div>
            <div class="sl-pane"><h4><span>Sempre carregado</span><span>${data.skills.length} descrições · ${always.toLocaleString('pt-BR')} tokens</span></h4><ol class="sl-always">${rows}</ol></div>
            <div class="sl-pane"><h4><span>Carregado para este pedido</span><span data-loaded-total></span></h4><ol class="sl-loaded" data-loaded></ol></div>
            <div class="sl-meter"><p><span>Contexto usado</span><span data-meter-label></span></p><div class="sl-track"><i data-meter></i></div></div>
            <p class="sl-verdict" data-verdict aria-live="polite"></p>
            <script type="application/json" class="sl-data">${json}</script>
          </figure><span>Ao vivo: escolha um pedido. A contagem de tokens é o tamanho do arquivo em bytes dividido por 4, lida dos arquivos reais das skills.</span></div>`;
}

const EXAMPLES = {
  'isometric-explainer': () => `<a class="sk-example" href="inside-an-ai-agent.html"><img class="sk-light" src="anatomy/inside-an-ai-agent-machine.png" width="2400" height="1260" loading="lazy" decoding="async" alt="Uma máquina isométrica de processamento de cartões que mostra como um agente de IA trata uma requisição."><img class="sk-dark" src="anatomy/inside-an-ai-agent-machine-dark.png" width="2400" height="1260" loading="lazy" decoding="async" alt=""><span>Feito com ela: Por dentro de um Agente de IA →</span></a>`,
  'blueprint-figure': () => {
    const svg = readText(path.join(ROOT, 'manuals', 'a2a-101', 'figures', 'fig-four-parts.svg'), 'utf8').replace(/<\?xml[^>]*>/, '');
    return `<a class="sk-example sk-example--svg" href="manuals.html">${svg}<span>Feito com ela: uma figura do manual A2A 101 →</span></a>`;
  },
  'motion-figure': loaderFigure,
  'write-manual': () => `<a class="sk-example sk-example--text" href="manuals.html"><strong>Manuais</strong><span>Dois manuais estão publicados. Cada um cobre uma versão fixa. Leia →</span></a>`,
  'course-style': () => `<div class="sk-example sk-swatches" aria-label="Cores do curso"><i style="background:var(--bg)"></i><i style="background:var(--bg-surface)"></i><i style="background:var(--ink)"></i><i style="background:var(--blueprint)"></i><i style="background:var(--warn)"></i><span>Papel, superfície, tinta, blueprint, alerta. Nos dois temas.</span></div>`,
};

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function frontmatter(file) {
  const text = readText(file, 'utf8');
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!match) throw new Error(`${file}: no frontmatter`);
  const name = /^name:\s*(.+)$/m.exec(match[1]);
  const version = /^version:\s*(.+)$/m.exec(match[1]);
  return { name: name ? name[1].trim() : '', version: version ? version[1].trim() : '' };
}

function loadSkills() {
  const folders = fs.readdirSync(SKILLS).filter((name) => fs.existsSync(path.join(SKILLS, name, 'SKILL.md'))).sort();
  const listed = new Set(GROUPS.flatMap((group) => Object.keys(group.skills)));
  const missing = folders.filter((name) => !listed.has(name));
  const extra = [...listed].filter((name) => !folders.includes(name));
  if (missing.length || extra.length) throw new Error(`skills page out of sync. No card: ${missing.join(', ') || 'none'}. No folder: ${extra.join(', ') || 'none'}`);
  const meta = {};
  for (const name of folders) {
    const fm = frontmatter(path.join(SKILLS, name, 'SKILL.md'));
    if (fm.name !== name) throw new Error(`skills/${name}/SKILL.md: name is "${fm.name}"`);
    meta[name] = fm;
  }
  return meta;
}

function countArtifacts() {
  let skills = 0;
  let prompts = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (path.basename(path.dirname(full)) === 'outputs') {
        if (/^skill-.*\.md$/.test(entry.name)) skills += 1;
        if (/^prompt-.*\.md$/.test(entry.name)) prompts += 1;
      }
    }
  };
  walk(path.join(ROOT, 'phases'));
  return { skills, prompts };
}

function card(name, info, meta) {
  const install = `npx skills add ${REPO} --skill ${name}`;
  const example = EXAMPLES[name] ? EXAMPLES[name]() : '';
  return `<article class="sk-card${example ? ' sk-card--example' : ''}" id="${name}">
          <header><h3><code>/${name}</code></h3><span class="sk-version">v${escape(meta.version || '1.0.0')}</span></header>
          <p class="sk-line">${escape(info.line)}</p>
          <dl>
            <dt>Diga</dt><dd>${info.say.map((phrase) => `<q>${escape(phrase)}</q>`).join(' ')}</dd>
            <dt>Grava</dt><dd>${escape(info.writes)}</dd>
          </dl>
          ${example ? example + '\n          ' : ''}<footer>
            <button type="button" class="sk-copy" data-copy="${escape(install)}" aria-label="Copiar o comando de instalação de ${name}">Copiar instalação</button>
            <a href="${GITHUB}/blob/main/skills/${name}/SKILL.md" target="_blank" rel="noopener">Ler SKILL.md ↗</a>
          </footer>
        </article>`;
}

function build() {
  const meta = loadSkills();
  const total = Object.keys(meta).length;
  const artifacts = countArtifacts();
  const install = `npx skills add ${REPO}`;
  const nav = GROUPS.map((group, i) => `<a href="#${group.id}"><span>${String(i + 1).padStart(2, '0')}</span>${group.title}</a>`).join('') + `<a href="#artifacts"><span>${String(GROUPS.length + 1).padStart(2, '0')}</span>Artefatos das lições</a>`;
  const sections = GROUPS.map((group, i) => `
      <section class="sk-group" id="${group.id}" aria-labelledby="${group.id}-title">
        <div class="sk-group-head">
          <span class="sk-num">${String(i + 1).padStart(2, '0')}</span>
          <div><h2 id="${group.id}-title">${group.title}</h2><p>${group.when}</p></div>
        </div>
        <div class="sk-cards">
        ${Object.entries(group.skills).map(([name, info]) => card(name, info, meta[name])).join('\n        ')}
        </div>
      </section>`).join('');

  const html = `<!DOCTYPE html>
<html lang="pt-BR" data-theme="matrix">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Skills - AI Engineering from Scratch</title>
  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <meta name="description" content="Skills para o seu agente de código do AI Engineering from Scratch. Elas iniciam o curso, ensinam lições, preparam você para certificações e criam figuras e manuais.">
  <link rel="canonical" href="${ORIGIN}/skills.html">
  <link rel="alternate" type="text/markdown" href="${ORIGIN}/skills.md">
  <meta property="og:title" content="Skills · AI Engineering from Scratch">
  <meta property="og:description" content="${total} skills para o seu agente de código: lições do curso, testes de nível, preparação para certificações e ferramentas para figuras e manuais.">
  <meta property="og:image" content="${ORIGIN}/og/page/skills.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Skills para o seu agente de código - AI Engineering from Scratch">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${ORIGIN}/og/page/skills.png">
  <meta name="twitter:image:alt" content="Skills para o seu agente de código - AI Engineering from Scratch">
  <meta property="og:url" content="${ORIGIN}/skills.html">
  <meta property="og:type" content="website">
  <meta name="twitter:title" content="Skills · AI Engineering from Scratch">
  <meta name="twitter:description" content="${total} skills para o seu agente de código: lições do curso, testes de nível, preparação para certificações e ferramentas para figuras e manuais.">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=VT323&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..700&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css?v=20261208a">
  <script>
    (function () {
      var root = document.documentElement;
      var stored = '';
      try { stored = localStorage.getItem('theme') || ''; } catch (_) {}
      root.setAttribute('data-theme', stored === 'light' || stored === 'dark' || stored === 'matrix' ? stored : (stored === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : (stored === 'system' ? 'light' : 'matrix')));
    })();
  </script>
  <style>${readText(path.join(ROOT, 'manuals', '_shared', 'tokens.css'), 'utf8')}${readText(path.join(__dirname, 'skills.css'), 'utf8')}</style>
</head>
<body>
  <a href="#main" class="skip-link">Pular para o conteúdo</a>
  <header class="site-header">
    <div class="header-inner">
      <a href="index.html" class="logo"><span class="logo-icon" aria-hidden="true"></span> AI / FROM SCRATCH</a>
      <nav class="header-nav">
        <a href="index.html#contents">Conteúdo</a>
        <a href="catalog.html">Catálogo</a>
        <a href="skills.html">Skills</a>
        <a href="roadmap.html">Roteiro</a>
        <a href="glossary.html">Glossário</a>
        <a href="about.html">Sobre</a>
        <a href="${GITHUB}" target="_blank" rel="noopener" class="header-github">GitHub <span class="star-count" data-loading="true" aria-label="GitHub stars">…</span></a>
      </nav>
      <button class="theme-toggle" id="themeToggle" aria-label="Alternar tema" type="button"><span class="theme-icon" id="themeIcon">N</span></button>
    </div>
  </header>

  <main id="main" class="sk">
    <section class="sk-hero container">
      <div class="dither sk-band" data-seed="skills" data-label="${total} skills · para o seu agente" aria-hidden="true"></div>
      <p class="sk-eyebrow">FIG_SKL · Skills para o seu agente de código</p>
      <h1>Skills</h1>
      <p class="sk-lede">Uma skill é um arquivo curto de instruções. Seu agente a lê quando o seu pedido corresponde à skill e depois segue os passos dela. Estas ${total} skills ensinam o curso, testam seu nível e criam figuras e manuais.</p>
      <div class="sk-install">
        <div class="sk-install-bar"><span>Instalar todas as ${total}</span><button type="button" class="sk-copy" data-copy="${escape(install)}">Copiar</button></div>
        <pre><code>${escape(install)}</code></pre>
        <p>Uma skill: adicione <code>--skill &lt;nome&gt;</code>. Para listar antes: adicione <code>--list</code>. Funciona com ${AGENTS}.</p>
      </div>
      <nav class="sk-index" aria-label="Grupos de skills">${nav}</nav>
    </section>

    <div class="container">${sections}

      <section class="sk-group" id="artifacts" aria-labelledby="artifacts-title">
        <div class="sk-group-head">
          <span class="sk-num">${String(GROUPS.length + 1).padStart(2, '0')}</span>
          <div><h2 id="artifacts-title">Artefatos das lições</h2><p>Muitas lições terminam com um arquivo de skill ou de prompt. Você pode instalá-los por fase ou por tag.</p></div>
        </div>
        <div class="sk-artifacts">
          <p><strong>${artifacts.skills} skills e ${artifacts.prompts} prompts</strong> ficam ao lado das lições que os ensinam, em <code>phases/**/outputs/</code>. Clone o repositório e copie os que quiser para a pasta de skills do seu agente.</p>
          <pre><code>python3 scripts/install_skills.py ~/.claude/skills --phase 14
python3 scripts/install_skills.py ~/.cursor/skills --tag rag
python3 scripts/install_skills.py .skills --type all --dry-run</code></pre>
          <p><a href="catalog.html">Explorar as lições no catálogo →</a></p>
        </div>
      </section>

      <section class="sk-how" aria-labelledby="how-title">
        <h2 id="how-title">Peça uma figura</h2>
        <p>Diga à skill o que o leitor precisa entender e onde a figura vai ficar: uma lição, um README, um manual ou uma página independente. Informe números reais quando tiver. A figura então calcula o resultado a partir desses números.</p>
        <p>Exemplo: <q>Make a figure for the skills lesson that shows how an agent loads a skill. Use the real file sizes.</q></p>
      </section>

      <section class="sk-cta">
        <p>Como os agentes encontram e carregam skills</p>
        <a class="sk-btn sk-btn--primary" href="lesson?path=phases%2F13-tools-and-protocols%2F22-skills-and-agent-sdks">Ler a lição</a>
        <a class="sk-btn" href="${GITHUB}/tree/main/skills" target="_blank" rel="noopener">Todas as skills no GitHub ↗</a>
      </section>
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <p>© 2026 · código aberto · gratuito para sempre</p>
      <div class="footer-links">
        <a href="${GITHUB}" target="_blank" rel="noopener">GitHub</a>
        <a href="about.html">Sobre</a>
        <a href="catalog.html">Catálogo</a>
        <a href="skills.html">Skills</a>
        <a href="glossary.html">Glossário</a>
        <a href="${GITHUB}/issues/new?template=bug_report.yml&amp;title=%5Bbug%5D%20skills%20page%3A%20" target="_blank" rel="noopener">Reportar</a>
        <a href="sponsors.html">Apoie o projeto</a>
      </div>
    </div>
  </footer>
  <script>
    (function () {
      var root = document.documentElement;
      var icon = document.getElementById('themeIcon');
      var sync = function () { if (icon) icon.textContent = root.getAttribute('data-theme') === 'light' ? 'N' : 'D'; };
      sync();
      document.getElementById('themeToggle').addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        root.setAttribute('data-theme', next);
        try { localStorage.setItem('theme', next); } catch (_) {}
        sync();
      });
      document.addEventListener('click', function (event) {
        var button = event.target.closest('[data-copy]');
        if (!button) return;
        var done = function () { var label = button.textContent; button.textContent = 'Copiado'; setTimeout(function () { button.textContent = label; }, 1400); };
        if (navigator.clipboard) navigator.clipboard.writeText(button.getAttribute('data-copy')).then(done, function () {});
      });
    })();
  </script>
  <script src="header.js?v=20261207a" defer></script>
  <script src="dither.js?v=20261013a" defer></script>
  <script src="skills-demo.js?v=20261013a" defer></script>
</body>
</html>
`;
  fs.writeFileSync(OUT, html);
  fs.writeFileSync(MARKDOWN, markdown(meta, artifacts));
  writeAgentSkill();
  return { total, artifacts };
}

function skillFrontMatter(text) {
  text = text.replace(/\r\n/g, '\n');
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!block) throw new Error('The site skill has no front matter.');
  const fields = {};
  for (const line of block[1].split('\n')) {
    const field = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (field) fields[field[1]] = field[2].replace(/^"(.*)"$/, '$1');
  }
  return fields;
}

function writeAgentSkill(siteDir = __dirname) {
  const dir = path.join(siteDir, 'agent-skills');
  const bytes = fs.readFileSync(path.join(dir, SITE_SKILL, 'SKILL.md'));
  const { name, description } = skillFrontMatter(bytes.toString('utf8'));
  if (name !== SITE_SKILL) throw new Error(`The site skill must be named ${SITE_SKILL}.`);
  const digest = `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
  const json = value => `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(path.join(siteDir, 'skill.md'), bytes);
  fs.writeFileSync(path.join(dir, 'index.json'), json({ $schema: DISCOVERY_SCHEMA, skills: [{ name, type: 'skill-md', description, url: `/.well-known/agent-skills/${name}/SKILL.md`, digest }] }));
  fs.writeFileSync(path.join(dir, 'legacy-index.json'), json({ skills: [{ name, description, files: ['SKILL.md'] }] }));
}

function markdown(meta, artifacts) {
  const lines = ['# Skills · AI Engineering from Scratch', '', AGENT_DIRECTIVE_MARKDOWN, '', `Canonical page: ${ORIGIN}/skills`, '', `Install every skill: \`npx skills add ${REPO}\`. One skill: add \`--skill <name>\`. Works with ${AGENTS}.`, ''];
  GROUPS.forEach((group, i) => {
    lines.push(`## ${String(i + 1).padStart(2, '0')} ${group.title}`, '', group.when, '');
    for (const [name, info] of Object.entries(group.skills)) {
      lines.push(`### ${name} (v${meta[name].version || '1.0.0'})`, '', info.line, '', `- Say: ${info.say.map((phrase) => `"${phrase}"`).join(', ')}`, `- Writes: ${info.writes}`, `- Install: \`npx skills add ${REPO} --skill ${name}\``, `- Source: ${GITHUB}/blob/main/skills/${name}/SKILL.md`, '');
    }
  });
  lines.push(`## ${String(GROUPS.length + 1).padStart(2, '0')} Lesson artifacts`, '', `${artifacts.skills} skills and ${artifacts.prompts} prompts live under \`phases/**/outputs/\`. Install with \`python3 scripts/install_skills.py <target> --phase <n>\` or \`--tag <tag>\`.`, '');
  return lines.join('\n');
}

if (require.main === module) {
  const result = build();
  console.log(`Wrote skills.html and skills.md: ${result.total} skills, ${result.artifacts.skills} lesson skills, ${result.artifacts.prompts} prompts.`);
}

module.exports = { GROUPS, LOADER, build, loadSkills, loaderData };
