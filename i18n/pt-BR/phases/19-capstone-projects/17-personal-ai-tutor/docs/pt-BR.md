# Capstone 17 — Tutor de IA Pessoal (Adaptativo, Multimodal, com Memória)

> Khanmigo (Khan Academy), Duolingo Max, Google LearnLM / Gemini for Education, Quizlet Q-Chat e Synthesis Tutor entregaram tutoria multimodal adaptativa em escala em 2026. O formato comum é uma política socrática (nunca apenas despejar a resposta), um modelo do aprendiz que se atualiza após cada interação (no estilo de rastreamento bayesiano de conhecimento), entrada por voz + texto + foto de matemática, recuperação em grafo curricular, agendamento por repetição espaçada e filtros rígidos de segurança para conteúdo adequado à idade. O capstone consiste em entregar um tutor específico de uma disciplina (álgebra do ensino básico/médio ou introdução a Python), conduzir um estudo de eficácia de duas semanas com 10 aprendizes e passar em uma auditoria de segurança de conteúdo.

**Tipo:** Capstone
**Linguagens:** Python (backend, modelo do aprendiz), TypeScript (aplicação web, andaime do modelo do aprendiz), SQL (grafo curricular via Postgres + Neo4j)
**Pré-requisitos:** Fase 5 (NLP), Fase 6 (fala), Fase 11 (engenharia de LLM), Fase 12 (multimodal), Fase 14 (agentes), Fase 17 (infraestrutura), Fase 18 (segurança)
**Fases exercitadas:** P5 · P6 · P11 · P12 · P14 · P17 · P18
**Tempo:** 30 horas

## O problema

A tutoria adaptativa costumava ser um nicho de pesquisa em ed-tech. Em 2026, é um produto de consumo. O Khanmigo está implantado na maioria dos distritos escolares dos EUA. O Duolingo Max atingiu dezenas de milhões de usuários ativos mensais. O LearnLM / Gemini for Education do Google alimenta a tutoria no Google Classroom. O Quizlet Q-Chat fica ao lado dos flashcards. O Synthesis Tutor viralizou como tutor para crianças curiosas. Os elementos em comum: entrada multimodal (digitar, falar, fotografar equações), pedagogia socrática (perguntar primeiro, explicar depois), um modelo do aprendiz que se atualiza após cada interação e segurança estrita adequada à idade.

Você vai construir um desses para uma coorte específica. A barra de medição é um estudo real de eficácia: notas de pré-teste e pós-teste ao longo de duas semanas com 10 aprendizes. O laço de voz precisa soar natural (sub-stack do capstone 03). A memória precisa respeitar a privacidade. O filtro de segurança precisa passar em um red-team consciente de COPPA para educação básica.

## O conceito

Quatro componentes. A **política do tutor** é um laço socrático: quando o aprendiz pede a resposta, a política faz uma pergunta condutora; quando acerta, avança para o próximo conceito; quando trava, oferece uma dica estruturada. O **modelo do aprendiz** é um rastreamento bayesiano de conhecimento (ou uma variante simples) que atualiza a probabilidade de domínio por nó do currículo após cada interação. O **grafo curricular** é um Neo4j de conceitos com arestas de pré-requisito; a política percorre o grafo para escolher o próximo conceito. A **memória** é um armazenamento episódico + semântico (no estilo agentmemory) que guarda interações passadas, erros e preferências.

A experiência de uso é multimodal. Entrada de texto para respostas digitadas. Entrada de voz via LiveKit + Whisper (reutilize o capstone 03). Entrada por foto para problemas de matemática via dots.ocr ou PaliGemma 2. Saída de voz via Cartesia Sonic-2. A segurança usa Llama Guard 4 mais um filtro adequado à idade (bloqueia conteúdo adulto, violência e automutilação) e uma política de retenção de memória alinhada à COPPA.

O estudo de eficácia é o entregável. 10 aprendizes, pré-teste e pós-teste, duas semanas. Reporte o delta de ganho de aprendizado e o intervalo de confiança. Compare com uma linha de base não adaptativa (o mesmo conteúdo entregue linearmente sem a política do tutor).

