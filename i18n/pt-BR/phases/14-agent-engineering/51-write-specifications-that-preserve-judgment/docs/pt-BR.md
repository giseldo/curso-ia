# Escreva Especificações que Preservem o Julgamento

> Uma especificação útil fixa invariantes e evidências enquanto deixa escolhas reversíveis de implementação em aberto. Ela é uma fronteira de decisão, não um roteiro de cinema.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lição 50
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Separar resultado, invariantes, exemplos, não objetivos e prova.
- Marcar decisões como travadas, delimitadas ou delegadas.
- Preservar o julgamento do agente onde as escolhas são baratas e reversíveis.
- Exigir checkpoints humanos onde a consequência ou o comportamento público muda.

## Dois extremos ruins

Uma tarefa subespecificada pede ao agente que adivinhe o sistema. Uma tarefa superespecificada pede que ele transcreva um design que talvez já esteja errado.

O meio-termo útil é um contrato executável:

| Superfície | Propósito |
|---|---|
| Resultado | O resultado observável |
| Invariantes | Condições que devem permanecer sempre verdadeiras |
| Exemplos | Casos concretos que revelam intenção |
| Não objetivos | Comportamento adjacente intencionalmente excluído |
| Política de decisão | Quais escolhas são travadas, delimitadas ou delegadas |
| Prova | Evidência exigida antes da conclusão |

## Três modos de decisão

- **Travada (`locked`):** o agente não deve escolher. Use para compatibilidade pública, autoridade, segurança, custo irreversível ou compromisso de produto.
- **Delimitada (`bounded`):** o agente pode escolher dentro de limites explícitos. Use para orçamentos de busca, contagens de retentativa, dependências permitidas ou uma família de interfaces conhecida.
- **Delegada (`delegated`):** o agente é dono da escolha e deve explicá-la. Use para estrutura local, nomes, refatorações reversíveis e detalhes de implementação.

```mermaid
flowchart LR
  D[Decisão] --> C{Consequência e reversibilidade}
  C -->|Alta consequência| L[Travada]
  C -->|Faixa segura conhecida| B[Delimitada]
  C -->|Barata e reversível| A[Delegada]
  L --> H[Checkpoint humano]
  B --> P[Agente propõe dentro dos limites]
  A --> I[Agente implementa e prova]
```

## Especifique comportamento por meio de exemplos

Exemplos comprimem intenção melhor do que adjetivos. "Útil", "robusto" e "pronto para produção" não são executáveis. Um pequeno conjunto de exemplos normais, de borda, de falha e proibidos dá tanto ao construtor quanto ao verificador algo concreto.

Exemplos não substituem invariantes. Um caso aprovado não consegue provar uma regra universal de segurança.

## A prova deve corresponder à afirmação

- Um teste unitário prova um contrato local de função.
- Um teste de fio (wire test) prova serialização e comportamento de transporte.
- Uma jornada de navegador prova um caminho de interface.
- Um conjunto de replay prova comportamento sobre casos representativos.
- Um log de auditoria prova que fronteiras de autoridade se mantiveram.

Não aceite uma camada inferior como prova de uma afirmação de camada superior.

## Preserve incógnitas deliberadamente

Uma especificação pode dizer "a implementação pode escolher qualquer fonte somente leitura que retorne dentro do orçamento de tempo". Isso não é imprecisão. É uma decisão delegada intencional com uma fronteira e uma prova.

Especificações devem evoluir quando a evidência muda. Preserve o motivo por trás de escolhas travadas e delimitadas para que equipes futuras possam revisá-las sem arqueologia.

## Construa na prática

O laboratório valida cada superfície de contrato, verifica modos de decisão e grava `outputs/executable-specification.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Mude a decisão de escrita em produção de travada para delegada. Explique por que o esquema aceita o valor, mas o risco de produto não.

## Exercícios

1. Converta um ticket do backlog nas seis superfícies de especificação.
2. Substitua três instruções de implementação por uma invariante e dois exemplos.
3. Marque cada decisão e justifique cada escolha travada ou delimitada.
4. Adicione um recibo de prova para cada invariante.
5. Remova uma restrição que não tenha evidência nem justificativa de risco.

## Leitura complementar

- [Nuseibeh and Easterbrook, Requirements Engineering: A Roadmap](https://www.cs.toronto.edu/~sme/papers/2000/ICSE2000.pdf), para a relação entre objetivos, especificações precisas, validação, acordo e evolução.
- [Zave and Jackson, Four Dark Corners of Requirements Engineering](https://doi.org/10.1145/237432.237434), para separar premissas ambientais, requisitos e especificações.
- [Gotel and Finkelstein, An Analysis of the Requirements Traceability Problem](https://doi.org/10.1109/ICRE.1994.292398), para preservar por que um requisito existe e de onde veio.

## O que você guarda

Guarde `outputs/executable-specification.json`. Ele se torna o contrato que agentes de codificação e revisores humanos compartilham.
