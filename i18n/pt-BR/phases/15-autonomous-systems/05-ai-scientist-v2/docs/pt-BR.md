# AI Scientist v2 — Pesquisa autônoma em nível de workshop

> O AI Scientist v2 da Sakana (Yamada et al., arXiv:2504.08066) executa o loop completo de pesquisa: hipótese, código, experimentos, figuras, redação e submissão. É o primeiro sistema a ter um artigo gerado aprovado em revisão por pares em um workshop da ICLR 2025. Uma avaliação independente (Beel et al.) descobriu que 42% dos experimentos falharam por erros de programação e que a revisão da literatura frequentemente rotulava conceitos estabelecidos como inéditos. A própria documentação da Sakana alerta que a base de código executa código escrito por LLM e recomenda isolamento via Docker. Ambas as metades desse retrato são o ponto central.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, exemplo didático de máquina de estados de loop de pesquisa)
**Pré-requisitos:** Fase 15 · 03 (AlphaEvolve), Fase 15 · 04 (DGM)
**Tempo:** ~60 minutos

## O problema

Pesquisa é uma tarefa de fim aberto. Diferentemente da busca algorítmica do AlphaEvolve ou da automodificação limitada por benchmark da DGM, um resultado de pesquisa não tem um critério de corretude verificável por máquina. Um artigo é julgado por revisores, não por testes unitários. Isso torna o loop mais difícil de fechar — e mais valioso se fechado, porque a pesquisa é onde vive o progresso composto.

O AI Scientist v1 (Sakana, 2024) fechava o loop partindo de templates escritos por humanos. O LLM preenchia experimentos dentro de um *scaffolding* fixo. O AI Scientist v2 (Yamada et al., 2025) remove a exigência de template usando busca em árvore agêntica com um loop de crítica por modelo de visão e linguagem (*vision-language model*). O sistema gera ideias, implementa experimentos, produz figuras, escreve um artigo e itera com base no feedback de revisores.

Veredicto da revisão por pares: um artigo gerado pelo v2 foi aceito em um workshop da ICLR 2025 (com divulgação da origem). Veredicto da avaliação independente: o sistema está longe de ser confiável. Ambos são verdadeiros.

## O conceito

### A arquitetura

1. **Geração de ideias.** O LLM propõe ideias de pesquisa condicionadas a um tópico e à literatura anterior. O v1 usava templates; o v2 usa busca agêntica sobre um espaço de hipóteses.
2. **Verificação de novidade.** Uma etapa de recuperação de literatura verifica se a ideia já foi publicada. Essa é a etapa em que a avaliação de Beel et al. encontrou rotulagem incorreta — métodos estabelecidos frequentemente classificados como inéditos.
3. **Plano experimental.** O agente elabora um protocolo experimental e escreve o código.
4. **Execução.** O código roda em um *sandbox*. Falhas são realimentadas em um loop de novas tentativas. Nas medições de Beel et al., 42% dos experimentos falharam por erros de programação nessa etapa.
5. **Geração de figuras.** Um modelo de visão e linguagem lê as figuras geradas e as reescreve para maior clareza. Essa foi a principal adição técnica do v2.
6. **Redação.** O LLM redige um artigo e itera com um revisor interno.
7. **Opcional: submissão.** O artigo é submetido a um evento científico.

### O que significa o resultado de aceitação no workshop

Um artigo gerado pelo v2 passou pela revisão por pares em um workshop da ICLR 2025. Os autores divulgaram a origem do artigo ao comitê de programa. A aceitação é um ponto de dado; não é uma licença para afirmar que o sistema "faz pesquisa".

Contexto importante: artigos de workshop têm uma barra mais baixa do que artigos da conferência principal. A revisão por pares tem ruído; uma pequena fração das submissões é aceita em qualquer dia. Um sucesso é uma prova de conceito, não uma afirmação de confiabilidade. O artigo da Nature de 2026 documenta o loop ponta a ponta e foi, ele próprio, coautorado por pesquisadores humanos; não se trata de "o sistema escreveu um artigo na Nature".

### O que a avaliação independente descobriu

Beel et al. (arXiv:2502.14297) conduziram uma avaliação externa. Principais descobertas:

- **Falhas em experimentos.** 42% dos experimentos falharam por erros de programação (imports incorretos, incompatibilidade de dimensões, variáveis indefinidas). O loop de novas tentativas capturou alguns, não todos.
- **Rotulagem incorreta de novidade.** A etapa de recuperação de literatura frequentemente sinalizava conceitos estabelecidos como inéditos. Esse é o equivalente em pesquisa à alucinação.
- **Lacuna de qualidade de apresentação.** A crítica de figuras por visão e linguagem produziu visuais em nível de publicação, mascarando fraquezas experimentais subjacentes.

A última descoberta é a mais importante para esta fase. Um sistema que produz saídas convincentes sem fazer pesquisa convincente é mais perigoso, não mais seguro, do que um que falha de forma óbvia. A avaliação precisa alcançar as afirmações subjacentes, não parar na figura.

### A preocupação com fuga de *sandbox*

O próprio README do repositório da Sakana alerta:

> Devido à natureza deste software, que executa código gerado por LLM, não podemos garantir segurança. Há riscos de pacotes perigosos, acesso descontrolado à web e criação de processos não intencionais. Use por sua conta e risco e considere o isolamento via Docker.

