# Speculative Decoding com EAGLE-3 em Produção

> O speculative decoding combina um modelo de rascunho rápido com o modelo-alvo. O rascunho propõe K tokens; o alvo verifica em um único forward; os tokens aceitos saem de graça. Em 2026, o EAGLE-3 é a variante pronta para produção — ele treina uma cabeça de rascunho sobre os estados ocultos do modelo-alvo em vez de tokens brutos, empurrando a taxa de aceitação alpha para a faixa de 0,6-0,8 em chat geral. A pergunta certa não é "quão rápido é o rascunho", mas "qual é o alpha no meu tráfego?". Se alpha cair abaixo de ~0,55, o speculative decoding tem saldo negativo em alta concorrência porque cada rascunho rejeitado custa um segundo forward pass do alvo. Esta lição ensina você a medir alpha primeiro e ativar a flag depois.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, simulador ilustrativo de taxa de aceitação)
**Pré-requisitos:** Fase 17 · 04 (Internos de Motores de Serving), Fase 10 · 18 (Predição Multi-Token)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear as três gerações de speculative decoding e explicar o que o EAGLE-3 muda em relação ao EAGLE-2 e a um modelo de rascunho clássico.
- Definir a taxa de aceitação alpha, calcular o speedup esperado a partir de alpha e K (comprimento do rascunho) e identificar o alpha de equilíbrio para a sua concorrência-alvo.
- Explicar por que o speculative decoding é opt-in (não padrão) no vLLM 2026 e por que ligá-lo sem medir alpha é um antipadrão em produção.
- Redigir um plano de medição: qual benchmark, qual distribuição de prompts, qual ponto de concorrência, qual métrica usar como critério.

## O problema

O decode é limitado por memória. Em uma H100 executando Llama 3.3 70B FP8, cada passo de decode lê todos os ~70 GB de pesos da HBM e emite um token por sequência. A computação da GPU fica quase ociosa durante o decode — o gargalo é a largura de banda da HBM, não a vazão de matmul.

O speculative decoding explora essa folga. Gere K tokens candidatos com um modelo de rascunho barato e peça ao modelo-alvo para verificar todos os K em um único forward pass. Cada token verificado é efetivamente gratuito (amortizado em um forward de batch K que o alvo teria de fazer de qualquer forma).

A abordagem clássica de modelo de rascunho usa um modelo menor da mesma família (Llama 3.2 1B rascunhando para Llama 3.3 70B). Funciona, mas a taxa de aceitação é medíocre — a distribuição do modelo menor diverge do alvo. O EAGLE, depois EAGLE-2 e depois EAGLE-3 treinam uma cabeça leve de rascunho diretamente sobre os estados internos do modelo-alvo, de modo que a distribuição do rascunho acompanha o alvo muito mais de perto. É por isso que alpha sobe de 0,4 com modelo de rascunho para 0,6-0,8 com EAGLE-3.

O detalhe: o EAGLE-3 é opt-in no vLLM 2026. `speculative_config` precisa ser definido explicitamente. Sem flag, sem aceleração. Equipes que ligam o recurso sem medir alpha no seu tráfego real frequentemente veem a latência de cauda piorar, não melhorar.

## O conceito

### O que o speculative decoding realmente entrega

Sem spec decode, o custo por token é um forward do alvo. Com spec decode com comprimento de rascunho K e aceitação alpha, o número esperado de tokens por forward do alvo é `1 + K * alpha`. O speedup é `(1 + K * alpha) / (1 + epsilon)`, onde epsilon é o overhead de rascunho mais verificação. Para K=5, alpha=0,7: `(1 + 5*0,7) / (1 + 0,1) = 4,5 / 1,1 = 4,1x`. Os números no mundo real se concentram em torno de 2-3x porque alpha raramente é tão alto em tráfego de produção e epsilon cresce em tamanhos de batch altos.

### Por que alpha é a única métrica que importa

Tokens rejeitados não desaparecem — eles forçam um segundo forward do alvo para o primeiro token rejeitado. Em uma carga em que alpha cai para 0,4, você paga overhead do rascunho mais verificação mais nova tentativa. Em alta concorrência (digamos 256 simultâneas), o batch de decode já é grande o suficiente para que a diferença de largura de banda de memória entre "alvo sozinho" e "alvo com verificação" encolha. Abaixo de alpha 0,55 na maioria do hardware de 2026, o spec decode tem saldo negativo.

