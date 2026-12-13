# Métrica de Execução de Código

> Código gerado está certo quando passa nos testes. O harness de avaliação precisa extrair o código, executá-lo sem derrubar o host e contabilizar as taxas de aprovação honestamente. Esta lição constrói essa superfície.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fundamentos da Trilha B da Fase 19, lições 70 e 71
**Tempo:** ~90 min

## Objetivos de aprendizagem

- Extrair um bloco de código de uma geração em texto livre de forma que corresponda à regra de pós-processamento da lição 70.
- Executar código candidato em um subprocesso isolado com limite de tempo de relógio (wall-clock timeout), limite de saída e lista de bloqueio (denylist) de importações.
- Pontuar uma tarefa como a fração de strings de asserção fornecidas que passam contra o candidato.
- Calcular pass-at-k para tarefas que amostram múltiplas gerações de um mesmo modelo.
- Tratar falhas de sandbox, erros de sintaxe e timeouts como modos de falha de primeira classe com códigos de saída distintos que o executor pode registrar.

```figure
sandbox-runner
```

## Por que um subprocesso isolado

`exec` inline é um risco de segurança e estabilidade. Um `while True: pass` gerado trava a avaliação para sempre. Um `import shutil; shutil.rmtree('/')` gerado é exatamente tão catastrófico quanto parece. A solução é iniciar um novo interpretador Python por candidato, passar o código via stdin, gravar os resultados das asserções no stdout e matar o processo se ele ultrapassar o limite. O processo host da avaliação continua rodando.

Avaliações reais como HumanEval, MBPP, BigCodeBench e LiveCodeBench usam todas uma sandbox em subprocesso. Algumas adicionam Docker por cima. Nós paramos no subprocesso por um motivo: é portável, faz parte da biblioteca padrão e captura os modos de falha que importam para uma avaliação educacional. Implantações em produção adicionam seccomp, isolamento de rede e sistema de arquivos somente leitura. A próxima lição sobre endurecimento (hardening) fica fora desta trilha.

## O formato de uma tarefa code-exec

Uma tarefa `code_exec` carrega strings de asserção em `targets`. O executor extrai um bloco de código cercado (fenced code block) da geração, constrói um harness de testes ao redor dele e executa o resultado.

```mermaid
flowchart TD
    A[generation text] -->|extract_code_block| B[code string]
    C[task.targets list of assertions] --> D[build runner script]
    B --> D
    D --> E[spawn python subprocess<br/>timeout, denylist, output cap]
    E -->|stdout JSON| F[per-assertion results]
    E -->|timeout| G[result: timeout]
    E -->|nonzero exit| H[result: error]
    F --> I[score = passed / total]
    G --> I
    H --> I
```

A pontuação é uma fração em `[0, 1]`. Uma tarefa com três asserções em que duas passam pontua 0.667. O executor retorna o mesmo formato independentemente do que falhar: as falhas do subprocesso são mapeadas para um código de erro normalizado, e não para um traceback Python subindo até o harness.

## A lista de bloqueio (denylist)

A lista de bloqueio é baseada em importações. Antes de executar o código candidato, o script do executor reescreve importações de módulos perigosos para um stub que lança `ImportError("denied")`. A lista é deliberadamente conservadora: `os.system`, `subprocess`, `socket`, `requests`, `urllib`, `urllib.request`, `urllib.error`, `urllib.parse`, `ctypes`, `shutil`, `http.client`, `asyncio.subprocess`.

Não fingimos que isso é à prova de balas. Código adversarial determinado consegue escapar de qualquer sandbox em processo no Python. A lista de bloqueio é uma linha de contenção adicional. O timeout de tempo de relógio e o limite de saída são os controles principais.

```python
DENIED = {
    "os.system": True,
    "subprocess": True,
    "socket": True,
    "shutil": True,
    "requests": True,
    "urllib": True,
    "ctypes": True,
}
```

Envolvemos o candidato prefixando `import sys` e uma guarda que faz monkey-patch em `os.system` para lançar exceção. O template completo está em `main.py`.

## Timeout de tempo de relógio

