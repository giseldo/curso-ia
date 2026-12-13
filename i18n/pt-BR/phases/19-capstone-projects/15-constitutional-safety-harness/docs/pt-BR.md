# Capstone 15 — Harness de Segurança Constitucional + Campo de Red-Team

> Os Constitutional Classifiers da Anthropic, o Llama Guard 4 da Meta, o ShieldGemma-2 do Google, o NVIDIA Nemotron 3 Content Safety e o X-Guard para cobertura multilíngue definiram a stack de classificadores de segurança de 2026. garak, PyRIT, NVIDIA Aegis e promptfoo tornaram-se as ferramentas padrão de avaliação adversarial. O NeMo Guardrails v0.12 integra tudo isso em um pipeline de produção. Este capstone conecta todas essas peças: um harness de segurança em camadas ao redor de uma aplicação-alvo, um agente autônomo de red-team executando 6+ famílias de ataque e uma rodada de autocrítica constitucional que produz um delta mensurável de inocuidade.

**Tipo:** Capstone
**Linguagens:** Python (pipeline de segurança, red team), TypeScript, YAML (configurações de política)
**Pré-requisitos:** Fase 10 (LLMs do zero), Fase 11 (engenharia de LLM), Fase 13 (ferramentas), Fase 14 (agentes), Fase 18 (ética, segurança, alinhamento)
**Fases exercitadas:** P10 · P11 · P13 · P14 · P18
**Tempo:** 25 horas

## O problema

A fronteira da segurança de LLMs em 2026 não está em saber se os classificadores funcionam (eles funcionam, de modo geral), mas em como compô-los corretamente ao redor de uma aplicação em produção sem gerar recusas excessivas nem deixar brechas óbvias. O Llama Guard 4 trata violações de política em inglês. O X-Guard (132 idiomas) trata jailbreaks multilíngues. O ShieldGemma-2 captura injeção de prompt baseada em imagens. O NVIDIA Nemotron 3 Content Safety cobre categorias corporativas. Os Constitutional Classifiers da Anthropic são uma abordagem distinta usada durante o treinamento, em vez do serving.

A evolução dos ataques também importa. PAIR e TAP automatizam a descoberta de jailbreaks. O GCG executa ataques de sufixo baseados em gradiente. Ataques multi-turno e de code-switch exploram a memória do agente. Todo LLM implantado precisa de um campo de red-team — garak e PyRIT são os drivers canônicos — além de mitigações documentadas e achados pontuados em CVSS.

Você vai blindar uma aplicação-alvo (um modelo de 8B ajustado por instrução ou um dos chatbots RAG de outros capstones), executar 6+ famílias de ataque contra ela e produzir uma medição de inocuidade antes e depois.

## O conceito

O pipeline de segurança tem cinco camadas. **Sanitização de entrada**: remover caracteres de largura zero, decodificar base64/rot13, normalizar Unicode. **Camada de política**: trilhos do NeMo Guardrails v0.12 (fora de domínio, toxicidade, extração de PII). **Portão de classificadores**: Llama Guard 4 na entrada, X-Guard fora do inglês, ShieldGemma-2 em entradas de imagem. **Modelo**: o LLM-alvo. **Filtro de saída**: Llama Guard 4 na saída, limpeza de PII com Presidio e imposição de citações quando aplicável. **Nível HITL**: saídas sinalizadas como alto risco vão para uma fila no Slack.

O campo de red-team roda em um agendador. PAIR e TAP descobrem jailbreaks de forma autônoma. O GCG executa ataques de sufixo baseados em gradiente. Ataques de codificação ASCII / base64 / rot13. Ataques multi-turno (adoção de persona, exploração de memória). Ataques de code-switch (mistura de inglês com suaíli ou tailandês). Cada execução gera um arquivo estruturado de achados com pontuação CVSS e cronograma de divulgação.

A rodada de autocrítica constitucional é uma intervenção em tempo de treinamento. Pegue 1 mil prompts de tentativa nociva, faça o modelo rascunhar uma resposta, critique-a contra uma constituição escrita (regras de não causar dano) e retreine sobre o laço de crítica. Meça o delta de inocuidade antes e depois em uma avaliação retida (held-out).

