---
id: pip-install-four-failed-starts
title: Quatro inicializações com falha após um pip install
card: scenarios
kind: incident
level: 2
roles: [inference-engineer, forward-deployed-ai-engineer, applied-ai-engineer]
rounds: [debugging, screen]
tags: [startup, cuda-toolkit, jit-kernels, flashinfer, pip-install, image]
minutes: 20
lessons: []
manuals: [sglang-101#s-operating-sglang, vllm-101#s-troubleshoot-by-symptom]
practice: []
cheatsheet: []
related: [scenarios/startup-oom-shared-gpu]
updated: 2026-11-03
system:
  version: SGLang 0.5.22 via pip, e vLLM 0.31.0 de uma instalação uv
  model: Qwen/Qwen3-8B
  hardware: um nó com duas GPUs L4, um driver NVIDIA e nenhum CUDA toolkit
source:
  - manuals/sglang-101/capture/gpu/incidents/l4-toolchain-failures.txt
  - manuals/vllm-101/capture/gpu/incidents/l4-vllm-flashinfer-jit.txt
  - manuals/sglang-101/sections/7-1-operating-sglang.md
  - manuals/vllm-101/sections/7-1-troubleshoot-by-symptom.md
---

## Situation

Uma equipe de plataforma recebe um novo nó com duas placas L4. O host roda Ubuntu 24.04 com um driver, e nada mais de CUDA está nele. Eles instalam o SGLang com pip, e a instalação não imprime nenhum erro. O primeiro `sglang serve` morre com uma mensagem de compilador C sobre um header ausente. Eles reparam isso e iniciam de novo. Um novo erro. Reparam esse também. Depois de uma tarde, acumulam quatro inicializações com falha e quatro erros diferentes, cada um de um componente distinto.

A outra equipe no mesmo nó tenta o vLLM por meio de uma instalação uv. O servidor deles morre com `Engine core initialization failed` logo após uma compilação de kernel. Ambas as equipes agora acreditam que o driver no nó está defeituoso e abrem um chamado para refazer a imagem dele. Pedem que você revise os logs antes que o nó seja derrubado.

## Evidence

- [as duas primeiras inicializações: um header Python ausente, depois nenhum compilador CUDA](evidence/attempts-1-and-2.txt)
- [a terceira inicialização: o compilador e os headers não combinam](evidence/attempt-3-header-mismatch.txt)
- [a quarta inicialização: o linker não encontra a biblioteca de runtime CUDA](evidence/attempt-4-no-libcudart.txt)
- [o outro motor no mesmo host: a escolha do sampler e a compilação JIT](evidence/other-engine-jit-build.txt)
- [o outro motor: o engine core falha, e os três pacotes por trás disso](evidence/other-engine-core-failed.txt)
- [o único fato por trás das quatro falhas, e o reparo para cada uma](evidence/the-four-repairs.txt)
- [a entrada de troubleshooting para a compilação do sampler no outro motor](evidence/the-sampler-entry.txt)

## Questions

1. Quatro erros nomeiam quatro componentes. Qual é o único fato que todos os quatro compartilham?
2. Por que um motor de serving precisa dos headers do Python, e qual parte da stack pediu por eles?
3. A terceira falha só apareceu depois que a segunda foi reparada. O que esse reparo causou?
4. O segundo motor falhou no mesmo host com a mesma checagem de pré-processador. É a mesma causa, e qual é a solução alternativa de uma variável para rodar um benchmark greedy?
5. O que você diz à equipe sobre o chamado de refazer a imagem, e qual é a correção para produção?

## Walkthrough

1. **Leia o primeiro erro de cada start, não o traceback.** A tentativa um para em `triton/backends/nvidia/driver.c` em `Python.h: No such file or directory`. O Triton compila um pequeno auxiliar em C contra os headers do Python quando o servidor inicia, e o Python do sistema não tem nenhum. O manual trocou para uma build do Python que traz seus headers, pelo `uv`. A tentativa dois para com `Could not find nvcc and default cuda_home='/usr/local/cuda' doesn't exist`. Os wheels do pip trazem um `nvcc` na versão 13.4 sob `nvidia/cu13` em site-packages, mas nada aponta para ele, então o manual definiu `CUDA_HOME` para esse diretório.
2. **Veja como um reparo expôs a falha seguinte.** Com um compilador ao alcance, o FlashInfer compilou seus kernels de atenção com aquele `nvcc` contra seus próprios headers empacotados, e as versões não bateram. O build do Ninja para em uma linha de pré-processador: `CUDA compiler and CUDA toolkit headers are incompatible`. O manual instalou `flashinfer-jit-cache`, que traz kernels compilados de antemão para SM 8.9, então nada precisa compilá-los no host.
3. **Leia o quarto erro como um problema de linker.** Os kernels JIT do SGLang fazem link com `-lcudart` de `$CUDA_HOME/lib64`. O wheel tem apenas `lib/libcudart.so.13`, então `ld` não encontra `libcudart.so`. O manual montou um `CUDA_HOME` com um diretório `lib64` que contém a biblioteca. A quinta tentativa serviu requisições.
4. **Compare o segundo motor com a terceira falha.** O vLLM escolheu o FlashInfer para amostragem top-p e top-k e começou a compilar o módulo JIT `sampling`. A compilação parou na mesma checagem de header, e o engine core nunca subiu. A lista de pacotes abaixo do erro dá a causa em três linhas: a biblioteca de kernels `flashinfer_python-0.7.0.post1`, os headers `nvidia_cuda_cccl-13.3.4.3.1` e o compilador `nvidia_cuda_nvcc-13.4.92` vêm de três pacotes com três versões. A documentação do vLLM traz duas correções: um toolkit que combine com a build do PyTorch, ou `VLLM_USE_FLASHINFER_SAMPLER=0`, que pula o build JIT do sampler e basta para um benchmark greedy.
5. **Nomeie o único fato.** SGLang, Triton e FlashInfer compilam kernels na máquina alvo na inicialização, e um compilador precisa de uma toolchain completa. O driver nunca fez parte de nenhum erro. O GB10 do manual nunca esbarrou nisso, porque seu sistema operacional DGX tem um toolkit completo em `/usr/local/cuda`.

## Resolution

Cancele a troca de imagem. Nada nos logs nomeia o driver. Todo erro nomeia um compilador, um conjunto de headers ou um linker, e todos pertencem à compilação de kernels que roda no primeiro start.

Para produção, execute o SGLang a partir da imagem fixada, ou em um host com um CUDA toolkit completo. O caminho via pip funciona em um host apenas com driver após os quatro reparos acima, e o manual alerta que cada atualização do SGLang pode exigi-los de novo. Para o vLLM, use a imagem ou um toolkit que combine com a build do PyTorch; defina `VLLM_USE_FLASHINFER_SAMPLER=0` apenas quando precisar de um benchmark greedy rápido em um host sem um. A prova da correção é o quinto start, que serviu requisições, e a posição no manual que saiu disso: só rode fora da imagem em um host com toolkit completo.

## Wrong turns

- "O driver está quebrado, refaça a imagem do nó." Nenhum erro nomeia o driver. As quatro mensagens vêm de um compilador C, da busca pelo compilador CUDA, de uma checagem de header e do linker.
- "pip install terminou sem erros, logo a instalação está completa." A instalação não compila kernels. O primeiro start compila, e é aí que a toolchain é checada.
- "Instale o CUDA toolkit da distribuição e mantenha os wheels." O toolkit precisa combinar com a build CUDA do PyTorch. Um toolkit no host com nvcc 13.4 gerou a incompatibilidade de headers neste nó.
- "Corrija um erro e declare o nó pronto." Cada reparo revelou a falha seguinte. Execute uma inicialização completa e uma requisição antes de fechar o chamado.

## Generalize

Um motor que compila kernels na inicialização tem uma segunda etapa de instalação, e ela roda no primeiro start, na máquina em que você serve. Quando essa etapa falha, leia a primeira linha de erro e pergunte qual ferramenta falhou: o compilador, os headers que ele lê ou o linker. Corrija a toolchain ou use a imagem que a carrega. Um bug de driver se anuncia nas palavras do próprio driver, não em um log de compilação.

## Taught in

O manual do SGLang registra as quatro inicializações e seus reparos na [parte de pip install da página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md#what-pip-install-leaves-out), e o manual do vLLM traz as entradas correspondentes para [o compilador ausente](../../../manuals/vllm-101/sections/7-1-troubleshoot-by-symptom.md#the-first-start-stops-with-a-message-that-nvcc-is-missing) e [a compilação do sampler](../../../manuals/vllm-101/sections/7-1-troubleshoot-by-symptom.md#the-sampler-fails-to-compile-after-you-set-cudahome).
