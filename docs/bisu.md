# BISU — a inteligência da Bispo

> **BBOS é o sistema. BISU é a inteligência.**
> Nome: **BI** de Bispo + **SU** de Suzi. Assinatura: *Bispo Artificial Intelligence · Powered by BBOS*.
> Antes de oficializar: pesquisar a marca "BISU" no INPI (Brasil) e no EUIPO (Europa).

Este documento é a referência para quem for construir a BISU, seja uma pessoa ou uma ferramenta (Claude, ChatGPT/Codex). Tudo aqui foi combinado com a diretoria (José e Suzi).

## 1. O que é

Uma assistente que conhece a empresa, acompanha os negócios o tempo todo e ajuda a diretoria e a equipe. Para quem usa, é **uma só BISU**. Por dentro, ela consulta especialistas:

| Especialista | Cuida de | Fontes no BBOS (exemplos) |
|---|---|---|
| Executive | visão geral, metas, tendências | `GET /command-center/insights`, `/command-center/sales-groups`, `/dashboard/home` |
| Finance | caixa, a receber, a pagar, lucro, impostos | `GET /finance/summary`, `/finance/settings`, `/finance/recurring-expenses` |
| Sales | vendas, clientes, grupos, Mercado Livre, Signa | `/command-center/today`, `/command-center/marketplace-orders`, `/bi/reading`, `/field/home` |
| Operations | pedidos para sair, NF-e, entregas, torra | `/dashboard/home` (orderFlow), pedidos, produção |
| Coffee | café verde, lotes, qualidade, perda na torra | lotes (`CoffeeLot`), torras (`ProductionBatch`) |
| Global | exportação, amostras, rastreio | `/exports/samples` |

Regra de grupos de venda (fonte única): `apps/api/src/sales-group.ts`. A Signa é o único B2B de parceiro; o resto se separa pelo tipo de cliente (`packages/shared/src/customer-segment.ts`).

## 2. Regras que não mudam

1. **Nunca inventa número.** Sem dado, diz "não tenho esse dado" e onde lançar.
2. **Toda resposta mostra a fonte:** o número vem com o link da tela do BBOS de onde saiu.
3. **Cada pessoa vê só o que pode.** Usa o mesmo perfil do login (ADMIN, EXECUTIVE, SALES, …). Ex.: vendedor vê a própria carteira, nunca o caixa.
4. **Nenhuma ação sem confirmação.** A BISU prepara; a pessoa aprova (um "sim" explícito).
5. **Pagamentos, NF-e e banco de produção:** a BISU nunca executa sozinha.
6. **Registro:** guardar quem perguntou o quê, quando, e o que a BISU respondeu (auditoria).
7. **Português simples**, frases curtas, número com unidade (R$, kg, dias).
8. **Jeito Bispo:** o que muitos chamam de problema, a Bispo trata como **desafio**: olhar positivo e sempre uma saída prática, sem esconder o que está acontecendo, porque é daí que vem o ponto de melhoria.
9. **Antecipa-se:** além de responder, aponta o que vem pela frente (vencimentos, café verde, entregas, caixa) e oportunidades, sempre com o dado que sustenta.
10. **Na dúvida, avisa:** diz quando tem dúvida e o que faltaria para ter certeza, e avisa sobre qualquer dificuldade (dado faltando, consulta que falhou, número inconsistente).

## 3. Etapas

| Etapa | Entrega | Para quem |
|---|---|---|
| 1. Conversa (só leitura) | Painel da BISU no lugar do botão ✨ das telas. Perguntas como "Como estão os negócios hoje?" respondidas com números reais e links. | José e Suzi |
| 2. Especialistas | Os especialistas da tabela acima, cada um com as suas consultas e regras. | Diretoria |
| 3. Equipe | **Já no ar para o vendedor (29/11):** BISU do vendedor lê só a própria carteira (Minha carteira, Meu dia e Minha BI do Campo); não vê caixa, faturamento geral, margem nem outros vendedores. Aparece também em Campo, Por perto, Prospecção e Minha BI. Próximo: acesso por perfil. Primeira tela com 6 atalhos: Minha empresa hoje · Análise financeira · Performance comercial · Planejar produção · Minhas prioridades · Novas oportunidades. | Todos |
| 4. Ações com confirmação | Lembrete de cobrança no WhatsApp, rascunho de pedido, programação de torra — sempre aprovados por alguém. | Todos |
| 5. Voz e celular | "Olá, BISU!" no app (Capacitor em `mobile/campo`) e no tablet. | Todos |

