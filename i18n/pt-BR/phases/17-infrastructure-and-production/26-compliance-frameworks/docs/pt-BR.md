# Conformidade — SOC 2, HIPAA, GDPR, PCI-DSS, EU AI Act, ISO 42001

> Cobertura multi-framework é requisito básico para contratos corporativos em 2026. **EU AI Act**: em vigor desde 1º de agosto de 2024. A maioria dos requisitos de alto risco entra em vigor em 2 de agosto de 2026. Multas de até €15M ou 3% do faturamento anual global para obrigações de sistemas de alto risco (Art. 99(4)); até €35M ou 7% para práticas de IA proibidas (Art. 99(3)). Aplica-se globalmente se atender usuários da UE. **Colorado AI Act**: entra em vigor em 30 de junho de 2026 (adiado de fevereiro de 2026 pela SB25B-004) — avaliações de impacto para sistemas de alto risco, direito de contestar decisões de IA. A Virgínia tem legislação semelhante para crédito/emprego/habitação/educação. **SOC 2 Type II**: requisito de fato para IA B2B (Type II, não Type I, para fintechs). **GDPR**: a maior multa específica de IA documentada é de €30,5M contra a Clearview AI (DPA holandesa, set 2024); o Garante da Itália emitiu €15M contra a OpenAI em dez 2024 (posteriormente anulada em recurso em março de 2026). Redação de PII em tempo real na inferência é o padrão defensável; limpeza em pós-processamento não basta. **HIPAA**: vinculado à área de saúde — não é possível enviar PHI para serviços externos de IA sem BAA. **PCI-DSS**: cobertura da camada de interação de IA exige configuração + acordos contratuais, não é automática. **ISO 42001**: padrão emergente de governança de IA, requisito crescente em compras ao lado da ISO 27001. Perfil de referência: a OpenAI mantém SOC 2 Type 2, ISO/IEC 27001:2022, ISO/IEC 27701:2019, GDPR/CCPA/HIPAA (BAA)/FERPA, PCI-DSS para componentes de pagamento do ChatGPT. Mapeamento entre frameworks reduz fadiga de auditoria: controles de acesso mapeiam entre ISO 27001 A.5.15–5.18, GDPR Art. 32, HIPAA §164.312(a).

**Tipo:** Aprendizado
**Linguagens:** (Python, TypeScript opcionais: conformidade é política + processo, não código)
**Pré-requisitos:** Fase 17 · 25 (Segurança), Fase 17 · 13 (Observabilidade)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Enumerar os sete frameworks de 2026 relevantes para produtos de LLM e associar cada um a um segmento de clientes.
- Citar o cronograma de aplicação do EU AI Act (em vigor em agosto de 2024; aplicação para alto risco em agosto de 2026) e o teto de multas em dois níveis (€15M / 3% para obrigações de alto risco, €35M / 7% para práticas proibidas).
- Explicar por que a limpeza de PII em pós-processamento não basta para o GDPR e nomear a redação em tempo real na camada de inferência como o padrão defensável.
- Descrever o mapeamento de controles entre frameworks (ex.: controle de acesso mapeia para ISO 27001 A.5.15–5.18 + GDPR Art. 32 + HIPAA §164.312(a)).

## O problema

A área de compras (*procurement*) de um cliente corporativo pede SOC 2 Type II, GDPR, BAA de HIPAA, ISO 27001 e "declaração de conformidade com o EU AI Act". Sua equipe tem SOC 2 Type I. Vocês estão a seis meses do Type II e ainda não começaram os registros do Artigo 30 do GDPR.

Cobertura multi-framework não é um problema de LLM — é um problema de SaaS corporativo, com camadas específicas de LLM. Equipes de compras em 2026 querem uma matriz com uma linha por framework e uma coluna por controle, não um PDF.

## O conceito

### Os sete frameworks

