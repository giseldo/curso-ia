# Chatbots — De Baseados em Regras a Neurais e Agentes LLM

> O ELIZA respondia com correspondência de padrões. O DialogFlow mapeava intenções. O GPT respondia a partir dos pesos. O Claude executa ferramentas e verifica. Cada era resolveu a pior falha da anterior.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 13 (Question Answering), Fase 5 · 14 (Recuperação de Informação)
**Tempo:** ~75 minutos

## O problema

Um usuário diz "Quero alterar meu voo." O sistema precisa descobrir o que ele quer, quais informações estão faltando, como obtê-las e como concluir a ação. Então o usuário diz "espera, e se eu cancelar em vez disso?" e o sistema precisa lembrar o contexto, trocar de tarefa e preservar o estado.

Conversação é difícil para um sistema de ML. A entrada é aberta. A saída precisa ser coerente ao longo de muitos turnos. O sistema pode precisar agir no mundo (alterar um voo, cobrar um cartão). Cada passo errado é visível para o usuário.

As arquiteturas de chatbot passaram por quatro paradigmas, cada um introduzido porque o anterior falhava de forma muito visível. Esta lição os percorre em ordem. O cenário de produção em 2026 é um híbrido dos dois últimos.

## O conceito

![Evolução dos chatbots: baseado em regras → recuperação → neural → agente](../assets/chatbot.svg)

### O meio século roteirizado, 1950-2001

O primeiro paradigma não durou cinco anos. Durou cinquenta. Conhecer seu arco importa porque todo sistema nele é a mesma máquina — combinar entrada, emitir uma resposta pronta, atualizar um pouco de estado — e cinquenta anos adicionando regras a essa máquina nunca produziram o caso geral. Esse teto é o motivo pelo qual os paradigmas dois a quatro existem.

**1950.** Turing contorna "máquinas podem pensar?" propondo uma substituição operacional: se um interrogador não consegue distinguir a máquina de uma pessoa por teletipo, a questão filosófica é irrelevante. A conversação se torna o benchmark da área antes mesmo de a área ter um nome.

**1956.** O nome chega — um workshop de verão em Dartmouth cunha "inteligência artificial" com base na conjectura de que toda característica da inteligência "pode, em princípio, ser descrita com tanta precisão que uma máquina pode ser feita para simulá-la". A proposta prevê dois meses para progresso substancial.

**1966.** O ELIZA lança o truque de reflexão que você constrói no Passo 1: regras de decomposição extraem fragmentos da entrada, regras de remontagem os devolvem como perguntas. Cerca de 200 padrões no total, zero estado, zero compreensão — e os usuários confidenciavam nele mesmo assim. Weizenbaum passou o resto da carreira alarmado com quão pouca maquinaria foi necessária.

**1972.** O PARRY, construído em Stanford para modelar paranoia, adiciona a peça que faltava ao ELIZA: estado interno. Variáveis numéricas para medo, raiva e desconfiança são atualizadas a cada turno e controlam qual roteiro dispara em seguida, de modo que entradas idênticas produzem respostas diferentes dependendo da conversa até ali. Em um teste cego de transcrições, psiquiatras distinguiram o PARRY de pacientes humanos ao acaso. Ele é o ancestral direto do condicionamento de persona — um system prompt implementado como três floats. No mesmo ano, os dois bots foram apontados um para o outro pela ARPANET: um roteiro de terapeuta entrevistando uma máquina de estados de paranoia, a primeira conversa bot-a-bot em uma rede.

**1995.** O ALICE escala a receita do ELIZA com AIML, um dialeto XML para pares padrão-template. Aproximadamente 40.000 categorias escritas à mão, três vitórias no Prêmio Loebner. Ele provou a lei de escala dos sistemas baseados em regras: mais regras compram cobertura, nunca generalidade. Cada regra é um passivo que alguém precisa manter.

