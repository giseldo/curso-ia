# Transforme Toda Correção de Agente em uma Melhoria do Sistema

> Uma correção que vive apenas no chat corrige uma execução. Uma correção promovida a um teste, limite, exemplo ou ferramenta melhora toda execução futura.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lições 37 a 41
**Tempo:** ~65 minutos

## Objetivos de aprendizagem

- Converter correções de agentes em controles duráveis.
- Posicionar cada controle na camada mais precoce capaz de evitar recorrência.
- Deduplicar lições repetidas com impressões digitais estáveis.
- Aposentar controles que não protegem mais um risco real.

## Correções são evidências

Quando você diz a um agente "não edite esse arquivo", você aprendeu que o limite de escopo não era executável. Quando você diz "esse formato de saída está errado", você aprendeu que faltava um exemplo ou um teste. Quando o setup falha de novo, você aprendeu que o conhecimento de ambiente pertence à automação.

Trate a correção como uma observação sobre o sistema de trabalho, não como uma falha de escrita de prompt.

## Promova para a camada eficaz mais precoce

Use esta ordem:

| Falha recorrente | Destino durável |
|---|---|
| Resultado errado ou regressão | Teste ou avaliação |
| Ação fora de escopo ou insegura | Política de escopo ou permissão |
| Erro repetido de setup ou comando | Automação ou ferramenta |
| Erro repetido de formato de saída | Exemplo canônico mais validador |
| Convenção local ambígua | Instrução com checagem de cenário |
| Desacordo de produto | Registro de decisão humana |

Controles mais precoces são mais baratos. Um tipo que impede um estado inválido é mais forte do que um comentário de revisão que o captura depois. Um teste focado é mais forte do que um parágrafo pedindo para o agente lembrar.

```mermaid
flowchart LR
  O[Correção observada] --> C[Encontrar causa raiz]
  C --> T{Dono mais precoce}
  T --> E[Exemplo ou tipo]
  T --> V[Teste ou avaliação]
  T --> S[Escopo ou política]
  T --> A[Automação]
  T --> H[Decisão humana]
  E --> N[Próxima execução começa mais forte]
  V --> N
  S --> N
  A --> N
  H --> N
```

## O registro da catraca

Capture:

- sintoma;
- causa raiz;
- consequência;
- contagem de recorrência;
- controle escolhido;
- verificação para o controle;
- responsável;
- data para revisar ou aposentar.

Não promova toda preferência pontual. Promova uma correção quando a recorrência ou a consequência justificar complexidade permanente.

## Separe causa de sintoma

"O agente editou o README" é um sintoma. Causas possíveis incluem:

- a tarefa permitia a raiz do repositório;
- docs eram implicitamente considerados seguros;
- o plano agrupava implementação e documentação;
- dois trabalhadores tinham propriedade sobreposta.

Cada causa pertence a um controle diferente. Uma regra que apenas repete o sintoma falhará no próximo caso ligeiramente diferente.

## Controles também decaem

Controles antigos podem entrar em conflito, inchar o contexto e codificar um sistema que não existe mais. Toda regra promovida precisa de uma checagem de aposentadoria. Remova ou reescreva quando:

- a arquitetura subjacente mudou;
- um controle executável mais forte a substituiu;
- a falha não recorreu em uma janela significativa;
- o controle cria mais atrito do que o risco que previne.

O objetivo não é o arquivo de instruções mais longo. É o menor sistema que preserva julgamento conquistado com esforço.

## Construa na prática

O laboratório classifica correções, promove-as em controles, gera impressões digitais para duplicatas e grava `outputs/feedback-ratchet.json`.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Adicione duas correções redigidas de forma diferente com a mesma causa. Melhore a normalização até que elas colapsem em um único controle sem colapsar falhas não relacionadas.

## Exercícios

1. Pegue cinco correções de uma sessão recente de codificação e classifique seus verdadeiros responsáveis.
2. Substitua uma regra em prosa por um teste executável.
3. Adicione ponderação por consequência para que uma primeira ocorrência severa possa ser promovida imediatamente.
4. Adicione um responsável e uma data de aposentadoria à saída do laboratório.
5. Revise uma instrução existente de agente e apague-a somente após provar que existe um controle mais forte.

## Leitura complementar

- [Basili, Caldiera, and Rombach, The Goal Question Metric Approach](https://www.cs.toronto.edu/~sme/CSC444F/handouts/GQM-paper.pdf), para transformar objetivos em perguntas e medições operacionais.
- [Shinn et al., Reflexion](https://arxiv.org/abs/2303.11366), para usar rastros de feedback para melhorar decisões futuras sem alterar os pesos do modelo.
- [Madaan et al., Self-Refine](https://arxiv.org/abs/2303.17651), para feedback iterativo e revisão dentro de um loop de tarefa.

## O que você guarda

Guarde `outputs/feedback-ratchet.json`. Ele é o ponto final durável da trilha de Engenharia Assistida por Agentes e a entrada para futuras alterações do workbench.
