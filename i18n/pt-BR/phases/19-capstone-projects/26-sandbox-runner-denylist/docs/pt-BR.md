# Lição Capstone 26: Runner de Sandbox com Denylist e Prisão de Caminhos (Path Jail)

> O verification gate decide se uma chamada de ferramenta deve rodar. O sandbox decide o que acontece quando ela roda. Esta lição entrega um runner de subprocesso que recusa executáveis perigosos, recusa formatos perigosos de argv, aprisiona cada caminho de arquivo à raiz de um projeto, trunca saídas gigantes e mata processos desgovernados em um timeout de relógio. É a segunda de duas camadas que ficam entre o modelo e o sistema operacional.

**Tipo:** Build
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 19 · 25 (verification gates e orçamento de observação), Fase 14 · 33 (instruções como restrições), Fase 14 · 38 (verification gates)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir uma classe `Sandbox` envolvendo `subprocess.run` com timeout, captura e truncamento.
- Recusar um comando pelo nome contra uma denylist e pela estrutura contra um inspetor de argv.
- Recusar qualquer argumento de caminho que resolva para fora de uma raiz de projeto declarada.
- Recusar metacaracteres de shell quando o modo shell estiver desligado.
- Retornar um `SandboxResult` estruturado que a observabilidade downstream e o eval harness possam ingerir.

## O problema

Um agente de codificação que consegue abrir um shell pode instalar backdoors, exfiltrar chaves, inutilizar o laptop de um desenvolvedor e acumular uma conta de nuvem em um único turno. A defesa menos custosa é não dar um shell a ele. A segunda menos custosa é um sandbox que diz não a uma lista precisa de padrões.

Três classes de falha se repetem em traces de agentes.

A primeira são executáveis perigosos. Um modelo sob pressão para corrigir um problema de caminho tentará `sudo`, `chmod -R 777`, `rm -rf`, `mkfs`, `dd`. Nenhum desses pertence a uma execução de agente. A denylist os captura por nome e por alias.

A segunda são truques de argv. Um modelo ao qual foi dito sem shell canalizará um ataque através de um interpretador: `python3 -c "import os; os.system('rm -rf /')"`, `bash -c '...'`, `node -e '...'`, `perl -e '...'`. O sandbox precisa saber que qualquer interpretador executado com uma flag tipo `-c` é apenas uma chamada shell com passos extras.

A terceira é o escape de caminho. O modelo é instruído a ler `./src/main.py` e, em vez disso, lê `../../etc/passwd`. O sandbox aprisiona cada argumento de caminho resolvendo-o através de `os.path.realpath` e verificando o prefixo.

O sandbox não é uma fronteira de segurança no sentido de sistema operacional. Um atacante determinado com execução de código ainda pode escapar. O sandbox é um guardrail em tempo de desenvolvimento: ele torna os modos de falha comuns ruidosos e impede que o agente cause danos por pura inépcia.

## O conceito

```mermaid
flowchart TD
  Call[ToolCall<br/>already passed gate chain] --> Run["Sandbox.run()"]
  Run --> S1[1. resolve executable against denylist<br/>rm, sudo, mkfs, ...]
  S1 --> S2[2. inspect argv<br/>interpreter -c, shell metachars when shell=False]
  S2 --> S3[3. resolve path-like arguments<br/>against project_root via realpath]
  S3 --> S4[4. spawn subprocess<br/>capture, wall-clock timeout, env scrub]
  S4 --> S5[5. truncate stdout/stderr to max_output_bytes]
  S5 --> Result[SandboxResult<br/>exit_code, stdout, stderr,<br/>truncated, timed_out, denied, reason]
```

O sandbox tem quatro eixos de recusa: nome, argv, caminho, estrutura. Cada eixo é uma função pura da chamada, sem subprocesso ainda. O subprocesso só é gerado depois que todos os eixos passam.

Os códigos de saída de `SandboxResult` são os convencionais: 0 sucesso, diferente de zero falha, além de três códigos sentinela para negado (-100), timeout (-101) e truncado (o código de saída é o real, com uma flag marcada). Lições downstream leem esse resultado estruturado em vez de analisar stderr.

```figure
cg-path-jail
```

## Arquitetura

