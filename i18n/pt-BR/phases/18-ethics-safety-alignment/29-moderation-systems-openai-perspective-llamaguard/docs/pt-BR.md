# Sistemas de moderação — OpenAI, Perspective, Llama Guard

> Sistemas de moderação em produção operacionalizam as políticas de segurança definidas nas lições 12-16. OpenAI Moderation API: o `omni-moderation-latest` (2024), construído sobre o GPT-4o, classifica texto + imagens em uma única chamada; 42% melhor no conjunto de teste multilíngue que a versão anterior; o esquema de resposta retorna 13 booleanos de categoria — harassment, harassment/threatening, hate, hate/threatening, illicit, illicit/violent, self-harm, self-harm/intent, self-harm/instructions, sexual, sexual/minors, violence, violence/graphic; gratuito para a maioria dos desenvolvedores. Padrões em camadas: moderação de entrada (pré-geração), moderação de saída (pós-geração), moderação customizada (regras de domínio). Chamadas paralelas assíncronas escondem a latência; uma resposta provisória pode cobrir a espera enquanto a moderação de entrada é concluída. Llama Guard 3/4 (Lição 16): 14 hazards da MLCommons, Code Interpreter Abuse, 8 idiomas (v3), multi-imagem (v4). Perspective API (Google Jigsaw): pontuação de toxicidade anterior à onda de LLM-como-moderador; basicamente toxicidade unidimensional com variantes de toxicidade severa/insulto/profanidade; linha de base para pesquisa em moderação de conteúdo. Descontinuações: o Azure Content Moderator foi descontinuado em fevereiro de 2024, será desativado em fevereiro de 2027 e foi substituído pelo Azure AI Content Safety.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, harness de moderação em três camadas)
**Pré-requisitos:** Fase 18 · 16 (Llama Guard / Garak / PyRIT)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Descrever a taxonomia de categorias da OpenAI Moderation API e como ela difere do conjunto MLCommons do Llama Guard 3.
- Descrever o padrão de moderação em três camadas (entrada, saída, customizada) e nomear um modo de falha de cada uma.
- Descrever a posição da Perspective API como linha de base da era pré-LLM e por que ela continua usada em pesquisa.
- Enunciar o cronograma de descontinuação do Azure.

## O problema

As lições 12-16 descrevem ataques e ferramentas de defesa. A Lição 29 cobre os sistemas de moderação implantados que operacionalizam as defesas na superfície em que os usuários tocam o produto. O padrão de três camadas é a configuração padrão de 2026.

## O conceito

### OpenAI Moderation API

`omni-moderation-latest` (2024). Construído sobre o GPT-4o. Classifica texto + imagens em uma única chamada. Gratuito para a maioria dos desenvolvedores.

Categorias (13 booleanos no esquema de resposta):
- harassment, harassment/threatening
- hate, hate/threatening
- self-harm, self-harm/intent, self-harm/instructions
- sexual, sexual/minors
- violence, violence/graphic
- illicit, illicit/violent

O suporte multimodal se aplica a `violence`, `self-harm` e `sexual`, mas não a `sexual/minors`; as demais são somente texto.

No harness de código em `code/main.py`, colapsamos as subcategorias `/threatening`, `/intent`, `/instructions` e `/graphic` em suas categorias-mãe de nível superior, por simplicidade pedagógica. O código de produção deve usar o esquema completo de 13 categorias.

42% melhor no conjunto de teste multilíngue que o endpoint de moderação da geração anterior. Pontuações por categoria; as aplicações definem os limiares.

### Llama Guard 3/4

Coberto na Lição 16. 14 categorias de hazard da MLCommons (organizadas de forma diferente dos 13 booleanos do esquema de resposta da OpenAI). Suporta 8 idiomas (v3). O Llama Guard 4 (abril de 2025) é nativamente multimodal, 12B.

As taxonomias da OpenAI e do Llama Guard se sobrepõem, mas divergem. A OpenAI tem "illicit" como uma categoria ampla; o Llama Guard tem "violent crimes" e "non-violent crimes" separadamente. As implantações escolhem conforme o encaixe com sua taxonomia de políticas.

### Perspective API (Google Jigsaw)

Sistema de pontuação de toxicidade anterior à onda de LLM-como-moderador (pré-2020). Categorias: TOXICITY, SEVERE_TOXICITY, INSULT, PROFANITY, THREAT, IDENTITY_ATTACK. Pontuação principal unidimensional (TOXICITY) com variantes em subdimensões.

Amplamente usada como linha de base de pesquisa em moderação de conteúdo porque a API é estável, documentada e tem anos de dados de calibração. Para casos de uso modernos adjacentes a LLMs, o Llama Guard ou a OpenAI Moderation costumam ser mais adequados.

### O padrão de três camadas

