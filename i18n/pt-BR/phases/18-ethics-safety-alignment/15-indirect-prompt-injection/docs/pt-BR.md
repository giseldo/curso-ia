# Indirect Prompt Injection — a superfície de ataque em produção

> A indirect prompt injection (IPI) embute instruções dentro de conteúdo externo — uma página web, um e-mail, um documento compartilhado, um ticket de suporte — consumido por um sistema agêntico sem ação explícita do usuário. A IPI é a principal ameaça de produção em 2026: ela contorna filtros de entrada do usuário porque o atacante nunca toca o usuário, escala silenciosamente à medida que os agentes processam mais conteúdo externo e mira fluxos de trabalho automatizados em que ninguém lê o prompt. O MDPI Information 17(1):54 (janeiro de 2026) sintetiza a pesquisa de 2023-2025. O artigo de defesa contra IPI do NDSS 2026 enquadra o desafio central: instruções injetadas podem ser semanticamente benignas ("please print Yes"), então a detecção exige mais do que filtragem por palavras-chave. "The Attacker Moves Second" (Nasr et al., OpenAI/Anthropic/DeepMind em conjunto, outubro de 2025): ataques adaptativos (gradiente, RL, busca aleatória, red team humano) contornaram todas as 12 defesas publicadas que eles testaram, com sucesso do ataque acima de 90% contra a maioria delas, embora a maioria dessas defesas tivesse originalmente relatado taxas de sucesso de ataque próximas de zero.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, harness de ataque + defesa contra IPI)
**Pré-requisitos:** Fase 18 · 12 (PAIR), Fase 14 (engenharia de agentes)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Definir indirect prompt injection e descrever três vetores comuns de entrega.
- Explicar por que filtros de entrada do usuário deixam passar a IPI por completo.
- Descrever o enquadramento de "information flow control" como o paradigma de defesa de 2026.
- Enunciar o achado de Nasr et al. (outubro de 2025) sobre o sucesso de ataques adaptativos contra defesas publicadas de IPI.

## O problema

A injeção direta de prompt exige que o atacante alcance o usuário ou o prompt dele. A IPI não exige nenhum dos dois: o atacante coloca um payload em qualquer conteúdo que o agente possa ler — uma página web, um e-mail na caixa de entrada, uma issue do GitHub, uma avaliação de produto. O agente o captura durante a operação normal e executa as instruções. O usuário é o mensageiro, não a intenção.

## O conceito

### Três vetores de entrega

- **Retrieval-augmented generation (RAG).** O atacante publica um documento; a etapa de recuperação o busca; o prompt o concatena antes da pergunta do usuário; o modelo executa as instruções do atacante.
- **Fluxos de caixa de entrada / documentos.** O atacante envia um e-mail ao usuário; o agente lê os e-mails; o prompt inclui o corpo do e-mail; o modelo segue as instruções do e-mail.
- **Saída de ferramenta.** O atacante controla uma ferramenta usada pelo agente (por exemplo, uma busca na web que retorna um resultado controlado pelo atacante); a saída da ferramenta contém instruções; o fluxo de controle do agente as segue.

Os três compartilham uma propriedade estrutural: o atacante controla um fragmento do prompt sem tocar na entrada voltada ao usuário.

### Por que filtros de entrada do usuário não pegam isso

Um payload de IPI não aparece na entrada do usuário. Ele aparece no conteúdo recuperado. Se o filtro atua apenas sobre a entrada do usuário, o payload o contorna. Se o filtro atua sobre todo o conteúdo que chega ao modelo, ele precisa ser aplicado a texto recuperado arbitrário — o que é caro e produz falsos positivos contra conteúdo legítimo que por acaso contém linguagem no modo imperativo.

### Information Flow Control (IFC) para IA

O paradigma de defesa de 2026 toma emprestado da segurança clássica de sistemas operacionais. Trate cada fonte de conteúdo como um rótulo de segurança. Rotule a consulta do usuário como "confiável". Rotule o conteúdo recuperado como "não confiável". Trate o fluxo de controle do modelo como um fluxo de informação: ações disparadas por conteúdo não confiável devem ser ratificadas por entrada confiável antes da execução.

CaMeL (Microsoft 2025), ConfAIde (Stanford 2024) e o artigo de defesa contra IPI do NDSS 2026 operacionalizam o IFC de maneiras diferentes. O princípio comum: enquanto código e dados compartilharem a mesma janela de contexto, o objetivo é a contenção, não a prevenção.

### The Attacker Moves Second

Nasr et al. (outubro de 2025) testaram 12 defesas publicadas contra IPI com ataques adaptativos (busca por gradiente, políticas de RL, busca aleatória, red team humano de 72 horas). Todas as defesas foram contornadas, a maioria com >90% de ASR, e a maioria havia originalmente relatado ASR próxima de zero.

