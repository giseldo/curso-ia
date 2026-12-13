# Blocos de Memória e Sleep-Time Compute

> Blocos funcionais discretos de memória que o modelo pode editar diretamente e um agente em tempo de sono (sleep-time) que consolida a memória de forma assíncrona enquanto o agente principal está ocioso. Essas duas ideias são como você escala memória além de uma única conversa.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 07 (MemGPT)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Nomear as três camadas de memória que o Letta usa (core, recall, archival) e o papel de cada uma.
- Explicar o padrão de bloco de memória: bloco Human, bloco Persona e blocos definidos pelo usuário como objetos tipados de primeira classe.
- Descrever o que é sleep-time compute, por que ele fica fora do caminho crítico e por que pode rodar um modelo mais forte do que o agente principal.
- Implementar um loop roteirizado de dois agentes onde um agente principal serve respostas e um agente sleep-time consolida blocos entre turnos.

## O problema

O MemGPT (Lição 07) resolveu o fluxo de controle de memória virtual. Três problemas de produção surgiram:

1. **Latência.** Toda operação de memória fica no caminho crítico. Se o agente precisa podar, resumir ou reconciliar enquanto o usuário espera, a latência de cauda explode.
2. **Memory rot.** Escritas se acumulam. Fatos contraditos permanecem. A recuperação se afoga em conteúdo obsoleto.
3. **Perda de estrutura.** Um armazenamento arquival plano não consegue expressar "o bloco Human está sempre no prompt; o bloco Persona está sempre no prompt; o bloco Task troca por sessão."

Letta (letta.com) é o nome da plataforma que o projeto original MemGPT adotou em 2024 — o padrão do artigo mantém o nome MemGPT — e a reescrita Letta V1 de 2026 é um passo posterior e separado. Blocos de memória tornam a estrutura explícita; sleep-time compute move a consolidação para fora do caminho crítico.

## O conceito

### Três camadas

| Camada | Escopo | Onde vive | Escrita por |
|--------|--------|-----------|-------------|
| Core | Sempre visível | Dentro do prompt principal | Chamada de ferramenta do agente + reescritas sleep-time |
| Recall | Histórico da conversa | Recuperável | Registro automático de turnos |
| Archival | Fatos arbitrários | Vetor + KV + grafo | Chamada de ferramenta do agente + ingestão sleep-time |

Core é o núcleo do MemGPT. Recall é o buffer de conversa com sua cauda despejada. Archival é o armazenamento externo. A divisão limpa a sobrecarga de duas camadas do MemGPT.

### Blocos de memória

Um bloco é uma seção tipada, persistente e editável da camada core. O artigo original do MemGPT definiu dois:

- **Bloco Human** — fatos sobre o usuário (nome, papel, preferências, objetivos).
- **Bloco Persona** — o autoconceito do agente (identidade, tom, restrições).

O Letta generaliza para blocos arbitrários definidos pelo usuário: um bloco `Task` para o objetivo atual, um bloco `Project` para fatos do codebase, um bloco `Safety` para restrições rígidas. Cada bloco tem `id`, `label`, `value`, `limit` (limite de caracteres) e `description` (para que o modelo saiba quando editá-lo).

Blocos são editáveis via superfície de ferramentas:

- `block_append(label, text)`
- `block_replace(label, old, new)`
- `block_read(label)`
- `block_summarize(label)` — condensa um bloco que está perto do seu limite.

### Sleep-time compute

A adição do Letta em 2025: rodar um segundo agente em segundo plano, fora do caminho crítico. Agentes sleep-time processam transcrições de conversas e contexto do codebase, escrevem `learned_context` em blocos compartilhados e consolidam ou invalidam registros arquivais.

Propriedades que decorrem disso:

- **Sem custo de latência.** Respostas principais não esperam operações de memória.
- **Modelo mais forte permitido.** O agente sleep-time pode ser um modelo mais caro e lento porque não é limitado por latência.
- **Janela natural de consolidação.** Deduplicar, resumir e invalidar fatos contraditos quando o usuário não está esperando.

O formato espelha como humanos funcionam: você faz a tarefa, dorme sobre ela e a memória de longo prazo se assenta durante a noite.

### Raciocínio nativo

