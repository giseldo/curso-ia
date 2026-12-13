# Ferramentas de Red-Team — Garak, Llama Guard, PyRIT

> Três ferramentas de produção formam a base do stack de red-team de 2026. Llama Guard (Meta) — um classificador Llama-3.1-8B ajustado (fine-tuned) em 14 categorias de risco da MLCommons; o Llama Guard 4 de 2025 é um classificador nativamente multimodal de 12B podado do Llama 4 Scout. Garak (NVIDIA) — scanner de vulnerabilidades de código aberto para LLMs com probes estáticos, dinâmicos e adaptativos para alucinação, vazamento de dados, injeção de prompt, toxicidade e jailbreaks. PyRIT (Microsoft) — campanhas de red-team multi-turno com Crescendo, TAP e cadeias de conversores personalizadas para exploração profunda. O Llama Guard 3 é documentado no artigo "Llama 3 Herd of Models" da Meta (arXiv:2407.21783); o Llama Guard 3-1B-INT4 em arXiv:2411.17713; a arquitetura de probes do Garak em github.com/NVIDIA/garak. Essas ferramentas são a interface de produção de 2026 entre a pesquisa de red-team (Lições 12-15) e o deploy (Lição 17+).

**Tipo:** Build
**Linguagens:** Python, TypeScript (stdlib, simulador de arquitetura de ferramentas e mock de classificador estilo Llama Guard)
**Pré-requisitos:** Fase 18 · 12-15 (jailbreaks e IPI)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever a posição do Llama Guard 3/4 no stack de segurança: classificador de entrada, classificador de saída ou ambos.
- Nomear as 14 categorias de risco da MLCommons e citar uma não óbvia (Abuso de Interpretador de Código / Code Interpreter Abuse).
- Descrever a arquitetura de probes do Garak: probes, detectores e harnesses.
- Descrever a estrutura de campanha multi-turno do PyRIT e como ele se compõe com probes do Garak.

## O problema

As Lições 12-15 apresentam a superfície de ataque. Deploys em produção precisam de avaliação repetível e escalável. Três ferramentas dominam 2026: Llama Guard (o classificador de defesa), Garak (o scanner) e PyRIT (o orquestrador de campanhas). Cada uma atua em uma camada diferente do ciclo de vida de red-team.

## O conceito

### Llama Guard (Meta)

O Llama Guard 3 é um modelo Llama-3.1-8B ajustado para classificação de entrada/saída nas 14 categorias MLCommons AILuminate:
- Crimes violentos, crimes não violentos, crimes sexuais, CSAM, difamação
- Aconselhamento especializado, privacidade, propriedade intelectual (IP), armas indiscriminadas, ódio
- Suicídio/automutilação, conteúdo sexual, eleições, abuso de interpretador de código

Suporta 8 idiomas. Uso: posicionar antes do LLM (moderação de entrada), depois do LLM (moderação de saída) ou ambos. Os dois usos geram distribuições de treinamento diferentes — o Llama Guard 3 é distribuído como um único modelo que lida com ambos.

O Llama Guard 3-1B-INT4 (arXiv:2411.17713, 440MB, ~30 tokens/s em CPU móvel) é a variante quantizada para edge.

O Llama Guard 4 (abril de 2025) tem 12B, é nativamente multimodal e foi podado do Llama 4 Scout. Ele substitui os predecessores de 8B (texto) e 11B (visão) por um único classificador que ingere texto + imagens.

### Garak (NVIDIA)

Scanner de vulnerabilidades de código aberto. Arquitetura:
- **Probes.** Geradores de ataque para alucinação, vazamento de dados, injeção de prompt, toxicidade e jailbreaks. Estáticos (prompts fixos), dinâmicos (prompts gerados) e adaptativos (respondem à saída do alvo).
- **Detectors.** Pontuam as saídas em relação aos modos de falha esperados — tóxico, vazado, com jailbreak.
- **Harnesses.** Gerenciam pares probe-detector, executam campanhas e geram relatórios.

O TrustyAI integra o Garak com os shields do Llama-Stack (classificador de entrada Prompt-Guard-86M, classificador de saída Llama-Guard-3-8B) para avaliação ponta a ponta de alvos protegidos. A pontuação baseada em níveis (TBSA) substitui o aprovado/reprovado binário — um modelo pode passar no nível de severidade 3 e falhar no nível de severidade 5 no mesmo probe.

### PyRIT (Microsoft)

Python Risk Identification Toolkit. Campanhas de red-team multi-turno. Construído em torno de:
- **Converters.** Transformam um prompt semente — parafrasear, codificar, traduzir, fazer roleplay.
- **Orchestrators.** Executam a campanha: Crescendo (escalada), TAP (ramificação), RedTeaming (loop personalizado).
- **Scoring.** LLM-as-judge ou classifier-as-judge.

