# Gerador de Hipóteses

> Um agente de pesquisa que faz a mesma pergunta duas vezes está desperdiçando tokens. O truque é forçar cada rascunho a pousar em um lugar novo.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 19 Trilha A lições 20-29
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Acionar um amostrador a partir de um prompt semente e transformar suas saídas em registros tipados de hipótese.
- Aumentar gradualmente a temperatura do amostrador a cada passagem para que o próximo rascunho se afaste mais do anterior.
- Filtrar quase-duplicatas com um pequeno modelo de embedding e um limiar de distância do cosseno.
- Ranquear os sobreviventes com uma função de pontuação que combina novidade, especificidade e testabilidade.
- Manter cada etapa determinística para que a mesma semente produza sempre a mesma fila.

## Por que gerar e depois filtrar

Um planejador que pergunta uma vez para um modelo obtém uma hipótese. Isso serve para um exemplo didático. Para um laço de pesquisa, é o formato errado. O laço precisa de uma fila ranqueada com profundidade, para que, quando a primeira hipótese falhar, o executor já tenha a próxima pronta sem pagar por outra passagem completa de amostragem.

Duas ideias se combinam para produzir essa fila. A primeira é a rampa de temperatura: cada passagem pelo amostrador sobe um degrau na temperatura, incentivando rascunhos posteriores a explorar mais longe. A segunda é o filtro de novidade: após cada rascunho, o gerador mede a distância de embedding em relação a cada sobrevivente anterior e rejeita qualquer coisa dentro do agrupamento.

A lição inclui um modelo de linguagem simulado (mock) que retorna sequências de tokens roteirizadas para prompts fixos. O mock é suficiente para exercitar todo o caminho: entra prompt semente, aplica-se a rampa de temperatura, analisam-se os candidatos, roda o filtro de novidade e sai a fila ranqueada.

## O formato da Hypothesis

```text
Hypothesis
  id             : int           (monotonic within a run)
  text           : str           (the claim)
  variables      : list[str]     (what changes between conditions)
  metric         : str           (what the runner will measure)
  baseline_ref   : str | None    (which paper or run the comparison cites)
  draft_pass     : int           (which sampler pass produced this)
  temperature    : float         (the sampler setting at draft time)
  novelty_score  : float         (distance from prior survivors, 0..1)
  rank_score     : float         (weighted sum used for ordering)
```

`variables` e `metric` não são texto livre. O parser os extrai de uma resposta com tags. O executor da lição cinquenta e dois lê esses campos diretamente ao montar a configuração do experimento.

`baseline_ref` é opcional, mas recomendado. O avaliador da lição cinquenta e três precisa de uma linha de base para comparar. Se a hipótese omitir uma referência, o avaliador recorre à execução anterior na mesma métrica.

```figure
cg-novelty-ramp
```

## Arquitetura

```mermaid
flowchart TD
    A[seed prompt] --> B[temperature ramp]
    B --> C[mock language model draft]
    C --> D[parse tagged response]
    D --> E{novelty filter}
    E -- duplicate --> F[discard]
    E -- novel --> G[append to survivors]
    G --> H{pass budget hit}
    H -- no --> B
    H -- yes --> I[rank survivors]
    I --> J[hypothesis queue]
```

O laço é direto. A parte interessante é que cada caixa tem um contrato rígido.

## Rampa de temperatura

Comece em `t_min`, termine em `t_max`, com passo `(t_max - t_min) / (n_passes - 1)`. Cada passagem chama o amostrador na temperatura atual, produzindo `n_passes` valores igualmente espaçados a partir de `GeneratorConfig.schedule()`. O modelo mock respeita a temperatura alternando entre um pequeno conjunto de respostas roteirizadas indexadas por `(prompt, temp_bucket)`. Os intervalos são abertos para que uma pequena mudança na temperatura escolha outro balde e produza um rascunho diferente. Em produção, o amostrador seria um modelo real recebendo `temperature=t`.

