# Escolha Protótipo, Piloto ou Produção Deliberadamente

> Estes são ambientes de aprendizagem diferentes, não níveis de polimento. Escolha o estágio que responde à incógnita atual com a menor consequência desnecessária.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lições 50 a 52
**Tempo:** ~70 minutos

## Objetivos de aprendizagem

- Escolher um estágio de construção a partir da incógnita, do público, dos dados, da consequência e da prontidão.
- Definir controles específicos de estágio e critérios de saída.
- Evitar que protótipos se tornem silenciosamente sistemas de produção.
- Adiar autoridade real até que evidências e operações a justifiquem.

## Três perguntas diferentes

| Estágio | Pergunta principal |
|---|---|
| Protótipo | Este mecanismo consegue produzir a evidência de alguma forma? |
| Piloto | Ele funciona com segurança com um público real delimitado e condições reais? |
| Produção | Conseguimos assumi-lo continuamente no nível prometido de confiabilidade e risco? |

Um protótipo pode estar tecnicamente completo e ainda assim ser descartável. Um piloto pode usar dados de produção enquanto permanece limitado em público e autoridade. A produção começa quando a organização aceita responsabilidade contínua.

## Protótipo

Use um protótipo quando a incógnita não exigir usuários reais nem dados reais. Mantenha-o:

- descartável;
- isolado;
- estreito em comportamento;
- explícito sobre a pergunta de aprendizagem;
- livre de falsas garantias operacionais.

Não otimize a arquitetura antes que o mecanismo conquiste outro estágio.

## Piloto

Use um piloto quando a incógnita exigir comportamento real, dados realistas ou um fluxo de trabalho real, mas a consequência ou a prontidão ainda não forem compatíveis com lançamento amplo.

Um piloto precisa de:

- um público nomeado;
- um responsável humano;
- duração e autoridade delimitadas;
- auditoria e rollback;
- limiares de resultado e guardrail;
- critérios de saída para expandir, revisar ou parar.

## Produção

Produção precisa de mais do que implantação:

- objetivo de nível de serviço (SLO);
- responsabilidade de plantão e incidentes;
- revisão de segurança e privacidade;
- controles de custo e capacidade;
- rollback e recuperação;
- monitoramento contínuo;
- um caminho de aposentadoria.

```mermaid
flowchart LR
  U[Incógnita] --> R{Precisa de usuários ou dados reais?}
  R -->|Não| P[Protótipo]
  R -->|Sim| C{Consequência delimitada e operação pronta?}
  C -->|Não| L[Piloto]
  C -->|Sim| D[Produção]
```

## Desvio de estágio

Código de protótipo se torna perigoso quando adquire usuários, dados ou autoridade sem adquirir responsabilidade de propriedade. Marque fronteiras de protótipo e piloto na configuração, no controle de acesso, na telemetria e na documentação. Um banner de aviso não é suficiente.

O estágio deve ser observável a partir do próprio sistema.

## Construa na prática

O laboratório escolhe um estágio a partir do contexto de decisão, retorna os controles exigidos e grava `outputs/stage-decisions.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Altere o exemplo de piloto para baixa consequência com prontidão operacional. Explique qual evidência adicional justificaria a produção.

## Exercícios

1. Classifique três projetos atuais por estágio de aprendizagem, não por status de implantação.
2. Escreva critérios de saída de piloto que incluam uma decisão de parada.
3. Adicione um controle técnico que impeça um protótipo de alcançar dados de produção.
4. Identifique a primeira responsabilidade operacional que torna a construção produção.
5. Projete um recibo de rollback para o piloto delimitado.

## Leitura complementar

- [Barry Boehm, A Spiral Model of Software Development and Enhancement](https://dl.acm.org/doi/10.1145/12944.12948), para adequar o comprometimento de cada iteração ao risco resolvido.
- [Fagerholm et al., Building Blocks for Continuous Experimentation](https://doi.org/10.1145/2601248.2601276), para as condições organizacionais e técnicas necessárias para rodar experimentos continuamente.

## O que você guarda

Guarde `outputs/stage-decisions.json`. Ele registra por que cada estágio se justifica e quais controles precisam existir antes do próximo.
