// Portal B2B — leitura de dados e administração.
// O site faz login no projeto portal-b2b; esta função confere o token lá e responde com os dados
// deste projeto (pedidos, NFs, catálogo) pela função SQL portal_api, que só a chave de serviço executa.
// POST { acao: "eu" | "catalogo" | "historico" | "admin_dados" | "admin_buscar" | "admin_salvar" | "loja", args?: {...} }
// "loja" (admin): condições de compra de um cliente do Bling, para pedido em nome da loja
import { createClient } from "npm:@supabase/supabase-js@2";

// login do portal: projeto separado do painel. Chave pública daquele projeto (só pergunta "de quem é o token?")
const PORTAL_AUTH_URL = Deno.env.get("PORTAL_AUTH_URL") ?? "https://vwpgrjhcqamcgsiknnme.supabase.co";
const PORTAL_AUTH_KEY = Deno.env.get("PORTAL_AUTH_KEY") ?? "sb_publishable_kYvzE3QahTQdofu9jdBCQg_XaD_yinb";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ACOES = new Set(["eu", "catalogo", "historico", "admin_dados", "admin_buscar", "admin_salvar", "loja"]);

async function emailDoPortal(token: string): Promise<string | null> {
  if (!token) return null;
  const r = await fetch(`${PORTAL_AUTH_URL}/auth/v1/user`, { headers: { apikey: PORTAL_AUTH_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  if (!u?.email || !(u.email_confirmed_at || u.confirmed_at)) return null;
  return String(u.email).toLowerCase();
}

// Contas de login do portal: lidas no projeto portal-b2b pela função portal_contas, com uma chave interna
// guardada só no banco (portal_integracao), nunca no código.
async function contasDoPortal(email: string) {
  try {
    const { data: cfg } = await sb.from("portal_integracao").select("chave_contas").eq("id", 1).maybeSingle();
    if (!cfg?.chave_contas) return { erro: "integração não configurada" };
    const r = await fetch(`${PORTAL_AUTH_URL}/rest/v1/rpc/portal_contas`, {
      method: "POST",
      headers: { apikey: PORTAL_AUTH_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_chave: cfg.chave_contas }),
    });
    if (!r.ok) return { erro: `lista de contas indisponível (${r.status})` };
    const contas = await r.json();
    const { data, error } = await sb.rpc("portal_contas_classificar", { p_email: email, p_contas: contas });
    return error ? { erro: error.message } : data;
  } catch (e) {
    return { erro: String((e as Error).message ?? e) };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "método não suportado" }, 405);
  const email = await emailDoPortal((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!email) return json({ erro: "Faça login de novo." }, 401);
  const corpo = await req.json().catch(() => ({}));
  const acao = String(corpo?.acao ?? "");
  if (!ACOES.has(acao)) return json({ erro: "ação desconhecida" }, 400);
  const { data, error } = acao === "loja"
    ? await sb.rpc("portal_api_loja", { p_email: email, p_contato: Number(corpo?.args?.contato_id) || 0 })
    : await sb.rpc("portal_api", { p_email: email, p_acao: acao, p_args: corpo?.args ?? {} });
  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "28000" ? 401 : 400;
    return json({ erro: error.message }, status);
  }
  // Administração: junta a lista de contas de login (projeto portal-b2b) com loja/admin de cada uma
  if (acao === "admin_dados") (data as any).contas = await contasDoPortal(email);
  return json({ dados: data });
});