Alpha varia conforme a carga de trabalho. Em chat geral no estilo ShareGPT, o EAGLE-3 treinado em ShareGPT atinge 0,6-0,8. Em tráfego específico de domínio (código, médico, jurídico), a cabeça de rascunho treinada em dados gerais cai para 0,4-0,6. Treinar uma cabeça de rascunho específica de domínio recupera alpha — é um trabalho de treinamento leve e rápido comparado ao fine-tuning do alvo. A Fase 7 · 16 e a Fase 10 · 15 citam valores mais altos (0,85 e acima). Essas são taxas por token em benchmarks de chat que coincidem com os dados de treinamento do rascunho. Planeje com as faixas desta página e meça alpha no seu próprio tráfego.

### Gerações do EAGLE em resumo

- **Modelo de rascunho clássico**: modelo pequeno da mesma família. Alpha 0,3-0,5. Infraestrutura simples — dois modelos carregados, rascunho executa K forwards por forward do alvo.
- **EAGLE-1 (2024)**: cabeça única de rascunho treinada nos estados ocultos do alvo (última camada). Alpha ~0,5-0,6. Pequeno overhead de parâmetros sobre o alvo.
- **EAGLE-2 (2025)**: comprimento de rascunho adaptativo e rascunhos em árvore (verifica múltiplos ramos em um único passo do alvo). Alpha ~0,6-0,7. Escalonador de rascunho mais complexo.
- **EAGLE-3 (2025-2026)**: cabeça de rascunho treinada em múltiplas camadas do alvo (não apenas a última), melhor alinhamento. Alpha ~0,6-0,8 em chat geral.

### A receita de produção de 2026

1. Coloque no ar o modelo-alvo puro. Meça TTFT, ITL e vazão de linha de base na concorrência-alvo.
2. Habilite o rascunho EAGLE-3 via `speculative_config` do vLLM. Execute o benchmark novamente.
3. Registre a taxa de aceitação alpha. O vLLM V1 reporta isso como `spec_decode_metrics.accepted_tokens_per_request`. Divida pelo comprimento de rascunho solicitado para obter alpha.
4. Se alpha < 0,55 na distribuição de tráfego de produção, desative o spec decode ou treine um rascunho EAGLE-3 específico de domínio.
5. Na concorrência de produção, execute novamente. Confirme que o ITL P99 não piorou.

### A armadilha de produção: cauda P99

O ITL médio cai com spec decode. O P99 pode piorar se você não ajustar. Rascunhos rejeitados disparam uma sequência de dois passos (rascunho + falha na verificação + nova tentativa). Sob batch cheio, esses dois passos se serializam. Observe o ITL P99, não o P50.

### Onde o EAGLE-3 já está implantado

O Google implantou speculative decoding nos AI Overviews em 2025 (mesma qualidade, resposta mais rápida). O vLLM V1 entrega `speculative_config` como a interface documentada, e sua matriz de recursos marca o speculative decoding como compatível com chunked prefill. O SGLang suporta o EAGLE-3 como caminho de rascunho recomendado para cargas intensivas em prefixo.

### Matemática do ponto de equilíbrio em uma linha

Speedup esperado: `S(alpha, K) = (1 + K*alpha) / (1 + verify_overhead)`. Igualando `S = 1` resolve-se para alpha: `alpha_breakeven = verify_overhead / K`. Para um verify_overhead típico de ~0,15 e K=5: `alpha_breakeven = 0,03`. Mas essa é a matemática bruta do decode. Em alta concorrência, o overhead de verificação sobe e o batch de decode já amortiza leituras de memória entre sequências, então o alpha_breakeven efetivo sobe para ~0,45-0,55 na prática.

### Quando não usar speculative decoding

- Geração offline com batch-1 em que a latência não importa. Use o alvo puro.
- Saídas muito curtas (abaixo de 50 tokens). O overhead de rascunho e o custo de verificação dominam.
- Domínios especializados sem cabeça de rascunho treinada no domínio. Alpha baixo demais.
- Assumir que todo par de recursos compõe. Verifique a matriz de compatibilidade do vLLM para a sua versão: a v0.18.0 marca speculative decoding compatível com chunked prefill.