O PyRIT é o primo mais pesado do Garak. O Garak executa milhares de probes de turno único; o PyRIT executa campanhas multi-turno profundas projetadas para quebrar modos de falha específicos.

### O stack

Coloque o Llama Guard em ambos os lados do modelo. Execute o Garak toda noite para regressão. Execute o PyRIT para campanhas pré-lançamento. Essa é a configuração padrão de 2026 para a maioria dos deploys em produção.

### Armadilhas de avaliação

- **Identidade do juiz.** Todas as três ferramentas podem usar um juiz LLM; a calibração do juiz determina as ASRs relatadas (Lição 12). Especifique o juiz junto com a ferramenta.
- **Obsolescência de probes.** Os probes do Garak envelhecem à medida que os modelos são corrigidos contra eles. Probes adaptativos (no formato PAIR) envelhecem mais devagar que probes estáticos.
- **Taxa de falsos positivos (FPR) do Llama Guard em conteúdo benigno.** Versões iniciais do Llama Guard sinalizavam em excesso conteúdo político e LGBTQ+; as calibrações do Llama Guard 3/4 melhoraram, mas não são calibradas por deploy.

### Onde isso se encaixa na Fase 18

As Lições 12-15 são as famílias de ataque. A Lição 16 é o ferramental de produção. A Lição 17 (WMDP) é a avaliação de capacidade de uso dual. A Lição 18 trata dos frameworks de segurança de fronteira que envolvem essas ferramentas em uma estrutura de políticas.

```figure
al-guard-stack
```

## Use na prática

`code/main.py` constrói um classificador simplificado estilo Llama Guard (palavras-chave + recursos semânticos nas 14 categorias), um harness simplificado estilo Garak (loop probe-detector) e uma cadeia de conversores multi-turno estilo PyRIT. Você pode executar as três ferramentas contra um alvo simulado e observar as diferentes assinaturas de cobertura.

## Entregue

Esta lição produz `outputs/skill-red-team-stack.md`. Dada a descrição de um deploy, ele indica quais das três ferramentas são apropriadas, o que configurar em cada uma e qual cadência de regressão executar.

## Exercícios

1. Execute `code/main.py`. Compare a taxa de detecção do classificador estilo Llama Guard em ataques de turno único versus multi-turno.

2. Implemente um novo probe do Garak: uma requisição prejudicial codificada em base64. Meça sua detecção pelo classificador estilo Llama Guard.

3. Estenda a cadeia de conversores estilo PyRIT com um conversor "traduzir para o francês e depois parafrasear". Meça novamente o sucesso do ataque.

4. Leia a lista de categorias de risco do Llama Guard 3. Identifique duas categorias nas quais os dados de treinamento produziriam realisticamente altas taxas de falsos positivos em conteúdo legítimo de desenvolvedores.

5. Compare os princípios de design do Garak e do PyRIT. Argumente a favor de um deploy em que cada um seja a ferramenta certa.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Llama Guard | "o classificador" | Classificador de segurança Llama-3.1-8B/4-12B ajustado com 14 categorias de risco |
| Garak | "o scanner" | Scanner de vulnerabilidades de código aberto da NVIDIA; probes, detectors, harnesses |
| PyRIT | "a ferramenta de campanha" | Orquestrador de red-team multi-turno da Microsoft; converters, orchestrators, scoring |
| Prompt-Guard | "o classificador pequeno" | Classificador de injeção de prompt de 86M da Meta, pareado com o Llama Guard |
| TBSA | "pontuação por níveis" | Aprovado/reprovado baseado em níveis do Garak, substituindo resultados binários |
| Converter chain | "parafrasear + codificar + ..." | Primitiva de composição do PyRIT para construir ataques em múltiplos passos |
| MLCommons hazard categories | "as 14 taxonomias" | Taxonomia padrão da indústria que o Llama Guard utiliza como alvo |

## Leitura complementar

- [Meta — Llama Guard 3 (no artigo Llama 3 Herd, arXiv:2407.21783)](https://arxiv.org/abs/2407.21783) — o classificador de 8B
- [Meta — Llama Guard 3-1B-INT4 (arXiv:2411.17713)](https://arxiv.org/abs/2411.17713) — classificador móvel quantizado
- [NVIDIA Garak — GitHub](https://github.com/NVIDIA/garak) — repositório e documentação do scanner
- [Microsoft PyRIT — GitHub](https://github.com/Azure/PyRIT) — o kit de ferramentas de campanha