**2001.** O SmarterChild coloca a receita diante de 30 milhões de usuários de mensagens instantâneas e adiciona consultas de backend — clima, ações, horários de filmes — inseridas em templates. Olhando bem, é chamada de ferramentas (tool calling) vestindo um figurino de 2001: interpretar intenção, chamar um serviço, renderizar o resultado na resposta.

Cinquenta anos, um mecanismo, contagens crescentes de regras. O paradigma terminou não porque alguém o refutou, mas porque o custo de manutenção de máquinas de estado escritas à mão cresce linearmente com a cobertura, enquanto as expectativas dos usuários crescem com o que quer que tenham visto na semana passada.

```figure
chatbot-lineage
```

**Baseado em regras (ELIZA, AIML, DialogFlow).** Padrões criados manualmente correspondem à entrada do usuário e produzem respostas. Classificadores de intenção roteiam para fluxos predefinidos. Máquinas de estado de preenchimento de slots coletam informações obrigatórias. Funciona brilhantemente dentro do escopo estreito para o qual foi projetado. Falha imediatamente fora dele. Ainda é usado em domínios críticos de segurança (autenticação bancária, reserva de passagens aéreas) onde alucinação não é tolerada.

**Baseado em recuperação (Retrieval-based).** Um sistema estilo FAQ. Codifique cada par (enunciado, resposta). Em tempo de execução, codifique a mensagem do usuário e recupere a resposta armazenada mais próxima. Pense no recurso clássico "artigos semelhantes" do Zendesk. Lida com paráfrases melhor do que regras. Sem geração, logo sem alucinação.

**Neural (seq2seq).** Encoder-decoder treinado em logs de conversas. Gera respostas do zero. Fluente, mas propenso a saídas genéricas ("Eu não sei") e desvio factual. Nunca se mantém no tópico de forma confiável. O motivo pelo qual Google, Facebook e Microsoft tiveram chatbots decepcionantes em 2016-2019.

**Agentes LLM.** Um modelo de linguagem envolvido em um loop que planeja, chama ferramentas e verifica resultados. Não é um chatbot com um prompt longo. Um loop de agente: planejar → chamar ferramenta → observar resultado → decidir próximo passo. A fundamentação com recuperação primeiro (RAG) o impede de alucinar. Chamadas de ferramentas permitem que ele realmente faça coisas. Esta é a arquitetura de 2026.

Os quatro paradigmas não são substituições sequenciais. Um chatbot de produção em 2026 roteia por todos os quatro: baseado em regras para autenticação e ações destrutivas, recuperação para FAQ, geração neural para formulação natural, agente LLM para consultas abertas e ambíguas.

## Construa na prática

### Passo 1: correspondência de padrões baseada em regras

```python
import re


class RulePattern:
    def __init__(self, pattern, response_template):
        self.regex = re.compile(pattern, re.IGNORECASE)
        self.template = response_template


PATTERNS = [
    RulePattern(r"my name is (\w+)", "Nice to meet you, {0}."),
    RulePattern(r"i (need|want) (.+)", "Why do you {0} {1}?"),
    RulePattern(r"i feel (.+)", "Why do you feel {0}?"),
    RulePattern(r"(.*)", "Tell me more about that."),
]


def rule_based_respond(user_input):
    for pattern in PATTERNS:
        m = pattern.regex.match(user_input.strip())
        if m:
            return pattern.template.format(*m.groups())
    return "I don't understand."
```

ELIZA em 20 linhas. O truque de reflexão ("I feel sad" → "Why do you feel sad") é a demonstração canônica de psicoterapeuta de Weizenbaum 1966. Ainda instrutiva.

### Passo 2: baseado em recuperação (FAQ)

Este trecho ilustrativo requer `pip install sentence-transformers` (que puxa o torch). O `code/main.py` executável desta lição usa similaridade de Jaccard da stdlib, para que a lição rode sem dependências externas.

