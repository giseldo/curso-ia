(function (root) {
  'use strict';

  var LEVEL_KEY = 'aifs:start-level';
  var PLACEMENT_KEY = 'aifs:placement';
  var LEVELS = ['new', 'builder', 'advanced'];

  var DOORS = [
    {
      id: 'new',
      label: 'Novo em IA',
      question: 'Sou novo em IA ou machine learning.',
      promise: 'Rode seu primeiro código em dois minutos. Nada para instalar.'
    },
    {
      id: 'builder',
      label: 'Já sei programar',
      question: 'Eu escrevo software e quero construir com IA.',
      promise: 'Pule o que já sabe. Entregue um projeto funcional esta semana.'
    },
    {
      id: 'advanced',
      label: 'Já trabalho com IA',
      question: 'Já trabalho com modelos e quero profundidade.',
      promise: 'Encontre a lição, manual ou API exata em segundos.'
    }
  ];

  var BEGINNER = [
    { path: 'phases/02-ml-fundamentals/01-what-is-machine-learning', title: 'O que é Machine Learning', minutes: 45, why: 'Todo o campo em uma lição, com código que você roda na própria página.' },
    { path: 'phases/01-math-foundations/01-linear-algebra-intuition', title: 'Intuição de Álgebra Linear', minutes: 60, why: 'Vetores e matrizes como imagens antes das fórmulas.' },
    { path: 'phases/01-math-foundations/02-vectors-matrices-operations', title: 'Vetores, Matrizes e Operações', minutes: 60, why: 'As operações com as quais todo modelo é construído.' },
    { path: 'phases/01-math-foundations/04-calculus-for-ml', title: 'Cálculo para Machine Learning', minutes: 60, why: 'Como um modelo sabe em qual direção melhorar.' },
    { path: 'phases/02-ml-fundamentals/02-linear-regression', title: 'Regressão Linear', minutes: 90, why: 'Seu primeiro modelo, treinado pelo seu próprio código.' },
    { path: 'phases/03-deep-learning-core/01-the-perceptron', title: 'O Perceptron', minutes: 60, why: 'O neurônio do qual toda rede parte.' }
  ];

  var PYTHON_PREP = { path: 'phases/00-setup-and-tooling/13-python-for-ai-engineering', title: 'Python para Engenharia de IA', minutes: 120, why: 'Apenas se Python for novidade para você. Também roda na página.' };
  var SETUP = { path: 'phases/00-setup-and-tooling/01-dev-environment', title: 'Ambiente de Desenvolvimento', minutes: 45, why: 'Configure seu computador quando uma lição precisar pela primeira vez.' };

  var GOALS = [
    {
      id: 'rag',
      title: 'Publicar um app RAG',
      outcome: 'Um chatbot que responde com base nos seus próprios documentos, com testes para as respostas.',
      lessons: [
        'phases/11-llm-engineering/01-prompt-engineering',
        'phases/11-llm-engineering/04-embeddings',
        'phases/11-llm-engineering/06-rag',
        'phases/11-llm-engineering/07-advanced-rag',
        'phases/11-llm-engineering/10-evaluation',
        'phases/11-llm-engineering/13-production-app'
      ],
      project: 'phases/19-capstone-projects/08-production-rag-chatbot'
    },
    {
      id: 'agent',
      title: 'Construir um agente',
      outcome: 'Um agente que usa ferramentas, com memória, verificações e condição de parada.',
      lessons: [
        'phases/13-tools-and-protocols/01-the-tool-interface',
        'phases/11-llm-engineering/09-function-calling',
        'phases/14-agent-engineering/01-the-agent-loop',
        'phases/14-agent-engineering/06-tool-use-and-function-calling',
        'phases/14-agent-engineering/07-memory-virtual-context-memgpt',
        'phases/14-agent-engineering/30-eval-driven-agent-development'
      ],
      project: 'phases/14-agent-engineering/42-agent-workbench-capstone'
    },
    {
      id: 'llm',
      title: 'Entender como LLMs funcionam',
      outcome: 'Um pequeno GPT que você mesmo constrói, treina e avalia.',
      lessons: [
        'phases/07-transformers-deep-dive/01-why-transformers',
        'phases/07-transformers-deep-dive/02-self-attention-from-scratch',
        'phases/10-llms-from-scratch/01-tokenizers',
        'phases/10-llms-from-scratch/04-pre-training-mini-gpt',
        'phases/10-llms-from-scratch/10-evaluation'
      ],
      project: 'phases/19-capstone-projects/35-gpt-model-assembly'
    },
    {
      id: 'production',
      title: 'Rodar IA em produção',
      outcome: 'Um modelo servido com avaliação, guardrails, tracing e plano de plantão.',
      lessons: [
        'phases/11-llm-engineering/10-evaluation',
        'phases/11-llm-engineering/12-guardrails',
        'phases/17-infrastructure-and-production/04-vllm-serving-internals',
        'phases/17-infrastructure-and-production/13-llm-observability',
        'phases/17-infrastructure-and-production/23-sre-for-ai'
      ],
      project: 'phases/19-capstone-projects/11-llm-observability-dashboard'
    },
    {
      id: 'tools-mcp',
      title: 'Conectar ferramentas com MCP',
      outcome: 'Chamadas de ferramentas validadas e um cliente e servidor MCP prontos para conectar ao seu app.',
      lessons: [
        'phases/13-tools-and-protocols/02-function-calling-deep-dive',
        'phases/13-tools-and-protocols/05-tool-schema-design',
        'phases/13-tools-and-protocols/06-mcp-fundamentals',
        'phases/13-tools-and-protocols/07-building-an-mcp-server',
        'phases/13-tools-and-protocols/08-building-an-mcp-client',
        'phases/13-tools-and-protocols/09-mcp-transports',
        'phases/13-tools-and-protocols/15-mcp-security-tool-poisoning',
        'phases/13-tools-and-protocols/16-mcp-security-oauth-2-1'
      ],
      project: 'phases/19-capstone-projects/21-tool-registry-schema-validation'
    }
  ];

  var PLACEMENT = [
    { phase: 0, name: 'Python para IA', lesson: 'phases/00-setup-and-tooling/13-python-for-ai-engineering' },
    { phase: 1, name: 'Fundamentos de matemática', lesson: 'phases/01-math-foundations/02-vectors-matrices-operations' },
    { phase: 2, name: 'Machine learning', lesson: 'phases/02-ml-fundamentals/02-linear-regression' },
    { phase: 3, name: 'Deep learning', lesson: 'phases/03-deep-learning-core/03-backpropagation' },
    { phase: 7, name: 'Transformers', lesson: 'phases/07-transformers-deep-dive/02-self-attention-from-scratch' },
    { phase: 10, name: 'LLMs do zero', lesson: 'phases/10-llms-from-scratch/01-tokenizers' },
    { phase: 11, name: 'Engenharia de LLMs', lesson: 'phases/11-llm-engineering/06-rag' },
    { phase: 13, name: 'Ferramentas e protocolos', lesson: 'phases/13-tools-and-protocols/06-mcp-fundamentals' },
    { phase: 14, name: 'Engenharia de agentes', lesson: 'phases/14-agent-engineering/01-the-agent-loop' },
    { phase: 17, name: 'Produção', lesson: 'phases/17-infrastructure-and-production/04-vllm-serving-internals' }
  ];

  var ADVANCED = [
    { href: 'catalog', title: 'Todas as lições, filtráveis', detail: 'Filtre por fase, linguagem e se roda no navegador.' },
    { href: 'manuals', title: 'Manuais', detail: 'vLLM, SGLang, LangChain, A2A, Agent Substrate, Docker Sandboxes e mais.' },
    { href: 'inside-an-llm-serving-gpu', title: 'Por dentro de uma GPU servindo um LLM', detail: 'Uma requisição rastreada pelo scheduler, KV cache e kernels.' },
    { href: 'phases/19-capstone-projects', title: 'Projetos finais', detail: 'Construções completas que combinam várias fases.', repo: true },
    { href: 'interviews', title: 'Prática de entrevistas', detail: 'Perguntas e cenários de incidentes avaliados com base nas lições.' },
    { href: 'developer', title: 'API e servidor MCP', detail: 'Consulte o currículo a partir das suas próprias ferramentas e agentes.' },
    { href: 'skills', title: 'Skills para seu agente de código', detail: 'Deixe seu agente ensinar e testar lições dentro do seu repositório.' }
  ];

  function storage() {
    try {
      return root.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  function readJson(key) {
    var store = storage();
    if (!store) return null;
    try {
      return JSON.parse(store.getItem(key) || 'null');
    } catch (_) {
      return null;
    }
  }

  function writeJson(key, value) {
    var store = storage();
    if (!store) return false;
    try {
      if (value === null) store.removeItem(key);
      else store.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getLevel() {
    var saved = readJson(LEVEL_KEY);
    return saved && LEVELS.indexOf(saved.level) >= 0 ? saved.level : null;
  }

  function setLevel(level) {
    if (level !== null && LEVELS.indexOf(level) < 0) return false;
    if (level === null) return writeJson(LEVEL_KEY, null);
    var saved = readJson(LEVEL_KEY);
    if (saved && saved.level === level) return true;
    var record = { level: level, at: Date.now() };
    if (saved && saved.goal) record.goal = saved.goal;
    return writeJson(LEVEL_KEY, record);
  }

  function getGoal() {
    var saved = readJson(LEVEL_KEY);
    return saved && saved.goal && goalById(saved.goal) ? saved.goal : null;
  }

  function setGoal(id) {
    var saved = readJson(LEVEL_KEY) || { level: 'builder', at: Date.now() };
    if (id !== null && !goalById(id)) return false;
    saved.goal = id;
    if (id !== null && saved.level !== 'builder') {
      saved.level = 'builder';
      saved.at = Date.now();
    }
    return writeJson(LEVEL_KEY, saved);
  }

  function goalById(id) {
    for (var i = 0; i < GOALS.length; i++) if (GOALS[i].id === id) return GOALS[i];
    return null;
  }

  function getPlacement() {
    var saved = readJson(PLACEMENT_KEY);
    return saved && typeof saved.start === 'string' ? saved : null;
  }

  function setPlacement(result) {
    return writeJson(PLACEMENT_KEY, result === null ? null : { start: result.start, phase: result.phase, known: result.known || [], at: Date.now() });
  }

  function placementFrom(answers) {
    var known = [];
    for (var i = 0; i < PLACEMENT.length; i++) {
      var step = PLACEMENT[i];
      var got = answers[step.phase] || { right: 0, total: 0 };
      if (!got.total || got.right < got.total) return { start: step.lesson, phase: step.phase, name: step.name, known: known };
      known.push(step.phase);
    }
    var last = PLACEMENT[PLACEMENT.length - 1];
    return { start: last.lesson, phase: last.phase, name: last.name, known: known, done: true };
  }

  function lessonUrl(path, query) {
    return (root.AIFSLessonUrl || require('./progress.js').lessonUrl)(path, query);
  }

  function nextStep(progress) {
    var level = getLevel();
    var done = function (path) {
      return Boolean(progress && progress.isLessonComplete && progress.isLessonComplete(path));
    };
    var firstOpen = function (paths) {
      for (var i = 0; i < paths.length; i++) if (!done(paths[i])) return paths[i];
      return null;
    };
    if (level === 'new') {
      var open = null;
      for (var b = 0; b < BEGINNER.length; b++) if (!done(BEGINNER[b].path)) { open = BEGINNER[b]; break; }
      if (open) return { level: level, path: open.path, title: open.title, minutes: open.minutes, reason: open.why };
      return { level: level, path: 'phases/03-deep-learning-core/02-multi-layer-networks', title: 'Multi-Layer Networks and Forward Pass', minutes: 90, reason: 'Your first week is done. Keep going through deep learning.' };
    }
    if (level === 'builder') {
      var goal = goalById(getGoal());
      if (goal) {
        var path = firstOpen(goal.lessons.concat(goal.project));
        if (path) return { level: level, path: path, goal: goal.id, reason: goal.title };
      }
      var placement = getPlacement();
      if (placement) return { level: level, path: placement.start, reason: 'Where your placement check started you.' };
      return { level: level, path: null, reason: 'Pick a goal or take the 10-minute placement check.' };
    }
    if (level === 'advanced') {
      var recent = progress && progress.lastVisited ? progress.lastVisited('phases/') : null;
      if (recent) return { level: level, path: recent, reason: 'Where you left off.' };
      return { level: level, path: null, href: 'catalog', reason: 'Search every lesson.' };
    }
    return null;
  }

  var api = {
    LEVEL_KEY: LEVEL_KEY,
    PLACEMENT_KEY: PLACEMENT_KEY,
    LEVELS: LEVELS,
    DOORS: DOORS,
    BEGINNER: BEGINNER,
    PYTHON_PREP: PYTHON_PREP,
    SETUP: SETUP,
    GOALS: GOALS,
    PLACEMENT: PLACEMENT,
    ADVANCED: ADVANCED,
    getLevel: getLevel,
    setLevel: setLevel,
    getGoal: getGoal,
    setGoal: setGoal,
    goalById: goalById,
    getPlacement: getPlacement,
    setPlacement: setPlacement,
    placementFrom: placementFrom,
    lessonUrl: lessonUrl,
    nextStep: nextStep
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AIFSStart = api;
}(typeof window !== 'undefined' ? window : this));
