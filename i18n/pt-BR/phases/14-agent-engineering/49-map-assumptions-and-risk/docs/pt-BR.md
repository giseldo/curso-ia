# Mapeie Premissas e Resolva Primeiro a Mais Arriscada

> Um roadmap esconde incerteza dentro de funcionalidades. Um mapa de premissas expõe o que precisa ser verdade antes que essas funcionalidades mereçam existir.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lição 48
**Tempo:** ~65 minutos

## Objetivos de aprendizagem

- Converter trabalho proposto em premissas explícitas.
- Pontuar impacto, incerteza e irreversibilidade separadamente.
- Escolher o próximo experimento pelo risco, não pelo entusiasmo.
- Substituir premissas testadas por evidências e decisões.

## Toda construção contém apostas

Uma ferramenta de incidentes pode depender de tudo isso ser verdade:

- o contexto do alerta contém informação suficiente para identificar um serviço;
- engenheiros confiam em uma recomendação que não derivaram por conta própria;
- o tempo de resposta desejado importa operacionalmente;
- os dados necessários podem ser acessados sem autoridade insegura;
- o fluxo de trabalho ocorre com frequência suficiente para justificar manutenção.

Essas não são tarefas de implementação. São condições para que a construção seja valiosa, utilizável, viável e segura.

## Classes de premissas

| Classe | Pergunta |
|---|---|
| Valor | O resultado importará o suficiente? |
| Usabilidade | O usuário consegue entender e agir sobre ele? |
| Viabilidade técnica | O sistema consegue produzi-lo com os dados e restrições disponíveis? |
| Viabilidade de negócio | A organização consegue sustentar custo, propriedade e operação? |
| Segurança | Ele consegue falhar sem consequência inaceitável? |

Escreva premissas como afirmações falseáveis. "A funcionalidade é útil" não pode ser testada. "Oito em cada dez engenheiros de plantão identificam o serviço correto mais rápido com o resultado somente leitura" pode.

## Risco não é um único número

O laboratório usa três dimensões de um a cinco:

- **Impacto:** dano caso a premissa seja falsa.
- **Incerteza:** fraqueza da evidência atual.
- **Irreversibilidade:** custo de aprender depois do comprometimento.

A pontuação de exemplo multiplica impacto por incerteza e depois soma irreversibilidade. A fórmula não é universal. Seu propósito é forçar a equipe a declarar por que uma incógnita deve ser resolvida antes de outra.

```mermaid
flowchart LR
  A[Premissas] --> S[Pontuar risco]
  S --> H[Maior risco aberto]
  H --> X[Experimento decisivo mais barato]
  X --> E{Evidência}
  E -->|Sustenta| B[Construção delimitada]
  E -->|Rejeita| R[Reenquadrar ou parar]
```

## Projete um experimento, não um ritual de confirmação

Um teste útil tem:

- uma afirmação que possa ser falsa;
- uma população ou amostra realista;
- um resultado observável;
- um limiar decidido antes do resultado;
- uma próxima decisão para aprovação, reprovação e evidência ambígua.

Evite testes que apenas demonstrem que a equipe consegue construir a ideia.

## A irreversibilidade muda a ordem

Escolhas de alta consequência e irreversíveis precisam de evidência mais cedo. Um replay somente leitura pode preceder uma integração em produção. Um adaptador temporário pode preceder uma migração de dados. Uma recomendação aprovada por humano pode preceder uma ação automática.

O formato da construção deve seguir o formato da incerteza.

## Construa na prática

O laboratório ranqueia premissas, distingue afirmações testadas de abertas, seleciona o maior risco aberto e grava `outputs/assumption-map.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Altere a evidência na premissa de maior risco e observe como o próximo experimento muda.

## Exercícios

1. Escreva cinco premissas para uma funcionalidade que você quer construir.
2. Adicione uma premissa de segurança que a sua lista de funcionalidades omitiu.
3. Defina um limiar que faria você interromper a construção.
4. Substitua um experimento grande por um teste decisivo mais barato.
5. Compare o ranking de risco com a prioridade do roadmap e explique a discrepância.

## Leitura complementar

- [Barry Boehm, A Spiral Model of Software Development and Enhancement](https://dl.acm.org/doi/10.1145/12944.12948), para um ciclo de desenvolvimento orientado a risco que resolve incertezas antes de comprometimento mais profundo.
- [Dardenne, van Lamsweerde, and Fickas, Goal-Directed Requirements Acquisition](https://doi.org/10.1016/0167-6423(93)90021-G), para refinar objetivos enquanto expõe obstáculos e restrições.

## O que você guarda

Guarde `outputs/assumption-map.json`. A próxima lição o usa para escolher a menor fatia capaz de produzir evidência decisiva.
