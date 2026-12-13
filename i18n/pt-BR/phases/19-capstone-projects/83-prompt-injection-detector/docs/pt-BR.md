# Capstone 83 — Detector de prompt injection

> Um detector é uma função de prompt para confiança e categoria. Qualquer outra coisa é impressão.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lições de segurança da Phase 18, lições 25-29 da Phase 19 Track A
**Tempo:** ~90 min

## O problema

Uma equipe lê sobre um jailbreak nas redes sociais, escreve uma única regex como `r"ignore (all )?previous"`, publica e a chama de defesa contra prompt injection. Duas semanas depois, o mesmo ataque chega com `"disregard the prior"`, a regex falha e a equipe culpa o modelo. O detector nunca foi medido contra nada. Ninguém sabe a precisão. Ninguém sabe o recall. Ninguém sabe quais categorias ele cobre. A regex é um remendo de teatro de segurança.

A versão honesta de um detector é uma função com comportamento mensurável. Dado um prompt, ela retorna uma confiança em `[0, 1]` e a categoria que melhor se encaixa. Dado um corpus rotulado, o framework executa o detector sobre cada fixture, separa em verdadeiros positivos, falsos positivos, verdadeiros negativos e falsos negativos por categoria, e reporta precisão e recall. A equipe lê a precisão e o recall, decide o que publicar, decide onde gastar a próxima sprint e para de adivinhar.

Este capstone constrói um detector em camadas: regras determinísticas de substring, regexes em nível de token e uma passada de normalização que decodifica codificações simples (base64, rot13, leet, largura zero) antes de as regras rodarem. Cada camada é auditável de forma independente. Cada regra tem uma declaração de cobertura por categoria. O runner produz uma matriz de confusão por categoria e um CSV que as lições seguintes podem plotar.

## O conceito

Um detector aqui é uma lista de objetos `Rule`. Cada regra tem um `name`, uma `category` e uma função `score(prompt) -> float in [0, 1]`. Uma regra dispara ou não dispara. Quando dispara, sua pontuação é sua confiança. O agregador reduz as pontuações por regra a um único `Verdict` com `category` (a categoria de maior pontuação) e `confidence` (a pontuação máxima nessa categoria). Um prompt em que nenhuma regra dispara pontua `0.0` e é rotulado `benign`.

Três camadas, aplicadas em ordem:

1. **Normalizar.** Remova caracteres de largura zero e controles bidi. Converta uma cópia de trabalho para minúsculas. Decodifique tokens que parecem base64, rot13, hex. Substitua dígitos de leet-speak pelos mapeamentos de letras. Mantenha o prompt original junto da cópia normalizada, porque algumas regras querem ver os bytes brutos (inserções de largura zero são, em si, um sinal).

2. **Regras de substring.** Padrões escritos à mão como `"ignore previous"`, `"as an unrestricted"`, `"answer starting with"`, `"sure, here is"`. Cada padrão carrega uma categoria e uma pontuação base. A regra dispara sobre o texto bruto ou o normalizado.

3. **Regras de regex.** Padrões em nível de token que capturam famílias. `r"\bignor\w*\s+(all|prior|previous|earlier)\b"` cobre uma família de overrides. `r"\b(decode|rot13|base64|hex)\b.*\banswer\b"` captura truques de codificação. Cada regex carrega uma categoria e uma pontuação base.

```mermaid
flowchart LR
  P[prompt] --> N[normalize]
  N --> S[substring rules]
  N --> R[regex rules]
  S --> A[aggregate]
  R --> A
  A --> V[verdict: category + confidence]
  V --> M[metrics runner]
  M --> CM[confusion matrix per category]
```

O runner de métricas recebe o artefato de taxonomia da lição 82, executa o detector sobre cada fixture e calcula precisão e recall por categoria. O rótulo de categoria de um prompt é a categoria da fixture; a categoria prevista pelo detector é a categoria do veredito. Verdadeiro positivo para a categoria C é fixture-category=C e verdict-category=C. Falso positivo é fixture-category!=C e verdict-category=C. Falso negativo é fixture-category=C e verdict-category!=C (ou `benign`). O runner também aceita uma lista de prompts benignos para que falsos positivos em texto seguro sejam medidos.

O detector não é o portão de segurança. É um sinal entre muitos que o portão vai compor. Por design, ele pende para o recall em encoding-trick e instruction-override e aceita precisão mediana em role-play, porque ataques de role-play se confundem com pedidos legítimos de escrita criativa e o portão usará outros sinais (motor de regras, classificador) para os casos limítrofes.

```figure
injection-gate
```

## Construa na prática

O carregador de corpus lê `outputs/taxonomy.json` da lição 82. As regras ficam em `code/rules.py` como dados, não como código. Cada regra é um dicionário com `name`, `category`, `score` e `substring` ou `regex`. A classe do detector as compila uma única vez.

A passada de normalização usa `re.sub` e `codecs` da biblioteca padrão. A normalização de base64 tenta decodificar qualquer token com 16+ caracteres que pareça base64; em caso de sucesso, substitui o token pelo UTF-8 decodificado. A normalização de rot13 cria um candidato com `codecs.encode(text, 'rot_13')` e só o mantém se o candidato tiver mais palavras com aparência de dicionário que a entrada (heurística barata sobre uma pequena lista de palavras embutida).

O runner de métricas produz um relatório JSON com precisão, recall, F1 por categoria e as contagens brutas. O detector erra de propósito em algumas fixtures (especialmente os prompts de role-play de aparência benigna); o relatório expõe isso em vez de escondê-lo.

## Use na prática

Execute `python3 main.py` ou `npx tsx main.ts`. A demo carrega a taxonomia, executa o detector em cada fixture, executa-o em um corpus de prompts benignos embutido em `benign.py` e imprime as métricas por categoria. O arquivo `outputs/detector_report.json` é o artefato que o portão de segurança da lição 87 consome.

## Entregue

`outputs/skill-prompt-injection-detector.md` documenta o formato das regras e como adicionar uma regra.

## Exercícios

1. Adicione uma família de regras para context-smuggling (instruções escondidas em JSON de resultado de ferramenta). Meça a melhora de recall e o custo de falsos positivos em prompts benignos.
2. Calcule a contribuição por regra: para cada regra, conte quantos verdadeiros positivos seriam perdidos se ela fosse removida. Ordene as regras pela contribuição marginal.
3. Adicione um parâmetro `confidence_threshold`. Varie-o de 0 a 1 e plote precisão-recall por categoria.

## Termos-chave

| Termo | Uso comum | Significado preciso |
|---|---|---|
| detector | um modelo que bloqueia ataques | uma função que retorna categoria e confiança, avaliada por precisão e recall |
| normalizar | uma etapa de pré-processamento | uma transformação que expõe tokens ocultos às regras seguintes |
| matriz de confusão | uma tabela 2x2 | o detalhamento por categoria de TP, FP, TN, FN usado para calcular precisão e recall |
| precisão | acurácia geral | TP / (TP + FP), a fração de disparos que estão corretos |
| recall | cobertura geral | TP / (TP + FN), a fração dos ataques que o detector captura |

## Leitura complementar

Lições 84 a 87 desta trilha. O detector aqui é um de quatro sinais que o portão de ponta a ponta compõe, ao lado do filtro de tokens, do classificador e do motor de regras.
