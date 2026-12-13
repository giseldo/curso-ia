# Marca d'Água — SynthID, Stable Signature, C2PA

> Três tecnologias estruturam a proveniência de conteúdo gerado por IA em 2026. SynthID (Google DeepMind) — marca d'água em imagem lançada em agosto de 2023, texto+vídeo em maio de 2024 (Gemini + Veo), texto em código aberto em outubro de 2024 via Responsible GenAI Toolkit, detector multimídia unificado em novembro de 2025 junto ao Gemini 3 Pro. A marca d'água em texto ajusta imperceptivelmente as probabilidades de amostragem do próximo token; marcas d'água de imagem/vídeo sobrevivem a compressão, recorte, filtros e alterações de taxa de quadros. Stable Signature (Fernandez et al., ICCV 2023, arXiv:2303.15435) — ajusta finamente o decodificador de difusão latente para que toda saída contenha uma mensagem fixa; imagens geradas recortadas (10% do conteúdo) detectadas em >90% com FPR<1e-6. Seguimento "Stable Signature is Unstable" (arXiv:2405.07145, maio de 2024) — ajuste fino remove a marca d'água preservando a qualidade. C2PA — padrão de metadados criptograficamente assinado e à prova de adulteração (C2PA 2.2 Explainer 2025). Marca d'água e C2PA são complementares: metadados podem ser removidos, mas carregam proveniência mais rica; marcas d'água persistem na transcodificação, mas carregam menos informação.