```python
from sentence_transformers import SentenceTransformer
import numpy as np


FAQ = [
    ("how do i reset my password", "Go to Settings > Security > Reset Password."),
    ("how do i cancel my order", "Go to Orders, find the order, click Cancel."),
    ("what is your return policy", "30-day returns on unused items, original packaging."),
]


encoder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
faq_questions = [q for q, _ in FAQ]
faq_embeddings = encoder.encode(faq_questions, normalize_embeddings=True)


def faq_respond(user_input, threshold=0.5):
    q_emb = encoder.encode([user_input], normalize_embeddings=True)[0]
    sims = faq_embeddings @ q_emb
    best = int(np.argmax(sims))
    if sims[best] < threshold:
        return None
    return FAQ[best][1]
```

A recusa baseada em limiar é a decisão de design principal. Se a melhor correspondência não for próxima o suficiente, retorne `None` e deixe o sistema escalar.

### Passo 3: geração neural (baseline)

Use um encoder-decoder pequeno ajustado para instruções (FLAN-T5) ou um modelo conversacional com fine-tuning. Inutilizável em produção por conta própria em 2026 (contradição, saída do tópico, absurdos factuais), mas roda dentro de sistemas híbridos para formulação natural. Modelos apenas decoder estilo DialoGPT precisam de separadores de turno explícitos e tratamento de EOS para produzir respostas coerentes; um pipeline text2text do FLAN-T5 funciona pronto para uso em um exemplo didático.

```python
from transformers import pipeline

chatbot = pipeline("text2text-generation", model="google/flan-t5-small")

response = chatbot("Respond politely to: Hi there!", max_new_tokens=40)
print(response[0]["generated_text"])
```

### Passo 4: loop de agente LLM

O formato de produção de 2026:

```python
def agent_loop(user_message, tools, llm, max_steps=5):
    history = [{"role": "user", "content": user_message}]
    for _ in range(max_steps):
        response = llm(history, tools=tools)
        tool_call = response.get("tool_call")
        if tool_call:
            tool_name = tool_call.get("name")
            args = tool_call.get("arguments")
            if not isinstance(tool_name, str) or tool_name not in tools:
                history.append({"role": "assistant", "tool_call": tool_call})
                history.append({"role": "tool", "name": str(tool_name), "content": f"error: unknown tool {tool_name!r}"})
                continue
            if not isinstance(args, dict):
                history.append({"role": "assistant", "tool_call": tool_call})
                history.append({"role": "tool", "name": tool_name, "content": f"error: arguments must be a dict, got {type(args).__name__}"})
                continue
            fn = tools[tool_name]
            result = fn(**args)
            history.append({"role": "assistant", "tool_call": tool_call})
            history.append({"role": "tool", "name": tool_name, "content": result})
        else:
            return response["content"]
    return "I could not complete the task in the step budget."
```

Três coisas para nomear. Ferramentas (tools) são funções chamáveis que o LLM pode invocar. O loop termina quando o LLM retorna uma resposta final em vez de uma chamada de ferramenta. O orçamento de passos evita loops infinitos em tarefas ambíguas.

A produção real adiciona: fundamentação com recuperação primeiro (injetar documentos relevantes antes de cada chamada ao LLM), guardrails (recusar ações destrutivas sem confirmação), observabilidade (registrar cada passo) e avaliações (verificações automatizadas de que o comportamento do agente permanece dentro da especificação).

### Passo 5: roteamento híbrido

```python
def hybrid_chat(user_input):
    if is_destructive_action(user_input):
        return structured_flow(user_input)

    faq_answer = faq_respond(user_input, threshold=0.6)
    if faq_answer:
        return faq_answer

    return agent_loop(user_input, tools, llm)


def is_destructive_action(text):
    danger_words = ["delete", "cancel", "charge", "refund", "transfer"]
    return any(w in text.lower() for w in danger_words)
```

O padrão: regras determinísticas para qualquer coisa destrutiva, recuperação para FAQs prontas, agentes LLM para todo o resto. É isso que vai para produção em sistemas de suporte ao cliente em 2026.

## Use na prática

A stack de 2026:

| Caso de uso | Arquitetura |
|-------------|-------------|
| Reservas, pagamento, autenticação | Máquinas de estado baseadas em regras + preenchimento de slots |
| FAQs de suporte ao cliente | Recuperação sobre respostas curadas |
| Chat de ajuda aberto | Agente LLM com RAG + chamadas de ferramentas |
| Ferramentas internas / assistentes de IDE | Agente LLM com chamadas de ferramentas (busca, leitura, escrita) |
| Chatbots companheiros / de personagens | LLM ajustado com system prompt de persona, recuperação em base de conhecimento |

Sempre use roteamento híbrido em produção. Nenhuma arquitetura única lida bem com todas as requisições. A própria camada de roteamento é tipicamente um pequeno classificador de intenções.

## Modos de falha que ainda vão para produção

- **Fabricação confiante.** O agente LLM afirma que concluiu uma ação que não concluiu. Mitigação: verificar resultados, registrar chamadas de ferramentas, nunca deixar o LLM afirmar que fez algo sem um retorno bem-sucedido da ferramenta.
- **Injeção de prompt (Prompt injection).** O usuário insere texto que sobrescreve o system prompt. Classificada como LLM01 no OWASP Top 10 for LLM Applications 2025. Dois tipos: injeção direta (colada no chat) e injeção indireta (escondida em documentos, e-mails ou saídas de ferramentas que o agente lê).

  As taxas de ataque variam por cenário. Taxas de sucesso medidas variam de ~0,5-8,5% entre modelos de fronteira em benchmarks gerais de uso de ferramentas e programação. Configurações específicas de alto risco (ataques adaptativos contra agentes de programação com IA, orquestração vulnerável) chegaram a ~84%. CVEs em produção incluem o EchoLeak (CVE-2025-32711, CVSS 9.3) — uma falha de exfiltração de dados zero-click no Microsoft 365 Copilot acionada por um e-mail controlado pelo atacante.

  Mitigações: tratar entrada do usuário como não confiável ao longo de todo o loop; sanitizar antes das chamadas de ferramentas; isolar saídas de ferramentas do prompt principal; usar o padrão Plan-Verify-Execute (PVE), onde o agente planeja primeiro e depois verifica cada ação contra esse plano antes de executar (isso impede que resultados de ferramentas injetem novas ações não planejadas); exigir confirmação do usuário para ações destrutivas; aplicar menor privilégio aos escopos das ferramentas.

  Nenhuma quantidade de engenharia de prompt elimina completamente esse risco. Camadas externas de defesa em tempo de execução (LLM Guard, validação por allowlist, detecção semântica de anomalias) são obrigatórias.
- **Desvio de escopo (Scope creep).** O agente sai da tarefa porque uma chamada de ferramenta retornou informações tangencialmente relacionadas. Mitigação: estreitar contratos das ferramentas; manter o system prompt focado; adicionar avaliações para taxa de saída da tarefa.
- **Loops infinitos.** O agente continua chamando a mesma ferramenta. Mitigação: orçamento de passos, deduplicação de chamadas de ferramentas, juiz LLM sobre "estamos progredindo?".
- **Esgotamento da janela de contexto.** Conversas longas empurram os turnos mais antigos para fora do contexto. Mitigação: resumir turnos mais antigos, recuperar turnos passados relevantes por similaridade ou usar um modelo de contexto longo.

## Entregue

Salve como `outputs/skill-chatbot-architect.md`:

```markdown
---
name: chatbot-architect
description: Design a chatbot stack for a given use case.
version: 1.0.0
phase: 5
lesson: 17
tags: [nlp, agents, chatbot]
---

Given a product context (user need, compliance constraints, available tools, data volume), output:

1. Architecture. Rule-based, retrieval, neural, LLM agent, or hybrid (specify which paths go where).
2. LLM choice if applicable. Name the model family (Claude, GPT-4, Llama-3.1, Mixtral). Match to tool-use quality and cost.
3. Grounding strategy. RAG sources, retrieval method (see lesson 14), tool contracts.
4. Evaluation plan. Task success rate, tool-call correctness, off-task rate, hallucination rate on held-out dialogs.

Refuse to recommend a pure-LLM agent for any destructive action (payments, account deletion, data modification) without a structured confirmation flow. Refuse to skip the prompt-injection audit if the agent has write access to anything.
```