O Letta V1 (`letta_v1_agent`, 2026) descontinua `send_message`/heartbeat e tokens `Thought:` inline em favor do raciocínio nativo. A Responses API (OpenAI) e a Messages API com extended thinking (Anthropic) emitem raciocínio em um canal separado, repassado entre turnos (criptografado entre provedores em produção). O loop de controle ainda é ReAct. O rastro de pensamento é estrutural, não moldado no prompt.

### Onde esse padrão dá errado

- **Inchaço de blocos.** `block_append` infinito atinge o limite rápido. Conecte um sumarizador de bloco antes da escrita que ultrapassar o limite.
- **Deriva silenciosa.** O agente sleep-time reescreve um bloco e o agente principal nunca percebe. Versione os blocos e exponha diffs no rastro.
- **Consolidação envenenada.** O agente sleep-time processa conteúdo alcançável por atacantes para dentro do core. A Lição 27 também se aplica à superfície sleep-time.

```figure
memory-blocks
```

## Construa na prática

`code/main.py` implementa:

- `Block` — id, label, value, limit, description.
- `BlockStore` — CRUD + auxiliar `near_limit(label)`.
- Dois agentes roteirizados — `PrimaryAgent` serve um turno, `SleepTimeAgent` consolida entre turnos.
- Um rastro que mostra uma conversa de três turnos com escritas em blocos, mais uma passada sleep-time que resume um bloco e invalida um fato obsoleto.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

A transcrição mostra a divisão: turnos principais são rápidos e produzem escritas brutas; a passada de sono compacta e limpa.

## Use na prática

- **Letta** (letta.com) para a implementação de referência. Auto-hospedado ou nuvem gerenciada.
- **Skills do Claude Agent SDK** como conhecimento em formato de bloco — uma skill é um bloco nomeado, versionado e recuperável de instruções que o agente carrega sob demanda.
- **Construções customizadas** para equipes que querem controle sobre o backend de armazenamento. Use o contrato da API do Letta para poder migrar depois.

## Entregue

`outputs/skill-memory-blocks.md` gera um sistema de blocos no formato Letta com hooks sleep-time para qualquer runtime, incluindo regras de segurança e conexão de citações.

## Exercícios

1. Adicione uma ferramenta `block_summarize` que substitui o valor do bloco por um resumo gerado pelo modelo quando `near_limit` retorna verdadeiro. Qual limiar de disparo minimiza tanto chamadas de sumarização quanto transbordamento de bloco?
2. Implemente deduplicação sleep-time sobre o arquivo: dois registros cujo texto tem >90% de sobreposição de tokens colapsam em um. Faça isso apenas na passada de sono, nunca no caminho crítico.
3. Versione blocos. Em cada escrita registre o valor antigo e um diff. Exponha `block_history(label)` para operadores depurarem "por que o agente esqueceu X".
4. Trate agentes sleep-time como escritores não confiáveis. Quando tocarem o bloco Persona ou Safety, exija uma revisão de um segundo agente antes de confirmar.
5. Porte o exemplo para usar a API do Letta (`letta_v1_agent`). O que muda no schema de blocos e como o raciocínio nativo altera o formato do rastro?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Bloco de memória | "Seção editável do prompt" | Segmento tipado, persistente e editável pelo LLM da memória core |
| Bloco Human | "Memória do usuário" | Fatos sobre o usuário, fixados no core |
| Bloco Persona | "Identidade do agente" | Autoconceito, tom, restrições, fixados no core |
| Sleep-time compute | "Trabalho assíncrono de memória" | Segundo agente fazendo consolidação fora do caminho crítico |
| Core / Recall / Archival | "Camadas" | Divisão de memória em três camadas: sempre visível / conversa / externa |
| Limite de bloco | "Teto" | Limite de caracteres por bloco; força sumarização |
| Raciocínio nativo | "Canal de pensamento" | Saída de raciocínio no nível do provedor, não `Thought:` no prompt |
| Contexto aprendido | "Saída do sono" | Fatos que o agente sleep-time escreve em blocos compartilhados |

## Leitura adicional

- [Letta, Memory Blocks blog](https://www.letta.com/blog/memory-blocks) — o padrão de blocos
- [Letta, Sleep-time Compute blog](https://www.letta.com/blog/sleep-time-compute) — consolidação assíncrona
- [Letta, Rearchitecting the Agent Loop](https://www.letta.com/blog/letta-v1-agent) — reescrita com raciocínio nativo
- [Packer et al., MemGPT (arXiv:2310.08560)](https://arxiv.org/abs/2310.08560) — a origem
