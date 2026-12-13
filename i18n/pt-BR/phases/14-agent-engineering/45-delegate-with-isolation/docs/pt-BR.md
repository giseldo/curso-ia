# Delegue Trabalho de Agentes com Isolamento e Contratos de Merge

> Agentes em paralelo só economizam tempo de relógio quando o trabalho é independente. Caso contrário, convertem uma tarefa clara em um problema de coordenação com taxa de falha mais rápida.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lições 39 e 44
**Tempo:** ~70 minutos

## Objetivos de aprendizagem

- Decidir se a delegação se justifica por independência real.
- Dar a cada trabalhador propriedade exclusiva de arquivos e prova explícita.
- Calcular ondas de execução a partir de dependências.
- Projetar um contrato de merge para combinar o trabalho dos agentes com segurança.

## O teste do paralelismo

Não delegue apenas porque há mais agentes disponíveis. Delegue quando pelo menos uma destas condições for verdadeira:

- duas investigações conseguem responder a incógnitas diferentes de forma independente;
- duas implementações possuem arquivos e contratos disjuntos;
- um revisor consegue inspecionar um artefato concluído sem alterá-lo;
- uma verificação externa lenta pode rodar enquanto o trabalho local continua.

Mantenha o trabalho serial quando os agentes precisarem dos mesmos arquivos, da mesma decisão não resolvida ou do mesmo ambiente mutável.

## Uma unidade de trabalho é um contrato

Cada unidade delegada precisa de:

| Campo | Significado |
|---|---|
| Objetivo | Um resultado observável |
| Responsável | Um trabalhador responsabilizável |
| Caminhos | Propriedade exclusiva de escrita |
| Dependências | Unidades concluídas exigidas antes de começar |
| Prova | Evidência exata devolvida ao integrador |
| Handoff | Arquivos alterados, decisões tomadas, risco restante |

"Cuide do backend" não é uma unidade de trabalho. "Implemente a checagem de duplicata em `app/accounts.py` e prove com o teste focado de contas" é.

## O isolamento tem três camadas

1. **Isolamento de sistema de arquivos:** worktrees ou sandboxes separados evitam edições compartilhadas acidentais.
2. **Isolamento de propriedade:** contratos impedem que dois trabalhadores editem intencionalmente o mesmo caminho.
3. **Isolamento de estado:** logs e saídas separados impedem que um trabalhador sobrescreva a evidência de outro trabalhador.

Isolamento de sistema de arquivos não resolve propriedade. Dois worktrees limpos ainda podem produzir designs conflitantes. O contrato de merge deve resolver interfaces compartilhadas antes do início do trabalho.

```mermaid
flowchart TD
  P[Plano aprovado] --> A[Unidade de trabalho da API]
  P --> D[Unidade de trabalho de Docs]
  A --> H1[Prova e handoff]
  D --> H2[Prova e handoff]
  H1 --> R[Revisão de integração somente leitura]
  H2 --> R
  R --> G[Portão completo de verificação]
```

## O integrador não reconstrói o trabalho

O integrador deve:

1. confirmar que cada handoff corresponde ao seu escopo atribuído;
2. ler a saída da prova, não apenas o resumo do trabalhador;
3. combinar alterações na ordem das dependências;
4. executar o portão completo entre unidades;
5. rejeitar expansão oculta de escopo;
6. registrar conflitos como novas decisões, não como edições silenciosas.

Se a integração exigir reescrever a maior parte do resultado de um trabalhador, a decomposição original estava errada.

## Papéis humanos e de agentes

Delegação não remove o julgamento humano. O humano continua dono das escolhas que alteram comportamento público, risco, autoridade ou custo irreversível. Agentes podem assumir investigação delimitada, implementação, verificação e revisão.

Isso é autonomia calibrada: o sistema concede liberdade onde evidência e rollback são fortes, e exige um checkpoint onde a consequência é alta.

## Construa na prática

O laboratório verifica sobreposição de caminhos, valida dependências, calcula ondas seguras de execução e grava `outputs/delegation-plan.json`.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Altere a unidade de docs para possuir `app/`. O plano deve bloquear porque esse caminho pai se sobrepõe à unidade da API.

## Exercícios

1. Decomponha uma alteração real em duas unidades de trabalho independentes e um integrador.
2. Encontre uma divisão paralela proposta que apenas pareça independente. Enuncie a decisão compartilhada.
3. Adicione um trabalhador de pesquisa somente leitura cuja saída seja uma tabela de fatos.
4. Adicione um portão de merge que verifique o conjunto final de arquivos alterados contra todos os contratos de unidade.
5. Defina uma regra de cancelamento para um trabalhador cuja dependência se torne inválida.

## Leitura complementar

- [Reid Smith, The Contract Net Protocol](https://doi.org/10.1109/TC.1980.1675516), para um tratamento formal inicial de alocação distribuída de tarefas e relato de resultados.
- [Eric Horvitz, Principles of Mixed-Initiative User Interfaces](https://dl.acm.org/doi/10.1145/302979.303030), para decidir quando a automação deve agir e quando deve devolver o controle a uma pessoa.

## O que você guarda

Guarde `outputs/delegation-plan.json`. Ele registra por que a divisão é segura, quem é dono de cada caminho e qual prova a integração deve receber.