O cronograma padrão tem seis passagens de `0.2` a `1.2`. Seis é o suficiente para preencher a fila sem pagar por amostras que o filtro de novidade rejeitaria de qualquer jeito. Abaixo de `0.2` o modelo repete a semente. Acima de `1.2` as respostas tendem a sair do tópico e falhar no parser.

## Filtro de novidade

Após cada rascunho ser analisado, o gerador gera o embedding do texto e compara com cada hipótese aceita. O embedding é um pequeno saco de tokens de palavras com hash (hashed bag of word tokens), normalizado para comprimento unitário. A distância do cosseno entre dois vetores unitários é `1 - dot(a, b)`. Um rascunho passa se sua distância mínima para qualquer sobrevivente anterior estiver acima de `novelty_threshold`. O padrão é `0.25`.

O embedding por hash não é sofisticado. É determinístico, tem zero dependências e basta para pegar o caso óbvio: dois rascunhos que compartilham a maior parte dos substantivos. Uma implantação em produção trocaria isso por um pequeno modelo de sentenças. A interface continua a mesma.

## Pontuação de ranqueamento

```text
rank_score = w_novelty * novelty_score
           + w_specificity * specificity_score
           + w_testability * testability_score
```

Três subpontuações. `novelty_score` é a distância mínima de embedding em relação aos sobreviventes anteriores. `specificity_score` é a contagem de variáveis concretas na hipótese dividida por uma contagem-alvo. `testability_score` vale um se a hipótese especifica tanto uma métrica quanto uma linha de base, metade se tem apenas uma métrica e zero caso contrário.

Os pesos padrão são `0.4`, `0.3`, `0.3`. Os pesos vivem na configuração do gerador para que uma lição posterior possa ajustá-los sem bifurcar o código.

## Modelo de linguagem simulado

```python
class MockLLM:
    def sample(self, prompt: str, temperature: float, seed: int) -> str:
        ...
```

O amostrador é determinístico dada uma tripla `(prompt, temperature, seed)`. O mock mantém uma tabela de respostas roteirizadas indexada por `(prompt_signature, temperature_bucket)`. Se a tabela não tiver entrada para uma chave, o amostrador retorna um fallback que falha no parser. O caminho de fallback é exercitado por um dos testes.

A semente é misturada na resposta para que o mesmo par `(prompt, temperature)` com sementes diferentes produza rascunhos diferentes. Nos testes fixamos a semente para manter os resultados reproduzíveis. Em uma implantação real, a semente viria do relógio do sistema ou de um contador.

## Fila de saída

A saída é uma lista de registros `Hypothesis` ordenados por `rank_score` decrescente. O executor da lição cinquenta e dois retira o primeiro item, executa o experimento e o avaliador da lição cinquenta e três grava um veredito de volta. Se o veredito disser que a hipótese estava errada, o executor retira a próxima.

A fila é finita. Quando ela fica vazia, o orquestrador pode ampliar o prompt semente e rodar o gerador novamente ou parar e reportar orçamento esgotado.

## Como ler o código

`code/main.py` define `Hypothesis`, `MockLLM`, `HypothesisGenerator` e uma demonstração determinística. O gerador expõe um único método `run(seed_prompt)` que retorna uma fila ordenada; a contagem de passagens é lida de `GeneratorConfig.n_passes` em vez de ser passada como argumento. O embedding é um saco de tokens com hash. O filtro de novidade é uma única função. A pontuação de ranqueamento é uma única função. Nada depende de `numpy`; a matemática de embedding usa apenas stdlib para que a lição permaneça portável.

`code/tests/test_generator.py` cobre o caminho linear, o caminho de rejeição de duplicatas, o caminho de falha do parser, os limites da rampa de temperatura e a ordenação do ranking.

## Onde isso se encaixa

A lição cinquenta produz a fila. A lição cinquenta e um pega a cabeça da fila e executa uma busca na literatura para confirmá-la ou refutá-la. A lição cinquenta e dois pega a mesma cabeça e executa um experimento real. A lição cinquenta e três lê ambas as saídas e escreve um veredito. As quatro lições se compõem em um laço de pesquisa sem humano no meio; um humano pode intervir em qualquer fronteira.