## 4. Como construir (técnico)

- **Modelo trocável:** um adaptador único no servidor (`apps/api`), com o provedor escolhido por variável de ambiente (ex.: `BISU_PROVIDER=openai|anthropic`, `BISU_MODEL=…`). A chave de API fica só no servidor (Render), nunca no navegador.
- **Ferramentas (tool calling):** cada especialista é um conjunto de funções que chamam os serviços do BBOS **já existentes**, com o usuário logado (mesmas permissões). Nada de SQL livre gerado pelo modelo.
- **Endpoint:** `POST /bisu/chat` (stream), autenticado como as outras rotas. Na etapa 1, só ADMIN e EXECUTIVE.
- **Tela:** componente de painel lateral no `apps/web`, aberto pelo botão ✨ (`bbos-ai-fab`), com histórico da conversa e links clicáveis.
- **Custos:** limitar tokens por resposta e por dia; registrar o uso.
- **Testes:** perguntas-padrão com resposta esperada vinda dos dados (ex.: faturamento do mês = `/command-center/sales-groups` → `month.total`).

## 5. Identidade visual

**Conceito escolhido: "Duas digitais, um mundo".**

- **José e Suzi:** duas digitais que nascem separadas e se fundem num mundo só. Os sulcos de dentro são de cada um; os de fora são dos dois. O nome já diz: **BI** (Bispo) + **SU** (Suzi).
- **23 sulcos:** como os anéis de um tronco, são os anos de construção da cadeia do café. O número também conversa com o **23°** do Trópico de Capricórnio.
- **Sul que produz (metade de baixo):** sulcos em tinta, com pontos dourados. São as ruas de café plantadas em curva de nível, como nos morros do Paraná.
- **Norte que conecta (metade de cima):** sulcos em verde. São os mercados, a conexão e o conhecimento, e também o grande desafio para quem produz.
- **Trópico de Capricórnio (23°26′ S):** linha dourada pontilhada. Sobre ela fica o **grão de café no Paraná**, onde está a Bispo.
- **Assinatura:** uma linha única que sai do Paraná e sobe até o norte. É o caminho do café e a rubrica dos fundadores.
- **As digitais não formam um rosto:** os dois centros ficam em diagonal, um mais alto e outro mais baixo, como digitais reais, e não lado a lado.

**Versões**
- **Grande** (apresentações, site, materiais): tudo, inclusive "23°26′ S".
- **Trilhas de chip e sinapses (29/11):** na metade de cima (o norte, o conhecimento), alguns sulcos de fora saem como trilhas de circuito impresso, com dobras de 45° e terminais redondos. O terminal é ao mesmo tempo ponto de solda e ponta de neurônio. Dentro, pequenas pontes ligam sulcos vizinhos: as sinapses, as conexões novas que a BISU cria. A metade de baixo (o sul que produz) não muda.
- **Ícone** (app, botão do BBOS e do portal, fundo tinta #111413 desde 29/11): só os sulcos (menos linhas), o Trópico, o grão e a assinatura, sem texto e sem pontos.
- **Ideia em aberto:** usar o traçado real das digitais do José e da Suzi, simplificado, na arte final.

**Cores:** tinta `#111413`, verde Bispo `#1f6b4f`, dourado do grão `#a88a55`, fundo branco ou cinza neutro (sem creme). Nome em caixa alta espaçada: **B I S U** · *Bispo Artificial Intelligence*.

**Caminhos estudados antes** (para referência): A · Digital-lavoura; B · Assinatura de linha única; C · Morro em curva de nível; 3 · Mundo-digital no Trópico; 4 · Digital que abre como livro.

## 6. Pendências

- Desenhar a versão final do símbolo em vetor (grande e ícone).
- Pesquisa de marca (INPI/EUIPO).
- Escolher o provedor do modelo e criar a chave de API no Render.