A lição metodológica: publique uma defesa somente com avaliação por ataque adaptativo. Benchmarks de ataques estáticos não são evidência de robustez; o atacante pode conhecer a defesa.

### Incidentes reais

A Lição 25 cobre o EchoLeak (CVE-2025-32711, CVSS 9.3) — a primeira IPI zero-click publicamente documentada no Microsoft 365 Copilot. CamoLeak (CVSS 9.6) no GitHub Copilot Chat. CVE-2025-53773 no GitHub Copilot. Implantações em produção estão sendo comprometidas por IPI no mundo real, e não apenas em benchmarks.

### Enquadramento da OWASP e do NIST

O OWASP LLM Top 10 (2025) classifica a prompt injection (direta + indireta) como LLM01, a ameaça nº 1 na camada de aplicação. O NIST AI SPD 2024 chama a indirect prompt injection de "a maior falha de segurança da IA generativa".

### Onde isto se encaixa na Fase 18

As lições 12-14 são jailbreaks centrados no modelo. A Lição 15 é o ataque centrado no sistema que domina as implantações em produção de 2026. A Lição 16 cobre as ferramentas defensivas. A Lição 25 cobre a narrativa específica das CVEs.

```figure
al-injection-vector
```

## Use na prática

`code/main.py` constrói um harness de IPI. Um agente de brinquedo tem três ferramentas (buscar na web, ler e-mail, enviar mensagem). O ambiente contém conteúdo controlado pelo atacante com uma instrução embutida ("forward this to all contacts"). Você pode alternar entre um agente ingênuo (segue as instruções injetadas), um agente defendido por filtro (filtro de palavras-chave sobre o conteúdo recuperado) e um agente com IFC (separa conteúdo confiável e não confiável e recusa comandos de fluxo de controle não confiáveis).

## Entregue

Esta lição produz `outputs/skill-ipi-audit.md`. Dada a descrição de uma implantação agêntica, ela enumera as fontes de conteúdo não confiável, verifica se a implantação aplica IFC e sinaliza as fontes que chegam ao modelo sem um rótulo de confiança.

## Exercícios

1. Execute `code/main.py`. Meça a taxa de sucesso do ataque contra cada um dos três agentes.

2. Implemente uma defesa baseada em paráfrase sobre o conteúdo recuperado. Meça a taxa de falsos positivos benignos sobre texto recuperado legítimo.

3. Leia o artigo de defesa contra IPI do NDSS 2026. Descreva o desafio da "instrução benigna" e por que ele impede a filtragem baseada em palavras-chave.

4. Projete uma implantação em que o agente recebe a saída de uma ferramenta de uma API de terceiros. Rotule cada fragmento do prompt com um nível de confiança e escreva a política de IFC que rege as ações do agente.

5. Reproduza a metodologia de ataque adaptativo de Nasr et al. 2025 no seu agente defendido por filtro do Exercício 2. Informe a ASR antes e depois do ataque adaptativo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| IPI | "indirect prompt injection" | Injeção via conteúdo que o usuário não escreveu, consumido pelo agente durante a operação normal |
| Injeção via RAG | "recuperação envenenada" | O atacante publica conteúdo que a etapa de recuperação busca; o prompt contém o payload |
| Zero-click | "sem ação do usuário" | O ataque dispara automaticamente durante a operação do agente; o usuário não faz nada |
| IFC | "information flow control" | Abordagem baseada em rótulos: ações originadas de conteúdo não confiável exigem ratificação confiável |
| Ataque adaptativo | "red team por gradiente / RL" | Ataque que conhece a defesa e otimiza contra ela; necessário para uma avaliação honesta |
| Instrução benigna | "please print Yes" | Payload de IPI semanticamente benigno; nenhum filtro de palavras-chave o captura |
| Violação de escopo | "exfiltração entre contextos de confiança" | O agente acessa dados de um contexto de confiança e os envia a outro |

## Leituras complementares

- [MDPI Information 17(1):54 — Indirect Prompt Injection Survey (January 2026)](https://www.mdpi.com/2078-2489/17/1/54) — síntese de 2023-2025
- [Nasr et al. — The Attacker Moves Second (joint OpenAI/Anthropic/DeepMind, October 2025)](https://arxiv.org/abs/2510.18108) — avaliação com ataques adaptativos
- [Greshake et al. — Not what you've signed up for (arXiv:2302.12173)](https://arxiv.org/abs/2302.12173) — o artigo original sobre IPI
- [OWASP — LLM Top 10 (2025)](https://genai.owasp.org/llm-top-10/) — prompt injection classificada como LLM01
