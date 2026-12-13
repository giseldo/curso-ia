# Defina o Resultado Antes de Escolher a Saída

> Implementação rápida aumenta a penalidade por escolher o problema errado. Modele o resultado primeiro para que a velocidade aponte na direção certa.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Nenhum
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Escrever um enquadramento de resultado sem nomear uma solução.
- Identificar o usuário, a situação, o comportamento atual e a mudança desejada.
- Tornar explícitas as restrições e os não objetivos.
- Detectar vazamento de solução antes que ele endureça como escopo.

## Saída não é resultado

"Construir um assistente de incidentes" nomeia uma saída. Não diz quem precisa dela, o que melhora ou o que precisa permanecer seguro.

Um enquadramento de resultado diz:

> Quando um alerta de produção chega, o engenheiro de plantão identifica o serviço com falha e uma próxima ação segura em até dois minutos, enquanto o diagnóstico permanece somente leitura e auditável.

Essa frase pode ser satisfeita por software, um runbook, um reparo de dados ou uma alteração menor de interface. Ela mantém a equipe ligada ao resultado em vez de ao primeiro artefato que alguém imaginou.

## O enquadramento em seis partes

| Parte | Pergunta |
|---|---|
| Usuário | Quem vivencia o problema diretamente? |
| Situação | Quando e onde ele ocorre? |
| Comportamento atual | O que acontece hoje, incluindo soluções de contorno? |
| Resultado desejado | Qual estado observável deve melhorar? |
| Restrições | Quais limites de segurança, política, custo ou compatibilidade são fixos? |
| Não objetivos | Qual trabalho adjacente tentador está excluído? |

```mermaid
flowchart LR
  U[Usuário e situação] --> C[Comportamento atual]
  C --> O[Resultado desejado]
  O --> K[Restrições]
  K --> N[Não objetivos]
  N --> E[Pergunta de evidência]
```

## Encontre vazamento de solução

Declarações de resultado vazam soluções quando contêm um formato de produto, interface, escolha de modelo, framework ou arquitetura que não foi conquistada por evidência.

- "Usuários recebem um resumo semanal de IA" vaza o resumo e a cadência.
- "Usuários entendem alterações de conta antes da aprovação" declara o resultado.
- "Implantar um banco de dados vetorial" vaza infraestrutura.
- "Evidências de política relevantes ficam disponíveis durante a revisão" declara uma capacidade.

Restrições podem nomear tecnologia quando a compatibilidade realmente a fixa. Registre por que ela é fixa.

## Restrições protegem o resultado

Restrições não são detalhes de implementação. Elas fazem parte do objetivo no mundo real:

- nenhuma escrita em produção durante o diagnóstico;
- resposta dentro do orçamento de tempo de incidente;
- eventos de auditoria existentes permanecem autoritativos;
- nenhuma nova dependência de runtime;
- comportamento de acessibilidade permanece intacto.

Uma construção que alcança o resultado violando uma restrição não alcançou o resultado.

## Não objetivos criam uma fronteira

Não objetivos impedem que uma fatia útil se transforme em uma plataforma. Bons não objetivos são concretos o bastante para rejeitar trabalho:

- sem remediação automática;
- sem novo sistema de roteamento de alertas;
- sem substituição do comandante de incidente;
- sem analytics histórico nesta fatia.

## Construa na prática

O laboratório valida um `OutcomeFrame` e grava `outputs/outcome-frame.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Substitua o resultado desejado por "usar o assistente de incidentes". O validador deve sinalizar que a saída proposta vazou para dentro do resultado.

## Exercícios

1. Reescreva uma solicitação de funcionalidade do seu backlog como um enquadramento de resultado.
2. Adicione uma restrição que mude quais soluções continuam possíveis.
3. Adicione dois não objetivos que mantenham a primeira fatia pequena.
4. Identifique a observação mais precoce que refutaria o resultado desejado.
5. Escreva três saídas diferentes que poderiam satisfazer o mesmo resultado.

## Leitura complementar

- [Nuseibeh and Easterbrook, Requirements Engineering: A Roadmap](https://www.cs.toronto.edu/~sme/papers/2000/ICSE2000.pdf), para tratar objetivos do mundo real como âncora para o trabalho de software.
- [Dardenne, van Lamsweerde, and Fickas, Goal-Directed Requirements Acquisition](https://doi.org/10.1016/0167-6423(93)90021-G), para refinar objetivos de alto nível em restrições e requisitos operacionais.

## O que você guarda

Guarde `outputs/outcome-frame.json`. A próxima lição o testa contra o fluxo de trabalho que as pessoas realmente executam.
