# Uso de Ferramentas e Function Calling

> O Toolformer (Schick et al., 2023) iniciou a anotação autossupervisionada de ferramentas. O Berkeley Function Calling Leaderboard V4 (Patil et al., 2025) define a barra de 2026: 40% agêntico, 30% multi-turno, 10% ao vivo, 10% não ao vivo, 10% alucinação. Turno único está resolvido. Memória, tomada de decisão dinâmica e cadeias de ferramentas de longo horizonte não estão.

**Tipo:** Construção
**Linguagens:** Python (stdlib)
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 13 · 01 (Mergulho Profundo em Function Calling)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar o sinal de treinamento autossupervisionado do Toolformer: manter anotações de ferramentas apenas quando a execução reduz a perda no próximo token.
- Nomear as cinco categorias de avaliação do BFCL V4 e o que cada uma mede.
- Implementar um registro de ferramentas em stdlib com validação de schema, coerção de argumentos e sandboxing de execução.
- Diagnosticar os três problemas em aberto de 2026: encadeamento de ferramentas em longo horizonte, tomada de decisão dinâmica e memória.

## O problema

O uso inicial de ferramentas perguntava: o modelo consegue prever uma chamada de função correta? O uso moderno de ferramentas pergunta: o modelo consegue encadear ferramentas ao longo de 40 passos, com memória, com observabilidade parcial, com recuperação de falhas de ferramentas, sem alucinar ferramentas que não existem?

O Toolformer estabeleceu o baseline: modelos conseguem aprender quando chamar ferramentas com autossupervisão. O BFCL V4 define o alvo de avaliação de 2026. A lacuna entre eles é o espaço onde agentes em produção vivem.

## O conceito

### Toolformer (Schick et al., NeurIPS 2023)

Ideia: deixar o modelo anotar seu próprio corpus de pré-treinamento com chamadas de API candidatas. Para cada candidata, executá-la. Manter a anotação apenas se incluir o resultado da ferramenta reduzir a perda no próximo token. Fazer fine-tuning no corpus filtrado.

Ferramentas cobertas: calculadora, sistema de QA, motores de busca, tradutor, calendário. O sinal de autossupervisão diz respeito puramente a se a ferramenta ajuda a prever texto — sem rótulos humanos.

Resultado de escala: o uso de ferramentas emerge com a escala. Modelos menores pioram com anotações de ferramentas; modelos maiores ganham. É por isso que modelos de fronteira em 2026 têm uso de ferramentas forte nativamente, enquanto a maioria dos modelos 7B precisa de fine-tuning explícito para uso de ferramentas ser confiável.

### Berkeley Function Calling Leaderboard V4 (Patil et al., ICML 2025)

O BFCL é a avaliação de facto de 2026. Composição da V4:

- **Agentic (40%)** — trajetórias completas de agente: memória, multi-turno, decisões dinâmicas.
- **Multi-Turn (30%)** — conversas interativas com cadeias de ferramentas.
- **Live (10%)** — prompts reais enviados por usuários (distribuição mais difícil).
- **Non-Live (10%)** — casos de teste sintéticos.
- **Hallucination (10%)** — detectar quando nenhuma ferramenta deve ser chamada.

A V3 introduziu avaliação baseada em estado: após uma sequência de ferramentas, checar o estado real da API (ex.: "o arquivo foi criado?") em vez de casar a AST das chamadas de ferramentas. A V4 adicionou busca web, memória e categorias de sensibilidade a formato.

Achado-chave de 2026: function calling em turno único está quase resolvido. As falhas se concentram em memória (carregar contexto entre turnos), tomada de decisão dinâmica (escolher ferramentas com base em resultados anteriores), cadeias de longo horizonte (deriva após 20+ passos) e detecção de alucinação (recusar chamar quando nenhuma ferramenta serve).

### Schema de ferramenta

Todo provedor tem um schema. Eles diferem em detalhes, mas compartilham o mesmo formato:

```
name: string
description: string (what it does, when to use it)
input_schema: JSON Schema (properties, required, types, enums)
```

A Anthropic usa `input_schema` diretamente. A OpenAI usa `function.parameters`. Ambas aceitam JSON Schema. Descrições são estruturais — o modelo as lê para escolher a ferramenta certa. Descrições ruins são a causa raiz nº 1 de falhas de ferramenta errada escolhida.

### Validação de argumentos

Não confie em nenhuma chamada de ferramenta. Valide:

1. **Coerção de tipos.** O modelo pode retornar uma string "5" onde o schema diz int. Coerça se não for ambíguo; rejeite caso contrário.
2. **Validação de enum.** Se o schema diz `status in {"open", "closed"}` e o modelo emite `"in_progress"`, rejeite com um erro descritivo.
3. **Campos obrigatórios.** Campo obrigatório ausente -> observação de erro imediata de volta para o modelo, não um crash.
4. **Validação de formato.** Datas, e-mails, URLs — valide com parsers concretos, não regex.

