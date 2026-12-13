# Construa uma Catraca de Feedback com Propriedade e Aposentadoria

> Entregar fecha um loop de construção e abre o loop de aprendizagem. A evidência precisa mudar o sistema ou se torna telemetria da qual ninguém é dono.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 lições 46 e 53
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Transformar incidentes, avaliações, comportamento de usuários e correções em ações com responsável.
- Rotear cada sinal para contexto, avaliação, política, runtime ou backlog.
- Priorizar recorrência por severidade e frequência.
- Dar a todo controle uma condição de aposentadoria.
- Comunicar uma decisão de entrega com evidências, tradeoffs e um responsável atribuído.

## Feedback é infraestrutura

Uma equipe pode coletar traces, avaliações, tickets de suporte e logs de incidentes sem aprender com nenhum deles. O mecanismo ausente é a promoção: um caminho definido da observação para uma alteração durável com responsável e prova.

O loop é:

1. observar um sinal concreto;
2. conectá-lo a um resultado, restrição ou premissa;
3. identificar a camada mais precoce do sistema que detém a causa;
4. criar uma alteração delimitada;
5. verificar se a recorrência se torna menos provável;
6. revisar se o controle deve permanecer.

## Roteie para a camada responsável

| Sinal | Destino |
|---|---|
| Falso positivo, regressão, resultado errado | Avaliação ou teste |
| Contexto ausente, trabalho duplicado, fato obsoleto | Fonte de contexto ou rota de recuperação |
| Ação insegura ou lacuna de autoridade | Política ou limite de permissão |
| Timeout, tempestade de retentativas, dependência indisponível | Controle de runtime |
| Nova necessidade de produto ou tradeoff não resolvido | Item de backlog modelado |

Corrija a causa na camada eficaz mais precoce. Não adicione outro parágrafo ao prompt quando um teste ou permissão pode tornar a falha impossível.

```mermaid
flowchart LR
  S[Sinal] --> O[Resultado ou restrição]
  O --> R[Causa raiz]
  R --> D[Camada responsável]
  D --> C[Controle durável]
  C --> V[Verificação]
  V --> N[Próxima execução]
  N --> S
```

## Propriedade faz parte do controle

Toda ação da catraca precisa de:

- um responsável;
- uma prioridade baseada em consequência e recorrência;
- o artefato a alterar;
- a verificação que prova a alteração;
- uma janela de revisão ou expiração;
- uma condição de aposentadoria.

Uma melhoria sem dono é uma observação com formatação melhor.

## Aposente controles obsoletos

Sistemas de feedback acumulam política. Essa política pode se tornar contraditória e cara. Revise controles quando:

- a arquitetura ou o fluxo de trabalho mudar;
- uma invariante de camada inferior substituir uma instrução de camada superior;
- a falha protegida não tiver aparecido ao longo da janela escolhida;
- o controle bloquear trabalho legítimo com mais frequência do que previne dano.

A aposentadoria também precisa de evidência. Não apague um controle só porque parece antigo.

## Conecte o feedback de construção e de agente de codificação

A mesma catraca atende às duas trilhas:

- Evidência de produto altera o enquadramento de resultado, premissas, fatia ou plano de medição.
- Correções de agente de codificação alteram testes, contexto, escopo, automação ou handoff.
- Incidentes podem alterar tanto a fronteira do produto quanto o workbench do agente.

É por isso que modelar a construção não é uma fase que termina antes da codificação. Ela continua através de cada alteração aceita.

## Construa na prática

O laboratório classifica sinais, cria ações de catraca com responsável, prioriza-as e grava `outputs/feedback-backlog.json`.

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Adicione um sinal de timeout de runtime e confirme que ele é roteado para o runtime em vez do backlog geral.

## Laboratório Prático: Assuma uma Decisão Após um Contratempo

