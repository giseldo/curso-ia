# Segurança — Segredos, rotação de chaves de API, logs de auditoria, guardrails

> Elimine a proliferação de segredos (*secret sprawl*) via cofres centralizados (HashiCorp Vault, AWS Secrets Manager, Azure Key Vault). Nunca armazene credenciais em arquivos de configuração, arquivos env no VCS ou planilhas. Use papéis IAM em vez de chaves estáticas; OIDC para CI/CD. O padrão de AI-gateway é a solução de 2026: apps → gateway → provedor de modelo, com o gateway buscando credenciais no cofre em tempo de execução. Rotacione no cofre e todos os apps pegam em minutos — sem redeploys, sem mensagens no Slack "quem tem a nova chave". Política de rotação ≤90 dias; escaneie com TruffleHog / GitGuardian / Gitleaks em todo commit. Zero-trust: MFA, SSO, RBAC/ABAC, tokens de curta duração, postura de dispositivo. A limpeza de PII (*PII scrubbing*) usa reconhecimento de entidades para mascarar PHI/PII antes do encaminhamento; a tokenização consistente (abordagem Mesh) mapeia valores sensíveis para placeholders estáveis para que o LLM preserve a semântica de código/relacionamentos. Egresso de rede: serviços de LLM em sub-rede VPC/VNet dedicada liberando apenas `api.openai.com`, `api.anthropic.com` etc.; bloqueie todo o resto de saída. O incidente motivador de 2026: ataque à cadeia de suprimentos da Vercel via credenciais de CI/CD comprometidas exfiltrou variáveis de ambiente em milhares de deploys de clientes.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, limpador de PII simples + gravador de log de auditoria)
**Pré-requisitos:** Fase 17 · 19 (AI Gateways), Fase 17 · 13 (Observabilidade)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enumerar os quatro antipadrões de gerenciamento de segredos (arquivos de config no VCS, env hardcoded, planilhas, chaves estáticas) e nomear seus substitutos.
- Explicar o padrão de AI-gateway que busca do cofre como padrão de produção de 2026.
- Implementar um limpador de PII com tokenização consistente (mesmo valor → mesmo placeholder) para que a semântica sobreviva.
- Nomear o incidente da cadeia de suprimentos da Vercel de 2026 e o que ele ensinou sobre higiene de credenciais de CI/CD.

## O problema

Um estagiário faz commit do `.env` com chaves de API. Ele apaga rapidamente. As chaves já estão no histórico do git — o scan do GitGuardian pega, seu processo de rotação é "mandar Slack para o time, atualizar 40 arquivos de config, fazer redeploy de todos os serviços". 8 horas depois, metade dos serviços está no ar e metade está esperando janelas de deploy.

Separadamente, prompts de usuários incluem "Meu SSN é 123-45-6789". O prompt vai para a OpenAI. Você tem um BAA, mas sua política interna é mascarar PII antes de encaminhar. Você não mascarou.

Separadamente, o pod de LLM do seu cluster EKS consegue alcançar qualquer host da internet. Alguém exfiltra dados via consulta DNS para um domínio controlado por um atacante. Nada bloqueou.

A segurança para serviços de LLM precisa endereçar todos os três vetores e provar depois. Credenciais respaldadas por cofre. Limpeza de PII. Filtragem de egresso de rede. Logs de auditoria como trilha de evidências.

## O conceito

### Cofre centralizado + busca via papel IAM

**Cofre (Vault)**: HashiCorp Vault, AWS Secrets Manager, Azure Key Vault, GCP Secret Manager. Uma única fonte da verdade.

**Papel IAM**: app/gateway autentica-se via sua identidade IAM, não uma chave estática. O cofre retorna o segredo pelo tempo de vida do token.

**O padrão AI-gateway**: o gateway busca `OPENAI_API_KEY` no cofre em tempo de requisição. Rotacione no cofre; a próxima requisição pega a nova chave. Sem redeploys.

### Política de rotação ≤ 90 dias

Todas as chaves de API, tokens raiz do cofre, credenciais de CI/CD. Rotação automatizada sempre que possível. Rotação manual registrada e rastreada.

### Escaneamento de segredos

- **TruffleHog** — regex + entropia em commits.
- **GitGuardian** — comercial, alta acurácia.
- **Gitleaks** — OSS, roda no CI.

Execute em todo commit. Bloqueie o PR se um novo segredo for detectado.

### Postura zero-trust

- MFA obrigatório em todas as contas.
- SSO via SAML/OIDC.
- RBAC (baseado em papéis) ou ABAC (baseado em atributos) para acesso granular.
- Tokens de curta duração (horas, não dias).
- Postura de dispositivo — apenas dispositivos corporativos com criptografia de disco.

### Limpeza de PII / PHI

Antes de o prompt sair da sua infraestrutura:

1. Reconhecimento de entidades (spaCy NER, Presidio, comercial).
2. Mascarar entidades correspondentes: `"My SSN is 123-45-6789"` → `"My SSN is [SSN_TOKEN_A3F]"`.
3. Tokenização consistente (abordagem Mesh): o mesmo valor mapeia para o mesmo placeholder para que o LLM preserve relacionamentos.
4. Mapeamento reverso opcional para a resposta do LLM.

Filtros regex estáticos capturam padrões básicos; NER captura mais. Use ambos.

### Guardrails de entrada + saída

Entrada: bloqueie jailbreaks conhecidos, tópicos proibidos; aplique rate-limit por usuário.

Saída: limpeza por regex para segredos vazados (padrões de chave de API, padrões de e-mail em contextos de recusa), classificador para violações de política.

### Allowlist de egresso de rede

Serviços de LLM em uma sub-rede dedicada:
- Allowlist: `api.openai.com`, `api.anthropic.com`, endpoints de banco vetorial, endpoints do cofre.
- Todo o resto: descartar.
- DNS via resolvedor apenas de allowlist (evitar exfiltração por tunelamento DNS).

### Log de auditoria

Log imutável de cada chamada de LLM com:
- Timestamp.
- Usuário / tenant.
- Hash do prompt (não o prompt bruto por privacidade).
- Modelo + versão.
- Contagens de tokens.
- Custo.
- Hash da resposta.
- Quaisquer disparos de guardrail.

Retenha conforme exigência regulatória (SOC 2: 1 ano, HIPAA: 6 anos).

### O incidente da Vercel de 2026

Ataque à cadeia de suprimentos: credenciais de CI/CD comprometidas exfiltraram variáveis de ambiente em milhares de deploys de clientes. Lição: credenciais de CI/CD são equivalentes à produção. Armazene no cofre. Escopo restrito. Rotacione agressivamente.

### Números que você deve lembrar

- Política de rotação: ≤ 90 dias.
- Escaneamento em todo commit: TruffleHog / GitGuardian / Gitleaks.
- Vercel 2026: credenciais de CI/CD comprometidas → milhares de env vars de clientes vazadas.
- Retenção de log de auditoria: SOC 2 = 1 ano, HIPAA = 6 anos.

```figure
i4-vault-rotation
```

## Use na prática

`code/main.py` implementa um limpador de PII simples com tokenização consistente e um log de auditoria append-only.

## Entregue

Esta lição produz `outputs/skill-llm-security-plan.md`. Dado o escopo regulatório e o estado atual, planeja a migração para cofre, limpador, egresso e log de auditoria.

## Exercícios

1. Execute `code/main.py`. Envie dois prompts referenciando o mesmo SSN. Confirme que ambos recebem o mesmo placeholder.
2. Projete a política de egresso de rede para um deploy de vLLM no EKS chamando OpenAI + Anthropic + Weaviate.
3. Você descobre uma chave no histórico do git (de 2 anos atrás). Qual é a resposta correta — rotacionar a chave, limpar o histórico ou ambos? Justifique.
4. Seu log de auditoria cresce 10 GB/dia. Projete camadas de retenção (quente 30d, morna 12m, fria 6a).
5. Argumente se a tokenização reversa (substituir os valores reais de volta na resposta do LLM) vale a complexidade em comparação a manter os placeholders visíveis.

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| Vault (Cofre) | "repositório de segredos" | Serviço centralizado de gerenciamento de credenciais |
| Papel IAM | "auth baseada em identidade" | Papel assumido pelo app; retorna credenciais de curta duração |
| OIDC para CI/CD | "tokens emitidos na nuvem" | Sem chaves estáticas no CI — identidade via OIDC |
| TruffleHog / GitGuardian / Gitleaks | "scanners de segredos" | Detecção de segredos em tempo de commit |
| RBAC / ABAC | "controle de acesso" | Baseado em papéis vs baseado em atributos |
| Limpeza de PII | "mascaramento de dados" | Remover ou tokenizar entidades sensíveis |
| Tokenização consistente | "placeholders estáveis" | Mesmo valor → mesmo token todas as vezes |
| Abordagem Mesh | "tokenização Mesh" | Padrão de tokenização que preserva semântica |
| Allowlist de egresso | "lista de saída permitida" | Apenas domínios permitidos são alcançáveis |
| Log de auditoria | "histórico imutável" | Registro append-only para conformidade |

## Leitura complementar

- [Doppler — Advanced LLM Security](https://www.doppler.com/blog/advanced-llm-security)
- [Portkey — Manage LLM API keys with secret references](https://portkey.ai/blog/secret-references-ai-api-key-management/)
- [Datadog — LLM Guardrails Best Practices](https://www.datadoghq.com/blog/llm-guardrails-best-practices/)
- [JumpServer — Secrets Management Best Practices 2026](https://www.jumpserver.com/blog/secret-management-best-practices-2026)
- [Microsoft Presidio](https://github.com/microsoft/presidio) — detecção e anonimização de PII.
- [HashiCorp Vault docs](https://developer.hashicorp.com/vault/docs)
