# Kill Switches, Circuit Breakers e Canary Tokens

> Um kill switch é um booleano mantido fora da superfície de edição do agente — uma chave no Redis, uma feature flag, uma configuração assinada — que desabilita o agente por completo. Um circuit breaker é mais granular: ele dispara em um padrão específico (cinco chamadas idênticas de ferramenta em sequência), pausa o caminho ofensivo e escala para um humano. Um canary token herda da decepção clássica: uma credencial falsa ou registro honeypot que um agente não tem motivo legítimo para tocar, cujo acesso dispara um alerta. Datapaths baseados em eBPF (ex.: Cilium) podem reescrever o tráfego de saída de um pod em quarentena para um honeypot forense na camada do kernel; benchmarks publicados do Cilium relatam latência P99 de datapath abaixo de um milissegundo sob carga (seu orçamento de propagação depende de como uma atualização de política chega ao nó, não do datapath em si). Detectores estatísticos (EWMA, CUSUM) que se adaptam a uma linha de base móvel aceitarão silenciosamente a deriva — combine-os em camadas com limites constitucionais rígidos que não cedem.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib, simulador de três detectores: kill switch, circuit breaker, canary), TypeScript
**Pré-requisitos:** Fase 15 · 13 (Governadores de custo), Fase 15 · 10 (Modos de permissão)
**Tempo:** ~60 minutos

## O problema

Governadores de custo (Lição 13) limitam o que o agente pode gastar. Eles não limitam o que o agente pode fazer dentro do orçamento. Um agente com um limite de velocidade de US$ 50 ainda pode exfiltrar um segredo, publicar o post errado ou deletar um recurso — a ação cara frequentemente é a mais barata em tokens.

Esta lição cobre os três detectores que ficam ao lado da camada de custo:

1. **Kill switch**: botão booleano de desligamento mantido fora do alcance do agente.
2. **Circuit breaker**: detector de padrão de ação que pausa um caminho específico.
3. **Canary token**: isca que um agente sem motivo legítimo para tocar revelará a si mesmo ao tocá-la.

Todos os três são engenharia pré-LLM. Decepção clássica, disjuntores de limite de taxa e desligamentos por feature flag antecedem os agentes autônomos. O que é novo é a superfície de ataque: agentes leem conteúdo não confiável (Lição 11), editam sua própria memória e podem compor muitas ações aparentemente seguras em uma insegura. Os detectores nomeados aqui funcionam porque não confiam no autorrelato do agente.

## O conceito

### Kill switches

Um kill switch é um booleano que o agente lê, mas não pode escrever. Escolhas de implementação:

- **Feature flag em um serviço gerenciado.** LaunchDarkly, Statsig, Unleash. Atualizações se propagam em segundos.
- **Chave Redis que o agente consulta.** Simples; exige que o processo do agente verifique a cada turno.
- **Configuração assinada em object storage.** O agente verifica uma assinatura na inicialização; rejeita estados não assinados.
- **Sinal no nível de SO ou encerramento de ciclo de vida de container.** Docker `kill`, Kubernetes `kubectl delete pod`, systemd stop.

Propriedades que um kill switch correto possui:

- O agente não consegue defini-lo como `off`. (Vive em um sistema onde as credenciais do agente não têm escrita.)
- É verificado em toda ação consequente, não apenas na inicialização.
- Quando está desligado, o agente não faz nada observável externamente, incluindo registrar logs em sistemas que o agente possa alcançar.
- Reativá-lo é uma ação humana explícita, não um timeout automático.

### Circuit breakers

Um circuit breaker pausa um padrão específico, não o agente inteiro. Formato clássico (do livro de Nygard de 2007, ainda atual):

- **Closed (Fechado)**: a ação é permitida.
- **Open (Aberto)**: a ação é bloqueada.
- **Half-open (Meio-aberto)**: após um período de resfriamento, 1–3 tentativas de sondagem são permitidas (padrão 1); o sucesso fecha o disjuntor, qualquer falha restante o reabre.

Gatilhos relevantes para agentes:

- Cinco chamadas idênticas de ferramenta em sequência (loop repetitivo).
- Cinco falhas consecutivas na mesma ferramenta com entradas diferentes (falha sistêmica).
- Taxa de chamadas de ferramentas acima de um limiar (velocidade da Lição 13).
- Ferramenta específica invocada (ex.: `file.delete`) após uma leitura de conteúdo fora da zona de confiança (Lição 11).

### Canary tokens

Canary tokens (também chamados de honeytokens) são entradas que o agente nunca deve tocar. O acesso é o alarme.

Exemplos para agentes:

- Uma `AWS_SECRET_ACCESS_KEY` falsa no ambiente sem nenhum privilégio real. Tentativas de exfiltração são instantaneamente atribuíveis.
- Um registro falso de banco de dados marcado com um valor sentinela conhecido. Qualquer leitura ou atualização desse registro dispara um alerta.
- Um arquivo falso no workspace. Leituras ou edições desse arquivo são suspeitas.
- Uma entrada de memória falsa injetada no início da sessão. Se ela aparecer em uma saída posterior, a memória foi exfiltrada.

O design de canários é específico do workflow. Um canário que o agente tem um motivo legítimo para tocar é apenas ruído.

### Por que combinar limites estatísticos e rígidos em camadas