Escolha um fluxo de trabalho do projeto de portfólio da sua rota de carreira. Conduza-o por uma decisão, um pequeno experimento e uma revisão. Guarde as evidências no [template de entrega de carreira](https://github.com/rohitg00/ai-engineering-from-scratch/blob/main/phases/14-agent-engineering/54-build-the-feedback-ratchet/outputs/career-delivery-evidence.md).

O laboratório em Python gera ações de backlog de exemplo. Ele não observa usuários, não mede uma intervenção nem prova prontidão de carreira. Concluir sua execução é preparação para este exercício.

### 1. Estabeleça o que aconteceu

Registre o usuário, a tarefa, o fluxo de trabalho atual e o resultado que você queria melhorar. Vincule uma observação consentida, um registro de suporte anonimizado ou um trace de tarefa reproduzível. Separe o que você observou do que alguém relatou e do que você inferiu.

Encontre um contratempo: uma premissa que falhou, um resultado inutilizável, um custo inesperado ou um handoff atrasado. Explique qual evidência mudou seu entendimento. Um contratempo precisa de uma resposta e uma decisão, não de uma história de sucesso escrita ao redor dele.

Se você não puder trabalhar com usuários, execute uma simulação claramente rotulada com um colega ou um cenário declarado. Mantenha observações simuladas separadas de evidências de usuários reais. Não invente entrevistas, aprovações, adoção ou impacto de negócio.

### 2. Avance dentro da sua autoridade

Liste as incógnitas e escolha a ação reversível mais barata que possa resolver a mais consequente delas. Declare o que você pode decidir, o que está delimitado por um acordo existente e o que precisa de autorização antes da execução.

Por exemplo, você pode preparar um replay offline anonimizado enquanto aguarda permissão para usar dados de clientes. Tomar iniciativa significa fazer avançar o trabalho autorizado e deixar clara a decisão bloqueada. Não significa expandir seus direitos de acesso ou aprovação.

### 3. Compare opções e informe o dono da decisão

Escreva um breve resumo de decisão para alguém que não precisa dos detalhes de implementação. Inclua:

- o problema do usuário e a evidência que mudou o plano;
- pelo menos duas opções, incluindo uma opção manual mais barata ou de não construir quando crível;
- tradeoffs de qualidade, design de interação, esforço, custo operacional e risco;
- sua recomendação, incerteza restante e a decisão necessária;
- o dono da decisão, partes interessadas afetadas e a data em que a decisão é necessária.

Peça a um colega para representar uma parte interessada afetada e desafiar um tradeoff. Registre a objeção e como ela altera, ou deixa de alterar, a sua recomendação. Rotule o feedback de role-play como simulado; ele não substitui o acordo de uma parte interessada real.

### 4. Execute um experimento delimitado

Escolha trabalho de protótipo, piloto ou produção com base na pergunta que precisa responder. Defina público, dados, autoridade, duração, rollback e condições para continuar, mudar ou parar antes de coletar o resultado.

Percorra a interação do ponto de partida do usuário até uma tarefa concluída. Inclua um caso de saída incorreta ou dado ausente. Observe se o usuário consegue perceber a falha, corrigi-la e se recuperar sem ajuda oculta sua.

Conte o tempo de revisão e correção humana como parte do fluxo de trabalho. Uma resposta mais rápida do modelo ainda pode tornar a tarefa completa mais lenta ou mais difícil de confiar.

### 5. Compare resultados e economia

Registre uma linha de base e um acompanhamento usando a mesma definição de métrica, população de tarefas, método de coleta e janelas de observação comparáveis. Mantenha contagens de amostra, exclusões e links de evidência ao lado dos números. Se essas condições mudarem, explique por que a comparação é limitada.

Inclua um resultado de usuário, um guardrail de qualidade ou segurança e o esforço total de revisão humana. Registre o resultado mesmo quando ficar abaixo da meta. Amostras pequenas ou simuladas sustentam uma afirmação delimitada de aprendizagem, não uma afirmação de impacto de negócio comprovado.

Estime o custo por tarefa concluída com sucesso usando chamadas de modelo, retentativas, serviços de apoio e revisão humana. Declare a premissa de custo de hora humana e separe o uso medido das estimativas. Compare esse custo com a alternativa manual ou com a premissa de valor por trás do projeto.

Use a [lição de FinOps para LLMs](https://aiengineeringfromscratch.com/lesson?path=phases/17-infrastructure-and-production/27-finops-llms) existente para aprofundar atribuição e economia unitária. Trocar o modelo é apenas uma resposta possível; estreitar o fluxo de trabalho ou manter uma etapa manual pode ser a melhor decisão de produto.

### 6. Feche o loop

Use os critérios pré-declarados para recomendar continuar, mudar ou parar. Se a evidência for inconclusiva, nomeie a observação ausente e o próximo teste delimitado. Registre a resposta do dono responsável pela decisão; deixe pendente se nenhuma decisão tiver sido tomada.

Escolha uma melhoria para o próprio processo de entrega: um enquadramento de tarefa mais claro, uma revisão prévia com o usuário, um checklist de revisão melhor, um handoff de agente menor ou um caso de avaliação mais rigoroso. Atribua um responsável e uma data de revisão.

Na revisão, decida entre manter, revisar ou aposentar essa melhoria. Registre a evidência da escolha. Um novo checklist que cria mais trabalho sem prevenir a falha-alvo não conquistou permanência.

## Artefato Entregue

Copie [career-delivery-evidence.md](https://github.com/rohitg00/ai-engineering-from-scratch/blob/main/phases/14-agent-engineering/54-build-the-feedback-ratchet/outputs/career-delivery-evidence.md) para o seu próprio projeto e preencha-o com links de evidência. Mantenha o template versionado reutilizável. Inclua o resumo de decisão, a revisão de interação, a comparação de medições e o acompanhamento com responsável junto ao seu artefato de portfólio de carreira.

## Verifique na prática

Use esta rubrica de aceitação manual com um colega. Marque cada linha como **met**, **needs work** ou **not observed**, e forneça um link de evidência ou uma observação ausente específica. Um campo preenchido não é prova de que o julgamento foi sólido.

| Verificação | Evidência que atende |
|---|---|
| Fluxo de trabalho fundamentado | Uma observação rastreável sustenta o problema; afirmações relatadas, inferência e simulação estão rotuladas. |
| Autoridade respeitada | O próximo trabalho reversível está claro, e qualquer ação restrita aguarda seu verdadeiro dono de decisão. |
| Tradeoffs comunicados | Alternativas críveis, uma objeção de parte interessada, uma recomendação e um pedido explícito de decisão estão registrados. |
| Interação testada | A revisão cobre sucesso, falha, recuperação e esforço de revisão humana. |
| Resultado comparado | Definições de linha de base e acompanhamento se alinham; amostras, guardrails, custos e limites de comparação estão visíveis. |
| Contratempo assumido | A evidência altera uma decisão de continuar/mudar/parar e uma próxima ação com responsável. |
| Processo melhorado | Uma melhoria de fluxo de trabalho tem responsável, data de revisão e uma decisão baseada em evidência de manter/revisar/aposentar. |

Comportamento real de usuário não observado permanece uma lacuna mesmo quando todas as etapas simuladas passam. Preserve essa fronteira na afirmação do portfólio e identifique a próxima observação necessária para fechá-la.

## Exercícios

1. Transforme um incidente e uma reclamação de usuário em ações da catraca.
2. Nomeie a camada mais precoce capaz de evitar cada recorrência.
3. Adicione comandos ou observações de verificação à saída do laboratório.
4. Defina uma condição de aposentadoria para uma regra de política.
5. Rastreie uma correção aceita de volta ao próximo enquadramento de tarefa.

## Leitura complementar

- [Basili, Caldiera, and Rombach, The Goal Question Metric Approach](https://www.cs.toronto.edu/~sme/CSC444F/handouts/GQM-paper.pdf), para aprendizagem organizacional por meio de medição orientada a objetivos.
- [Fagerholm et al., Building Blocks for Continuous Experimentation](https://doi.org/10.1145/2601248.2601276), para o loop técnico e organizacional que conecta evidência ao desenvolvimento contínuo de produto.
- [Nuseibeh and Easterbrook, Requirements Engineering: A Roadmap](https://www.cs.toronto.edu/~sme/papers/2000/ICSE2000.pdf), para tratar requisitos como evolutivos ao longo do ciclo de vida do sistema.

## O que você guarda

Guarde `outputs/feedback-backlog.json` como o exemplo de roteamento e sua evidência de entrega de carreira preenchida como registro das suas próprias decisões. Juntos, eles encerram a trilha de Julgamento de Produto e Entrega e informam o próximo enquadramento de resultado.
