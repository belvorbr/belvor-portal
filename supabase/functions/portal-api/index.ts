// Portal B2B — leitura de dados, cadastro e administração.
// O site faz login no projeto portal-b2b; esta função confere o token lá e responde com os dados
// deste projeto pelas funções SQL portal_api / portal_api2, que só a chave de serviço executa.
// POST { acao, args? }
//   conta:  eu | catalogo | historico | cadastro_meu | cadastro_enviar
//   admin:  admin_dados | admin_buscar | admin_salvar | loja | admin_clientes | admin_cliente_salvar | admin_aprovar | admin_recusar
//   interno (cabeçalho x-chave-interna): cria cadastros do histórico e busca os e-mails no Bling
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
const ACOES2 = new Set(["cadastro_meu", "cadastro_enviar", "admin_clientes", "admin_cliente_salvar", "admin_aprovar", "admin_recusar"]);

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

// ---------------------------------------------------------------- Bling (app Portal B2B Bëlvor)
const pausa = (ms: number) => new Promise((f) => setTimeout(f, ms));
async function bling(metodo: string, caminho: string, corpo?: unknown) {
  const { data: t } = await sb.from("bling_auth_portal").select("access_token, atualizado_em").eq("id", 1).maybeSingle();
  if (!t?.access_token || Date.now() - new Date(t.atualizado_em).getTime() > 340 * 60000) throw new Error("O acesso ao Bling está renovando. Tente de novo em alguns minutos.");
  for (let i = 0; ; i++) {
    const r = await fetch("https://api.bling.com.br/Api/v3" + caminho, {
      method: metodo, headers: { Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (r.status === 429 && i < 4) { await pausa(1200); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Bling ${r.status}: ${j?.error?.description ?? j?.error?.message ?? ""} ${(j?.error?.fields ?? []).map((f: any) => f.msg).join("; ")}`.trim());
    return j;
  }
}

// Aprovação de cliente novo: cria o contato no Bling com os dados do cadastro e devolve o id
async function criarNoBling(id: number): Promise<number> {
  const { data: c } = await sb.from("portal_cadastros").select("*").eq("id", id).eq("situacao", "pendente").maybeSingle();
  if (!c) throw new Error("Cadastro não está pendente.");
  const jaTem = (await bling("GET", `/contatos?limite=5&numeroDocumento=${c.documento}`))?.data ?? [];
  const igual = jaTem.find((x: any) => String(x.numeroDocumento ?? "").replace(/\D/g, "") === c.documento);
  if (igual) throw new Error(`Este CNPJ/CPF já é o cliente "${igual.nome}" no Bling. Escolha ligar ao cliente existente.`);
  const isento = /isent/i.test(c.ie ?? "");
  const ie = isento ? "" : String(c.ie ?? "").replace(/[^0-9A-Za-z]/g, "");
  const novo = await bling("POST", "/contatos", {
    nome: c.razao, fantasia: c.fantasia ?? undefined, tipo: c.documento.length === 14 ? "J" : "F", numeroDocumento: c.documento, situacao: "A",
    indicadorIe: ie ? 1 : isento ? 2 : 9, ie: ie || undefined, email: c.email, celular: c.telefone,
    endereco: { geral: { endereco: c.endereco, numero: c.numero, complemento: c.complemento ?? "", bairro: c.bairro, cep: c.cep.replace(/^(\d{2})(\d{3})(\d{3})$/, "$1.$2-$3"), municipio: c.municipio, uf: c.uf } },
  });
  const contato = Number(novo?.data?.id);
  if (!contato) throw new Error("O Bling não devolveu o cliente criado. Confira no Bling antes de tentar de novo.");
  // a sincronização traz o contato depois; grava já o essencial para o portal usar
  await sb.from("contatos").upsert({ id: contato, nome: c.razao, numero_documento: c.documento, situacao: "A", celular: c.telefone, uf: c.uf, municipio: c.municipio, atualizado_em: new Date().toISOString() }, { onConflict: "id" });
  return contato;
}

// Rotina diária: clientes PDV novos entram no portal, e o e-mail vem do cadastro do Bling
async function importarClientes() {
  const { data: novos } = await sb.rpc("portal_clientes_do_historico");
  const { data: lista } = await sb.from("portal_clientes").select("contato_id").order("email_conferido_em", { nullsFirst: true }).limit(60);
  let com = 0, sem = 0; const erros: string[] = [];
  for (const k of lista ?? []) {
    try {
      const d = (await bling("GET", `/contatos/${k.contato_id}`))?.data ?? {};
      const email = String(d.email || d.emailNotaFiscal || "").split(/[;,\s]+/)[0].trim().toLowerCase() || null;
      await sb.from("portal_clientes").update({ email_bling: email, email_conferido_em: new Date().toISOString() }).eq("contato_id", k.contato_id);
      email ? com++ : sem++;
    } catch (e) { erros.push(`${k.contato_id}: ${(e as Error).message}`.slice(0, 120)); if (erros.length > 4) break; }
    await pausa(380);
  }
  return { novos, com_email: com, sem_email: sem, erros };
}

// ---------------------------------------------------------------- Bling (app Portal B2B Bëlvor)
const pausa = (ms: number) => new Promise((f) => setTimeout(f, ms));
async function bling(metodo: string, caminho: string, corpo?: unknown) {
  const { data: t } = await sb.from("bling_auth_portal").select("access_token, atualizado_em").eq("id", 1).maybeSingle();
  if (!t?.access_token || Date.now() - new Date(t.atualizado_em).getTime() > 340 * 60000) throw new Error("O acesso ao Bling está renovando. Tente de novo em alguns minutos.");
  for (let i = 0; ; i++) {
    const r = await fetch("https://api.bling.com.br/Api/v3" + caminho, {
      method: metodo, headers: { Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (r.status === 429 && i < 4) { await pausa(1200); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Bling ${r.status}: ${j?.error?.description ?? j?.error?.message ?? ""} ${(j?.error?.fields ?? []).map((f: any) => f.msg).join("; ")}`.trim());
    return j;
  }
}

// Aprovação de cliente novo: cria o contato no Bling com os dados do cadastro e devolve o id
async function criarNoBling(id: number): Promise<number> {
  const { data: c } = await sb.from("portal_cadastros").select("*").eq("id", id).eq("situacao", "pendente").maybeSingle();
  if (!c) throw new Error("Cadastro não está pendente.");
  const jaTem = (await bling("GET", `/contatos?limite=5&numeroDocumento=${c.documento}`))?.data ?? [];
  const igual = jaTem.find((x: any) => String(x.numeroDocumento ?? "").replace(/\D/g, "") === c.documento);
  if (igual) throw new Error(`Este CNPJ/CPF já é o cliente "${igual.nome}" no Bling. Escolha ligar ao cliente existente.`);
  const isento = /isent/i.test(c.ie ?? "");
  const ie = isento ? "" : String(c.ie ?? "").replace(/[^0-9A-Za-z]/g, "");
  const novo = await bling("POST", "/contatos", {
    nome: c.razao, fantasia: c.fantasia ?? undefined, tipo: c.documento.length === 14 ? "J" : "F", numeroDocumento: c.documento, situacao: "A",
    indicadorIe: ie ? 1 : isento ? 2 : 9, ie: ie || undefined, email: c.email, celular: c.telefone,
    endereco: { geral: { endereco: c.endereco, numero: c.numero, complemento: c.complemento ?? "", bairro: c.bairro,
      cep: c.cep.replace(/^(\d{2})(\d{3})(\d{3})$/, "$1.$2-$3"), municipio: c.municipio, uf: c.uf } },
  });
  const contato = Number(novo?.data?.id);
  if (!contato) throw new Error("O Bling não devolveu o cliente criado. Confira no Bling antes de tentar de novo.");
  // a sincronização traz o contato depois; grava já o essencial para o portal usar
  await sb.from("contatos").upsert({ id: contato, nome: c.razao, numero_documento: c.documento, situacao: "A", celular: c.telefone,
    uf: c.uf, municipio: c.municipio, atualizado_em: new Date().toISOString() }, { onConflict: "id" });
  return contato;
}

// Rotina diária: clientes PDV novos entram no portal, e o e-mail vem do cadastro do Bling
async function importarClientes() {
  const { data: novos, error } = await sb.rpc("portal_clientes_do_historico");
  const { data: lista } = await sb.from("portal_clientes").select("contato_id").order("email_conferido_em", { nullsFirst: true }).limit(60);
  let com = 0, sem = 0; const erros: string[] = error ? [error.message] : [];
  for (const k of lista ?? []) {
    try {
      const d = (await bling("GET", `/contatos/${k.contato_id}`))?.data ?? {};
      const email = String(d.email || d.emailNotaFiscal || "").split(/[;,\s]+/)[0].trim().toLowerCase() || null;
      await sb.from("portal_clientes").update({ email_bling: email, email_conferido_em: new Date().toISOString() }).eq("contato_id", k.contato_id);
      if (email) com++; else sem++;
    } catch (e) { erros.push(`${k.contato_id}: ${(e as Error).message}`.slice(0, 120)); if (erros.length > 4) break; }
    await pausa(380);
  }
  return { novos, com_email: com, sem_email: sem, erros };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "método não suportado" }, 405);
  const interna = req.headers.get("x-chave-interna");
  if (interna) {
    const { data: cfg } = await sb.from("portal_integracao").select("chave_contas").eq("id", 1).maybeSingle();
    if (!cfg?.chave_contas || cfg.chave_contas !== interna) return json({ erro: "sem permissão" }, 403);
    return json(await importarClientes());
  }
  const email = await emailDoPortal((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!email) return json({ erro: "Faça login de novo." }, 401);
  const corpo = await req.json().catch(() => ({}));
  const acao = String(corpo?.acao ?? "");
  if (!ACOES.has(acao) && !ACOES2.has(acao)) return json({ erro: "ação desconhecida" }, 400);
  const args = corpo?.args ?? {};
  // aprovar cliente que ainda não existe no Bling: cria lá antes de liberar
  if (acao === "admin_aprovar" && !args.contato_id) {
    const { data: ehAdmin } = await sb.rpc("portal_admin_email", { p_email: email });
    if (!ehAdmin) return json({ erro: "sem permissão" }, 403);
    try { args.contato_id = await criarNoBling(Number(args.id)); } catch (e) { return json({ erro: String((e as Error).message) }, 409); }
  }
  const { data, error } = ACOES2.has(acao)
    ? await sb.rpc("portal_api2", { p_email: email, p_acao: acao, p_args: args })
    : acao === "loja"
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
