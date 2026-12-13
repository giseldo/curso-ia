# Arquitetura hierárquica e seu modo de falha

> Hierárquico é supervisor aninhado. Agentes gerentes sobre submanagers sobre workers. O `Process.hierarchical` do CrewAI é a versão de livro-texto: um `manager_llm` delega tarefas dinamicamente e valida saídas. O equivalente no LangGraph é `create_supervisor(create_supervisor(...))`. É o padrão natural quando a tarefa é realmente um organograma. Também é o padrão com maior probabilidade de colapsar em loops gerenciais — agentes gerentes atribuem trabalho mal, interpretam errado as subsaídas ou não chegam a consenso. O sequencial muitas vezes vence.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 05 (Padrão supervisor)
**Tempo:** ~60 minutos

## O problema

Depois que o padrão supervisor faz sentido, o próximo passo natural é: "e se os workers forem eles mesmos supervisores?". Equipes têm subequipes; empresas têm departamentos de departamentos. Arquiteturas hierárquicas espelham isso.

O problema: gerentes LLM não são iguais a gerentes humanos. Um gerente humano tem crenças estáveis sobre o que seus subordinados sabem. Um gerente LLM re-raciocina a organização a cada turno a partir do que estiver em seu contexto. Um pequeno desvio nesse contexto e a árvore inteira aloca o trabalho errado.

## O conceito

### A forma

```
                 Manager
                  ┌─────┐
                  └──┬──┘
            ┌────────┴────────┐
            ▼                 ▼
        Sub-Mgr A         Sub-Mgr B
        ┌─────┐           ┌─────┐
        └──┬──┘           └──┬──┘
          ┌┴──┬──┐          ┌┴──┐
          ▼   ▼  ▼          ▼   ▼
        W1  W2  W3         W4  W5
```

Todo nó interno planeja, delega e sintetiza. Apenas as folhas fazem o trabalho.

### Onde brilha

- **Mapeamento claro da organização.** Se a tarefa real é departamental ("o jurídico revisa o documento, o financeiro revisa, a engenharia revisa, depois resuma para a diretoria"), a hierarquia é explícita.
- **Sumarização local.** Cada submanager sintetiza a saída da sua equipe antes de o gerente do topo vê-la. O gerente do topo vê três resumos de submanagers, não quinze saídas de workers.

### Onde quebra

Três modos de falha que os post-mortems de 2026 continuam encontrando:

1. **Erro de atribuição de tarefa.** O gerente lê o objetivo, alucina uma decomposição e delega ao submanager errado. Como o submanager trabalha obedientemente no que recebeu, o erro só aparece na síntese do topo — um nível distante de onde um humano poderia tê-lo pego.
2. **Interpretação errada da saída.** O submanager retorna "não foi possível verificar a afirmação X". O gerente do topo resume como "afirmação X não confirmada". O significado se desloca a cada nível.
3. **Loops de consenso.** Dois submanagers discordam; o gerente do topo pede que reconciliem; eles redelegam para baixo; os workers rodam de novo; os submanagers retornam respostas ligeiramente diferentes; loop. O `Process.hierarchical` do CrewAI se protege disso com limites de passos, mas o próprio limite passa a ser um hiperparâmetro.

### A pergunta decisiva

Sequencial (pipeline linear) vs hierárquico: sua tarefa realmente tem subequipes independentes, ou é um fluxo linear fingindo ser uma árvore? Se for o segundo caso, use sequencial. Se for o primeiro, use hierárquico, mas reserve regras explícitas de reconciliação.

### Implementação em framework de papéis

O `Process.hierarchical` do CrewAI conecta um LLM gerente sobre crews especialistas. O gerente:

- recebe a tarefa de nível mais alto,
- atribui subtarefas às crews,
- avalia as saídas das crews,
- decide se aceita, redelega ou itera.

Documentação: https://docs.crewai.com/en/introduction (procure "Hierarchical Process" em Core Concepts).

### Implementação em framework de grafos

O LangGraph usa chamadas aninhadas de `create_supervisor`. O supervisor interno tem seu próprio grafo; o supervisor externo trata o grafo interno como um nó opaco. Isso é mais limpo que o CrewAI para depuração (dá para percorrer cada grafo separadamente), mas mais difícil para expressar a remodelagem dinâmica da árvore.

