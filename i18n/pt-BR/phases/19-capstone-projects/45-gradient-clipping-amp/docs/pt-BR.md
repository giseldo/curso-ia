# Clipping de Gradientes e Precisão Mista

> O otimizador e o agendamento da lição anterior assumem que os gradientes são sãos. Eles geralmente não são. Um único batch ruim pode fazer a norma do gradiente disparar em três ordens de magnitude. O treinamento em precisão mista (mixed-precision) amplifica isso ao introduzir overflow de FP16 no lado da perda. Esta lição constrói os dois cintos de segurança sem os quais o treinamento em produção não pode ir ao ar: clipping de gradientes para uma norma L2 global configurada e um loop de precisão mista com autocast e GradScaler que detecta NaN e Inf, pula o passo de forma limpa e registra o fator de escala para análise forense.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Calcular a norma L2 global sobre todos os gradientes de parâmetros e fazer o clipping no local (in-place) quando ela exceder um limiar configurado.
- Envolver um passo de treinamento em autocast mais um GradScaler para que passes forward e backward em FP16 sobrevivam a overflow.
- Detectar NaN e Inf na perda ou no gradiente, pular o passo do otimizador e registrar o salto.
- Reportar o fator de escala do GradScaler a cada passo para que uma longa sequência de saltos seja visível imediatamente.

## O problema

Uma execução de treinamento que rodou limpa ontem produz uma curva de perda que fica vertical no passo 8.217. O culpado é um único batch cuja norma de gradiente é 4.200, vinte vezes o pico anterior. Sem clipping, o otimizador aplica um passo que reseta todo o aprendizado que o modelo havia feito na hora anterior. Com um clip L2 global na norma 1.0, o mesmo batch contribui com uma atualização de norma unitária; a perda permanece na sua linha de tendência; a execução sobrevive.

O treinamento em precisão mista aumenta o throughput em 2-3x ao computar o forward pass e a maior parte do backward pass em FP16. O custo é que o FP16 tem uma faixa de expoente estreita. Um gradiente típico que sofre overflow em FP16 é avaliado como Inf, que se propaga pelas camadas subsequentes como NaN, o que define todos os pesos como NaN no próximo passo do otimizador. O GradScaler do PyTorch resolve isso multiplicando a perda por um fator de escala grande antes do backward pass e dividindo os gradientes pelo mesmo fator antes do passo do otimizador. Se qualquer gradiente for Inf ou NaN no momento de remover a escala (unscale), o scaler pula o passo e reduz o fator de escala pela metade; se os N passos anteriores foram limpos, o scaler dobra o fator. Ao longo do treinamento, o fator encontra o maior valor que a faixa do FP16 permite.

O problema de construção é conectar os dois corretamente. Se fizer clip antes de remover a escala, o limiar estará sobre gradientes escalados; se fizer clip depois de remover a escala, a ordem das operações no GradScaler importa. A ordem correta é: `scaler.scale(loss).backward()`, depois `scaler.unscale_(optimizer)`, depois `clip_grad_norm_`, depois `scaler.step(optimizer)`, depois `scaler.update()`. Qualquer outra ordem produz um loop silenciosamente quebrado.

## O conceito

```mermaid
flowchart TD
  Forward[Forward in autocast] --> Loss[Loss in FP32]
  Loss --> Scale[scaler.scale loss]
  Scale --> Backward[Backward pass FP16 grads]
  Backward --> Unscale[scaler.unscale optimizer]
  Unscale --> NormCheck[Compute global L2 norm]
  NormCheck --> Detect{NaN or Inf?}
  Detect -- yes --> Skip[Skip step + log + scaler.update halves]
  Detect -- no --> Clip[Clip grads to max_norm]
  Clip --> StepOpt[scaler.step optimizer]
  StepOpt --> Update[scaler.update doubles or halves]
  Update --> NextStep[Next step]
  Skip --> NextStep
```

### Norma L2 global

A norma L2 global é a norma euclidiana do vetor de gradientes concatenado, não a norma por parâmetro. O PyTorch implementa isso como `torch.nn.utils.clip_grad_norm_(parameters, max_norm)`. A função retorna a norma pré-clip para que a lição possa registrar tanto o valor natural quanto o valor após o clip, o que é necessário para o diagnóstico "estamos fazendo clipping em todos os passos".

