# Modos de Falha: Por Que Agentes Quebram

> A MASFT (Berkeley, 2025) cataloga 14 modos de falha multi-agente em 3 categorias. A Taxonomia da Microsoft documenta como falhas existentes de IA são amplificadas em cenários agênticos. Dados de campo da indústria convergem em cinco modos recorrentes: ações alucinadas, aumento de escopo (scope creep), erros em cascata, perda de contexto e uso indevido de ferramentas.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 05 (Self-Refine e CRITIC), Fase 14 · 24 (Observabilidade)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear as três categorias de falha da MASFT e pelo menos quatro modos específicos em cada uma.
- Explicar por que falhas agênticas amplificam modos de falha existentes de IA (viés, alucinação).
- Descrever os cinco modos recorrentes na indústria e suas mitigações.
- Implementar um detector em stdlib que rotula traces de agentes com etiquetas de modo de falha.

## O problema

Equipes colocam em produção agentes que funcionam em 90% dos traces. Os 10% de falhas não são ruído aleatório — eles se enquadram em um pequeno número de categorias recorrentes. Uma vez que você consegue nomeá-los, consegue monitorá-los e corrigi-los.

## O conceito

### MASFT (Berkeley, arXiv:2503.13657)

Multi-Agent System Failure Taxonomy. 14 modos de falha agrupados em 3 categorias. Kappa de Cohen entre anotadores de 0,88 — as categorias são distinguíveis de forma confiável.

Tese central: as falhas são defeitos fundamentais de design em sistemas multi-agente, não limitações de LLMs que serão resolvidas apenas com modelos base melhores.

### Taxonomia da Microsoft de Modos de Falha em Sistemas de IA Agêntica

- Falhas existentes de IA (viés, alucinação, vazamento de dados) são amplificadas em cenários agênticos.
- Novas falhas emergem da autonomia: ação não intencional em escala, uso indevido de ferramentas, desvio de missão.
- O whitepaper funciona como o registro de riscos para produtos agênticos.

### Characterizing Faults in Agentic AI (arXiv:2603.06847)

- Falhas surgem da orquestração, evolução do estado interno e interação com o ambiente.
- Não apenas de "código ruim" ou "saída ruim do modelo".

### Levantamento sobre Alucinações em Agentes LLM (arXiv:2509.18970)

Duas manifestações principais:

1. **Desvio no seguimento de instruções** — o agente não segue o prompt do sistema.
2. **Uso indevido de contexto de longo alcance** — o agente esquece ou aplica incorretamente o contexto de turnos anteriores.

Erros de sub-intenção: Omissão (passo perdido), Redundância (passo repetido), Desordem (passos fora de ordem).

### Os cinco modos recorrentes na indústria

Análises de campo da Arize, Galileo e NimbleBrain (2024–2026) convergem em:

1. **Ações alucinadas.** O agente invoca uma ferramenta que não existe ou inventa argumentos.
2. **Aumento de escopo (Scope creep).** O agente expande a tarefa além do que o usuário pediu (cria PRs extras, envia e-mails extras).
3. **Erros em cascata.** Uma chamada errada desencadeia efeitos a jusante. A alucinação de um SKU fantasma dispara quatro chamadas de API — um incidente multi-sistema.
4. **Perda de contexto.** Tarefas de longo horizonte esquecem restrições dos turnos iniciais.
5. **Uso indevido de ferramentas.** Chama a ferramenta certa com argumentos errados, ou a ferramenta errada por completo.

A cascata é o grande vilão. Agentes não conseguem distinguir "eu falhei" de "a tarefa é impossível" e frequentemente alucinam uma mensagem de sucesso diante de erros 400 para fechar o loop.

### Mitigação: barreiras de verificação em cada passo

Barreiras de verificação automatizadas em cada passo de uma cadeia de raciocínio, checando o grounding factual contra o estado do ambiente. Concretamente:

- Classificador de segurança por passo (Lição 21).
- Validação de argumentos de chamadas de ferramenta (Lição 06).
- Verificação cruzada do conteúdo recuperado contra fatos conhecidos (Lição 05, CRITIC).
- Detecção de alucinação de sucesso re-sondando o estado (o arquivo foi realmente criado?).

### Onde o monitoramento de falhas dá errado

- **Rotular apenas crashes.** A maioria das falhas de agentes produz uma saída com aparência válida. É preciso ter verificações em nível de conteúdo.
- **Sem linha de base.** A detecção de drift precisa de um último estado bom conhecido; sem ele você não consegue dizer "isso está piorando".
- **Excesso de alertas.** Toda falha gera um chamado de plantão. Agrupe e aplique rate-limit.

```figure
failure-cascade
```

## Construa na prática

`code/main.py` implementa um rotulador de modos de falha em stdlib:

- Um conjunto de dados sintético de traces cobrindo os cinco modos.
- Funções detectoras por modo (padrões de assinatura em chamadas de ferramentas, saídas, ações repetidas).
- Um rotulador que etiqueta cada trace e reporta a distribuição dos modos.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: rótulos por trace + distribuição agregada, uma reprodução barata do que o agrupamento de traces do Phoenix revela.

## Use na prática

- **Phoenix** para agrupamento de drift em produção (Lição 24).
- **Langfuse** para replay de sessão + anotação.
- **Customizado** para assinaturas específicas de domínio que sua plataforma de observabilidade não detecta.

## Entregue

`outputs/skill-failure-detector.md` gera detectores de modos de falha sob medida para o seu domínio, conectados a um armazenamento de traces.

## Exercícios

1. Adicione um detector para "alucinação de sucesso": o agente retorna sucesso, mas o estado-alvo permanece inalterado.
2. Rotule 100 traces reais de um produto que você construiu. Qual modo domina? Qual é o custo de corrigi-lo?
3. Implemente uma métrica de "raio da cascata": dada uma falha no passo N, quantos passos subsequentes ela afetou?
4. Leia os 14 modos de falha da MASFT. Escolha três que se aplicam ao seu produto. Escreva detectores.
5. Conecte um detector a um job de CI: falhe o build se >=5% dos traces receberem um rótulo de modo de falha.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| MASFT | "Taxonomia de falhas multi-agente" | Categorização de 14 modos de Berkeley |
| Erro em cascata | "Falha em efeito dominó" | Um erro inicial se propaga por N passos |
| Perda de contexto | "Esqueceu a restrição" | Turno de longo horizonte descarta fatos dos turnos iniciais |
| Uso indevido de ferramenta | "Ferramenta errada / args errados" | Chamada válida, invocação errada |
| Alucinação de sucesso | "Conclusão falsa" | Agente afirma sucesso em um 400; estado inalterado |
| Scope creep | "Excesso de ação" | Agente faz mais do que foi pedido |
| Desvio no seguimento de instruções | "Desobediência" | Ignora prompt do sistema ou restrição do usuário |
| Erros de sub-intenção | "Bugs de plano" | Omissão, redundância, desordem na execução do plano |

## Leitura complementar

- [Cemri et al., MASFT (arXiv:2503.13657)](https://arxiv.org/abs/2503.13657) — 14 modos de falha, 3 categorias
- [Microsoft, Taxonomy of Failure Mode in Agentic AI Systems](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/final/en-us/microsoft-brand/documents/Taxonomy-of-Failure-Mode-in-Agentic-AI-Systems-Whitepaper.pdf) — registro de riscos
- [Arize Phoenix](https://docs.arize.com/phoenix) — agrupamento de drift na prática
- [Anthropic, Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — quando padrões mais simples evitam modos de falha por completo