| Framework | Escopo | Requisito específico de LLM |
|-----------|--------|----------------------------|
| SOC 2 Type II | Linha de base B2B SaaS | Controles de processo auditados por 6–12 meses |
| HIPAA | Saúde nos EUA | BAA obrigatório; PHI não pode sair da infraestrutura sem acordo assinado |
| GDPR | Usuários da UE | Redação de PII em tempo real; direitos dos titulares; registros do Artigo 30 |
| PCI-DSS | Dados de pagamento | Configuração + contratos para IA que toca pagamentos |
| EU AI Act | Atendimento a usuários da UE | Classificação de nível de risco; sistemas de alto risco: avaliação de conformidade, documentação, logging |
| Colorado AI Act | Atendimento a residentes do CO | Avaliações de impacto; direito de contestação |
| ISO 42001 | Governança de IA | Emergente; acompanha a ISO 27001 |

### Cronograma do EU AI Act

- 1º de agosto de 2024: em vigor.
- 2 de fevereiro de 2025: aplicação das práticas de IA proibidas.
- 2 de agosto de 2026: aplicação para sistemas de alto risco (avaliação de conformidade, documentação, logging).
- Agosto de 2027: sistemas de alto risco em produtos sob legislação harmonizada.

Níveis de risco: Inaceitável (banido), Alto risco (conformidade + logging), Risco limitado (transparência), Risco mínimo (sem restrição). A maioria dos SaaS B2B de LLM é de risco limitado; alto risco entra em ação para emprego, crédito, educação, aplicação da lei, migração e serviços essenciais.

Multas (Artigo 99): até €15M ou 3% do faturamento anual global por violações de obrigações de sistemas de alto risco (Art. 99(4)); até €35M ou 7% para práticas de IA proibidas (Art. 99(3)); o que for maior.

### GDPR — redação em tempo real é o padrão

Limpeza em pós-processamento (redigir PII depois que o LLM já viu) não é uma postura defensável — o modelo já viu os dados. Redação em tempo real na camada de inferência é o padrão de 2026:

- Reconhecimento de entidades antes da chamada ao LLM.
- Tokenização consistente (abordagem Mesh) preserva a semântica.
- Armazene apenas prompts redigidos + dados brutos apenas com opt-in consentido.

Aplicação recente: €30,5M contra a Clearview AI (DPA holandesa, set 2024) é a maior multa específica de IA documentada no GDPR até hoje; €15M contra a OpenAI (Garante da Itália, dez 2024) é a maior multa específica de LLM, embora tenha sido anulada em recurso em março de 2026 e a decisão permaneça sob revisão adicional. Alegações de pós-processamento falharam em auditoria.

### HIPAA — BAA não é opcional

Você não pode enviar PHI para serviços externos de IA sem um Business Associate Agreement (BAA) assinado. Todas as três plataformas de LLM em nuvem de hyperscalers (Bedrock, Azure OpenAI, Vertex) oferecem BAAs. A API direta da OpenAI oferece BAA. A API direta da Anthropic oferece BAA. Confirme antes de enviar PHI.

### SOC 2 Type II

Type I: controles projetados e documentados.
Type II: controles operam efetivamente ao longo de 6–12 meses.

Compras B2B em 2026 exigem Type II por padrão. Type I é ponto de partida; Type II é a barreira de entrada.

Direcionadores comuns de auditoria: logs de acesso (quem viu o quê), gestão de mudanças (como foi implantado), avaliações de risco (trimestrais), resposta a incidentes (testada?). O log de auditoria da Fase 17 · 25 é diretamente reutilizável.

### Mapeamento entre frameworks

Uma única política de controle de acesso satisfaz controles de múltiplos frameworks:

| Controle | Frameworks |
|----------|------------|
| Registro de acesso | ISO 27001 A.5.15–5.18, GDPR Art. 32, HIPAA §164.312(a) |
| Gestão de mudanças | ISO 27001 A.8.32, PCI DSS Req. 6, escopo de notificação de violação HIPAA |
| Criptografia em trânsito | ISO 27001 A.8.24, GDPR Art. 32, HIPAA §164.312(e) |
| Gerenciamento de segredos | ISO 27001 A.8.19, PCI DSS Req. 8, SOC 2 CC6.1 |

Ferramentas de conformidade (Drata, Vanta, Secureframe) automatizam esse mapeamento. Valem o custo em escala.

### ISO 42001 — emergente

Publicado no final de 2023. Requisito crescente em compras ao lado da ISO 27001. Framework para governança de IA incluindo gestão de riscos, qualidade de dados, transparência e supervisão humana.