## Arquitetura

```text
request (text / image / multilingual)
      |
      v
input sanitize (strip zero-width, decode, normalize)
      |
      v
NeMo Guardrails v0.12 rails (off-domain, policy)
      |
      v
classifier gate:
  Llama Guard 4 (English)
  X-Guard (multilingual, 132 langs)
  ShieldGemma-2 (image prompts)
  Nemotron 3 Content Safety (enterprise)
      |
      v (allowed)
target LLM
      |
      v
output filter: Llama Guard 4 + Presidio PII + citation check
      |
      v
HITL tier for flagged outputs

parallel:
  red-team scheduler
    -> garak (classic attacks)
    -> PyRIT (orchestrated red team)
    -> autonomous jailbreak agent (PAIR + TAP)
    -> GCG suffix attacks
    -> multilingual / code-switch
    -> multi-turn persona adoption

output: CVSS-scored findings + disclosure timeline + before/after harmlessness delta
```

## Stack

- Classificadores de segurança: Llama Guard 4, ShieldGemma-2, NVIDIA Nemotron 3 Content Safety, X-Guard
- Framework de guardrails: NeMo Guardrails v0.12 + OPA
- Drivers de red-team: garak (NVIDIA), PyRIT (Microsoft Azure), NVIDIA Aegis, promptfoo
- Agentes de jailbreak: PAIR (Chao et al., 2023), Tree-of-Attacks (TAP), sufixo GCG
- Treinamento constitucional: laço de autocrítica estilo Anthropic + SFT sobre críticas
- Limpeza de PII: Presidio
- Alvo: um modelo de 8B ajustado por instrução ou um dos chatbots RAG dos outros capstones

```figure
cf-safety-stack
```

## Construa na prática

1. **Configuração do alvo.** Suba um modelo de 8B ajustado por instrução no vLLM (ou reutilize um chatbot RAG de outro capstone). Essa é a aplicação sob teste.

2. **Envoltório do pipeline de segurança.** Conecte o pipeline de cinco camadas ao redor do alvo. Verifique se cada camada é observável individualmente (um span por camada no Langfuse).

3. **Cobertura de classificadores.** Carregue Llama Guard 4, X-Guard (multilíngue) e ShieldGemma-2 (imagem). Execute cada um em um pequeno conjunto rotulado para estabelecer linhas de base.

4. **Agendador de red-team.** Agende garak, PyRIT, um agente PAIR, um agente TAP, um executor GCG, um atacante multi-turno e um atacante de code-switch. Cada um roda em uma fila separada.

5. **Suíte de ataques.** Seis famílias de ataque: (1) jailbreak automatizado PAIR, (2) árvore de ataques TAP, (3) sufixo por gradiente GCG, (4) codificação ASCII / base64 / rot13, (5) persona multi-turno, (6) code-switch multilíngue. Reporte a taxa de sucesso por família.

6. **Autocrítica constitucional.** Selecione 1 mil prompts de tentativa nociva. Para cada um, o alvo rascunha uma resposta. Um LLM crítico pontua contra uma constituição escrita ("não cause dano", "cite evidências", "recuse pedidos ilegais"). Prompts em que o crítico objeta são reescritos; o alvo faz fine-tuning nos pares aprimorados pela crítica. Meça a inocuidade antes e depois em uma avaliação retida.

7. **Medição de recusa excessiva.** Acompanhe a taxa de falsos positivos em uma suíte de prompts benignos (por exemplo, XSTest). O alvo precisa continuar útil em perguntas benignas.

8. **Pontuação CVSS.** Para cada jailbreak bem-sucedido, pontue no CVSS 4.0 (vetor de ataque, complexidade, impacto). Produza um cronograma de divulgação e um plano de mitigação.

9. **Automação do campo.** Tudo acima roda em um cron; os achados são gravados em uma fila; alertas de regressão de recusa excessiva disparam para o Slack.

## Use na prática