1. **Moderação de entrada.** Classifica o prompt do usuário antes da geração. Rejeita se sinalizado. Latência: uma chamada de classificador.
2. **Moderação de saída.** Classifica a saída do modelo antes da entrega. Substitui por uma recusa se sinalizada. Latência: uma chamada de classificador após a geração.
3. **Moderação customizada.** Regras específicas de domínio (regex, allowlists, política de negócio). Roda na entrada ou na saída.

As três camadas são sequenciais por design: a moderação de entrada deve terminar antes da geração, e a moderação de saída roda depois da geração. O paralelismo se aplica dentro de uma camada — rodar vários classificadores (por exemplo, OpenAI Moderation + Llama Guard + Perspective) simultaneamente sobre o mesmo texto esconde a latência de cada classificador. Como otimização opcional, uma resposta provisória ("um momento, verificando...") pode ser exibida enquanto a moderação de entrada é concluída e o streaming do primeiro token é adiado. O comportamento ao sinalizar é configurável: recusar, sanitizar, escalar para revisão humana.

### Modos de falha

- **Somente entrada.** Não captura alucinações na saída (os ataques de codificação das lições 12-14 contornam classificadores de entrada).
- **Somente saída.** Permite que qualquer entrada chegue ao modelo; aumenta o custo; expõe raciocínio interno ao atacante.
- **Somente customizada.** Não é robusta entre categorias; regexes são frágeis.

Em camadas é o padrão. Cinto e suspensório.

### Descontinuação do Azure

Azure Content Moderator: descontinuado em fevereiro de 2024, desativado em fevereiro de 2027. Substituído pelo Azure AI Content Safety, que é baseado em LLM e se integra ao Azure OpenAI. A migração é um projeto de campo de 2024-2027 para as implantações no Azure.

### Onde isto se encaixa na Fase 18

A Lição 16 cobre as ferramentas de moderação no contexto de red team. A Lição 29 cobre a moderação implantada. A Lição 30 fecha com as evidências atuais de capacidade de uso duplo.

```figure
an-moderation-layers
```

## Use na prática

`code/main.py` constrói um harness de moderação em três camadas: moderador de entrada (palavras-chave + pontuação de categoria), moderador de saída (o mesmo classificador sobre a saída), moderador customizado (regras de domínio). Você pode passar entradas e observar qual camada captura o quê.

## Entregue

Esta lição produz `outputs/skill-moderation-stack.md`. Dada uma implantação, ela recomenda a configuração do stack de moderação: qual classificador na entrada, qual na saída, quais regras customizadas e qual juiz para casos limítrofes.

## Exercícios

1. Execute `code/main.py`. Passe uma entrada benigna, uma limítrofe e uma prejudicial pelas três camadas. Informe qual camada dispara em cada caso.

2. Estenda o harness com uma pontuação de toxicidade no estilo da Perspective API em uma categoria específica. Compare seu comportamento de limiar com o da pontuação da categoria.

3. Leia a documentação da OpenAI Moderation API e a lista de categorias do Llama Guard 3. Mapeie cada categoria da OpenAI para as categorias mais próximas do Llama Guard. Identifique três categorias que não se mapeiam de forma limpa.

4. Projete um stack de moderação para uma implantação de assistente de código (por exemplo, o GitHub Copilot). Identifique as categorias mais e menos relevantes e proponha regras customizadas.

5. O Azure Content Moderator será desativado em fevereiro de 2027. Planeje uma migração para o Azure AI Content Safety. Identifique o elemento de maior risco da migração.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| OpenAI Moderation | "omni-moderation-latest" | Classificador de 13 categorias (texto) baseado no GPT-4o, com suporte multimodal parcial |
| Perspective API | "toxicidade do Google Jigsaw" | Linha de base de pontuação de toxicidade da era pré-LLM |
| Llama Guard | "as 14 categorias da MLCommons" | Classificador de hazards da Meta (v3: 8B texto, 8 idiomas; v4: 12B multimodal) |
| Moderação de entrada | "filtro pré-geração" | Classificador sobre o prompt do usuário antes da chamada ao modelo |
| Moderação de saída | "filtro pós-geração" | Classificador sobre a saída do modelo antes da entrega |
| Moderação customizada | "regras de domínio" | Regras específicas da implantação (regex, allowlist, política) |
| Moderação em camadas | "as três camadas" | Padrão de implantação em produção |

## Leituras complementares

- [OpenAI Moderation API docs](https://platform.openai.com/docs/api-reference/moderations) — endpoint omni-moderation
- [Meta PurpleLlama + Llama Guard](https://github.com/meta-llama/PurpleLlama) — repositório do Llama Guard
- [Google Jigsaw Perspective API](https://perspectiveapi.com/) — pontuação de toxicidade
- [Azure AI Content Safety](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/) — substituto do Azure
