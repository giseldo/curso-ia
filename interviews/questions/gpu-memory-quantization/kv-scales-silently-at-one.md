---
id: kv-scales-silently-at-one
title: As escalas de KV FP8 que nunca carregaram
card: gpu-memory-quantization
kind: debug
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [fp8, kv-cache, scales, accuracy, checkpoint]
minutes: 8
lessons: []
manuals: [vllm-101#s-fit-more-users-with-an-fp8-kv-cache, sglang-101#s-quantization]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você ativou um KV cache FP8 em um checkpoint que traz escalas calibradas, e a acurácia na sua avaliação caiu. O log de inicialização contém uma linha sobre o fator de escala. O que aconteceu, como você confirma e quais são as suas opções?

## Short answer

O servidor está executando o cache com escala 1.0, porque o carregador não usou as escalas do checkpoint: o vLLM imprime `Using KV cache scaling factor 1.0` quando esse é o caso. O SGLang imprime `Using FP8 KV cache but no scaling factors provided` sempre que nenhum `--quantization-param-path` é passado, então seu aviso isolado não mostra quais escalas o servidor usa. Confirme o caso do vLLM buscando no índice de pesos do checkpoint por tensores que terminam em `k_scale` ou `v_scale`; se existirem e o vLLM ainda imprimir o aviso, o carregador os descartou, o que na 0.31.0 acontece para uma família inteira de modelos e para um carregador de draft em issues abertas. As opções são outro checkpoint ou versão cujas escalas carreguem, um arquivo de escalas passado pelo caminho de parâmetros de quantização no SGLang ou um cache BF16 até que carreguem, com uma execução de acurácia na sua própria tarefa após cada mudança.

## Full answer

### O que uma escala faz

O FP8 precisa de uma escala para cada tensor para mapear a faixa das chaves e valores para o formato. Sem uma, toda escala é 1.0. A equipe do vLLM trata isso como o pior caso para acurácia. Nos testes deles com caches não calibrados, a maioria dos modelos ficou próxima do BF16, e uma família de modelos em um backend de latent attention não funcionou bem sem escalas calibradas. Uma correção no SGLang para escalas descartadas em checkpoints compressed-tensors mediu GSM8K em 0.960 com as escalas descartadas e 0.965 com elas carregadas, em um checkpoint cujas escalas eram próximas de 1.0; um checkpoint com escalas distantes de 1.0 perde mais.

### Confirme em três passos

1. Procure as escalas no checkpoint. Busque no índice de pesos por nomes de tensores que terminam em `k_scale` ou `v_scale`:

```bash
grep -oE '"[^"]*(k|v)_scale"' model.safetensors.index.json | sort -u
```

Nenhuma saída significa que o checkpoint não tem escalas. Um checkpoint com um único arquivo de pesos não tem índice; liste os nomes dos tensores com o pacote safetensors em vez disso.

2. Leia o log de inicialização. No vLLM o aviso de fator de escala com escalas presentes no checkpoint significa que o carregador as descartou. No SGLang o aviso de escalas fornecidas é impresso sempre que você não passa um arquivo de escalas, então ele sozinho não diz quais escalas o servidor usa; um aviso sobre um parâmetro `k_scale` ou `v_scale` ausente diz sim que o carregador as ignorou.

3. Execute seus próprios prompts com e sem o cache FP8 e compare as respostas antes de ir para produção.

### Os carregadores nas versões fixadas

Na vLLM 0.31.0 uma família de modelos nunca carrega suas escalas KV, e um carregador de draft especulativo também as descarta; ambas as issues estão abertas. O SGLang descartava as escalas KV de checkpoints compressed-tensors antes de uma correção incorporada em 2026-08-20, e o log reportava cada parâmetro `k_scale` como não encontrado; a correção está na v0.5.22. Uma versão posterior do vLLM também corrigiu um caso em que um sleep de nível 2 limpava escalas calibradas e a primeira requisição após um recarregamento retornava valores errados.

### Escalas de peso não são escalas de KV

O checkpoint FP8 do Qwen3-30B-A3B lista escalas de peso e nenhuma escala de KV em seu índice, então seu cache rodou com escala 1.0 na GB10 do manual. Um checkpoint FP8 não diz nada sobre seu cache até que você olhe.

### O que o manual mediu sem escalas

O Qwen3-8B não tem escalas KV, então as execuções KV FP8 do manual usaram escala 1.0. Em 500 questões do GSM8K, 8-shot e greedy, o vLLM pontuou 90.8 por cento com o cache FP8 contra 91.8 em BF16, e o SGLang 91.6 contra 91.6. Todos os intervalos se sobrepuseram. Isso não é uma carta branca: 500 questões não conseguem descartar uma perda de alguns pontos, é um modelo e um benchmark, e um modelo com outro layout de atenção pode perder mais.

### As opções

- Outro checkpoint, ou outra versão do motor, cujas escalas carreguem; leia o log após a mudança.
- No SGLang, um arquivo de escalas via `--quantization-param-path`.
- Um cache BF16 até que as escalas carreguem, obtendo a capacidade a partir de pesos FP8 em vez disso.
- Em todo caso, a execução de acurácia na sua própria tarefa, com o aviso do cache lido como um defeito a rastrear.

## Follow-ups

- **Level 3:** O checkpoint tem só um arquivo de pesos e nenhum índice. Como você procura as escalas? Expected: liste os nomes dos tensores com o pacote safetensors em vez de buscar no índice, e procure nomes que terminam em k_scale ou v_scale.
- **Level 3:** O aviso aparece, mas sua execução do GSM8K não mostra perda. Você terminou? Expected: não; 500 questões não conseguem descartar uma perda de alguns pontos, a perda depende do modelo e do seu layout de atenção, e uma família precisou de escalas calibradas enquanto a maioria não precisou; execute sua própria tarefa e rastreie o aviso como um defeito.
- **Level 4:** Por que escalas calibradas importam mais para alguns layouts de atenção do que para outros? Expected: a escala mapeia a faixa das chaves e valores para a faixa do FP8, e um layout cujos valores se espalham mais que o formato sofre clipping ou perde precisão na escala 1.0; a equipe do vLLM citou uma família de latent attention que não funcionou bem sem calibração enquanto a maioria dos modelos ficou próxima do BF16, então o layout e a calibração decidem juntos.

## Wrong answers

- "O checkpoint é FP8, então as escalas KV estão carregadas." Escalas de peso e escalas KV são tensores diferentes, e um checkpoint com escalas KV ainda pode tê-las descartadas pelo carregador; o aviso diz o que o servidor usa.
- "O aviso é apenas informativo." No vLLM significa que toda escala KV é 1.0, o que a equipe do vLLM trata como o pior caso para acurácia; com escalas no checkpoint significa que o carregador as descartou.
- "Uma escala de 1.0 funcionou para o Qwen3-8B, então funciona." Deu intervalos sobrepostos em 500 questões do GSM8K para um modelo, o que não consegue descartar uma perda de alguns pontos, e outra família perdeu acurácia em 1.0.
- "Passe --quantization fp8 para carregar as escalas." O método dos pesos e as escalas do cache são separados; no SGLang as escalas vêm do checkpoint ou do arquivo de caminho de parâmetros de quantização, e uma flag de peso que não corresponde ao checkpoint gera erro na inicialização.

## Taught in

[Fit more users with an FP8 KV cache](../../../manuals/vllm-101/sections/2-4-fit-more-users-with-an-fp8-kv-cache.md) e [a seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) mostram os avisos de escala e como verificar se as escalas carregam.
