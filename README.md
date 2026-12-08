# Portal PDV Bëlvor

Portal B2B para as lojas parceiras (PDVs) fazerem pedidos de reposição.
Site: https://belvorbr.github.io/belvor-portal/

## Como funciona
- **Login:** Supabase Auth (mesmo projeto do painel). A Bëlvor cadastra o e-mail da loja na aba
  *Administração* e liga ao cliente do Bling; a loja cria a própria senha em *Primeiro acesso*.
  Quem tem papel `admin` ou `comercial` no painel (`painel_usuarios`) vê a aba de administração.
- **Dados:** só por funções `security definer` (`portal_eu`, `portal_catalogo`, `portal_historico`,
  `portal_admin_*`). As tabelas `portal_*` ficam fechadas para `anon`/`authenticated`.
- **Catálogo:** tabela `portal_produtos` (produto do Bling + preço B2B por display).
- **Plano de pagamento por loja** (`portal_usuarios.plano`): `pix`, `boleto_7`, `boleto_14`, `boleto_30`, `cartao`.
- **Pedido:** Edge Function `portal-pedido` recalcula o preço no servidor, grava em `portal_pedidos`,
  cria a fatura na Vindi e, quando pode, o pedido de venda no Bling (loja PDV 206319214):
  - boleto → Bling na hora (boleto Vindi com vencimento hoje + prazo);
  - Pix e cartão → Bling depois de pago (webhook `vindi-webhook` ou botão "Já paguei").
- **Token do Bling:** a função só lê `bling_auth`. O workflow *Renovar token do Bling* do
  `belvor-sync` renova a cada 4h e chama `portal-pedido` com `acao=fila` para enviar pendências.

## Configuração que só a Bëlvor faz
1. Supabase → Edge Functions → Secrets: `VINDI_API_KEY` (chave privada da API Vindi).
2. Vindi → Configurações → Webhooks: URL `https://osxsaqutxsjorfruwjgn.supabase.co/functions/v1/vindi-webhook`,
   eventos `bill_paid`, `bill_canceled`, `charge_rejected`.
3. Supabase → Authentication → URL Configuration: incluir `https://belvorbr.github.io/belvor-portal/` nas Redirect URLs.

## Arquivos
- `index.html`, `portal.css`, `portal.js` — o site (estático, GitHub Pages).
- `supabase/functions/` — Edge Functions (deploy pelo Supabase).
- Banco: migrações `portal_b2b_v1` e `portal_pedidos_fila_bling` no projeto Supabase (tabelas `portal_*` e funções `portal_*`).