Todo subprocesso recebe um orçamento padrão de três segundos de tempo de relógio. O executor usa `subprocess.run(..., timeout=t)`. Se o timeout disparar, o executor captura `TimeoutExpired`, mata o processo e registra um motivo de saída `timeout` para a tarefa. A pontuação para essa tarefa é zero. O executor segue em frente.

O timeout é o argumento `timeout_s` para `run_candidate`; o executor da lição 75 o define uma vez por execução por meio de `code_exec_timeout_s`. Testes unitários de longa duração podem pedir mais, mas `run_candidate` limita o valor entre 0.1 e trinta segundos para manter a suíte controlada.

## Limite de saída

O subprocesso pode inundar o stdout, esgotando a memória do host. O executor lê o stdout em fluxo para um buffer e mata o processo filho assim que o total acumulado ultrapassa 256 KB. O resultado é registrado como `exit_code = error` com a string de detalhe `"output overflow"`. Isso aparece na prática quando uma geração escreve acidentalmente um loop infinito com `print`.

## Pass-at-k

Pass-at-k é o estimador não viesado usado pelo HumanEval e similares. Dados `n` exemplos independentes por tarefa e `c` deles passando, a probabilidade de que uma amostra de tamanho `k` dentre os `n` contenha pelo menos uma solução aprovada é:

```
pass_at_k(n, c, k) = 1 - C(n - c, k) / C(n, k)
```

Quando `n - c < k`, o numerador `C(n - c, k)` é zero pela convenção usual (você não pode escolher `k` falhas a partir de menos que `k` itens), então o valor é `1`. A implementação trata o caso extremo diretamente. Expomos `pass_at_k(n, c, k)` para uso pela camada de leaderboard na lição 74.

```mermaid
flowchart LR
    A[task with n=10 samples] --> B[run each sample]
    B --> C[c samples passed]
    C --> D[pass_at_1 = c/n]
    C --> E[pass_at_5 = 1 - C n-c, 5 / C n, 5]
    C --> F[pass_at_10 = 1 if c>0 else 0]
```

## Códigos de saída

O executor retorna um de cinco desfechos por tarefa:

- `pass` quando todas as asserções passaram.
- `assertion_fail` quando o código rodou, mas pelo menos uma asserção falhou.
- `syntax_error` quando o código não pôde ser importado ou teve um `SyntaxError`.
- `timeout` quando o tempo de relógio expirou.
- `error` para qualquer outra falha, incluindo acertos na lista de bloqueio e estouro de saída (o estouro aparece com o detalhe `"output overflow"`).

A pontuação ainda é uma fração. O código de saída é metadado. Lições posteriores podem decidir se contam um timeout como zero ou como dado ausente.

## O que esta lição não faz

Ela não fornece uma sandbox real. Não executa código não confiável da web aberta. Não lida com tarefas com estado como E/S de arquivos ou chamadas de rede. Essas precisam de um contêiner ou uma microVM. O ponto desta lição é o contrato: um subprocesso isolado, uma lista de bloqueio, um timeout, um limite de saída, um vocabulário limpo de códigos de saída e a matemática do pass-at-k.

## Como ler o código

`main.py` define `extract_code`, `run_candidate`, `score_code_exec` e `pass_at_k`. O script do executor em subprocesso é construído como uma string e passado via `-c` para um novo interpretador Python. Os testes em `code/tests/test_exec.py` exercitam os quatro códigos de saída mais o pass-at-k contra exemplos resolvidos no estilo HumanEval.

Leia `main.py` de cima para baixo. O template do executor é a peça principal. Observe o loop de asserções até conseguir prever o envelope JSON que ele escreve de volta para o processo pai.

## Indo além

Assim que o formato de subprocesso funcionar, a próxima preocupação é portabilidade. Diferentes versões do Python lidam com SIGKILL de formas distintas no Windows. A solução mais limpa é colocar o executor em uma imagem Docker. O próximo passo depois disso é substituir strings de asserção por arquivos reais de testes unitários para que a avaliação corresponda ao que o CI de produção faz. Pare de chamar strings de asserção de testes a partir desse ponto; elas são testes de brinquedo e têm modos de falha de brinquedo.