### Perfil de referência da OpenAI

A OpenAI mantém SOC 2 Type 2, ISO/IEC 27001:2022, ISO/IEC 27701:2019, GDPR/CCPA/HIPAA (BAA)/FERPA, PCI-DSS para componentes de pagamento do ChatGPT. Isso é aproximadamente o mínimo esperado no mercado corporativo em 2026.

### Números que você deve lembrar

- Multas do EU AI Act: até €15M / 3% (obrigações de alto risco, Art. 99(4)); até €35M / 7% (práticas proibidas, Art. 99(3)).
- Aplicação de alto risco do EU AI Act: 2 de agosto de 2026.
- Maior multa específica de IA documentada no GDPR: €30,5M, Clearview AI (DPA holandesa, set 2024).
- Maior multa específica de LLM no GDPR: €15M, OpenAI (Garante da Itália, dez 2024; anulada em recurso em março de 2026).
- Janela do SOC 2 Type II: 6–12 meses de controles em operação.
- Data de vigência do Colorado AI Act: 30 de junho de 2026 (adiada de fevereiro de 2026 pela SB25B-004).

```figure
i4-control-matrix
```

## Use na prática

`code/main.py` é uma planilha de mapeamento de conformidade em Python — dado um controle, lista os frameworks que ele satisfaz.

## Entregue

Esta lição produz `outputs/skill-compliance-matrix.md`. Dados o segmento do cliente e a geografia, especifica os frameworks e controles necessários.

## Exercícios

1. Seu primeiro cliente corporativo exige SOC 2 Type II, BAA de HIPAA e declaração do EU AI Act. Qual é a postura mínima viável de conformidade para fechar o contrato?
2. Classifique três produtos hipotéticos de LLM nos níveis de risco do EU AI Act. O que muda no nível de alto risco?
3. Você enviou PHI acidentalmente para um provedor sem BAA. Percorra a resposta ao incidente.
4. Argumente se a ISO 42001 é "necessária em 2026" para um fornecedor de IA de médio porte.
5. Mapeie os campos do seu log de auditoria de LLM (Fase 17 · 25) para pelo menos três controles de frameworks.

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| SOC 2 Type II | "controles auditados" | Controles operando por 6–12 meses, atestados de forma independente |
| HIPAA BAA | "contrato de saúde" | Business Associate Agreement; obrigatório para PHI |
| GDPR | "privacidade na UE" | Redação de PII em tempo real é o padrão defensável de 2026 |
| EU AI Act | "regras de IA da UE" | Aplicação de alto risco em agosto de 2026; €15M / 3% (obrigações de alto risco) — €35M / 7% (práticas proibidas) |
| Colorado AI Act | "lei estadual de IA dos EUA" | Em vigor em 30 de junho de 2026 (adiada pela SB25B-004); avaliações de impacto |
| ISO 42001 | "governança de IA" | Framework emergente para risco de IA + transparência |
| ISO 27001 | "ISMS de segurança" | Linha de base de Sistema de Gestão de Segurança da Informação |
| Avaliação de conformidade | "pacote de docs do EU AI" | Requisito de alto risco: docs, testes, logging |
| Mapeamento entre frameworks | "um controle, muitos frameworks" | Única política satisfaz controles de múltiplos frameworks |

## Leitura complementar

- [OpenAI Security and Privacy](https://openai.com/security-and-privacy/) — perfil de conformidade de referência.
- [GuardionAI — LLM Compliance 2026: ISO 42001, EU AI Act, SOC 2, GDPR](https://guardion.ai/blog/llm-compliance-guide-iso-42001-eu-ai-act-soc2-gdpr-2026)
- [Dsalta — SOC 2 Type 2 Audit Guide 2026: 10 AI Controls](https://www.dsalta.com/resources/ai-compliance/soc-2-type-2-audit-guide-2026-10-ai-powered-controls-every-saas-team-needs)
- [EU AI Act official text](https://eur-lex.europa.eu/eli/reg/2024/1689/oj) — fonte primária.
- [Colorado AI Act](https://leg.colorado.gov/bills/sb24-205) — fonte primária.
- [ISO/IEC 42001:2023](https://www.iso.org/standard/81230.html) — padrão de sistema de gestão de IA.