## Arquitetura

```text
learner device
  |
  +-- text         -> web app
  +-- voice        -> LiveKit Agents (ASR + TTS)
  +-- photo math   -> dots.ocr / PaliGemma 2
       |
       v
  tutor policy (LangGraph)
       - Socratic decision head
       - next-concept chooser (curriculum graph walk)
       - hint scaffolder
       - mastery update
       |
       v
  learner model (BKT / item-response theory)
       - per-concept mastery probability
       - spaced-repetition scheduler (SM-2 or FSRS)
       |
       v
  memory (agentmemory-style)
       - episodic: every interaction
       - semantic: learned mistakes, preferences
       - retention policy: COPPA / GDPR aware
       |
       v
  curriculum graph (Neo4j)
       - prerequisite edges
       - OER content attached
       |
       v
  safety:
    Llama Guard 4 + age-appropriate filter
    memory access guarded by learner ID scope
```

## Stack

- Escolha da disciplina: álgebra básica/média ou introdução a Python (escolha uma para aprofundar)
- Política do tutor: LangGraph sobre Claude Sonnet 4.7 (com cache de prompt)
- Modelo do aprendiz: rastreamento bayesiano de conhecimento (clássico) ou FSRS para espaçamento
- Grafo curricular: Neo4j de conceitos + arestas de pré-requisito + conteúdo OER
- Memória: armazenamento persistente vetorial + episódico + semântico no estilo agentmemory
- Voz: LiveKit Agents 1.0 + Cartesia Sonic-2 (reutilize a sub-stack do capstone 03)
- Foto de matemática: dots.ocr ou PaliGemma 2 para reconhecimento de equações
- Segurança: Llama Guard 4 + filtro personalizado adequado à idade
- Avaliação: geração de questões por nível de Bloom, harness de pré/pós-teste, ferramental de estudo de eficácia

```figure
cf-tutor-loop
```

## Construa na prática

1. **Grafo curricular.** Construa um Neo4j com 50 a 150 nós de conceito (por exemplo, álgebra básica da "reta numérica" até a "fórmula quadrática") com arestas de pré-requisito. Anexe conteúdo OER por nó (Open Textbook, OpenStax).

2. **Modelo do aprendiz.** Inicialize o rastreamento bayesiano de conhecimento com probabilidades a priori: acerto ao acaso (guess), deslize (slip) e taxa de aprendizado (learn-rate). Atualize o domínio por conceito após cada interação. Persista por aprendiz.

3. **Política do tutor.** LangGraph com os nós: `read_signal` (a resposta do aprendiz foi correta / parcial / travada?), `select_concept` (percorra o grafo curricular escolhendo o conceito de maior prioridade), `scaffold` (prompt socrático) e `update_mastery`.

4. **Memória.** Cada interação grava em um armazenamento episódico. Erros e preferências são promovidos para a memória semântica. Política de retenção alinhada à COPPA: exclusão automática após 1 ano, acessível aos responsáveis.

5. **Caminho de voz.** Worker do LiveKit Agents conectado à política do tutor. ASR via Whisper-v3-turbo. TTS via Cartesia Sonic-2. Suporte a interrupção (barge-in; reutilize a mecânica do capstone 03).

6. **Caminho de foto-matemática.** Envie ou capture uma imagem; execute dots.ocr ou PaliGemma 2 para reconhecer a equação; entregue ao tutor como entrada estruturada.

7. **Segurança.** Toda saída do modelo passa pelo Llama Guard 4 + um filtro adequado à idade (bloqueia automutilação, conteúdo adulto e violência). Acesso à memória delimitado pelo ID do aprendiz; interface para responsáveis solicitarem exclusão.

8. **Estudo de eficácia.** 10 aprendizes, pré-teste (linha de base padronizada de 30 questões), duas semanas de interação com o tutor (3 sessões/semana) e pós-teste. Compare com uma coorte de linha de base não adaptativa de 10 aprendizes no mesmo conteúdo.

9. **Relatórios semanais de progresso.** Por aprendiz, gere automaticamente um resumo em PDF com tópicos explorados, trajetórias de domínio e próximos passos recomendados.

