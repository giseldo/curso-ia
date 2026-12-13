# Scripts de Inicialização para Agentes

> Toda sessão que começa a frio paga um imposto. O agente lê os mesmos arquivos, repete as mesmas sondagens e redescobre os mesmos caminhos. Um script de inicialização paga esse imposto uma vez e grava as respostas no estado.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 32 (Workbench Mínimo), Fase 14 · 34 (Memória de Repositório)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Identificar o trabalho que um agente nunca deveria ter que refazer por sessão.
- Construir um script de inicialização determinístico que sonda runtime, dependências e saúde do repositório.
- Persistir o resultado da sondagem para que o agente o leia em vez de reexecutar checagens.
- Falhar de forma ruidosa, rápida e com um único lugar para olhar quando a inicialização falhar.

## O problema

Abra uma sessão. O agente adivinha a versão do Python. Adivinha o comando de testes. Lista a raiz do repositório cinco vezes para encontrar o ponto de entrada. Tenta importar um pacote que não está instalado. Pergunta ao usuário onde fica o arquivo de configuração. Quando finalmente faz uma edição real, dez mil tokens já foram gastos em trabalho de preparação que deveria ser um único script.

A solução é um script de inicialização que roda antes de o agente fazer qualquer outra coisa e grava um `init_report.json` que o agente lê na inicialização.

## O conceito

```mermaid
flowchart TD
  Start[Session Start] --> Init[init_agent.py]
  Init --> Probes[probe runtime / deps / paths / env / tests]
  Probes --> Report[init_report.json]
  Report --> Decision{healthy?}
  Decision -- yes --> Agent[Agent Loop]
  Decision -- no --> Halt[fail loud, halt, surface to human]
```

### O que o script de init sonda

| Sondagem (Probe) | Por que importa |
|------------------|-----------------|
| Versões de runtime | Versão errada de Python ou Node significa bugs silenciosos de versão |
| Disponibilidade de dependências | Um pacote ausente depois custa dez vezes mais do que capturar agora |
| Comando de teste | O agente precisa saber como verificar; se o comando falta, o workbench está quebrado |
| Caminhos do repositório | Caminhos fixos sofrem drift; resolva uma vez e fixe |
| Variáveis de ambiente | `OPENAI_API_KEY` ausente é uma superfície de falha, não um mistério em runtime |
| Frescor do estado + quadro | Estado obsoleto de uma sessão que caiu é uma armadilha |
| Último commit bom conhecido | Âncora para o diff de handoff ao final da sessão |

### Falhe ruidoso, falhe rápido, falhe em um único lugar

Uma falha de sondagem significa parar e expor ao humano. Nada de "o agente vai dar um jeito". O ponto inteiro do init é recusar iniciar quando o workbench está quebrado.

### Idempotente

Execute duas vezes seguidas. A segunda execução deve ser um no-op, exceto por um timestamp atualizado. Idempotência é o que permite conectar o script ao CI, a hooks ou a um comando de barra pré-tarefa.

### Init versus regras de inicialização

Regras (Fase 14 · 33) descrevem o que precisa ser verdade para agir. Init é o script que estabelece que essas regras podem ser verificadas. Regras sem init viram "tenha cuidado". Init sem regras vira uma falha polida.

```figure
wb-init-probes
```

## Construa na prática

`code/main.py` implementa `init_agent.py`:

- Cinco sondagens: versão do Python, dependências listadas via `importlib.util.find_spec`, resolubilidade do comando de teste, variáveis de ambiente obrigatórias, frescor do arquivo de estado.
- Cada sondagem retorna `(name, status, detail)`.
- O script grava `init_report.json` com o conjunto completo de sondagens e sai com código diferente de zero se alguma sondagem de severidade `block` falhar.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O script imprime a tabela de sondagens, grava `init_report.json` e sai com zero no caminho feliz ou diferente de zero com uma lista de sondagens que falharam.

## Padrões de produção na prática

Três padrões separam um script de init útil de uma cerimônia.

