# Ativação do Instagram da Bispo

O piloto recebe mensagens iniciadas pela pessoa no Direct de @bispo.coffees. A equipe acompanha o histórico no BBOS, confirma interesses e responde pelo Instagram. As sugestões da BISU dependem de revisão humana.

## Configuração do BBOS

O módulo é opcional. Habilite `BISU_CRM_ENABLED=true` na API e no build do frontend apenas no ambiente aprovado para o piloto. Aplique a migração `20261213190000_bisu_relationships` pelo processo normal do BBOS. O teste automatizado aplica essa migração sobre o modelo anterior em PostgreSQL descartável, compara o resultado com o Prisma e valida o atendimento pela API.

| Variável na API | Valor esperado |
| --- | --- |
| BISU_IG_COMPANY_ID | ID existente da empresa Bispo no ambiente escolhido |
| BISU_IG_APP_ID e BISU_IG_APP_SECRET | Instagram App ID e Instagram App Secret do produto Instagram Login |
| BISU_META_APP_SECRET | Segredo do aplicativo usado pela Meta para assinar notificações |
| BISU_IG_VERIFY_TOKEN | Valor aleatório próprio configurado também na verificação do webhook |
| BISU_IG_REDIRECT_URI | URL HTTPS da aplicação web, com a sessão administrativa, terminada em /api/bisu/instagram/callback |
| BISU_IG_GRAPH_VERSION | Versão habilitada para o aplicativo, no formato v27.0 |
| BISU_MESSAGE_RETENTION_DAYS | Dias de histórico de Direct, de 1 a 365, com padrão inicial de 90 |

Configure os segredos no gerenciador do ambiente. O token do Instagram só passa pela memória do servidor durante a assinatura. A central exibe a autorização vencida e o administrador pode renová-la.

## No painel Meta

1. No app BISU Human 360, configure a API do Instagram com **Instagram Login** para a conta profissional **@bispo.coffees**. Confirme o nível de acesso, a verificação empresarial e o modo exigidos pela Meta para mensagens do público.
2. No BBOS em produção, configure o retorno OAuth em `https://bbos.bispocoffees.com.br/api/bisu/instagram/callback`. Para o webhook, use o endereço público direto do serviço `bbos-api-rc1`, `https://bbos-api-rc1.onrender.com/api/bisu/instagram/webhook`. Em homologação, substitua ambos os domínios pelos publicados. Inscreva o aplicativo no campo `messages`, usando o valor de `BISU_IG_VERIFY_TOKEN` guardado no ambiente de `bbos-api-rc1`.
3. No BBOS, entre com o administrador da empresa e abra **Relacionamentos → Autorizar Instagram**. Confira @bispo.coffees e conceda acesso básico e de mensagens. A central passa a exibir **Autorizado · aguardando o primeiro Direct**.
4. Envie um Direct de teste de outra conta autorizada. A primeira entrega processada deve aparecer no histórico da pessoa e alterar o status para **Recebendo mensagens**. Acompanhe novas mensagens na central. Antes de responder, revise no Instagram a conversa e as condições comerciais vigentes.

[Mecanismo de autorização](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) · [Configuração de webhooks e acesso ao vivo](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)

## Dados do piloto

O cadastro manual e os eventos operam por empresa. A diretoria distribui as fichas. Cada representante vinculado a uma carteira vê apenas os relacionamentos atribuídos a ele e pode vincular pedidos da própria carteira. A fila grava os eventos antes de responder à Meta e retoma após reinício. Eventos repetidos são identificados pela conta e pela chave da mensagem. Mensagens desfeitas removem o conteúdo do histórico. A limpeza periódica elimina o texto vencido enquanto a API com o módulo habilitado está em execução. Antes de desativá-lo por prazo indeterminado, providencie a eliminação dos dados conforme a política da empresa.

O administrador pode excluir uma pessoa na ficha após conferir a identidade e o pedido pelo canal de atendimento. A exclusão remove o relacionamento, histórico, oportunidades e identificadores no CRM. Os documentos comerciais vinculados seguem no sistema de vendas. A equipe pode receber pedidos de exclusão pelo Direct da marca. A ativação pública inclui a conferência desse canal e da política publicada.