Referência: https://reference.langchain.com/python/langgraph-supervisor.

```figure
swarm-hierarchy-token
```

## Construa na prática

`code/main.py` executa uma hierarquia de 3 níveis:

- gerente do topo: divide uma tarefa nos ramos "engineering" e "legal",
- submanager de engenharia: divide em workers "frontend" e "backend",
- submanager jurídico: um worker.

A demo contrasta o caminho feliz (todos concordam) com um **caminho perturbado**, em que a decomposição do gerente do topo rotula "legal" como "finance", e observa o erro em cascata — o submanager faz obedientemente o trabalho financeiro, o sintetizador do topo reporta achados financeiros e a pergunta jurídica original fica sem resposta.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

A saída mostra os dois caminhos lado a lado, com "o que foi pedido" vs "o que foi entregue".

## Use na prática

`outputs/skill-hierarchy-fitness.md` avalia se uma tarefa deve usar hierárquico, sequencial ou supervisor plano. Entradas: descrição da tarefa, estrutura organizacional, orçamento de reconciliação. Saída: recomendação de padrão com os modos de falha específicos contra os quais se proteger.

## Entregue

Se for entregar hierárquico:

- **Limite a profundidade da árvore em 2.** Três níveis já escondem a maioria dos erros da observabilidade.
- **Orçamento explícito de reconciliação.** Defina o máximo de rodadas antes de o gerente do topo ter de se comprometer. Geralmente 2.
- **Proveniência em toda síntese.** O resumo de cada nó deve citar quais saídas de folhas o produziram.
- **Alerta de desvio de decomposição.** Registre a decomposição do gerente a cada passo; compare com a consulta do usuário. Se a decomposição deixar de cobrir a consulta, dispare um alerta.

## Exercícios

1. Execute `code/main.py` e compare o caminho feliz com o perturbado. Quantos níveis de handoff gerencial são necessários até a saída do topo divergir totalmente da pergunta do usuário?
2. Adicione um terceiro nível (topo → sub → sub-sub → worker). Meça com que frequência o caminho perturbado se corrige sozinho vs diverge completamente conforme a profundidade cresce.
3. Implemente um worker "canário" em cada submanager que sempre recebe a pergunta original do usuário sem alterações. Use a resposta do canário para detectar desvio de decomposição. Como o gerente deve reagir quando o canário discorda da resposta sintetizada?
4. Leia a documentação do `Process.hierarchical` do CrewAI. Identifique uma proteção concreta que o CrewAI aplica (limite de passos, restrição de manager_llm) e descreva qual modo de falha ela combate.
5. Compare supervisores aninhados do LangGraph com o hierárquico do CrewAI. Qual torna mais barato detectar loops de reconciliação?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Hierárquico | "Padrão organograma" | Supervisores sobre supervisores; apenas as folhas fazem o trabalho. |
| Manager LLM | "O chefe" | O LLM que decompõe, atribui e valida em um nó interno. |
| Desvio de decomposição | "O chefe perdeu o fio" | A divisão do gerente do topo deixa de cobrir a pergunta original. |
| Loop de reconciliação | "Reuniões sem fim" | Submanagers discordam; o topo redelega; os workers rodam de novo; loop até esgotar o orçamento. |
| Teto de profundidade 2 | "Não vá além de 2 níveis" | Proteção empírica: 3+ níveis colapsam a observabilidade. |
| Pergunta canário | "Verdade de referência em cada nível" | Um worker que sempre recebe a consulta original inalterada, para detectar desvio. |
| Cadeia de proveniência | "Quem disse o quê" | Rastro de cada síntese até as saídas das folhas que a produziram. |

## Leitura complementar

- [CrewAI introduction — Process.hierarchical](https://docs.crewai.com/en/introduction) — hierárquico de livro-texto com um LLM gerente
- [LangGraph supervisor reference](https://reference.langchain.com/python/langgraph-supervisor) — supervisor aninhado via `create_supervisor`
- [Anthropic engineering — Research system](https://www.anthropic.com/engineering/multi-agent-research-system) — por que a Anthropic escolheu deliberadamente o supervisor plano em vez do hierárquico
- [Cemri et al. — Why Do Multi-Agent LLM Systems Fail?](https://arxiv.org/abs/2503.13657) — taxonomia MAST; a seção sobre falhas de coordenação documenta o desvio de decomposição