**Ancoragem no último commit bom conhecido.** Sonde o commit atual contra um arquivo `LKG` gravado no último merge bem-sucedido. Se o diff exceder um orçamento (padrão de 50 arquivos), recuse iniciar e exija que um humano ratifique a nova linha de base. É isso que o AI Code Review da Cloudflare usa para delimitar o escopo de agentes revisores: toda sessão de revisão ancora no mesmo último bom conhecido e nunca acumula drift entre sessões.

**Arquivos de lock com TTL.** Grave um `prereqs.lock` após a primeira passagem bem-sucedida das sondagens. Execuções subsequentes confiam no lock por N horas (padrão 24h) e pulam as sondagens caras. O script de init lê o lock primeiro; se estiver fresco e o hash do manifesto de dependências bater, ele faz curto-circuito. Esse é o mesmo padrão que o Docker usa para cache de camadas: sondagem idempotente + hash de conteúdo = pular.

**Sem rede, sem LLM, sem surpresas no caminho crítico.** Sondagens de init são encanamento determinístico. Uma sondagem que chama um LLM para classificar uma falha ou que bate em um serviço externo para checar uma licença não é uma sondagem; é um workflow. Se uma sondagem levar mais de três segundos em um dry run, trate isso como um mau cheiro no workbench e tire-a do init ou faça cache do resultado.

## Use na prática

Em produção:

- **Hooks do Claude Code.** Hook `pre-task` chama o script de init e recusa lançar o agente se ele falhar.
- **GitHub Actions.** Um job `setup-agent` executa o script de init; o job do agente depende dele.
- **Entrypoint do Docker.** O contêiner do agente executa o script de init antes de iniciar o runtime do agente; logs aparecem em caso de falha.

O script de init é portável porque não faz chamadas a nenhum framework específico. Bash, Make ou um arquivo de tarefas conseguem envolvê-lo.

## Entregue

`outputs/skill-init-script.md` entrevista o projeto, classifica seu trabalho de preparação em sondagens e emite um `init_agent.py` específico do projeto mais um workflow de CI que o executa antes de qualquer passo de agente.

## Exercícios

1. Adicione uma sondagem que faz diff do commit atual contra o último commit bom conhecido e recusa iniciar se mais de 50 arquivos mudaram.
2. Conecte o script para gravar um arquivo `prereqs.lock` e recusar iniciar se o lock tiver mais de sete dias.
3. Adicione uma flag `--fix` que instala automaticamente dependências de dev ausentes, mas nunca modifica dependências de runtime sem aprovação.
4. Mova as sondagens de funções fixas no código para um registro YAML. Defenda o trade-off.
5. Adicione um orçamento de tempo por sondagem. Uma sondagem que roda por mais de três segundos é um mau cheiro no workbench.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Sondagem (Probe) | "Uma checagem" | Função determinística que retorna `(name, status, detail)` |
| Relatório de init | "Saída do setup" | JSON gravado ao lado do estado com os resultados das sondagens |
| Idempotente | "Seguro para reexecutar" | Duas execuções seguidas produzem relatórios idênticos a menos do timestamp |
| Falhar ruidoso (Fail loud) | "Não engolir erro" | Parar e expor ao humano; sem fallback silencioso |
| Imposto de setup | "Custo de bootstrap" | Os tokens que o agente gasta por sessão redescobrindo o óbvio |

## Leitura complementar

- [Anthropic, Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- [GitHub Actions, composite actions for setup](https://docs.github.com/en/actions/sharing-automations/creating-actions/creating-a-composite-action)
- [microservices.io, GenAI dev platform: guardrails](https://microservices.io/post/architecture/2026/03/09/genai-development-platform-part-1-development-guardrails.html) — checagens de pre-commit + CI como init
- [Augment Code, How to Build Your AGENTS.md (2026)](https://www.augmentcode.com/guides/how-to-build-agents-md) — expectativas de init
- [Codex Blog, Codex CLI Context Compaction](https://codex.danielvaughan.com/2026/03/31/codex-cli-context-compaction-architecture/) — início de sessão como init consciente de compactação
- Fase 14 · 33 — o conjunto de regras que este script viabiliza
- Fase 14 · 34 — o arquivo de estado que este script semeia
- Fase 14 · 38 — a barreira de verificação que o script de init alimenta
- Fase 14 · 40 — o handoff que consome o último bom conhecido do relatório de init