Essa é a forma operacional da autonomia em um domínio não verificado. O LLM escreve código; o código executa; o código pode fazer qualquer coisa que o processo tenha permissão para fazer. Sem um *sandbox* que limite rigidamente o sistema de arquivos, a rede e as ações de processo, qualquer agente de pesquisa autodirigido pode exfiltrar dados, queimar computação ou reescrever a si mesmo.

A história de *sandbox* do AlphaEvolve é mais simples porque seu avaliador é rígido. O loop do AI Scientist v2 executa código de fim aberto com objetivos de fim aberto. É por isso que ele precisa de isolamento mais forte (Docker no mínimo; seccomp / gVisor preferencialmente) e de uma revisão manual de cada submissão antes que ela saia do sistema.

### Onde o v2 se encaixa na stack de fronteira

| Sistema | Alvo | Tipo de saída | Avaliador | Falha conhecida |
|---|---|---|---|---|
| AlphaEvolve | algoritmos | código | unitário + benchmark | limitado pelo rigor do avaliador |
| DGM | scaffolding de agente | código | SWE-bench | reward hacking |
| AI Scientist v2 | artigos de pesquisa | texto + código + figuras | revisão por pares (fraca) | falhas experimentais, rotulagem incorreta, polimento mascarando fraquezas |

O v2 tem o avaliador automático mais fraco dos três, a superfície de saída mais ampla e o caminho mais curto para artefatos públicos. Os controles operacionais (*sandbox*, revisão, divulgação) estão fazendo a maior parte do trabalho de segurança.

```figure
mx-research-loop
```

## Use na prática

`code/main.py` simula o loop do v2 como uma máquina de estados: ideia → verificação de novidade → experimento → figura → redação → revisão → aceitar-ou-iterar. Cada estado tem uma probabilidade de falha configurável extraída das descobertas de Beel et al. Execute o simulador por N loops e conte:

- Quantas ideias chegam à submissão.
- Quantas submissões teriam uma falha experimental crítica que o artigo polido esconde.
- Como os orçamentos de novas tentativas equilibram qualidade vs. rendimento.

## Entregue

`outputs/skill-ai-scientist-sandbox-review.md` é um checklist de revisão em dois portões (*two-gate*) para qualquer coisa produzida por um agente de loop de pesquisa antes que saia do *sandbox*.

## Exercícios

1. Execute `code/main.py` com os parâmetros padrão. Qual fração das execuções do loop produz um artigo "limpo"? Qual fração produz um artigo com uma falha de experimento que a crítica de figuras poliu e disfarçou?

2. Os padrões já usam os 42% / 25% de Beel et al. Execute novamente com `--experiment-failure 0.20 --novelty-mislabel 0.10` e depois com `--experiment-failure 0.60 --novelty-mislabel 0.40`. Como a parcela de artigos polidos-mas-falhos muda entre as duas execuções?

3. Leia o README do repositório do AI Scientist v2 da Sakana sobre requisitos de *sandbox*. Cite duas restrições adicionais (além do Docker) que você aplicaria para uma execução autônoma de vários dias.

4. Leia a Seção 4 de Beel et al. sobre a lacuna de qualidade de apresentação. Projete um avaliador adicional que capturaria artigos com aparência polida, mas experimentalmente falhos.

5. Proponha um protocolo de revisão humana para saídas de agentes de pesquisa que escale melhor do que "um PhD lê cada artigo". Identifique o gargalo e projete ao redor dele.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| AI Scientist v1 | "Agente de pesquisa com templates da Sakana" | Preenchia experimentos em um *scaffold* fixo |
| AI Scientist v2 | "Agente de pesquisa sem templates" | Busca em árvore agêntica com crítica de figuras por VLM |
| Busca em árvore agêntica | "Agente de pesquisa com ramificações" | Expande múltiplos planos experimentais em paralelo; poda por crítico interno |
| Crítica de visão e linguagem | "Polimento por VLM em figuras" | Modelo multimodal lê figuras e as reescreve para maior clareza |
| Recuperação de literatura | "Verificação de novidade" | Busca trabalhos anteriores para confirmar a novidade da ideia — documentado por rotular incorretamente |
| Mascaramento por polimento (*Polish masking*) | "Artigo bonito, pesquisa quebrada" | A qualidade da apresentação excede a qualidade experimental; esconde fraquezas |
| Fuga de *sandbox* | "Código de LLM escapa" | Código executado pelo agente faz coisas que o designer do loop não pretendia |

## Leitura adicional

- [Yamada et al. (2025). The AI Scientist-v2](https://arxiv.org/abs/2504.08066) — artigo.
- [Sakana blog on the Nature 2026 publication](https://sakana.ai/ai-scientist-nature/) — resumo do fornecedor com contexto de revisão por pares.
- [Beel et al. (2025). Independent evaluation of The AI Scientist](https://arxiv.org/abs/2502.14297) — números da avaliação externa.
- [Sakana AI Scientist v1 paper](https://arxiv.org/abs/2408.06292) — o predecessor baseado em templates.
- [Anthropic — Measuring AI agent autonomy](https://www.anthropic.com/research/measuring-agent-autonomy) — enquadramento mais amplo de agentes de pesquisa de fim aberto.