```figure
mx-speculative-tree
```

## Use na prática

`code/main.py` simula um loop de decode com e sem speculative decoding em uma faixa de valores de alpha e comprimentos de rascunho K. Ele imprime o alpha de equilíbrio, o speedup medido e o comportamento de cauda. Execute-o em várias combinações de (alpha, K) para ver exatamente onde o speculative decoding deixa de compensar.

## Entregue

Esta lição produz `outputs/skill-eagle3-rollout.md`. Dado um modelo-alvo, uma descrição da distribuição de tráfego e uma meta de concorrência, ela produz um plano de rollout em estágios do EAGLE-3 — benchmark de linha de base, habilitar config, medir alpha, barrar em alpha >= 0,55 e monitorar ITL P99.

## Exercícios

1. Execute `code/main.py`. Com K=5, de qual alpha você precisa para um speedup de 2x? E para 3x? Quão sensível isso é ao `verify_overhead`?
2. Imagine que o tráfego de produção se divide em 70% chat geral e 30% código. O chat geral atinge alpha 0,7 com EAGLE-3 treinado em ShareGPT; código atinge alpha 0,4. Qual é o alpha combinado e o spec decode tem saldo positivo?
3. Leia a documentação de `speculative_config` do vLLM. Nomeie os três modos (draft model, EAGLE, N-gram) e verifique com quais recursos cada um compõe na sua versão do vLLM.
4. Você vê o ITL médio cair 25% após habilitar o EAGLE-3, mas o ITL P99 subiu 15%. Diagnostique e proponha uma mitigação.
5. Calcule o custo de memória da cabeça de rascunho do EAGLE-3 para o Llama 3.3 70B. Como ele se compara a rodar o Llama 3.2 1B como rascunho clássico?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Speculative decoding | "rascunho mais verificação" | Propor K tokens com um modelo barato, verificar todos os K em um forward do alvo |
| Taxa de aceitação alpha | "taxa de aceitação spec" | Fração dos tokens de rascunho aceitos pelo alvo; a única métrica que importa |
| Comprimento do rascunho K | "spec k" | Quantos tokens o rascunho propõe por forward do alvo; típico 4-8 |
| Overhead de verificação epsilon | "overhead spec" | Custo extra para verificar e tentar de novo vs forward puro do alvo; cresce com o batch |
| EAGLE-3 | "EAGLE mais recente" | Variante 2025-2026; treina cabeça de rascunho em múltiplas camadas do alvo; alpha 0,6-0,8 em chat geral |
| `speculative_config` | "config spec do vLLM" | O opt-in explícito no vLLM V1; sem padrão significa sem aceleração |
| N-gram spec decode | "rascunho N-gram" | Rascunho no lado da GPU usando buscas N-gram no prompt; compatível com chunked-prefill |
| Alpha de equilíbrio | "alpha neutro" | Alpha no qual o spec decode dá speedup zero; monitore na concorrência de produção |
| Dois passos de rascunho rejeitado | "custo de reroll" | Dois forwards do alvo quando rascunhos falham; puxa a cauda P99 |

## Leitura complementar

- [vLLM — Speculative Decoding docs](https://docs.vllm.ai/en/latest/features/spec_decode/) — fonte oficial sobre `speculative_config` e compatibilidade com chunked-prefill na V1.
- [vLLM Speculative Config API](https://docs.vllm.ai/en/latest/api/vllm/config/speculative/) — o conjunto exato de campos.
- [EAGLE paper (arXiv:2401.15077)](https://arxiv.org/abs/2401.15077) — formulação original da cabeça de rascunho do EAGLE.
- [EAGLE-2 paper (arXiv:2406.16858)](https://arxiv.org/abs/2406.16858) — rascunhos adaptativos e árvores.
- [UC Berkeley EECS-2025-224](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2025/EECS-2025-224.html) — sistema eficiente de LLM com speculative decoding.
- [BentoML — Speculative Decoding](https://bentoml.com/llm/inference-optimization/speculative-decoding) — checklist de rollout em produção.