```mermaid
flowchart LR
  Harness[AgentHarness<br/>lesson 20-25] -->|call| Sandbox[Sandbox<br/>denylist<br/>path jail<br/>argv inspect<br/>timeout<br/>truncation]
  Sandbox -->|exec| Popen[subprocess.Popen]
  Sandbox --> Result[SandboxResult]
```

A denylist é um frozenset de nomes base de executáveis. Aliases (`/bin/rm`, `/usr/bin/rm`) todos resolvem para o mesmo nome base. O inspetor de argv conhece o formato de interpretador: qualquer argv onde argv[0] é um interpretador e qualquer argumento posterior começa com `-c` ou `-e` é negado. Metacaracteres de shell (`;`, `|`, `&`, `>`, `<`, crases, `$()`) causam recusa quando a chamada não solicitou explicitamente um shell.

A prisão de caminhos (path jail) é a peça mais sutil. O sandbox aceita um `project_root` na construção. Qualquer argumento que pareça um caminho (contém `/` ou corresponde a um arquivo existente) é normalizado através de `os.path.realpath` e então verificado contra o realpath da raiz do projeto. Se o destino resolvido não estiver sob a raiz, recusa. Tentativas de escape via symlink (um symlink na raiz do projeto que aponta para fora) são bloqueadas verificando realpath, não o caminho literal.

## O que você vai construir

A implementação é `main.py` mais um diretório de testes.

1. Dataclass `SandboxResult`: exit_code, stdout, stderr, truncated, timed_out, denied, reason, duration_ms.
2. Dataclass `SandboxConfig`: project_root, max_output_bytes, timeout_seconds, denylist, interpreter_block.
3. Classe `Sandbox`: `run(argv, *, shell=False, cwd=None)` retorna um `SandboxResult`.
4. Auxiliares internos de recusa: `_check_executable_denylist`, `_check_argv_interpreter`, `_check_shell_metachars`, `_check_path_jail`.
5. Truncamento de saída com uma flag `truncated` clara e uma linha marcadora no fluxo capturado.
6. Demo ao final: uma sequência de chamadas legítimas e adversariais. Cada uma é exibida com seu resultado.

O sandbox usa `subprocess.run` com `shell=False` por padrão e `capture_output=True`. O timeout de relógio usa o argumento `timeout`; em `TimeoutExpired`, o sandbox mata o grupo de processos e sintetiza um SandboxResult.

## Por que este não é um sandbox real

O sandbox da lição não usa namespaces, cgroups, seccomp, gVisor, Firecracker ou qualquer isolamento em nível de kernel. Tudo o que o subprocesso pode fazer, o sandbox pode fazer. A proteção é estrutural: o agente tem as invocações perigosas mais comuns negadas, e a recusa ruidosa vai para a observabilidade em vez de rodar silenciosamente.

Para agentes em produção você adiciona camadas em cima: roda dentro de um contêiner Docker sem privilégios, roda dentro de uma microVM, remove capabilities, monta a raiz do projeto como somente leitura e um diretório temporário como leitura e escrita, define ulimit em memória e CPU, limpa o ambiente para uma whitelist segura conhecida. A Lição 29 faz um pouco disso. O isolamento de sistema operacional está fora do escopo desta lição.

## Executando

```bash
cd phases/19-capstone-projects/26-sandbox-runner-denylist
python3 code/main.py
npx tsx code/main.ts
python3 -m pytest code/tests/ -v
```

A demo cria um diretório temporário, coloca um arquivo limpo dentro dele e então roda uma bateria de chamadas. Chamadas legais têm sucesso. Chamadas negadas retornam SandboxResult com `denied=True` e um motivo. Timeouts retornam `timed_out=True`. Truncamento define `truncated=True`. A demo imprime uma tabela JSON de resultados e termina com código zero.

## Como isso se compõe com o resto da Trilha A

A Lição 25 produziu a cadeia de gates. A Lição 26 é o executor que roda após um ALLOW do gate. O eval harness da Lição 27 compara os resultados do sandbox contra o código de saída esperado por tarefa. A Lição 28 emite um span `gen_ai.tool.execution` em torno de cada invocação `Sandbox.run`. A demo ponta a ponta da Lição 29 conecta um agente de codificação real através de ambas as camadas.