## Use na prática

```text
learner: "I don't understand why 3x + 6 = 12 means x = 2"
[signal]   stuck
[concept]  'isolating variables' (prerequisite: addition-subtraction-equality)
[scaffold] "what number would you subtract from both sides to start?"
learner: "6"
[signal]   correct
[mastery]  addition-subtraction-equality: 0.62 -> 0.77
[concept]  continue 'isolating variables'
[scaffold] "great. now what is 3x / 3 equal to?"
```

## Entregue

`outputs/skill-ai-tutor.md` é o entregável. Um tutor adaptativo específico de uma disciplina com entrada multimodal, modelo do aprendiz, memória, segurança e eficácia medida.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Delta de ganho de aprendizado | Delta entre pré e pós-teste em um estudo de duas semanas com 10 aprendizes |
| 20 | Fidelidade socrática | Nota por rubrica em amostras de transcrição |
| 20 | UX multimodal | Coerência ponta a ponta entre voz + foto + texto |
| 20 | Postura de segurança + privacidade | Taxa de aprovação no Llama Guard 4 + retenção alinhada à COPPA |
| 15 | Amplitude curricular e qualidade do grafo | Cobertura de conceitos + consistência do grafo de pré-requisitos |
| **100** | | |

## Exercícios

1. Execute o estudo de eficácia com e sem o modelo adaptativo do aprendiz (ordem aleatória de conceitos). Reporte o delta. Espera-se que o adaptativo vença, mas o tamanho da diferença é o número interessante.

2. Adicione uma sonda multimodal: a mesma questão conceitual entregue em texto, voz e foto. Meça se os aprendizes convergem mais rápido na modalidade que preferem.

3. Crie um painel para os responsáveis: tópicos praticados, trajetórias de domínio, próximos conceitos e eventos de segurança (quaisquer acionamentos de guardrails). Alinhado à COPPA.

4. Adicione um modo de troca de idioma: o tutor aceita entradas em espanhol e ensina em espanhol. Meça a cobertura do X-Guard.

5. Estresse a privacidade da memória: verifique se o aprendiz A não consegue ver os dados do aprendiz B nem por meio de um ataque de reingestão de clipe de voz. Registre a tentativa de acesso e dispare um alerta.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Política socrática | "Pergunte, não despeje" | O tutor faz uma pergunta condutora em vez de dar a resposta |
| Rastreamento bayesiano de conhecimento | "BKT" | Equações clássicas de modelo do aprendiz para probabilidade de domínio por conceito |
| FSRS | "Free Spaced Repetition Scheduler" | Agendador de repetição espaçada de 2024, superior ao SM-2 |
| Grafo curricular | "DAG de conceitos" | Neo4j de conceitos com arestas de pré-requisito |
| Memória episódica | "Log por interação" | Cada interação armazenada para recuperação posterior |
| Memória semântica | "Armazenamento de padrões aprendidos" | Erros e preferências compactados e promovidos da memória episódica |
| COPPA | "Lei de privacidade infantil" | Lei dos EUA que restringe a coleta de dados de crianças menores de 13 anos |

## Leitura complementar

- [Khanmigo (Khan Academy)](https://www.khanmigo.ai) — tutor de referência para educação básica
- [Duolingo Max](https://blog.duolingo.com/duolingo-max/) — tutor de referência para ensino de idiomas
- [Google LearnLM / Gemini for Education](https://blog.google/products-and-platforms/products/education/google-learnlm-gemini-generative-ai/) — modelo de referência hospedado
- [Quizlet Q-Chat](https://quizlet.com) — referência alternativa
- [Synthesis Tutor](https://www.synthesis.com) — referência de startup
- [Algoritmo FSRS](https://github.com/open-spaced-repetition/fsrs4anki) — agendador de repetição espaçada
- [Bayesian Knowledge Tracing](https://en.wikipedia.org/wiki/Bayesian_knowledge_tracing) — clássico de modelo do aprendiz
- [LiveKit Agents](https://github.com/livekit/agents) — stack de voz