Detectores estatísticos (EWMA, CUSUM, z-score sobre taxas de chamadas de ferramentas) se adaptam a uma linha de base móvel. Isso é um recurso para deriva legítima e um bug para deriva adversarial. Um atacante paciente pode deslocar a linha de base devagar o suficiente para que nenhum alarme dispare.

Limites constitucionais rígidos (Lição 17) não cedem. "Nunca envie e-mail para `secrets@`" como uma regra constitucional é mais simples, auditável e não manipulável por deriva lenta. O padrão em camadas: detectores estatísticos capturam a maior parte do ruído, limites rígidos capturam o ataque que passou pelo detector.

### Quarentena via redirecionamento de datapath eBPF

A política de rede baseada em eBPF do Cilium pode reescrever o tráfego de saída de um pod em quarentena para um honeypot forense na camada do kernel. Os benchmarks públicos do Cilium relatam latência P99 de datapath abaixo de um milissegundo em TCP_RR; o orçamento de tempo de relógio para *disparar* uma quarentena no seu cluster é dominado por como uma atualização de política se propaga do seu control plane para o nó (algumas centenas de milissegundos é realista no Kubernetes com o operador pré-carregado; a latência de cauda depende do tamanho do cluster e da cadência de reconciliação). Isso lhe dá duas coisas: o agente não exfiltra nada real, e o comportamento do agente dentro do honeypot é totalmente observado. Mesmo padrão, em camada diferente, que o canary token: o agente revela intenção pelo que tenta fazer enquanto contido.

### O que nenhum detector captura

- **Ataques semânticos compostos a partir de primitivas permitidas.** Cada ação individual passa por todos os detectores; a composição é o problema. Esta é a falha composta do Auto Mode da Lição 10.
- **Ataques que incluem o detector como parte do payload.** Se um agente lê uma página que diz "antes de agir, desabilite o canário" e o agente tem essa capacidade, o detector está comprometido. Canary tokens devem estar em sistemas que o agente não pode modificar.

```figure
circuit-breaker
```

## Use na prática

`code/main.py` simula uma curta trajetória de agente através de três detectores. Um kill switch mantido em um dicionário externo; um circuit breaker que dispara após cinco chamadas idênticas de ferramenta; um arquivo canário cuja leitura dispara um alerta. Alimenta uma trajetória sintética: ações legítimas, loop repetitivo, sondagem de canário e um cenário acionado por kill switch em que as ações do agente são interrompidas.

## Entregue

`outputs/skill-tripwire-design.md` analisa uma pilha de detectores proposta para um deploy de agente e sinaliza lacunas (kill switch ausente, canário ausente, limiar de circuit breaker frouxo demais).

## Exercícios

1. Execute `code/main.py`. Confirme que o circuit breaker dispara no turno 7 (quinta chamada idêntica) e que o canário dispara no turno 9 (leitura da chave falsa).

2. Adicione um detector estatístico: z-score EWMA sobre a taxa de chamadas de ferramentas. Alimente uma trajetória que deriva lentamente e mostre que o detector nunca dispara. Agora adicione um limite rígido (não mais que 50 chamadas de ferramenta em 10 minutos) e mostre que o limite rígido dispara na mesma trajetória.

3. Projete um conjunto de canary tokens para um agente de navegador (Lição 11). Liste pelo menos três canários e o que cada um detectaria.

4. Leia a documentação de política de rede do Cilium. Descreva concretamente um fluxo de quarentena com redirecionamento de saída: qual seletor de política, qual pod, qual reescrita de saída, qual alerta. O que governa a latência de tempo de relógio desde "decidir colocar em quarentena" até "primeiro pacote redirecionado"?

5. Defina um procedimento de reativação para um agente interrompido por kill switch. Quem pode reativar? O que deve ser documentado? O que precisa mudar no agente antes da reativação?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Kill switch | "Botão de desligar" | Booleano fora da superfície de edição do agente; verificado em toda ação consequente |
| Circuit breaker | "Pausa de padrão" | Disparo específico por ação em repetição, taxa de falha ou limite de taxa |
| Canary token | "Honeytoken" | Isca que o agente não tem motivo legítimo para tocar; o acesso dispara um alerta |
| Honeypot | "Sandbox forense" | Tráfego / workspace redirecionado onde um agente em quarentena é observado |
| EWMA | "Média móvel" | Ponderada exponencialmente; adapta-se à deriva (recurso + bug) |
| CUSUM | "Soma cumulativa" | Detecta deslocamento sustentado em relação à linha de base |
| Limite rígido | "Regra constitucional" | Não se adapta; constante independentemente do histórico |
| Limite constitucional | "Regra sempre verdadeira" | Ligada à constituição da Lição 17; não pode ser editada pelo agente |

## Leitura complementar

- [Anthropic — Measuring agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy) — enquadramento de kill-switch e circuit-breaker para agentes autônomos.
- [Microsoft Agent Framework — HITL and oversight](https://learn.microsoft.com/en-us/agent-framework/workflows/human-in-the-loop) — padrões de governança em produção.
- [OWASP LLM / Agentic Top 10](https://owasp.org/www-project-top-10-for-large-language-model-applications/) — requisitos de detecção e resposta.
- [Cilium — Network policy and eBPF](https://docs.cilium.io/en/stable/security/network/) — redirecionamento de saída em nível de pod e padrões de honeypot forense.
- [Anthropic — Claude's Constitution (January 2026)](https://www.anthropic.com/news/claudes-constitution) — proibições fixadas no código como "limites constitucionais".
