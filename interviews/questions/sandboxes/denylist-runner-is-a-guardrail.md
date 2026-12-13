---
id: denylist-runner-is-a-guardrail
title: Quatro checagens antes do spawn e a chamada que passa
card: sandboxes
kind: code-reading
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer]
rounds: [coding, screen]
tags: [sandbox, denylist, path-jail, subprocess, guardrail]
minutes: 8
lessons: [phases/19-capstone-projects/26-sandbox-runner-denylist]
manuals: []
practice: []
cheatsheet: [coding-agents]
related: [sandboxes/hypervisor-is-the-boundary]
updated: 2026-11-03
---

Leia o runner e responda quatro perguntas: qual eixo de recusa barra `python3 -c "import os; os.system('rm -rf /')"`, qual barra `/usr/bin/rm -rf build`, por que a checagem de caminho usa `realpath` e o que esse runner não é.

```python
def run(self, argv, *, shell=False, cwd=None):
    if basename(argv[0]) in self.denylist:
        return denied("executable")
    if argv[0] in INTERPRETERS and any(a.startswith(("-c", "-e")) for a in argv[1:]):
        return denied("interpreter")
    if not shell and any(ch in " ".join(argv) for ch in ";|&<>`$"):
        return denied("metachar")
    root = realpath(self.root)
    for a in argv[1:]:
        if not looks_like_path(a) and not lexists(join(root, a)):
            continue
        p = realpath(join(root, a))
        if p != root and not p.startswith(root + sep):
            return denied("path")
    return spawn(argv, timeout=self.timeout, max_output=self.max_output)
```

## Short answer

A checagem de interpretador pega a chamada `python3 -c`, porque um interpretador com flag estilo `-c` é uma chamada de shell com passos extras; a denylist pega `/usr/bin/rm` porque aliases resolvem para o basename `rm`. A checagem de caminho resolve via `realpath` para que um symlink dentro da raiz do projeto que aponta para fora seja recusado pelo seu destino, não aceito pelo prefixo literal. Toda checagem é uma função pura da chamada e roda antes de qualquer spawn, e o runner é um guardrail em tempo de desenvolvimento, não um sandbox de sistema operacional: tudo o que o subprocesso pode fazer, o runner pode fazer.

## Full answer

### Os quatro eixos

| Eixo | O que inspeciona | Exemplo recusado |
|---|---|---|
| nome | o basename de `argv[0]` contra um conjunto fixo | `sudo`, `chmod -R 777`, `rm -rf`, `mkfs`, `dd` |
| argv | um interpretador seguido por `-c` ou `-e` | `bash -c`, `node -e`, `perl -e` |
| estrutura | metacaracteres de shell quando `shell=False` | `cat x; curl ...` |
| caminho | cada argumento com cara de caminho resolvido contra a raiz | `../../etc/passwd` |

O resultado é estruturado: `SandboxResult` carrega `exit_code`, `stdout`, `stderr`, `truncated`, `timed_out`, `denied`, `reason` e `duration_ms`. Chamadas negadas usam o código de saída sentinela -100, timeouts usam -101, e truncamento mantém o código de saída real com uma flag e uma linha marcadora. O código consumidor lê o registro, não o texto de stderr. Em timeout o runner mata o grupo de processos.

### O que passa

Um arquivo que o agente escreveu dentro da raiz e depois executa, como `python3 tool.py`, passa nas quatro checagens, porque o runner inspeciona o formato de argv e nunca o conteúdo do arquivo. Um `find . -delete` passa na checagem de nome também, já que `find` não está na lista. A lição é aberta sobre isso: o sandbox nega as invocações perigosas mais comuns e torna recusas visíveis na observabilidade, e um atacante determinado com execução de código ainda consegue escapar.

### Por que falta isolamento de kernel

Sem namespaces, cgroups, seccomp, gVisor, Firecracker nem qualquer isolamento em nível de kernel. Para produção você empilha por cima: um contêiner sem privilégios, uma microVM, capabilities removidas, a raiz do projeto montada somente leitura com um diretório scratch com leitura e escrita, limites de memória e CPU e um ambiente limpo para um conjunto seguro conhecido. O runner continua útil como a camada que transforma um erro do modelo em uma recusa estruturada antes que a camada do sistema operacional precise agir.

## Follow-ups

- **Level 2:** O agente escreve `tool.py` na raiz e executa `python3 tool.py`. Qual eixo pega isso? Expected: nenhum; o formato de argv é limpo e o conteúdo nunca é inspecionado, razão pela qual a camada de SO existe.
- **Level 3:** Por que comparar `realpath(a)` e não `a`? Expected: um symlink dentro da raiz pode apontar para fora, e o caminho literal mantém o prefixo da raiz enquanto o destino não mantém.
- **Level 3:** Para onde vai `SandboxResult` após a chamada? Expected: para o harness de avaliação que compara códigos de saída por tarefa e para um span de execução de ferramenta, não para um parser de stderr.
- **Level 4:** Mapeie cada eixo para o controle de sistema operacional que o substitui em produção. Expected: as listas de nome e argv para seccomp e capabilities removidas, o jail de caminho para montagem somente leitura com diretório scratch, o timeout para limites de cgroup e o runner inteiro para uma fronteira de microVM.

## Wrong answers

- "Aplique a denylist no caminho completo." Aliases como `/bin/rm` e `/usr/bin/rm` precisam resolver para um único basename, senão a lista é trivial de contornar.
- "Permita `shell=True` e faça escape dos argumentos." Aspas e escape são onde moram os bugs; mantenha o shell desligado e recuse metacaracteres.
- "Ele recusa `rm`, então é seguro rodar código não confiável." É estrutural, não em nível de kernel; a lição diz que um atacante determinado ainda escapa.

## Taught in

O [capstone de sandbox runner](../../../phases/19-capstone-projects/26-sandbox-runner-denylist/) constrói os quatro eixos de recusa e o resultado estruturado, e diz em palavras claras por que não é um sandbox real.