Toda falha de validação deve retornar uma observação estruturada para que o modelo possa tentar novamente com o formato correto.

### Chamadas de ferramentas paralelas

Provedores modernos suportam chamadas de ferramentas paralelas em um único turno do assistente. O loop:

1. O modelo emite 3 chamadas de ferramenta com `tool_use_id`s distintos.
2. O runtime as executa (em paralelo se independentes).
3. Cada resultado volta como um bloco `tool_result` correlacionado por `tool_use_id`.

Regra de engenharia: trate IDs de correlação como estruturais. Troque-os e você terá roteamento de ferramenta errada para resultado errado.

### Sandboxing

A execução de ferramentas é a fronteira do sandbox. Veja Fase 13 · 26 para detalhes. Versão curta: toda ferramenta deve especificar superfície de leitura/escrita, acesso à rede, timeout e limite de memória. Um `run_shell(cmd)` genérico é uma bandeira vermelha; um `git_status()` específico é mais seguro.

```figure
tool-routing
```

## Construa na prática

`code/main.py` implementa um registro de ferramentas em formato de produção:

- Validador de subconjunto de JSON Schema (apenas stdlib).
- Registro de ferramenta com descrição, schema de entrada, timeout e executor.
- Coerção de argumentos e validação de enum.
- Despacho paralelo de ferramentas com IDs de correlação.
- Observações de erro como strings estruturadas.

Execute:

```
python3 code/main.py
```

O rastro mostra um mini agente chamando três ferramentas em um turno, com uma chamada deliberadamente malformada que é rejeitada com um erro descritivo sobre o qual o modelo pode agir.

## Use na prática

Cada provedor tem seu próprio schema de ferramenta — Anthropic, OpenAI, Gemini, Bedrock. Use uma camada de tradução (OpenAI Agents SDK, Vercel AI SDK, adaptador de ferramentas do LangChain) se precisar de multi-provedor. O BFCL é o benchmark de referência — rode-o contra seu agente antes de entregar se o uso de ferramentas for central ao produto.

## Entregue

`outputs/skill-tool-registry.md` gera um catálogo de ferramentas, schema e registro para um dado domínio de tarefa. Inclui checagens de qualidade de descrição (a descrição de cada ferramenta diz ao modelo quando usá-la?).

## Exercícios

1. Adicione uma ferramenta "no-op" que permita ao modelo recusar explicitamente usar qualquer outra ferramenta. Meça em um teste de alucinação estilo BFCL.
2. Implemente coerção de argumentos para int-como-string e float-como-string. Onde a coerção começa a esconder bugs reais?
3. Adicione um timeout por ferramenta e um circuit breaker (recusar a ferramenta por 60s após 3 falhas consecutivas). O que isso muda na forma como o modelo se recupera?
4. Leia a descrição do BFCL V4. Escolha uma categoria (ex.: "multi-turn") e execute 10 prompts de exemplo pelo seu agente. Relate a taxa de aprovação.
5. Porte o validador em stdlib para Pydantic ou Zod. O que Pydantic/Zod capturaram que o exemplo de brinquedo deixou passar?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Function calling | "Uso de ferramentas" | Invocação de ferramenta com saída estruturada e schema validado |
| Toolformer | "Anotação autossupervisionada de ferramentas" | Schick 2023 — mantém chamadas cujos resultados reduzem a perda no próximo token |
| BFCL | "Berkeley Function Calling Leaderboard" | Benchmark de 2026: 40% agêntico, 30% multi-turno, 10% ao vivo, 10% não ao vivo, 10% alucinação |
| Schema de ferramenta | "Assinatura de função para o modelo" | name, description, JSON Schema dos argumentos |
| tool_use_id | "ID de correlação" | Liga uma chamada de ferramenta ao seu resultado; essencial para despacho paralelo |
| Detecção de alucinação | "Saber quando não chamar" | Categoria V4: recusar chamar quando nenhuma ferramenta se aplica |
| Coerção de argumentos | "Reparo de string para int" | Correções estreitas para incompatibilidades previsíveis de schema; rejeite se ambíguo |
| Sandboxing | "Fronteira de execução da ferramenta" | Superfície de leitura/escrita, rede, timeout e limite de memória por ferramenta |

## Leitura adicional

- [Schick et al., Toolformer (arXiv:2302.04761)](https://arxiv.org/abs/2302.04761) — anotação autossupervisionada de ferramentas
- [Berkeley Function Calling Leaderboard (V4)](https://gorilla.cs.berkeley.edu/leaderboard.html) — benchmark de avaliação de 2026
- [Anthropic, Tool use documentation](https://platform.claude.com/docs/en/agent-sdk/overview) — schema de ferramentas em produção no Claude Agent SDK
- [OpenAI Agents SDK docs](https://openai.github.io/openai-agents-python/) — tipo function tool e Guardrails