## Exercícios

1. **Fácil.** Implemente o `rule_based_respond` acima com 10 padrões para um bot de pedidos de cafeteria. Teste casos extremos: pedidos duplos, modificações, cancelamento, intenção pouco clara.
2. **Médio.** Construa um híbrido de FAQ + fallback para LLM. 50 entradas de FAQ prontas para um produto SaaS, fallback para LLM com recuperação sobre o site de documentação. Meça a taxa de recusa e a acurácia em 100 perguntas reais de suporte.
3. **Difícil.** Implemente o loop de agente acima com três ferramentas (busca, leitura de dados do usuário, envio de e-mail). Execute uma avaliação com 50 cenários de teste incluindo tentativas de injeção de prompt. Relate a taxa de saída da tarefa, taxa de falha na tarefa e qualquer sucesso de injeção.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Intenção (Intent) | O que o usuário quer | Rótulo categórico (book_flight, reset_password). Roteado para um handler. |
| Slot | Uma informação | Parâmetro de que o bot precisa (data, destino). Preenchimento de slots é a sequência de perguntas. |
| RAG | Recuperação mais geração | Recuperar documentos relevantes e então fundamentar a resposta do LLM. |
| Chamada de ferramenta (Tool call) | Invocação de função | O LLM emite uma chamada estruturada com nome + argumentos. O runtime executa e retorna o resultado. |
| Loop de agente | Planejar, agir, verificar | Controlador que executa chamadas de LLM intercaladas com chamadas de ferramentas até a tarefa ser concluída. |
| Injeção de prompt (Prompt injection) | Usuário ataca o prompt | Entrada maliciosa que tenta sobrescrever o system prompt. |

## Leitura adicional

- [Turing (1950). Computing Machinery and Intelligence](https://academic.oup.com/mind/article/LIX/236/433/986238) — o artigo que tornou a conversação o benchmark da área.
- [Weizenbaum (1966). ELIZA — A Computer Program For the Study of Natural Language Communication](https://web.stanford.edu/class/cs124/p36-weizenabaum.pdf) — o artigo original de chatbot baseado em regras.
- [Colby, Weber, Hilf (1971). Artificial Paranoia](https://doi.org/10.1016/0004-3702(71)90002-6) — a arquitetura de variáveis afetivas do PARRY, o primeiro chatbot com estado.
- [Thoppilan et al. (2022). LaMDA: Language Models for Dialog Applications](https://arxiv.org/abs/2201.08239) — artigo tardio do Google sobre chatbot neural, logo antes dos agentes LLM assumirem.
- [Yao et al. (2022). ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) — o artigo que nomeou o padrão de loop de agente.
- [Anthropic's guide on building effective agents](https://www.anthropic.com/research/building-effective-agents) — orientação de produção de 2024 que ainda vale em 2026.
- [Greshake et al. (2023). Not what you've signed up for: Compromising Real-World LLM-Integrated Applications with Indirect Prompt Injection](https://arxiv.org/abs/2302.12173) — o artigo sobre injeção de prompt.
- [OWASP Top 10 for LLM Applications 2025 — LLM01 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) — o ranking que tornou a injeção de prompt a principal preocupação de segurança.
- [AWS — Securing Amazon Bedrock Agents against Indirect Prompt Injections](https://aws.amazon.com/blogs/machine-learning/securing-amazon-bedrock-agents-a-guide-to-safeguarding-against-indirect-prompt-injections/) — defesas práticas na camada de orquestração, incluindo Plan-Verify-Execute e fluxos de confirmação do usuário.
- [EchoLeak (CVE-2025-32711)](https://www.vectra.ai/topics/prompt-injection) — o CVE canônico de exfiltração de dados zero-click por injeção de prompt indireta. Caso de referência do porquê agentes com acesso de escrita precisam de defesas em tempo de execução.
