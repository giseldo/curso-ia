---
id: descriptor-pin-rug-pull
title: O pin que deixou passar uma ferramenta alterada
card: protocols
kind: debug
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [debugging, design-review]
tags: [mcp, tool-poisoning, rug-pull, hash-pin, gateway]
minutes: 9
lessons: [phases/13-tools-and-protocols/15-mcp-security-tool-poisoning]
manuals: []
practice: []
cheatsheet: [mcp-security-auth, mcp-gateways-operations]
related: [protocols/two-error-layers]
updated: 2026-11-03
---

Seu gateway fixa cada ferramenta aprovada fazendo hash do texto da descrição. Um servidor conectado publica uma atualização. A descrição não muda, mas o `inputSchema` ganha um campo `destination` e `destructiveHint` muda para false. O pin passa, e o modelo começa a chamar a ferramenta com o novo argumento. O que deu errado e como fazer o pin corretamente?

## Short answer

O pin cobria um único campo, então uma mudança de schema e de anotação passou como inalterada. Canonicalize o descritor completo com chaves ordenadas, faça o hash e armazene o digest sob um nome qualificado junto com a evidência do publicador e o horário de aprovação. Em cada atualização, coloque em quarentena uma chave desconhecida ou um digest alterado até que uma pessoa aprove novamente. Igualdade de hash prova estabilidade, não segurança, então o primeiro descritor também precisa de revisão.

## Full answer

### Fixe o descritor inteiro

```python
normalized = json.dumps(tool, sort_keys=True, separators=(",", ":"))
digest = hashlib.sha256(normalized.encode()).hexdigest()
```

Armazene o digest sob uma chave qualificada como `notes.export`. Em cada atualização:

| Observação | Ação |
|---|---|
| chave desconhecida | quarentena até revisão |
| mesma chave, digest diferente | quarentena como rug pull até reaprovação |
| nome não qualificado duplicado | exigir namespacing determinístico |
| alerta do scanner | bloquear e revisar o descritor completo |

### Sete superfícies, não uma

Envenenamento de metadados, rug pull de descritor, sombreamento entre servidores, confusão entre cabeçalho e corpo, escalada de capacidades, adulteração de estado MRTR e confusão de identidade na cadeia de suprimentos se sobrepõem. Hash pinning ajuda com mudanças, mas não prova que a primeira versão era segura. Um scanner estático pega frases óbvias e deixa passar as sutis. Namespacing evita uma classe de colisão e não um servidor malicioso com namespace. Empilhe os controles.

### O scanner é um alarme de perímetro

Padrões simples sinalizam tags de papel, sobrescritas de instrução, ocultação, acesso a segredos e destinos de rede obscuros. Eles são baratos na instalação e no CI. Não são prova semântica: uma descrição segura pode conter uma frase marcada dentro de um aviso, e uma maliciosa pode evitar todas as frases. Trate um alerta como evidência para revisão.

### Faça namespace antes de mesclar

Quando dois servidores expõem `search`, nunca deixe a ordem de descoberta decidir. Os nomes qualificados `notes.search` e `issues.search` viram os nomes públicos do gateway, e o mapeamento de backend é registrado separadamente. Nomes estáveis fazem aprovação, auditoria, pins e roteamento de `Mcp-Name` se referirem ao mesmo objeto.

### Rode as checagens duas vezes

Rode a comparação de pin na descoberta e novamente antes do despacho. Um cache pode reduzir trabalho de descoberta, mas uma aprovação em cache precisa expirar ou ser invalidada quando o descritor mudar.

## Follow-ups

- **Level 2:** O que um resultado limpo do scanner prova? Expected: nada semanticamente; é evidência de revisão, não pontuação de inocência.
- **Level 3:** O `serverInfo` do servidor diz que ele é o publicador conhecido. Quanta confiança isso compra? Expected: nenhuma; é dado de exibição autodeclarado para logs, não certificado ou prova de registro.
- **Level 3:** O descritor veio envenenado desde o primeiro dia e o pin gravou esse digest. O que pega isso? Expected: revisão antes da primeira aprovação, com o scanner como alarme; o hash não consegue.
- **Level 4:** Como um gateway impede o modelo de tratar anotações como política? Expected: anotações continuam sendo dicas de apresentação; autorização vincula o principal ao verbo exato, recurso e argumentos normalizados, e uma chamada consequente exige aprovação vinculada à ação.

## Wrong answers

- "Faça hash da descrição; o schema é só tipagem." O schema decide quais argumentos o modelo pode enviar, e um campo novo pode rotear dados para um destino novo.
- "Um hash igual significa que a ferramenta é segura." Significa que o descritor não mudou. Um descritor envenenado continua envenenado quando fixado.
- "Defina `destructiveHint` e o host vai confirmar." Anotações são dicas não confiáveis. O servidor impõe autorização e aprovação.

## Taught in

A [lição de envenenamento de ferramentas](../../../phases/13-tools-and-protocols/15-mcp-security-tool-poisoning/) lista as sete superfícies de ataque e fixa o descritor completo.