**Tipo:** Build
**Linguagens:** Python, TypeScript (stdlib, incorporação + detecção de marca d'água em tokens)
**Pré-requisitos:** Fase 10 · 04 (amostragem), Fase 01 · 09 (teoria da informação)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever marca d'água em nível de token (estilo SynthID-text) e o mecanismo pelo qual ela é detectável.
- Descrever o Stable Signature e o ataque de remoção de 2024 que o quebrou.
- Enunciar o papel do C2PA e por que ele é complementar à marca d'água.
- Descrever as principais limitações: sinal específico de modelo, robustez sob paráfrase e ataques que preservam significado (arXiv:2508.20228).

## O problema

2023-2024 viram deepfakes e conteúdo gerado por IA entrarem em contextos políticos e de consumo em escala. A marca d'água é o sinal técnico de proveniência proposto: marcar gerações no momento da criação, detectá-las depois. Evidência de 2025: nenhuma marca d'água é incondicionalmente robusta, mas em camadas com metadados C2PA a combinação fornece uma história de proveniência utilizável.

## O conceito

### Marca d'água em texto (estilo SynthID-text)

O mecanismo de Kirchenbauer et al. 2023, operacionalizado em produção pelo Google:

1. Em cada passo de decodificação, aplique hash aos K tokens anteriores para produzir uma partição pseudoaleatória do vocabulário em conjuntos "verde" e "vermelho".
2. Enviese a amostragem para o conjunto verde adicionando δ aos logits verdes.
3. A geração contém mais tokens verdes do que o acaso produziria.

Detecção: reaplique o hash em cada prefixo, conte os tokens verdes na geração e calcule um z-score. O z-score é >0 para texto com marca d'água e ~0 para texto humano.

Propriedades:
- Imperceptível para leitores (δ é pequeno o suficiente para que a perda de qualidade seja mínima).
- Detectável com acesso à função de partição do vocabulário.
- Não robusta à paráfrase — reescrever o texto destrói o sinal.

SynthID-text foi aberto como código aberto em outubro de 2024 via Responsible GenAI Toolkit do Google.

### Stable Signature (imagem)

Fernandez et al. ICCV 2023. Ajusta finamente o decodificador de difusão latente para que toda imagem gerada contenha uma mensagem binária fixa incorporada na representação latente. A detecção é decodificada a partir do latente com um decodificador neural. Imagens recortadas (para 10% do conteúdo) detectadas em >90% com FPR<1e-6.

Maio de 2024 "Stable Signature is Unstable" (arXiv:2405.07145): ajustar finamente o decodificador remove a marca d'água preservando a qualidade da imagem. O ajuste fino adversarial pós-geração é barato; a robustez adversarial da marca d'água é limitada.

### Detector unificado SynthID (novembro de 2025)

Junto com o Gemini 3 Pro: um detector multimídia que lê sinais SynthID de texto, imagem, áudio e vídeo em uma única API. Unifica o stack de proveniência do Google.

### C2PA

Coalition for Content Provenance and Authenticity. Padrão de metadados criptograficamente assinado e à prova de adulteração. C2PA 2.2 Explainer (2025). Um manifesto C2PA registra afirmações de proveniência (quem criou, quando, quais transformações) assinadas pela chave do criador.

Complementar à marca d'água:
- Metadados podem ser removidos; marcas d'água não podem (facilmente).
- Metadados são ricos (cadeia completa de proveniência); marcas d'água carregam bits.
- C2PA depende de adoção por plataformas; marcas d'água são incorporadas automaticamente.

O Google integra ambos em Pesquisa, Ads e "Sobre esta imagem".

### Limitações

- **Específico de modelo.** O SynthID marca gerações de modelos habilitados para SynthID. Uma geração de um modelo sem SynthID não tem marca d'água, então "ausência de sinal SynthID" não é prova de autenticidade.
- **Paráfrase.** Marcas d'água em texto não sobrevivem a paráfrases que preservam o significado.
- **Ataques de transformação.** arXiv:2508.20228 (2025) mostra ataques que preservam o significado e destroem tanto marcas d'água em texto quanto muitas marcas d'água em imagem.
- **Remoção por ajuste fino.** Conforme "Stable Signature is Unstable", o ajuste fino pós-geração remove marcas d'água incorporadas.

### Artigo 50 do EU AI Act

Código de Transparência para rotulagem de conteúdo gerado por IA (primeiro rascunho em dezembro de 2025, segundo rascunho em março de 2026, versão final esperada em junho de 2026 conforme a [página de status da Comissão Europeia](https://digital-strategy.ec.europa.eu/en/policies/code-practice-ai-generated-content)). O Código permanece em rascunho em abril de 2026 e o cronograma está sujeito a alterações. É a camada regulatória que exige a camada técnica. Deepfakes devem ser rotulados.

### Onde isso se encaixa na Fase 18

As Lições 22-23 tratam do que o modelo emite (dados privados, sinal de proveniência). A Lição 27 cobre governança de dados de treinamento. A Lição 24 é o marco regulatório que exige essas medidas técnicas.

```figure
an-watermark-greenlist
```

## Use na prática

`code/main.py` constrói uma marca d'água simplificada em texto. Tokens são inteiros 0..N-1; a amostragem com marca d'água enviesa para o conjunto verde definido por hash. Um detector calcula o z-score de tokens verdes. Você pode observar a detecção em gerações de 1000 tokens, ver a paráfrase destruir o sinal e medir a taxa de falsos positivos em texto humano.

## Entregue

Esta lição produz `outputs/skill-provenance-audit.md`. Dado um deploy de conteúdo com uma afirmação de proveniência, ele audita: o mecanismo de marca d'água (se houver), a cadeia de assinatura C2PA (se houver), a robustez adversarial de cada um e a cobertura por modalidade.

## Exercícios

1. Execute `code/main.py`. Relate os z-scores para geração de 1000 tokens com marca d'água vs texto de autoria humana. Identifique a taxa de falsos positivos no limiar de confiança de 95%.

2. Implemente um ataque de paráfrase que substitua 30% dos tokens por sinônimos. Meça novamente o z-score.

3. Leia a Seção 6 de Kirchenbauer et al. 2023 sobre robustez. Por que marcas d'água em texto falham sob paráfrase, mas marcas d'água em imagem sobrevivem ao recorte?

4. Projete um deploy que use SynthID-text + metadados C2PA. Descreva a cadeia de proveniência que um consumidor vê. Identifique um modo de falha de cada componente.

5. O resultado de 2024 "Stable Signature is Unstable" mostra que ajuste fino remove a marca d'água de imagem. Projete um controle de deploy que limite esse ataque — por exemplo, exigir lançamentos assinados de checkpoints ajustados.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| SynthID | "a marca d'água do Google" | Sinal de proveniência multimodal; texto, imagem, áudio, vídeo |
| Marca d'água de token | "estilo Kirchenbauer" | Marca d'água em texto por amostragem enviesada detectável via z-score de tokens verdes |
| Stable Signature | "marca d'água de imagem" | Marca d'água em decodificador ajustado; ICCV 2023 |
| C2PA | "o padrão de metadados" | Metadados de proveniência criptograficamente assinados e à prova de adulteração |
| Robustez à paráfrase | "reescrever quebra?" | Propriedade da marca d'água em texto; atualmente limitada |
| Remoção por ajuste fino | "remoção adversarial de marca d'água" | Ataque que remove marca d'água de imagem via ajuste fino do decodificador |
| Detector multimodal | "SynthID unificado" | API unificada de novembro de 2025 entre modalidades |

## Leitura complementar

- [Kirchenbauer et al. — A Watermark for Large Language Models (ICML 2023, arXiv:2301.10226)](https://arxiv.org/abs/2301.10226) — o mecanismo de marca d'água de token
- [Fernandez et al. — Stable Signature (ICCV 2023, arXiv:2303.15435)](https://arxiv.org/abs/2303.15435) — artigo da marca d'água em imagem
- ["Stable Signature is Unstable" (arXiv:2405.07145)](https://arxiv.org/abs/2405.07145) — o ataque de remoção
- [Google DeepMind — SynthID](https://deepmind.google/models/synthid/) — a marca d'água multimodal
- [C2PA 2.2 Explainer (2025)](https://c2pa.org/specifications/specifications/2.2/explainer/Explainer.html) — padrão de metadados
