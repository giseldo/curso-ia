---
id: cloud-sandbox-clock-and-bill
title: Um build de um dia em um sandbox que vive uma hora
card: sandboxes
kind: estimate
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, applied-ai-engineer]
rounds: [system-design, screen]
tags: [sandbox, cloud, ttl, cost, capacity]
minutes: 8
lessons: []
manuals: [docker-sandboxes-101#s-sbx-cloud-run-move-and-ttl]
practice: []
cheatsheet: [docker-sandboxes]
related: [sandboxes/template-or-kit-for-the-toolchain]
updated: 2026-11-03
---

Um build leva cerca de um dia de tempo de relógio, e você quer rodá-lo em um sandbox na nuvem porque fechar a tampa do notebook encerra execuções locais. Estime o que acontece se você aceitar todos os padrões, depois configure o relógio e o shape, e dê a ordem de grandeza da fatura mostrando o raciocínio.

## Short answer

Com os padrões, o sandbox é o shape `small`, 2 vCPU e 4096 MiB, com TTL de uma hora a partir da criação e sem `--on-timeout`, então o servidor o interrompe se puder retomá-lo e o exclui caso contrário, e o build morre após uma hora. Defina `--ttl` até o teto de 24 horas a partir da criação com `--on-timeout stop`, estenda com `sbx --cloud ttl +2h` se necessário, e escolha `xl`, 16 vCPU e 32768 MiB, a $1.12 por hora no blog de lançamento. Um dia nesse shape é um pouco mais que um dia de horas vezes cerca de um dólar, então abaixo de trinta dólares, bem dentro do crédito promocional de $250, e um sandbox parado não é cobrado por computação.

## Full answer

### Os shapes

| Shape | vCPU | Memória | Preço por hora, blog de lançamento |
|---|---|---|---|
| `micro` | 1 | 2048 MiB | $0.07 |
| `small`, o padrão | 2 | 4096 MiB | $0.14 |
| `medium` | 4 | 8192 MiB | $0.28 |
| `large` | 8 | 16384 MiB | $0.56 |
| `xl` | 16 | 32768 MiB | $1.12 |

O par `--cpus` e `--memory` precisa nomear um dos cinco shapes. Os preços vêm do blog de lançamento e a árvore de documentação não imprime nenhum, então a fatura é uma estimativa, não uma cotação. O blog mede computação por segundo, e a documentação confirma apenas que um sandbox parado não é cobrado por computação.

### O relógio

O TTL é de uma hora por padrão e no máximo 24 horas a partir da criação. `ttl +2h` estende abaixo desse teto e nunca encurta. `--on-timeout` escolhe `stop`, `restart` ou `delete`; `restart` precisa de um `--ttl` de pelo menos uma hora, e um sandbox com volume precisa usar `delete`. Um sandbox parado reporta `stopped`, e seu relógio reinicia ao retomar. Portanto, um trabalho mais longo que o teto precisa de um checkpoint: salve um template ou deixe o trabalho cair em um volume, que é um snapshot tirado quando o sandbox sai, onde o último sandbox a sair o sobrescreve.

### Cotas e o que se move

Uma conta começa com 10 sandboxes concorrentes, 50 sandboxes armazenados, 100 volumes, 100 segredos e 3 imagens em preparação. `sbx move NAME --to cloud` captura o sistema de arquivos como imagem e inicia um novo sandbox com um novo id; o processo do build não se move, então o agente roda o build novamente. Regras de rede de kit e o ambiente local viajam dentro da imagem. Segredos, a montagem do host, regras de política locais, bindings de porta do host e processos em execução ficam para trás, e arquivos de credenciais gravados por um login interativo viajam a menos que sejam excluídos antes. A nuvem tem seu próprio armazenamento para segredos e políticas, recusa regras de método HTTP e perfis de governança, e uma porta publicada vira uma URL HTTPS pública que precisa de autenticação própria. Você precisa do `sbx` 0.45.1 ou posterior e de um plano pay-as-you-go.

## Follow-ups

- **Level 3:** O build acaba precisando de mais de um dia. O que você faz? Expected: divida-o com um checkpoint, salvamento de template ou um volume, porque o TTL não pode passar de 24 horas a partir da criação.
- **Level 3:** Você moveu o sandbox do notebook no meio do build. O build continua na nuvem? Expected: não; apenas o sistema de arquivos viaja, o processo fica para trás e o agente o executa novamente.
- **Level 4:** Quais arquivos você excluiria antes de mover? Expected: arquivos de credenciais de logins interativos, porque snapshots copiam arquivos comuns e o cofre de segredos não viaja.
- **Level 4:** Por que seu cálculo é uma estimativa e não um valor para enviar ao financeiro? Expected: preços vêm de um blog e não da documentação, cobrança por segundo é uma afirmação de blog, e apenas a regra de parado-não-cobrado está na documentação.

## Wrong answers

- "O TTL padrão é um dia." É uma hora; um dia é o teto.
- "Encurte o TTL com uma extensão negativa." `ttl` apenas estende e nunca encurta.
- "`sbx move` leva o build em execução." Ele leva a imagem do sistema de arquivos, e o processo é perdido.

## Taught in

A [seção de nuvem](../../../manuals/docker-sandboxes-101/sections/7-1-sbx-cloud-run-move-and-ttl.md) lista os shapes, as regras de TTL, as cotas e o que `sbx move` deixa para trás.