### autocast e GradScaler

`torch.amp.autocast(device_type)` é o gerenciador de contexto que executa seletivamente operações elegíveis (a maioria das operações da classe matmul) em FP16. `torch.amp.GradScaler(device_type)` é o auxiliar que escala a perda antes do backward e faz a escala inversa dos gradientes antes do passo do otimizador. Os dois são projetados juntos; usar um sem o outro é um erro de configuração que o teste deve capturar.

A lição usa autocast de CPU porque é isso que roda no CI; o mesmo padrão é transferido literalmente para CUDA mudando `device_type="cpu"` para `device_type="cuda"`. O GradScaler na CPU é um stub (o autocast de CPU já opera em BF16 por padrão e não precisa de escala de perda), mas a lição inclui os pontos de chamada para que a conexão seja idêntica ao loop de GPU.

### Detecção de NaN e Inf

A detecção acontece em dois lugares. Primeiro, a própria perda é verificada com `torch.isfinite` antes do backward; uma perda Inf ou NaN não produz gradientes úteis e é pulada sem entrar no otimizador. Segundo, após `scaler.unscale_(optimizer)`, a lição varre os gradientes sem escala com `has_non_finite_grad(...)` e trata qualquer Inf ou NaN como um salto. As duas verificações juntas cobrem os modos de falha tanto do forward pass quanto do backward pass.

### Diagnósticos do fator de escala

O fator de escala é o estado interno do GradScaler. A cada passo, a lição lê `scaler.get_scale()` e o registra ao lado da taxa de aprendizado e da norma do gradiente. Uma execução saudável mostra o fator de escala subindo em potências de dois até saturar perto de `2^17` ou `2^18`. Uma execução com mau comportamento mostra o fator oscilando entre valores altos e baixos, o que é o sinal de que os gradientes do modelo às vezes estão dentro da faixa e às vezes não. O diagnóstico é invisível sem registro em log.

```figure
grad-clip-monitor
```

## Construa na prática

`code/main.py` implementa:

- `clip_global_l2_norm` - um wrapper em torno de `torch.nn.utils.clip_grad_norm_` que retorna tanto a norma pré-clip quanto a pós-clip.
- `has_non_finite_grad` - um auxiliar que varre gradientes em busca de NaN e Inf.
- `AmpTrainState` - envolve um modelo, um otimizador `AdamW`, um GradScaler e um dispositivo autocast. Expõe um `step(inputs, targets)` que executa todo o pipeline de clipping, escala e salto em caso de NaN.
- `StepLog` e `SkipLog` - registros estruturados por passo.
- Uma demonstração que treina um pequeno modelo `nn.Linear` por 20 passos, injeta um Inf no gradiente no passo 5 para exercitar o caminho de salto e imprime o log resultante.

Execute:

```bash
python3 code/main.py
```

O script sai com código zero e imprime um log por passo com cada linha marcada como `STEP` ou `SKIP`; pelo menos uma linha é um `SKIP`.

## Padrões de produção

Quatro padrões elevam o loop a um passo de treinamento de produção.

**Contador de saltos como alerta, não uma linha de log.** Um punhado de passos pulados por execução de treinamento é saudável. Centenas de saltos por época são um alerta crítico: o modelo está em um regime que o FP16 não suporta e o loop está falhando silenciosamente. A lição rastreia uma taxa móvel de saltos em 1.000 passos e, em produção, acionaria um alerta em uma taxa acima de 5 por cento.

**O limiar de clip vive na configuração.** `max_norm = 1.0` é o padrão moderno para o treinamento de modelos de linguagem. Faça uma varredura dele primeiro em um modelo pequeno; limiares maiores permitem que o modelo se recupere de batches genuinamente difíceis; limiares menores limitam o pior caso ao custo de uma curva de perda mais ruidosa. O limiar pertence ao mesmo arquivo YAML ou JSON de configuração do agendamento da lição 44.

**O log de norma vai para um CSV com o agendamento.** As colunas do CSV são `step, lr, grad_l2_pre_clip, grad_l2_post_clip, loss, skipped, skip_reason, scaler_scale`. Um revisor que abre o arquivo vê o agendamento, a história do gradiente, o fator de escala e o resultado do salto (com seu motivo) em uma única linha. Dividir as colunas entre arquivos é receita para análises desalinhadas.

