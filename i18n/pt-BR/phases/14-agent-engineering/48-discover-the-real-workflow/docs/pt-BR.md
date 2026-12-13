# Descubra o Fluxo de Trabalho que as Pessoas Realmente Executam

> Requisitos não estão esperando em uma reunião para serem coletados. Eles estão espalhados por ações, soluções de contorno, registros e desacordos.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lição 47
**Tempo:** ~70 minutos

## Objetivos de aprendizagem

- Modelar o fluxo de trabalho atual como ações ordenadas com evidência.
- Separar observação direta de comportamento relatado ou inferido.
- Localizar atrito, handoffs, autoridade e estado oculto.
- Manter afirmações incertas visíveis em vez de transformá-las em requisitos.

## Comece pelo sistema atual

Não comece perguntando quais funcionalidades as pessoas querem. Comece reconstruindo o que acontece agora.

Para cada etapa, registre:

| Campo | Exemplo |
|---|---|
| Ator | Engenheiro de plantão |
| Gatilho | Alerta de produção chega |
| Ação | Abre o alerta e depois busca em dashboards |
| Entrada | Payload do alerta e registro de implantação |
| Saída | Serviço candidato e responsável |
| Atrito | Troca de contexto entre três ferramentas |
| Autoridade | Comandante de incidente aprova uma escrita |
| Evidência | Gravação de tela, log de incidente, runbook |

O fluxo de trabalho é maior do que a tela. Ele inclui espera, copiar e colar, canais paralelos, aprovação, recuperação de erros e os passos que as pessoas já pararam de notar.

## Evidência tem força

Use uma escada simples de evidências:

1. **Comportamento direto:** observação, trace, gravação ou evento do sistema.
2. **Artefato:** ticket, runbook, log, formulário ou saída concluída.
3. **Comportamento relatado:** uma pessoa descreve o que faz.
4. **Inferência:** a equipe conclui o que provavelmente acontece.

Todos os quatro podem ser úteis. Apenas os dois primeiros provam diretamente o comportamento atual. Rotule o restante para que a confiança não infle silenciosamente.

```mermaid
flowchart TD
  T[Gatilho] --> A1[Ação do ator]
  A1 --> H[Handoff]
  H --> A2[Próxima ação do ator]
  A2 --> O[Resultado]
  E1[Evidência direta] -.sustenta.-> A1
  E2[Artefato] -.sustenta.-> H
  E3[Comportamento relatado] -.sustenta.-> A2
```

## Procure por quatro coisas

- **Atrito:** esforço repetido, atraso, redigitação ou recuperação.
- **Estado oculto:** fatos carregados na memória, no chat ou em anotações pessoais.
- **Autoridade:** a pessoa ou o sistema autorizado a fazer uma alteração consequente.
- **Exceções:** o caso em que o fluxo normal deixa de ser normal.

Funcionalidades de IA costumam falhar em handoffs e exceções porque o caminho feliz foi o único caminho modelado.

## Não tire a média do desacordo

Dois usuários podem executar fluxos de trabalho diferentes por boas razões. Preserve as variantes até entender se elas representam:

- papéis diferentes;
- níveis de risco diferentes;
- processo legado e processo atual;
- diferenças de especialidade;
- um desacordo genuíno de política.

Um fluxo de trabalho obtido por média pode não descrever ninguém.

## Construa na prática

O laboratório armazena evidência em cada etapa do fluxo, valida ordenação e confiança, calcula a razão de evidência direta e grava `outputs/workflow-evidence.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Adicione um caminho de exceção no qual o registro de implantação esteja ausente. Mantenha a ordem principal intacta e registre onde o desvio começa.

## Exercícios

1. Reconstrua um fluxo de trabalho a partir de um log sem entrevistar ninguém.
2. Entreviste um usuário e marque toda afirmação que ainda careça de evidência direta.
3. Adicione uma fronteira de autoridade e uma etapa de recuperação de falha.
4. Modele duas variantes de fluxo de trabalho sem mesclá-las.
5. Identifique uma funcionalidade proposta que remove uma etapa visível, mas deixa o trabalho oculto intacto.

## Leitura complementar

- [Nuseibeh and Easterbrook, Requirements Engineering: A Roadmap](https://www.cs.toronto.edu/~sme/papers/2000/ICSE2000.pdf), especialmente seu tratamento da elicitação como interpretação, modelagem e validação em vez de simples coleta.
- [Gotel and Finkelstein, An Analysis of the Requirements Traceability Problem](https://doi.org/10.1109/ICRE.1994.292398), para a dificuldade de preservar a relação entre requisitos e suas fontes.

## O que você guarda

Guarde `outputs/workflow-evidence.json`. Ele transforma atrito e incerteza observados em um mapa de premissas na próxima lição.
