---
id: chat-template-garbage
title: O notebook funciona e o serviço não para de falar
card: tokenization-decoding
kind: debug
level: 2
roles: [applied-ai-engineer, inference-engineer, forward-deployed-ai-engineer]
rounds: [debugging, screen]
tags: [chat-template, special-tokens, end-of-sequence, tokenizer, deployment]
minutes: 8
lessons: [phases/10-llms-from-scratch/02-building-a-tokenizer, phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/05-nlp-foundations-to-advanced/19-subword-tokenization]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/pre-tokenization-regex]
updated: 2026-11-03
---

Um modelo de chat com fine-tuning responde bem no notebook de treino. O serviço implantado, com pesos idênticos, retorna texto desconexo que continua até o limite de tokens. Onde você olha primeiro e o que espera encontrar?

## Short answer

Na sequência plana de tokens que o modelo realmente recebe, não na lista de mensagens. Um modelo de chat foi treinado em um layout exato de marcadores de papel, tokens especiais e quebras de linha; uma quebra de linha faltando, um marcador trocado ou um espaço extra coloca a entrada fora da distribuição de treino, e o token de fim de turno deixa de ser previsto. Imprima os ids de token da mesma requisição nos dois caminhos e faça o diff entre eles, e verifique se os tokens especiais chegaram como seus ids reservados e não como os bytes que os soletram.

## Full answer

### O modelo nunca vê o JSON

O serviço mantém uma lista de pares de papel e conteúdo. O modelo vê uma sequência plana construída pelo chat template, que insere marcadores como um token de início de texto, um cabeçalho para cada papel e um token de fim de turno após cada mensagem, com quebras de linha específicas entre eles. Cada família de modelos organiza isso de forma diferente. O template faz parte do modelo, da mesma forma que o vocabulário.

### As três formas como isso quebra

1. **Um template diferente.** O serviço usou um layout genérico ou uma versão mais antiga. Cada mensagem agora fica em uma moldura que o modelo nunca viu, e o marcador de fim de turno que ele aprendeu está ausente ou fora do lugar, então ele nunca prevê o token de parada.
2. **Tokens especiais soletrados.** Tokens especiais devem ser casados exatamente antes do loop de merge e mapeados para ids fixos. Se o serviço montou o prompt como texto puro e o codificou com a flag de permissão desligada, a string do marcador virou bytes e pedaços comuns. O modelo vê texto que parece um marcador e não é um.
3. **Incompatibilidade de token de parada.** O serviço para no id genérico de fim de sequência enquanto o modelo emite seu id de fim de turno. A geração continua além do fim real.

### A verificação que resolve

```text
ids_notebook = tokenizer(chat_template(messages))
ids_service  = ids the service sent to the engine
diff the two lists; the first difference is the bug
```

Depois decodifique cada id de volta para sua string e procure um marcador que decodificou como vários pedaços em vez de um único id reservado. Se as duas listas coincidirem, a entrada está correta e o token de parada é o próximo: compare os ids de parada na configuração do serviço com o id de fim de turno que o template coloca após cada mensagem.

### A correção

Use a função de template do próprio modelo, passe tokens especiais pelo caminho de id reservado e configure o token de parada para o id com que o template encerra um turno. Congele o arquivo do tokenizer e o template junto com os pesos.

## Follow-ups

- **Level 2:** Para que serve o delimitador de encerramento de turno na inferência? Expected: é o sinal do modelo de que a resposta terminou; o servidor deve parar nesse id, ou a geração segue até o limite.
- **Level 3:** Um usuário digita a string literal de um token especial na caixa de chat. O que deve acontecer? Expected: com a flag de permissão desligada ela vira bytes comuns, o que é o padrão seguro para texto de usuário; com ela ligada, o usuário poderia injetar um marcador de controle.
- **Level 3:** Como você testa uma implementação de template? Expected: monte a sequência para uma lista fixa de mensagens e compare id por id com a saída do código de template do próprio modelo.
- **Level 4:** O template está correto e os ids ainda diferem entre notebook e serviço. O que mais pode ser? Expected: uma versão diferente do arquivo do tokenizer, uma etapa de normalização diferente ou uma configuração diferente para adicionar tokens especiais no início; faça o hash do arquivo do tokenizer e compare as flags.

## Wrong answers

- "A temperatura de amostragem está alta demais no serviço." A temperatura muda qual token é escolhido, não se o token de parada chega a ser previsto; os ids já diferem antes da amostragem.
- "O fine-tuning sofreu overfitting." Os mesmos pesos se comportam bem no notebook; a diferença está no layout da entrada.
- "Corte a saída no cliente." Isso esconde o sintoma e o modelo continua desperdiçando computação em texto que não deveria gerar.

## Taught in

A [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) mostra os templates e o caminho de tokens especiais, o [capstone de BPE](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) explica a flag de permissão, e a [lição de subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) lista as armadilhas de drift e espaços em branco.