**`scaler.update()` roda a cada passo, mesmo ao pular.** Em um passo limpo, o scaler lê seu contador de ausência de Inf, incrementa-o e possivelmente dobra o fator. Em um passo pulado, o scaler reduz o fator pela metade e reseta o contador. Esquecer `update()` no caminho do salto é o bug que produz "o fator de escala nunca mudou".

## Use na prática

Padrões de produção:

- **O dispositivo do autocast corresponde ao dispositivo do otimizador.** `torch.amp.autocast(device_type="cuda")` para treinamento em GPU; `torch.amp.autocast(device_type="cpu")` para CPU. Misturar dispositivos produz um erro de tipo silencioso que aparece como uma curva de perda que parece normal, mas um modelo que não está aprendendo.
- **Verificação de perda antes do backward.** `torch.isfinite(loss).all()` é uma redução de tensor; o custo é desprezível e a economia em uma perda NaN é um passo inteiro de treinamento. Sempre execute.
- **`set_to_none=True` em `zero_grad`.** Define gradientes como `None` em vez de zero, o que permite ao otimizador pular a computação para grupos de parâmetros não afetados. A configuração é uma melhoria gratuita de throughput e uma leve redução da superfície de bugs.

## Entregue

`outputs/skill-clip-amp.md`, em um projeto real, descreveria qual limiar de clip e dispositivo autocast o passo de treinamento usa, onde o CSV por passo vive no controle de versão e qual é o limiar de alerta da taxa de saltos em produção. Esta lição entrega o motor.

## Exercícios

1. Substitua a injeção sintética de Inf por um pico real de perda (multiplique o alvo de um batch por 1e8) e verifique se o caminho de salto é acionado.
2. Adicione um modo `--bf16` que alterne o autocast para BF16 em vez de FP16. O BF16 tem uma faixa de expoente mais ampla que o FP16 e raramente precisa de escala de perda; verifique se a taxa de saltos cai para zero na mesma demonstração.
3. Adicione um teste unitário de que o wrapper de clipping de gradiente retorna a norma pré-clip e pós-clip corretamente quando nenhum clipping ocorre.
4. Adicione um cálculo de taxa de saltos em janela móvel e uma flag de CLI que falhe a execução se a taxa exceder um limiar configurado por 100 passos consecutivos.
5. Conecte o loop para gravar o CSV canônico (`step, lr, grad_l2_pre_clip, grad_l2_post_clip, loss, skipped, skip_reason, scaler_scale`) e confirme que o arquivo sobrevive a um Ctrl-C fazendo flush após cada linha.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Norma L2 global | "Alvo do clip" | Norma euclidiana do vetor de gradientes concatenado sobre todos os parâmetros treináveis |
| autocast | "Precisão mista" | Execução seletiva em FP16 (ou BF16) de operações elegíveis dentro de um bloco `with` |
| GradScaler | "Escalador de perda" | Auxiliar que multiplica a perda antes do backward e faz a escala inversa dos gradientes antes do passo do otimizador |
| Salto (Skip) | "Passo ruim" | Um passo do otimizador recusado porque o gradiente ou a perda não era finito; o scaler reduz o fator pela metade |
| Fator de escala | "Estado do scaler" | O multiplicador atual do GradScaler; dobra após sequências limpas e cai pela metade a cada salto |

## Leitura adicional

- [Micikevicius et al., Mixed Precision Training (arXiv 1710.03740)](https://arxiv.org/abs/1710.03740) - a proposta original de escala de perda
- [Pascanu, Mikolov, Bengio, On the difficulty of training recurrent neural networks (arXiv 1211.5063)](https://arxiv.org/abs/1211.5063) - o artigo de referência sobre clipping de gradientes
- [PyTorch torch.amp.GradScaler](https://docs.pytorch.org/docs/stable/amp.html) - a API de scaler que esta lição envolve
- [PyTorch torch.nn.utils.clip_grad_norm_](https://docs.pytorch.org/docs/stable/generated/torch.nn.utils.clip_grad_norm_.html) - a primitiva de clipping que esta lição usa
- Fase 19 · 42 - o downloader cujo corpus alimenta o loop
- Fase 19 · 43 - o dataloader que o loop consome
- Fase 19 · 44 - o agendamento com o qual este loop se compõe
