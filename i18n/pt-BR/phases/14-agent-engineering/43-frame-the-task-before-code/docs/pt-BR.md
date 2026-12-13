# Enquadre a Tarefa Antes que o Agente Escreva Código

> Um agente de codificação consegue implementar uma tarefa clara rapidamente. Ele também consegue implementar uma tarefa obscura rapidamente. A velocidade é a mesma. O custo não.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lições 31 e 36
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Transformar uma solicitação em um enquadramento de tarefa delimitado antes de editar.
- Separar fatos do repositório de premissas e perguntas em aberto.
- Definir caminhos permitidos, caminhos proibidos e evidência de aceitação.
- Decidir quando o reconhecimento é suficiente para começar o trabalho.

## A falha cara

"Adicionar proteção contra e-mail duplicado" parece específico. Não é. A unicidade pertence à API, ao serviço de domínio ou ao banco de dados? A comparação diferencia maiúsculas de minúsculas? Qual formato de erro já é público? Uma migração é permitida? Qual teste prova o comportamento?

Um agente capaz preencherá essas lacunas com escolhas plausíveis. Esse é o caso perigoso, porque a implementação pode ficar limpa, testada e ainda assim incompatível com o sistema.

A primeira unidade de trabalho de um agente de codificação, portanto, não é uma edição. É um enquadramento de tarefa apoiado em evidências do repositório.

## O enquadramento da tarefa

Um enquadramento útil tem seis campos:

| Campo | Pergunta |
|---|---|
| Objetivo | Qual comportamento observável deve mudar? |
| Fatos do repositório | O que você verificou no código, nos testes, na configuração ou no histórico? |
| Caminhos permitidos | Onde a alteração pode pousar? |
| Caminhos proibidos | O que deve permanecer intocado? |
| Evidência de aceitação | Quais comandos ou observações provam o objetivo? |
| Incógnitas | Quais decisões ainda precisam de evidência ou julgamento humano? |

Fatos precisam de recibos. "A API usa 409 para duplicatas" não é um fato até que você consiga apontar para o teste ou handler existente. Um caminho de arquivo e uma linha são suficientes. Um resultado de comando é melhor quando o comportamento importa.

```mermaid
flowchart LR
  R[Solicitação] --> I[Inspecionar repositório]
  I --> F[Fatos com evidência]
  F --> B[Enquadramento delimitado]
  B --> D{Incógnita bloqueia o design?}
  D -->|Sim| Q[Perguntar ou investigar]
  D -->|Não| P[Planejar a alteração]
```

## Reconhecimento é uma busca por restrições

Não leia o repositório inteiro. Busque as superfícies que restringem a alteração:

1. O comportamento atual e seu chamador.
2. O teste existente mais próximo.
3. O contrato público ou formato serializado.
4. As instruções do projeto que regem o caminho.
5. Os comandos de build e verificação.
6. Alterações concluídas semelhantes que revelem padrões locais.

Pare quando cada decisão planejada estiver apoiada por evidência, explicitamente delegada ou listada como incógnita. Ler mais depois desse ponto costuma ser procrastinação.

## Incógnitas não são falhas

Uma incógnita é uma lacuna controlada. Uma premissa é uma resposta descontrolada para essa lacuna.

Classifique cada incógnita:

- **Descobrível:** o repositório ou o sistema em execução pode respondê-la.
- **Decidível:** o contrato da tarefa dá ao agente autoridade para escolher.
- **Humana:** a escolha altera comportamento de produto, custo, risco ou compatibilidade pública.
- **Adiada:** a escolha está fora desta fatia e pertence aos não objetivos.

O agente deve prosseguir através de incógnitas descobríveis e delegadas. Deve pausar nas incógnitas humanas antes que a escolha fique enterrada no código.

## Aceitação antes da implementação

Escreva a prova antes do patch. A prova pode ser:

- um comando focado de teste unitário ou de integração;
- uma jornada de navegador com viewport nomeado e estado esperado;
- uma requisição de rede e o contrato exato de resposta;
- uma medição de desempenho com um limiar;
- uma verificação de escopo que confirme que nenhum arquivo não relacionado mudou.

"Testes passam" não é um plano de prova. Nomeie o teste autoritativo e a afirmação que ele sustenta.

## Construa na prática

O laboratório cria um `TaskFrame`, valida seus limites e evidências e grava `outputs/task-frame.md`.

Execute a partir do diretório desta lição:

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Quebre o exemplo de quatro maneiras: remova o objetivo, remova um recibo de fato, sobreponha um caminho permitido e um proibido, e remova o comando de aceitação. O validador deve recusar cada enquadramento por um motivo diferente.

## Use na prática em um repositório real

Antes de pedir a um agente para editar:

1. Escreva o objetivo como um comportamento, não como uma alteração de arquivo.
2. Registre dois ou três fatos com evidência exata.
3. Nomeie o menor conjunto de caminhos permitidos.
4. Nomeie o espaço negativo explicitamente.
5. Escreva o comando ou observação que encerra a tarefa.
6. Liste as decisões que você ainda não conquistou.

O enquadramento deve caber em uma tela. Se não couber, a tarefa pode conter múltiplas alterações verificáveis de forma independente.

## Exercícios

1. Enquadre um bug real de um dos seus repositórios sem propor uma solução.
2. Encontre uma afirmação no enquadramento que seja, na verdade, uma premissa. Substitua-a por evidência.
3. Adicione uma incógnita humana cuja resposta mudaria o contrato público.
4. Divida um caminho permitido amplo no menor conjunto seguro.
5. Adicione um recibo de escopo à evidência de aceitação.

## Leitura complementar

- [Nuseibeh and Easterbrook, Requirements Engineering: A Roadmap](https://www.cs.toronto.edu/~sme/papers/2000/ICSE2000.pdf), para ancorar a implementação em objetivos do mundo real e restrições evolutivas.
- [Yang et al., SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering](https://arxiv.org/abs/2405.15793), para evidências de que a interface ao redor de um agente de codificação altera sua eficácia.

## O que você guarda

Guarde `outputs/task-frame.md`. Ele é a entrada para a próxima lição, em que o enquadramento se torna um plano de execução apoiado por evidências.
