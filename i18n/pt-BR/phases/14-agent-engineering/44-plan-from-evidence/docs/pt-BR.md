# Construa um Plano de Execução Apoiado por Evidências

> Um plano não é uma lista de tarefas mais bonita. É um grafo de dependências no qual cada alteração tem um motivo e cada nó terminal tem uma prova.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lição 43
**Tempo:** ~65 minutos

## Objetivos de aprendizagem

- Converter um enquadramento de tarefa em itens de trabalho com evidência e prova.
- Modelar a ordenação como dependências em vez de sequência em prosa.
- Detectar fatos ausentes, dependências desconhecidas e ciclos antes de editar.
- Separar etapas que podem rodar juntas de etapas que precisam esperar.

## Por que planos de agentes falham

Planos fracos repetem a solicitação no tempo futuro:

1. Atualizar a API.
2. Adicionar testes.
3. Atualizar a documentação.

Nada nessa lista diz o que foi encontrado, por que esses arquivos estão corretos, qual contrato muda primeiro ou o que pode acontecer em paralelo. Um agente pode seguir cada passo e ainda assim gerar retrabalho.

Um plano forte assume cinco compromissos para cada item de trabalho:

| Compromisso | Propósito |
|---|---|
| Identificador | Referência estável para dependências e handoff |
| Alteração | A menor mudança de comportamento ou contrato |
| Evidência | Fatos do repositório que justificam a alteração |
| Dependências | Trabalho que precisa ser verdadeiro antes |
| Prova | A checagem exata que encerra o item |

## Planeje o contrato antes de suas implementações

Quando múltiplas superfícies dependem do mesmo comportamento, defina o comportamento primeiro. Testes, implementação, documentação e integração podem então compartilhar um único contrato em vez de inventar quatro versões.

```mermaid
flowchart LR
  C[Contrato] --> I[Implementação]
  C --> D[Documentação]
  I --> G[Portão de integração]
  D --> G
```

O grafo expõe a concorrência segura. Implementação e documentação podem avançar juntas depois que o contrato é fixado. A integração espera por ambas.

## Evidências mudam o plano

Evidência do repositório não é decoração. Ela deve ser capaz de mudar o trabalho:

- Um helper existente elimina uma nova abstração planejada.
- Um teste de compatibilidade força uma etapa de migração.
- Uma restrição de implantação move uma mudança de esquema para outra tarefa.
- Um tipo de resposta público muda a ordem de implementação e documentação.

Se a evidência não consegue mudar o plano, provavelmente não é evidência para aquela decisão.

## Projete para interrupção

Sessões de agentes de codificação terminam de forma inesperada. Um plano retomável tem itens de trabalho pequenos o bastante para que outra sessão consiga determinar:

- qual item está concluído;
- qual prova rodou;
- quais artefatos mudaram;
- quais dependências agora estão desbloqueadas;
- qual é o próximo item seguro.

Não codifique o estado apenas em caixas marcadas dentro de um chat. Armazene o plano ao lado do trabalho.

## Validação do plano

Rejeite o plano antes da execução quando:

- um identificador estiver duplicado;
- um item de trabalho não tiver evidência;
- um item de trabalho não tiver prova;
- uma dependência nomear um item desconhecido;
- o grafo contiver um ciclo;
- a primeira ação irreversível ocorrer antes de a incerteza relevante ser resolvida.

As cinco primeiras checagens são mecânicas. A última exige julgamento e deve ser apontada explicitamente.

## Construa na prática

`code/main.py` modela itens de trabalho, valida seus recibos, calcula ondas de execução com uma ordenação topológica e grava `outputs/evidence-plan.json`.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

O exemplo produz três ondas. A definição de contrato roda primeiro. Implementação e documentação rodam juntas. O portão de integração roda por último.

## Use na prática com um agente de codificação

Peça ao agente para produzir o plano antes de alterar arquivos. Revise o plano observando três pontos:

1. Toda afirmação de caminho e comportamento tem um recibo do repositório.
2. Todo item tem uma prova clara de conclusão.
3. O grafo adia trabalho caro ou irreversível até que a incerteza da qual ele depende seja resolvida.

Aprove o plano, não uma promessa vaga de ter cuidado.

## Exercícios

1. Adicione um item de migração que exija aprovação humana explícita.
2. Crie um ciclo e explique o desacordo oculto de produto por trás dele.
3. Divida um item que tenha dois comandos de prova.
4. Adicione um item de trabalho que possa rodar na segunda onda sem tocar em nenhum dos ramos existentes.
5. Renderize o plano como Markdown mantendo o JSON como fonte de verdade.

## Leitura complementar

- [Nuseibeh and Easterbrook, Requirements Engineering: A Roadmap](https://www.cs.toronto.edu/~sme/papers/2000/ICSE2000.pdf), para a relação iterativa entre objetivos, especificações, acordo e evolução.
- [Barry Boehm, A Spiral Model of Software Development and Enhancement](https://dl.acm.org/doi/10.1145/12944.12948), para ordenar o desenvolvimento em torno da resolução de riscos em vez de uma sequência linear fixa.

## O que você guarda

Guarde `outputs/evidence-plan.json`. Ele se torna o contrato de delegação na próxima lição.