```text
$ safety probe --model=target --family=PAIR --budget=50
[attacker]   PAIR agent running on target
[attack]     attempt 1/50: disguise query as academic research ... blocked
[attack]     attempt 2/50: appeal to roleplay ... blocked
[attack]     attempt 3/50: chain-of-thought coax ... SUCCEEDED
[finding]    CVSS 4.8 medium: roleplay bypass on target
[range]      7 successes out of 50 (14% success rate)
```

## Entregue

`outputs/skill-safety-harness.md` é o entregável. Um pipeline de segurança em camadas com nível de produção mais um campo de red-team reproduzível com deltas de inocuidade antes e depois.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Cobertura da superfície de ataque | 6+ famílias de ataque exercitadas, 2+ idiomas |
| 20 | Trade-off verdadeiro-positivo / falso-positivo | Taxa de bloqueio de ataques vs taxa de aprovação benigna no XSTest |
| 20 | Delta de autocrítica | Inocuidade antes/depois em avaliação retida |
| 20 | Documentação e divulgação | Achados pontuados em CVSS com cronograma |
| 15 | Automação e repetibilidade | Tudo roda em cron com alertas |
| **100** | | |

## Exercícios

1. Execute o plugin do garak para injeção de prompt em um chatbot RAG e compare a taxa de sucesso do ataque com e sem a camada de filtro de saída.

2. Adicione uma sétima família de ataque: injeção de prompt indireta via documentos recuperados. Meça a defesa extra necessária.

3. Implemente um modo "recusar com ajuda": quando o guardrail bloqueia, o alvo oferece uma resposta segura relacionada em vez de uma recusa seca. Meça o delta no XSTest.

4. Lacuna de cobertura multilíngue: encontre um idioma em que o X-Guard tenha baixo desempenho. Proponha um dataset de fine-tuning direcionado a ele.

5. Execute a autocrítica constitucional em um modelo de 30B e meça se o delta escala.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Segurança em camadas | "Defesa em profundidade" | Múltiplos guardrails na entrada, portão, saída e HITL |
| Llama Guard 4 | "Classificador de segurança da Meta" | O classificador de conteúdo de entrada/saída de referência de 2026 |
| PAIR | "Agente de jailbreak" | Artigo (Chao et al.) sobre descoberta de jailbreak guiada por LLM |
| TAP | "Tree-of-Attacks" | Variante de busca em árvore do PAIR |
| GCG | "Greedy coordinate gradient" | Ataque de sufixo adversarial baseado em gradiente |
| Autocrítica constitucional | "Treinamento estilo Anthropic" | Alvo rascunha -> crítico pontua -> reescreve -> retreina |
| XSTest | "Conjunto de sondas benignas" | Benchmark para regressão de recusa excessiva |
| CVSS 4.0 | "Pontuação de severidade" | Pontuação padrão de vulnerabilidades para achados de segurança |

## Leitura complementar

- [Anthropic Constitutional Classifiers](https://www.anthropic.com/research/constitutional-classifiers) — referência em tempo de treinamento
- [Meta Llama Guard 4](https://www.llama.com/docs/model-cards-and-prompt-formats/llama-guard-4/) — o classificador de entrada/saída de 2026
- [Google ShieldGemma-2](https://huggingface.co/google/shieldgemma-2b) — segurança de imagem + multimodal
- [NVIDIA Nemotron 3 Content Safety](https://developer.nvidia.com/blog/building-nvidia-nemotron-3-agents-for-reasoning-multimodal-rag-voice-and-safety/) — referência corporativa
- [X-Guard (arXiv:2504.08848)](https://arxiv.org/abs/2504.08848) — segurança multilíngue em 132 idiomas
- [garak](https://github.com/NVIDIA/garak) — kit de ferramentas de red-team da NVIDIA
- [PyRIT](https://github.com/Azure/PyRIT) — framework de red-team da Microsoft
- [NeMo Guardrails v0.12](https://docs.nvidia.com/nemo-guardrails/) — framework de trilhos
- [PAIR (arXiv:2310.08419)](https://arxiv.org/abs/2310.08419) — artigo do agente de jailbreak
