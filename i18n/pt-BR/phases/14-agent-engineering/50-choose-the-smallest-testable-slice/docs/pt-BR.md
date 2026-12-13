# Escolha a Menor Fatia Capaz de Mudar a Decisão

> Pequeno só é útil quando prova algo importante. Uma construção minúscula que não consegue mudar a próxima decisão é apenas incompleta.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lição 49
**Tempo:** ~65 minutos

## Objetivos de aprendizagem

- Definir uma fatia pelas premissas que ela prova.
- Equilibrar valor de resultado, redução de incerteza, esforço e consequência.
- Preferir evidência reversível a comprometimento prematuro em produção.
- Rejeitar fatias que omitam a parte arriscada do fluxo de trabalho.

## Vertical significa evidência de ponta a ponta

Uma fatia útil atravessa o fluxo de trabalho real mínimo necessário para observar um resultado. Ela pode ser estreita em usuários, dados, duração e capacidade. Não deve ser estreita removendo exatamente a incerteza que você precisa testar.

Exemplos:

- Um replay somente leitura em dez incidentes reais testa a identificação de serviço e a confiança do operador.
- Um dashboard polido sobre dados sintéticos pode testar compreensão, mas não viabilidade dos dados.
- Um auto-remediador em produção testa tudo de uma vez com consequência inaceitável.

## Defina a prova obrigatória primeiro

Pegue as premissas abertas de maior risco e transforme-as em um conjunto de prova obrigatória. Uma fatia candidata só é elegível se cobrir esse conjunto.

Em seguida, compare fatias elegíveis em:

| Dimensão | Direção |
|---|---|
| Valor do resultado | Quanto maior, melhor |
| Incerteza reduzida | Quanto maior, melhor |
| Esforço | Quanto menor, melhor |
| Consequência | Quanto menor, melhor |
| Reversibilidade | Quanto maior, melhor |

A pontuação do laboratório é intencionalmente simples. O portão de elegibilidade importa mais do que a aritmética.

```mermaid
flowchart TD
  R[Prova obrigatória] --> C1[Fatia candidata 1]
  R --> C2[Fatia candidata 2]
  R --> C3[Fatia candidata 3]
  C1 --> G{Cobre toda a prova?}
  C2 --> G
  C3 --> G
  G -->|Não| X[Rejeitar]
  G -->|Sim| S[Comparar cada fatia candidata: evidência ganha por unidade de esforço e risco]
  S --> B[Construir uma fatia]
```

## Mínimos falsos comuns

- **O mínimo só de UI:** remove a incerteza de dados e operação.
- **O mínimo só de infraestrutura:** prova possibilidade técnica sem valor para o usuário.
- **O mínimo de caminho feliz:** omite a exceção que cria a maior parte do risco.
- **O mínimo de demo:** produz um artefato persuasivo, mas nenhuma medição repetível.
- **O mínimo de plataforma:** constrói maquinário reutilizável antes que um fluxo de trabalho o justifique.

## Adicione uma regra de parada

Antes da implementação, escreva o que acontece se a fatia falhar:

- abandonar o resultado;
- mudar o usuário-alvo ou a situação;
- testar um mecanismo diferente;
- coletar evidências melhores;
- restringir ainda mais a autoridade.

Se todo resultado levar a "continuar construindo", a fatia não é um experimento.

## Construa na prática

O laboratório filtra candidatos pela prova obrigatória, pontua fatias elegíveis e grava `outputs/slice-decision.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Adicione um candidato mais barato que prove apenas uma premissa obrigatória. Ele deve permanecer inelegível mesmo que sua pontuação numérica seja alta.

## Exercícios

1. Projete três fatias para o mesmo resultado em diferentes níveis de consequência.
2. Declare o conjunto de prova obrigatória antes de pontuá-las.
3. Remova uma capacidade preservando a evidência decisiva.
4. Adicione uma regra de parada para um piloto que falhou.
5. Identifique um componente reutilizável de plataforma que deve esperar até depois da fatia.

## Leitura complementar

- [Barry Boehm, A Spiral Model of Software Development and Enhancement](https://dl.acm.org/doi/10.1145/12944.12948), para adequar cada ciclo de desenvolvimento aos riscos que ele precisa resolver.
- [Lenarduzzi and Taibi, MVP Explained: A Systematic Mapping Study on the Definitions of Minimal Viable Product](https://arxiv.org/abs/1609.07592), para a ambiguidade em torno de "mínimo" e "viável" na prática de produto de software.

## O que você guarda

Guarde `outputs/slice-decision.json`. Ele registra por que esta fatia é a menor capaz de mudar a decisão.
