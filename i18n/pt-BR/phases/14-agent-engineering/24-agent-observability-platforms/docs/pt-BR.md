# Observabilidade de Agentes: Langfuse, Phoenix, Opik

> Três plataformas auto-hospedáveis de observabilidade de agentes dominam 2026. Langfuse (MIT) — mais de 6M de instalações/mês, tracing + gerenciamento de prompts + avaliações + replay de sessão. Arize Phoenix (Elastic 2.0) — avaliações profundas específicas para agentes, relevância de RAG, auto-instrumentação OpenInference. Comet Opik (Apache 2.0) — otimização automatizada de prompts, guardrails, detecção de alucinações por LLM-judge.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 23 (OTel GenAI)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Nomear as três principais plataformas auto-hospedáveis de observabilidade de agentes e suas licenças, e dizer qual licença não é open source segundo a OSI.
- Distinguir no que cada uma é mais forte: Langfuse (gerenciamento de prompts + sessões), Phoenix (RAG + auto-instrumentação), Opik (otimização + guardrails).
- Explicar por que 89% das organizações relatam ter observabilidade de agentes em vigor até 2026.
- Implementar um pipeline em stdlib de trace para dashboard com avaliação por LLM-judge.

## O problema

O OTel GenAI (Lição 23) fornece o esquema. Você ainda precisa da plataforma que ingere spans, executa avaliações, armazena versões de prompts e expõe regressões. As três concorrentes enfatizam partes diferentes do ciclo de vida.

## O conceito

### Langfuse (MIT)

- Mais de 6M de instalações de SDK/mês, mais de 19k estrelas no GitHub.
- Recursos: tracing, gerenciamento de prompts com versionamento + playground, avaliações (LLM-as-judge, feedback do usuário, customizadas), replays de sessão.
- Junho de 2025: módulos anteriormente comerciais (LLM-as-a-judge, filas de anotação, experimentos de prompt, Playground) tiveram seu código aberto sob licença MIT.
- Mais forte em: observabilidade ponta a ponta com ciclo fechado de gerenciamento de prompts.

### Arize Phoenix (Elastic License 2.0)

- Avaliação específica de agentes mais profunda: agrupamento de traces (trace clustering), detecção de anomalias, relevância de recuperação para RAG.
- Auto-instrumentação nativa com OpenInference.
- Integra-se com o Arize AX gerenciado para produção.
- Sem versionamento de prompts — posicionado como ferramenta de drift/regressão comportamental ao lado de plataformas mais amplas.
- Mais forte em: relevância de RAG, drift comportamental, detecção de anomalias.

### Comet Opik (Apache 2.0)

- Otimização automatizada de prompts por meio de experimentos A/B.
- Guardrails (omissão de PII, restrições temáticas).
- Detecção de alucinações com LLM-judge.
- Benchmark da própria medição da Comet: Opik registra + avalia em 23,44s contra 327,15s do Langfuse (~14x de diferença) — encare benchmarks de fornecedores como direcionais.
- Mais forte em: ciclo de otimização, experimentação automatizada, aplicação de guardrails.

### Dados da indústria

Segundo a Maxim (análise de campo de 2026): 89% das organizações possuem observabilidade de agentes implantada; problemas de qualidade são a principal barreira em produção (32% dos respondentes os citam).

### Escolhendo uma

| Necessidade | Escolha |
|-------------|---------|
| Tudo-em-um com gerenciamento de prompts | Langfuse |
| Avaliação profunda de RAG + drift | Phoenix |
| Otimização automatizada + guardrails | Opik |
| Licenciamento aberto, sem ELv2 | Langfuse (MIT) ou Opik (Apache 2.0) |
| Integração Datadog / New Relic | Qualquer uma — todas exportam OTel |

### Onde esse padrão dá errado

- **Sem estratégia de avaliação.** Fazer tracing sem avaliação é apenas logging caro.
- **LLM-judge próprio sem grounding.** O padrão CRITIC (Lição 05) se aplica — juízes precisam de ferramentas externas para verificação factual.
- **Versões de prompts não vinculadas a traces.** Quando a produção regride, você não consegue fazer bisect até o prompt que causou o problema.

```figure
wb-trace-ingest
```

## Construa na prática

`code/main.py` implementa um coletor de traces em stdlib + avaliador LLM-judge:

- Ingere spans no formato GenAI.
- Agrupa por sessão, marca execuções com falha (disparos de guardrail, avaliações de baixa confiança).
- Um LLM-judge scriptado que pontua respostas do agente em uma rubrica.
- Um resumo estilo dashboard: taxa de falha, principais motivos de falha, distribuição das pontuações de avaliação.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: pontuações de avaliação por sessão e categorização de falhas correspondendo ao que Langfuse/Phoenix/Opik mostrariam.

## Use na prática

- **Langfuse** auto-hospedado ou na nuvem; conecte via OTel ou seu SDK.
- **Arize Phoenix** auto-hospedado; auto-instrumente com OpenInference.
- **Comet Opik** auto-hospedado ou na nuvem; ciclo automatizado de otimização.
- **Datadog LLM Observability** para equipes mistas de ops+ML que já rodam Datadog.

## Entregue

`outputs/skill-obs-platform-wiring.md` escolhe uma plataforma e conecta traces + avaliações + versões de prompts em um agente existente.

## Exercícios

1. Exporte uma semana de traces OTel para a nuvem do Langfuse (nível gratuito). Quais sessões falharam? Por quê?
2. Escreva uma rubrica de LLM-judge para o seu domínio (correção factual, tom, aderência ao escopo). Teste em 50 traces.
3. Compare o versionamento de prompts do Langfuse com o agrupamento de traces do Phoenix. Qual deles diz mais rápido o que quebrou?
4. Leia a documentação de guardrails do Opik. Conecte um guardrail de omissão de PII a uma das execuções do seu agente.
5. Faça benchmark das três plataformas no seu corpus. Ignore números publicados por fornecedores; meça os seus próprios.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Tracing | "Coletor de spans" | Ingerir spans OTel / SDK; indexar por sessão |
| Gerenciamento de prompts | "CMS de prompts" | Prompts versionados vinculados a traces |
| LLM-as-judge | "Avaliação automatizada" | LLM separado pontua a saída do agente contra uma rubrica |
| Replay de sessão | "Reprodução de trace" | Percorrer passo a passo execuções passadas para depuração |
| Relevância de RAG | "Qualidade da recuperação" | O contexto recuperado corresponde à consulta? |
| Agrupamento de traces | "Agrupamento comportamental" | Agrupar execuções semelhantes para detecção de drift |
| Aplicação de guardrails | "Política no momento do log" | Verificações de PII/toxicidade/escopo no conteúdo registrado |

## Leitura complementar

- [Langfuse docs](https://langfuse.com/) — tracing, avaliações, gerenciamento de prompts
- [Arize Phoenix docs](https://docs.arize.com/phoenix) — auto-instrumentação, drift
- [Comet Opik](https://www.comet.com/site/products/opik/) — otimização + guardrails
- [OpenTelemetry GenAI semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — o esquema que todas as três consomem
